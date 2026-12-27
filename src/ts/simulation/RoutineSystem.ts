import { DeveloperContentStore } from "./DeveloperContentStore";
import { JsonAssetDiscovery } from "./JsonAssetDiscovery";
import { RoutineBytecode } from "./RoutineBytecode";
import { RoutineBytecodeTypes } from "./RoutineBytecodeTypes";
import { RoutineSystemTypes } from "./RoutineSystemTypes";

let routineSeq = 0;

function evaluateComparison(
	actual: RoutineSystemTypes.RoutineSignalValue | undefined,
	operator: RoutineSystemTypes.RoutineCompareOperator,
	operand: RoutineSystemTypes.RoutineSignalValue,
): boolean {
	const lhs = actual ?? 0;
	switch (operator) {
		case "==":
			return lhs === operand;
		case "!=":
			return lhs !== operand;
		case ">":
			return Number(lhs) > Number(operand);
		case ">=":
			return Number(lhs) >= Number(operand);
		case "<":
			return Number(lhs) < Number(operand);
		case "<=":
			return Number(lhs) <= Number(operand);
		case "contains":
			return String(lhs).toLowerCase().includes(String(operand).toLowerCase());
		default:
			return false;
	}
}

function formatMessageTemplate(
	raw: string,
	localSignals: Map<string, RoutineSystemTypes.RoutineSignalValue> | undefined,
	globalSignals: Map<string, RoutineSystemTypes.RoutineSignalValue>,
	context?: RoutineSystemTypes.RoutineExecutionContext,
): string {
	return raw.replace(/\{\{([@a-zA-Z0-9_.-]+)\}\}/g, (_match, key: string) => {
		if (key === "@part" || key === "@self") {
			return context?.partInstanceId ?? context?.fixtureId ?? "global";
		}
		if (key === "@fixture") {
			return context?.fixtureId ?? context?.partInstanceId ?? "";
		}
		if (key === "@asset") {
			return context?.partAssetId ?? "";
		}
		if (key === "@subpart") {
			return context?.subpartId ?? context?.subpartPath ?? "";
		}
		if (key === "@room") {
			return context?.room ?? "";
		}
		let v: RoutineSystemTypes.RoutineSignalValue | undefined;
		if (key.startsWith("@self.")) {
			v = localSignals?.get(key.slice(6)) ?? globalSignals.get(key.slice(6));
		} else if (key.startsWith("@part.")) {
			v = localSignals?.get(key.slice(6)) ?? globalSignals.get(key.slice(6));
		} else if (key.startsWith("@fixture.")) {
			v = localSignals?.get(key.slice(9)) ?? globalSignals.get(key.slice(9));
		} else if (key.startsWith("local.")) {
			v = localSignals?.get(key.slice(6));
		} else if (key.startsWith("global.")) {
			v = globalSignals.get(key.slice(7));
		} else if (localSignals && localSignals.has(key)) {
			v = localSignals.get(key);
		} else {
			v = globalSignals.get(key);
		}
		if (v === undefined) return "--";
		if (typeof v === "boolean") return v ? "ON" : "OFF";
		return String(v);
	});
}

export class RoutineSystem {
	private readonly signals = new Map<string, RoutineSystemTypes.RoutineSignalValue>();
	private readonly scopedSignals = new Map<string, Map<string, RoutineSystemTypes.RoutineSignalValue>>();
	private readonly loadedRoutines = new Map<string, RoutineSystemTypes.SubroutineDefinition>();
	private readonly pendingWaitTimers = new Set<ReturnType<typeof setTimeout>>();
	private handlers: RoutineSystemTypes.RoutineExecutionHandlers;

	constructor(handlers: RoutineSystemTypes.RoutineExecutionHandlers = {}) {
		this.handlers = handlers;
		this.reloadRoutines();
	}

	public static resolveScopeKey(
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): string | undefined {
		if (!context) return undefined;
		if (context.scopeId) return context.scopeId;
		if (context.partInstanceId) return `part:${context.partInstanceId}`;
		if (context.fixtureId) return `fixture:${context.fixtureId}`;
		if (context.subpartId) return `sub:${context.subpartId}`;
		return undefined;
	}

	public static resolveTargetToken(
		rawTargetId: string,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): { targetId: string; subpartId?: string; isSelfPart: boolean } {
		const trimmed = (rawTargetId ?? "").trim();
		if (trimmed === "@self" || trimmed === "@part") {
			const owner = context?.partInstanceId ?? context?.fixtureId ?? context?.subpartId ?? trimmed;
			return { targetId: owner, isSelfPart: true };
		}
		if (trimmed.startsWith("@self.")) {
			const childPath = trimmed.slice(6).trim();
			return {
				targetId: childPath || context?.partInstanceId || trimmed,
				subpartId: childPath || context?.subpartId,
				isSelfPart: false,
			};
		}
		if (trimmed === "@fixture") {
			const fx = context?.fixtureId ?? context?.partInstanceId ?? trimmed;
			return { targetId: fx, isSelfPart: true };
		}
		if (trimmed === "@subpart") {
			const sub = context?.subpartPath ?? context?.subpartId ?? context?.partInstanceId ?? trimmed;
			return { targetId: sub, subpartId: context?.subpartPath ?? context?.subpartId, isSelfPart: false };
		}
		if (trimmed.startsWith("@subpart:")) {
			const childId = trimmed.slice(9).trim();
			return {
				targetId: childId || context?.subpartId || context?.partInstanceId || trimmed,
				subpartId: childId || context?.subpartId,
				isSelfPart: false,
			};
		}
		return { targetId: trimmed, isSelfPart: false };
	}

	public static splitSubpartSignalPath(rawSignal: string): {
		cleanKey: string;
		subpartPath?: string;
		signalName: string;
	} {
		let clean = rawSignal.trim();
		if (clean.startsWith("@self.")) clean = clean.slice(6);
		else if (clean.startsWith("self.")) clean = clean.slice(5);
		else if (clean.startsWith("@part.")) clean = clean.slice(6);
		else if (clean.startsWith("@fixture.")) clean = clean.slice(9);
		else if (clean.startsWith("local:")) clean = clean.slice(6);
		else if (clean.startsWith("local.")) clean = clean.slice(6);
		const lastDot = clean.lastIndexOf(".");
		if (lastDot > 0) {
			return {
				cleanKey: clean,
				subpartPath: clean.slice(0, lastDot),
				signalName: clean.slice(lastDot + 1),
			};
		}
		return { cleanKey: clean, signalName: clean };
	}

	public static parseComponentSignalPath(rawKey: string): {
		component: string;
		property: string;
	} | null {
		let clean = rawKey.trim();
		if (clean.startsWith("@self.")) clean = clean.slice(6);
		else if (clean.startsWith("self.")) clean = clean.slice(5);
		else if (clean.startsWith("@part.")) clean = clean.slice(6);
		else if (clean.startsWith("@fixture.")) clean = clean.slice(9);
		const parts = clean.split(".");
		if (parts.length !== 2) return null;
		const [component, property] = parts;
		const knownComponents = new Set([
			"Transform",
			"Mesh",
			"Light",
			"Collider",
			"Interactable",
			"MountSurface",
			"Part",
			"Subpart",
			"Terrain",
			"Tree",
			"Skybox",
		]);
		if (knownComponents.has(component) && property.length > 0) {
			return { component, property };
		}
		return null;
	}

	public setHandlers(handlers: RoutineSystemTypes.RoutineExecutionHandlers): void {
		this.handlers = handlers;
	}

	public disposePendingWaits(): void {
		for (const t of this.pendingWaitTimers) {
			clearTimeout(t);
		}
		this.pendingWaitTimers.clear();
	}

	public reloadRoutines(): void {
		this.loadedRoutines.clear();
		const list = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineListFile>(
			"subroutines/subroutinelist.json",
		);
		for (const file of list?.subroutines ?? []) {
			const clean = file.replace(/^\/+/, "");
			const def = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineDefinition>(
				`subroutines/${clean}`,
			);
			if (def && def.id) {
				this.loadedRoutines.set(def.id, structuredClone(def));
			}
		}

		const customBundle = DeveloperContentStore.loadBundle();
		for (const custom of Object.values(customBundle.routines ?? {})) {
			if (custom && custom.id) {
				this.loadedRoutines.set(custom.id, structuredClone(custom));
			}
		}
	}

	public listRoutines(): RoutineSystemTypes.SubroutineDefinition[] {
		return Array.from(this.loadedRoutines.values()).map((r) => structuredClone(r));
	}

	public getRoutine(id: string): RoutineSystemTypes.SubroutineDefinition | null {
		const found = this.loadedRoutines.get(id);
		return found ? structuredClone(found) : null;
	}

	public registerInlineRoutine(def: RoutineSystemTypes.SubroutineDefinition): void {
		this.loadedRoutines.set(def.id, structuredClone(def));
	}

	public setSignal(signal: string, value: RoutineSystemTypes.RoutineSignalValue): void {
		this.signals.set(signal, value);
		this.handlers.onSignalChange?.(signal, value, undefined, undefined);
	}

	public getSignal(signal: string): RoutineSystemTypes.RoutineSignalValue | undefined {
		return this.signals.get(signal);
	}

	public getAllSignals(): Record<string, RoutineSystemTypes.RoutineSignalValue> {
		const out: Record<string, RoutineSystemTypes.RoutineSignalValue> = {};
		for (const [k, v] of this.signals) {
			out[k] = v;
		}
		return out;
	}

	private getOrCreateScopeMap(scopeId: string): Map<string, RoutineSystemTypes.RoutineSignalValue> {
		let map = this.scopedSignals.get(scopeId);
		if (!map) {
			map = new Map<string, RoutineSystemTypes.RoutineSignalValue>();
			this.scopedSignals.set(scopeId, map);
		}
		return map;
	}

	public setScopedSignal(
		scopeId: string,
		signal: string,
		value: RoutineSystemTypes.RoutineSignalValue,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): void {
		this.getOrCreateScopeMap(scopeId).set(signal, value);
		this.handlers.onSignalChange?.(signal, value, scopeId, context);
	}

	public getScopedSignal(
		scopeId: string,
		signal: string,
	): RoutineSystemTypes.RoutineSignalValue | undefined {
		return this.scopedSignals.get(scopeId)?.get(signal);
	}

	public getAllScopedSignals(
		scopeId: string,
	): Record<string, RoutineSystemTypes.RoutineSignalValue> {
		const out: Record<string, RoutineSystemTypes.RoutineSignalValue> = {};
		const map = this.scopedSignals.get(scopeId);
		if (!map) return out;
		for (const [k, v] of map) {
			out[k] = v;
		}
		return out;
	}

	public listActiveScopes(): string[] {
		return Array.from(this.scopedSignals.keys());
	}

	private resolveSignalAddress(
		rawSignal: string,
		stepScope: RoutineSystemTypes.RoutineSignalScope | undefined,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): { key: string; targetScopeId: string | undefined } {
		if (rawSignal.startsWith("@self.")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId ?? "local:__default__" };
		}
		if (rawSignal.startsWith("@part.")) {
			const partScope = context?.partInstanceId ? `part:${context.partInstanceId}` : scopeId;
			return { key: rawSignal.slice(6), targetScopeId: partScope ?? "local:__default__" };
		}
		if (rawSignal.startsWith("@fixture.")) {
			const fixScope = context?.fixtureId ? `fixture:${context.fixtureId}` : scopeId;
			return { key: rawSignal.slice(9), targetScopeId: fixScope ?? "local:__default__" };
		}
		if (rawSignal.startsWith("local:")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId ?? "local:__default__" };
		}
		if (rawSignal.startsWith("local.")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId ?? "local:__default__" };
		}
		if (rawSignal.startsWith("self.")) {
			return { key: rawSignal.slice(5), targetScopeId: scopeId ?? "local:__default__" };
		}
		if (rawSignal.startsWith("global:")) {
			return { key: rawSignal.slice(7), targetScopeId: undefined };
		}
		if (rawSignal.startsWith("global.")) {
			return { key: rawSignal.slice(7), targetScopeId: undefined };
		}
		if (stepScope === "local") {
			return { key: rawSignal, targetScopeId: scopeId ?? "local:__default__" };
		}
		if (stepScope === "global") {
			return { key: rawSignal, targetScopeId: undefined };
		}
		// "auto" inherits the routine's contextMode when a context scope exists
		if (defaultContextMode === "part_local" && scopeId) {
			return { key: rawSignal, targetScopeId: scopeId };
		}
		return { key: rawSignal, targetScopeId: undefined };
	}

	private readScopedOrGlobalSignal(
		rawSignal: string,
		stepScope: RoutineSystemTypes.RoutineSignalScope | undefined,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): RoutineSystemTypes.RoutineSignalValue | undefined {
		const { key, targetScopeId } = this.resolveSignalAddress(
			rawSignal,
			stepScope,
			defaultContextMode,
			scopeId,
			context,
		);
		if (targetScopeId) {
			return this.scopedSignals.get(targetScopeId)?.get(key);
		}
		return this.signals.get(key);
	}

	private writeScopedOrGlobalSignal(
		rawSignal: string,
		value: RoutineSystemTypes.RoutineSignalValue,
		stepScope: RoutineSystemTypes.RoutineSignalScope | undefined,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): void {
		const { key, targetScopeId } = this.resolveSignalAddress(
			rawSignal,
			stepScope,
			defaultContextMode,
			scopeId,
			context,
		);
		if (targetScopeId) {
			this.setScopedSignal(targetScopeId, key, value, context);
		} else {
			this.setSignal(key, value);
		}
	}

	public executeRoutine(
		routineId: string,
		overrideSignals?: Record<string, RoutineSystemTypes.RoutineSignalValue>,
		depth = 0,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): { ok: boolean; stepsExecuted: number; error?: string; returnValue?: RoutineBytecodeTypes.ConstValue } {
		if (depth > 16) {
			return { ok: false, stepsExecuted: 0, error: "Subroutine recursion limit exceeded (16)." };
		}
		let def = this.loadedRoutines.get(routineId);
		let entrySubroutineName: string | undefined;
		if (!def && routineId.includes(".")) {
			const dotIdx = routineId.indexOf(".");
			const ownerId = routineId.slice(0, dotIdx);
			const subName = routineId.slice(dotIdx + 1);
			const candidate = this.loadedRoutines.get(ownerId);
			if (candidate && subName) {
				def = candidate;
				entrySubroutineName = subName;
			}
		}
		if (!def) {
			return { ok: false, stepsExecuted: 0, error: `Routine "${routineId}" not found.` };
		}
		const contextMode: RoutineSystemTypes.RoutineContextMode = def.contextMode ?? "global";
		const scopeId = RoutineSystem.resolveScopeKey(context);

		if (def.defaultSignals) {
			if (contextMode === "part_local" && scopeId) {
				const scopeMap = this.getOrCreateScopeMap(scopeId);
				for (const [rawK, v] of Object.entries(def.defaultSignals)) {
					const k = RoutineSystem.splitSubpartSignalPath(rawK).cleanKey;
					if (!scopeMap.has(k)) {
						scopeMap.set(k, v);
					}
				}
			} else {
				for (const [rawK, v] of Object.entries(def.defaultSignals)) {
					const k = RoutineSystem.splitSubpartSignalPath(rawK).cleanKey;
					if (!this.signals.has(k)) {
						this.signals.set(k, v);
					}
				}
			}
		}

		if (overrideSignals) {
			if (contextMode === "part_local" && scopeId) {
				const scopeMap = this.getOrCreateScopeMap(scopeId);
				for (const [rawK, v] of Object.entries(overrideSignals)) {
					const k = RoutineSystem.splitSubpartSignalPath(rawK).cleanKey;
					scopeMap.set(k, v);
				}
			} else {
				for (const [rawK, v] of Object.entries(overrideSignals)) {
					const k = RoutineSystem.splitSubpartSignalPath(rawK).cleanKey;
					this.signals.set(k, v);
				}
			}
		}

		if (
			entrySubroutineName ||
			def.routineMode === "bytecode" ||
			(def.steps.length === 0 && (def.bytecodeB64 || def.sourceCode))
		) {
			return this.executeBytecodeRoutine(def, depth, context, contextMode, scopeId, entrySubroutineName);
		}

		const count = this.executeSteps(def.steps, depth, context, contextMode);
		return { ok: true, stepsExecuted: count };
	}

	private resolveVmVariableAddress(
		rawKey: string,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): { signalKey: string; stepScope: RoutineSystemTypes.RoutineSignalScope; resolvedScopeId: string | undefined } {
		if (rawKey.startsWith("@self.")) {
			return {
				signalKey: rawKey.slice(6),
				stepScope: "local",
				resolvedScopeId: scopeId ?? "local:__default__",
			};
		}
		if (rawKey.startsWith("@part.")) {
			const partScope = context?.partInstanceId ? `part:${context.partInstanceId}` : scopeId;
			return {
				signalKey: rawKey.slice(6),
				stepScope: "local",
				resolvedScopeId: partScope ?? "local:__default__",
			};
		}
		if (rawKey.startsWith("@fixture.")) {
			const fixScope = context?.fixtureId ? `fixture:${context.fixtureId}` : scopeId;
			return {
				signalKey: rawKey.slice(9),
				stepScope: "local",
				resolvedScopeId: fixScope ?? "local:__default__",
			};
		}
		if (rawKey.startsWith("local.")) {
			return {
				signalKey: rawKey.slice(6),
				stepScope: "local",
				resolvedScopeId: scopeId ?? "local:__default__",
			};
		}
		if (rawKey.startsWith("global.")) {
			return {
				signalKey: rawKey.slice(7),
				stepScope: "global",
				resolvedScopeId: undefined,
			};
		}
		return {
			signalKey: rawKey,
			stepScope: defaultContextMode === "part_local" && scopeId ? "local" : "auto",
			resolvedScopeId: scopeId,
		};
	}

	private executeBytecodeRoutine(
		def: RoutineSystemTypes.SubroutineDefinition,
		depth: number,
		context: RoutineSystemTypes.RoutineExecutionContext | undefined,
		contextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		entrySubroutineName?: string,
	): { ok: boolean; stepsExecuted: number; error?: string; returnValue?: RoutineBytecodeTypes.ConstValue } {
		let program: RoutineBytecodeTypes.CompiledProgram | null = null;
		if (def.bytecodeB64) {
			try {
				program = RoutineBytecode.deserializeProgram(RoutineBytecode.base64ToBytes(def.bytecodeB64));
			} catch {
				program = null;
			}
		}
		if (!program) {
			const source = def.sourceCode || (def.steps.length > 0 ? RoutineBytecode.transpileStepsToSource(def) : "");
			if (source) {
				const compiled = RoutineBytecode.compile(source, def.id);
				if (!compiled.ok || !compiled.program) {
					return {
						ok: false,
						stepsExecuted: 0,
						error: compiled.errors.map((e) => `L${e.line}: ${e.message}`).join("; ") || "Compile error",
					};
				}
				program = compiled.program;
			}
		}
		if (!program) {
			return { ok: false, stepsExecuted: 0, error: `Routine "${def.id}" has no valid bytecode.` };
		}
		if (entrySubroutineName && program.labels[entrySubroutineName] === undefined) {
			return {
				ok: false,
				stepsExecuted: 0,
				error: `Subroutine "${entrySubroutineName}" not found in "${def.id}".`,
			};
		}

		const localMap = scopeId ? this.scopedSignals.get(scopeId) : undefined;
		const res = RoutineBytecode.executeVm(
			program,
			{
				loadVar: (key) => {
					const addr = this.resolveVmVariableAddress(key, contextMode, scopeId, context);
					return this.readScopedOrGlobalSignal(
						addr.signalKey,
						addr.stepScope,
						contextMode,
						addr.resolvedScopeId,
						context,
					);
				},
				saveVar: (key, val) => {
					const addr = this.resolveVmVariableAddress(key, contextMode, scopeId, context);
					this.writeScopedOrGlobalSignal(
						addr.signalKey,
						val,
						addr.stepScope,
						contextMode,
						addr.resolvedScopeId,
						context,
					);
					if (addr.stepScope === "local" && key.startsWith("@self.")) {
						const parsed = RoutineSystem.splitSubpartSignalPath(key);
						const targetId = context?.partInstanceId ?? context?.fixtureId ?? "@self";
						const stepCtx = parsed.subpartPath
							? { ...(context ?? {}), subpartPath: parsed.subpartPath, subpartId: parsed.subpartPath }
							: context;
						this.handlers.setSubpartSignal?.(targetId, parsed.cleanKey, val, stepCtx);
						const compParsed = RoutineSystem.parseComponentSignalPath(key);
						if (compParsed) {
							this.handlers.setComponentProp?.(
								targetId,
								compParsed.component,
								compParsed.property,
								val,
								context,
							);
						}
					}
				},
				print: (text) => {
					this.handlers.onHint?.({
						id: `vm_print_${++routineSeq}`,
						message: `[VM] ${text}`,
						timeoutSec: 3,
						expiresAtMs: Date.now() + 3000,
					});
				},
				callExternalRoutine: (extId) => {
					const r = this.executeRoutine(extId, undefined, depth + 1, context);
					return { ok: r.ok, returnValue: r.returnValue };
				},
				rotateObject: (rawTarget, rotDeg, mode) => {
					const resolved = RoutineSystem.resolveTargetToken(rawTarget, context);
					const stepCtx =
						resolved.subpartId && context
							? { ...context, subpartId: resolved.subpartId, subpartPath: resolved.subpartId }
							: context;
					this.handlers.rotateObject?.(resolved.targetId, rotDeg, mode, stepCtx);
				},
			moveObject: (rawTarget, pos, mode) => {
				const resolved = RoutineSystem.resolveTargetToken(rawTarget, context);
				const stepCtx =
					resolved.subpartId && context ? { ...context, subpartId: resolved.subpartId } : context;
				this.handlers.moveObject?.(resolved.targetId, pos, mode, stepCtx);
			},
			setObjectVisible: (rawTarget, visible) => {
				const resolved = RoutineSystem.resolveTargetToken(rawTarget, context);
				const stepCtx =
					resolved.subpartId && context ? { ...context, subpartId: resolved.subpartId } : context;
				this.handlers.setObjectVisible?.(resolved.targetId, visible, stepCtx);
			},
			playSound: (soundId) => this.handlers.playSound?.(soundId),
			setBreaker: (on) => this.handlers.setBreaker?.(on),
			toggleFixtureSwitch: (rawFix, rocker, state) => {
				const resolved = RoutineSystem.resolveTargetToken(rawFix, context);
				this.handlers.toggleFixtureSwitch?.(resolved.targetId, rocker, state, context);
			},
			hint: (message, timeoutSec) => {
				this.handlers.onHint?.({
					id: `hint_${++routineSeq}`,
					message: formatMessageTemplate(message, localMap, this.signals, context),
					timeoutSec,
					expiresAtMs: Date.now() + timeoutSec * 1000,
				});
			},
			contextMessage: (title, message, buttonLabel) => {
				this.handlers.onContextMessage?.({
					id: `ctx_msg_${++routineSeq}`,
					title: formatMessageTemplate(title, localMap, this.signals, context),
					message: formatMessageTemplate(message, localMap, this.signals, context),
					buttonLabel,
				});
			},
				readSolver: (query, targetId) => {
					const resolved = targetId ? RoutineSystem.resolveTargetToken(targetId, context) : undefined;
					return this.handlers.querySolver
						? this.handlers.querySolver(
								query as RoutineSystemTypes.SolverQueryKind,
								resolved?.targetId,
								context,
							)
						: 0;
				},
				setComponentProp: (rawTarget, component, property, value) => {
					const resolved = RoutineSystem.resolveTargetToken(rawTarget, context);
					this.writeScopedOrGlobalSignal(
						`${component}.${property}`,
						value,
						"local",
						contextMode,
						scopeId,
						context,
					);
					this.handlers.setComponentProp?.(resolved.targetId, component, property, value, context);
				},
			},
			entrySubroutineName,
		);

		return {
			ok: res.ok,
			stepsExecuted: res.stepsExecuted,
			error: res.error,
			returnValue: res.returnValue,
		};
	}

	public executeSteps(
		steps: RoutineSystemTypes.RoutineStep[],
		depth = 0,
		context?: RoutineSystemTypes.RoutineExecutionContext,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode = "global",
	): number {
		if (depth > 16) return 0;
		let executed = 0;
		const scopeId = RoutineSystem.resolveScopeKey(context);

		for (const step of steps) {
			executed++;
			switch (step.type) {
				case "set_signal": {
					this.writeScopedOrGlobalSignal(
						step.signal,
						step.value,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "toggle_signal": {
					const cur = Boolean(
						this.readScopedOrGlobalSignal(step.signal, step.scope, defaultContextMode, scopeId),
					);
					this.writeScopedOrGlobalSignal(
						step.signal,
						!cur,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "math_op": {
					const cur = Number(
						this.readScopedOrGlobalSignal(step.signal, step.scope, defaultContextMode, scopeId) ??
							0,
					);
					const arg = Number(step.value ?? 0);
					let next = cur;
					if (step.op === "add") next = cur + arg;
					else if (step.op === "sub") next = cur - arg;
					else if (step.op === "mul") next = cur * arg;
					else if (step.op === "div") next = Math.abs(arg) > 1e-9 ? cur / arg : cur;
					else if (step.op === "mod") next = Math.abs(arg) > 1e-9 ? cur % arg : cur;
					else if (step.op === "round") next = Math.round(cur);
					else if (step.op === "abs") next = Math.abs(cur);
					else if (step.op === "clamp") {
						const lo = step.min ?? 0;
						const hi = step.max ?? 100;
						next = Math.max(lo, Math.min(hi, cur));
					}
					this.writeScopedOrGlobalSignal(
						step.signal,
						Number(next.toFixed(4)),
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "random": {
					const lo = Number(step.min ?? 0);
					const hi = Number(step.max ?? 1);
					const raw = lo + Math.random() * (hi - lo);
					const val = step.integer ? Math.floor(raw + (raw < hi ? 0 : 0)) : Number(raw.toFixed(3));
					this.writeScopedOrGlobalSignal(
						step.signal,
						val,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "read_solver": {
					const resolved = step.targetId
						? RoutineSystem.resolveTargetToken(step.targetId, context)
						: undefined;
					const queried = this.handlers.querySolver
						? this.handlers.querySolver(step.query, resolved?.targetId, context)
						: 0;
					this.writeScopedOrGlobalSignal(
						step.storeSignal,
						queried,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "rotate_object": {
					const rotDeg: [number, number, number] = [
						Number(step.rotDeg?.[0] ?? 0),
						Number(step.rotDeg?.[1] ?? 0),
						Number(step.rotDeg?.[2] ?? 0),
					];
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const stepCtx =
						resolved.subpartId && context
							? { ...context, subpartId: resolved.subpartId }
							: context;
					this.handlers.rotateObject?.(resolved.targetId, rotDeg, step.mode ?? "set", stepCtx);
					break;
				}
				case "move_object": {
					const pos: [number, number, number] = [
						Number(step.pos?.[0] ?? 0),
						Number(step.pos?.[1] ?? 0),
						Number(step.pos?.[2] ?? 0),
					];
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const stepCtx =
						resolved.subpartId && context
							? { ...context, subpartId: resolved.subpartId }
							: context;
					this.handlers.moveObject?.(resolved.targetId, pos, step.mode ?? "set", stepCtx);
					break;
				}
				case "set_object_visible": {
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const stepCtx =
						resolved.subpartId && context
							? { ...context, subpartId: resolved.subpartId }
							: context;
					this.handlers.setObjectVisible?.(resolved.targetId, Boolean(step.visible), stepCtx);
					break;
				}
				case "toggle_fixture_switch": {
					const resolved = RoutineSystem.resolveTargetToken(step.fixtureId, context);
					this.handlers.toggleFixtureSwitch?.(
						resolved.targetId,
						step.rocker ?? "left",
						step.state,
						context,
					);
					break;
				}
				case "set_breaker": {
					this.handlers.setBreaker?.(Boolean(step.on));
					break;
				}
				case "set_subpart_signal": {
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const parsedSig = RoutineSystem.splitSubpartSignalPath(step.signal);
					const normalizedSignal =
						step.signal.startsWith("@self.") || step.signal.startsWith("self.")
							? parsedSig.cleanKey
							: this.resolveSignalAddress(
									step.signal,
									step.scope,
									defaultContextMode,
									scopeId,
									context,
							  ).key;
					const effectiveScope: RoutineSystemTypes.RoutineSignalScope =
						step.signal.startsWith("@self.") || step.signal.startsWith("self.")
							? "local"
							: (step.scope ?? (resolved.isSelfPart && scopeId ? "local" : "auto"));
					this.writeScopedOrGlobalSignal(
						step.signal,
						step.value,
						effectiveScope,
						defaultContextMode,
						scopeId,
						context,
					);
					const subCtx =
						parsedSig.subpartPath || resolved.subpartId
							? {
									...(context ?? {}),
									subpartPath: parsedSig.subpartPath ?? resolved.subpartId,
									subpartId: parsedSig.subpartPath ?? resolved.subpartId,
							  }
							: context;
					this.handlers.setSubpartSignal?.(resolved.targetId, normalizedSignal, step.value, subCtx);
					const compParsed = RoutineSystem.parseComponentSignalPath(step.signal);
					if (compParsed) {
						this.handlers.setComponentProp?.(
							resolved.targetId,
							compParsed.component,
							compParsed.property,
							step.value,
							context,
						);
					}
					break;
				}
				case "set_component_prop": {
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const propKey = `${step.component}.${step.property}`;
					const effScope = step.scope ?? (resolved.isSelfPart && scopeId ? "local" : "auto");
					this.writeScopedOrGlobalSignal(
						propKey,
						step.value,
						effScope,
						defaultContextMode,
						scopeId,
						context,
					);
					this.handlers.setComponentProp?.(
						resolved.targetId,
						step.component,
						step.property,
						step.value,
						context,
					);
					break;
				}
				case "play_sound": {
					this.handlers.playSound?.(step.soundId);
					break;
				}
				case "spawn_fx": {
					const resolved = step.targetId
						? RoutineSystem.resolveTargetToken(step.targetId, context)
						: undefined;
					this.handlers.spawnFx?.(step.fxKind, resolved?.targetId, step.pos, context);
					break;
				}
				case "set_time_of_day": {
					this.handlers.setTimeOfDay?.(step.mode);
					break;
				}
				case "give_cash": {
					this.handlers.giveCash?.(Number(step.amount ?? 0), step.reason);
					break;
				}
				case "give_item": {
					this.handlers.giveItem?.(
						step.kind,
						step.itemId,
						Math.max(1, Math.round(step.quantity ?? 1)),
					);
					break;
				}
				case "open_ui": {
					this.handlers.openUi?.(step.screen);
					break;
				}
				case "start_grandma_inspection": {
					this.handlers.startGrandmaInspection?.();
					break;
				}
				case "teleport_player": {
					this.handlers.teleportPlayer?.([
						Number(step.pos?.[0] ?? 0),
						Number(step.pos?.[1] ?? 0),
						Number(step.pos?.[2] ?? 0),
					]);
					break;
				}
				case "repeat": {
					const reps = Math.max(0, Math.min(32, Math.round(step.count ?? 0)));
					for (let i = 0; i < reps; i++) {
						this.writeScopedOrGlobalSignal(
							"loop_index",
							i,
							"auto",
							defaultContextMode,
							scopeId,
							context,
						);
						if (step.steps && step.steps.length > 0) {
							executed += this.executeSteps(step.steps, depth + 1, context, defaultContextMode);
						}
						if (step.routineId) {
							executed += this.executeRoutine(step.routineId, undefined, depth + 1, context)
								.stepsExecuted;
						}
					}
					break;
				}
				case "wait": {
					const ms = Math.max(10, Math.min(30_000, Math.round((step.durationSec ?? 0.5) * 1000)));
					const timer = setTimeout(() => {
						this.pendingWaitTimers.delete(timer);
						if (step.thenSteps && step.thenSteps.length > 0) {
							this.executeSteps(step.thenSteps, depth + 1, context, defaultContextMode);
						}
						if (step.thenRoutine) {
							this.executeRoutine(step.thenRoutine, undefined, depth + 1, context);
						}
					}, ms);
					this.pendingWaitTimers.add(timer);
					break;
				}
				case "call_subroutine": {
					const res = this.executeRoutine(step.routineId, undefined, depth + 1, context);
					executed += res.stepsExecuted;
					break;
				}
				case "if": {
					const currentVal = this.readScopedOrGlobalSignal(
						step.signal,
						step.scope,
						defaultContextMode,
						scopeId,
					);
					const branchTrue = evaluateComparison(currentVal, step.operator, step.operand);
					if (branchTrue) {
						if (step.thenSteps && step.thenSteps.length > 0) {
							executed += this.executeSteps(step.thenSteps, depth + 1, context, defaultContextMode);
						}
						if (step.thenRoutine) {
							executed += this.executeRoutine(step.thenRoutine, undefined, depth + 1, context)
								.stepsExecuted;
						}
					} else {
						if (step.elseSteps && step.elseSteps.length > 0) {
							executed += this.executeSteps(step.elseSteps, depth + 1, context, defaultContextMode);
						}
						if (step.elseRoutine) {
							executed += this.executeRoutine(step.elseRoutine, undefined, depth + 1, context)
								.stepsExecuted;
						}
					}
					break;
				}
				case "context_message": {
					const localMap = scopeId ? this.scopedSignals.get(scopeId) : undefined;
					this.handlers.onContextMessage?.({
						id: `ctx_msg_${++routineSeq}`,
						title: formatMessageTemplate(step.title ?? "Information", localMap, this.signals, context),
						message: formatMessageTemplate(step.message, localMap, this.signals, context),
						buttonLabel: step.buttonLabel ?? "Continue",
					});
					break;
				}
				case "hint": {
					const localMap = scopeId ? this.scopedSignals.get(scopeId) : undefined;
					const timeoutSec =
						typeof step.timeoutSec === "number" && step.timeoutSec > 0 ? step.timeoutSec : 4.0;
					const now = Date.now();
					this.handlers.onHint?.({
						id: `hint_${++routineSeq}`,
						message: formatMessageTemplate(step.message, localMap, this.signals, context),
						timeoutSec,
						expiresAtMs: now + timeoutSec * 1000,
					});
					break;
				}
			}
		}
		return executed;
	}
}
