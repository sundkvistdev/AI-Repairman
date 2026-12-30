import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { ContentRuntimeStore } from "../../ghr/content/ContentRuntimeStore";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { DeveloperContentStore } from "./DeveloperContentStore";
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
	const resolvedTemplate = ContentRuntimeStore.resolveLanguageTemplate(raw);
	return resolvedTemplate.replace(
		/\{\{([@a-zA-Z0-9_.-]+)(?::([a-zA-Z0-9_]+))?\}\}/g,
		(_match, key: string, fmt?: string) => {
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
			if (fmt === "currency") return `$${Number(v).toFixed(0)}`;
			if (fmt === "fixed1") return Number(v).toFixed(1);
			if (fmt === "fixed2") return Number(v).toFixed(2);
			if (fmt === "boolOnOff") return v ? "ON" : "OFF";
			if (typeof v === "boolean") return v ? "ON" : "OFF";
			return String(v);
		},
	);
}

export class RoutineSystem {
	private readonly signals = new Map<string, RoutineSystemTypes.RoutineSignalValue>();
	private readonly scopedSignals = new Map<string, Map<string, RoutineSystemTypes.RoutineSignalValue>>();
	private readonly loadedRoutines = new Map<string, RoutineSystemTypes.SubroutineDefinition>();
	private readonly routineAliases = new Map<string, RoutineSystemTypes.SubroutineDefinition>();
	private readonly pendingWaitTimers = new Set<ReturnType<typeof setTimeout>>();
	private readonly namedTimers = new Map<
		string,
		{ timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>; repeat: boolean }
	>();
	private readonly signalSubscribers = new Map<
		string,
		Set<(value: RoutineSystemTypes.RoutineSignalValue | undefined) => void>
	>();
	private readonly allSignalSubscribers = new Set<
		(signal: string, value: RoutineSystemTypes.RoutineSignalValue | undefined) => void
	>();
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

	public setNamedTimer(
		timerId: string,
		intervalSec: number,
		routineId: string,
		repeat = false,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): void {
		this.cancelNamedTimer(timerId);
		if (!timerId || !routineId) return;
		const ms = Math.max(25, Math.min(60_000, Math.round(intervalSec * 1000)));
		if (repeat) {
			const timer = setInterval(() => {
				this.executeRoutine(routineId, undefined, 0, context);
			}, ms);
			this.namedTimers.set(timerId, { timer, repeat: true });
		} else {
			const timer = setTimeout(() => {
				this.namedTimers.delete(timerId);
				this.executeRoutine(routineId, undefined, 0, context);
			}, ms);
			this.namedTimers.set(timerId, { timer, repeat: false });
		}
	}

	public cancelNamedTimer(timerId: string): void {
		const entry = this.namedTimers.get(timerId);
		if (!entry) return;
		if (entry.repeat) {
			clearInterval(entry.timer);
		} else {
			clearTimeout(entry.timer);
		}
		this.namedTimers.delete(timerId);
	}

	public disposePendingWaits(): void {
		for (const t of this.pendingWaitTimers) {
			clearTimeout(t);
		}
		this.pendingWaitTimers.clear();
		for (const timerId of Array.from(this.namedTimers.keys())) {
			this.cancelNamedTimer(timerId);
		}
	}

	public reloadRoutines(): void {
		this.loadedRoutines.clear();
		this.routineAliases.clear();
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		for (const def of Object.values(snapshot.routines)) {
			if (def && def.id) {
				this.registerInlineRoutine(def);
			}
		}

		const customBundle = DeveloperContentStore.loadBundle();
		for (const custom of Object.values(customBundle.routines ?? {})) {
			if (custom && custom.id) {
				this.registerInlineRoutine(custom);
			}
		}
	}

	public listRoutines(): RoutineSystemTypes.SubroutineDefinition[] {
		return Array.from(this.loadedRoutines.values()).map((r) => structuredClone(r));
	}

	public getRoutine(id: string): RoutineSystemTypes.SubroutineDefinition | null {
		const pkgId = "samsoft.ghr.content";
		const found =
			this.loadedRoutines.get(id) ??
			this.routineAliases.get(id) ??
			this.loadedRoutines.get(PackageIdResolver.getLocalId(pkgId, id)) ??
			this.routineAliases.get(PackageIdResolver.qualifyId(pkgId, id));
		return found ? structuredClone(found) : null;
	}

	public registerInlineRoutine(def: RoutineSystemTypes.SubroutineDefinition): void {
		const copy = structuredClone(def);
		const pkgId = copy.packageId ?? "samsoft.ghr.content";
		const localId = PackageIdResolver.getLocalId(pkgId, copy.id);
		const qualifiedId = PackageIdResolver.qualifyId(pkgId, localId);
		this.loadedRoutines.set(localId, copy);
		this.routineAliases.set(copy.id, copy);
		this.routineAliases.set(localId, copy);
		this.routineAliases.set(qualifiedId, copy);
	}

	public subscribeSignal(
		signal: string,
		cb: (value: RoutineSystemTypes.RoutineSignalValue | undefined) => void,
	): () => void {
		let set = this.signalSubscribers.get(signal);
		if (!set) {
			set = new Set();
			this.signalSubscribers.set(signal, set);
		}
		set.add(cb);
		return () => {
			set?.delete(cb);
			if (set && set.size === 0) {
				this.signalSubscribers.delete(signal);
			}
		};
	}

	public subscribeAllSignals(
		cb: (signal: string, value: RoutineSystemTypes.RoutineSignalValue | undefined) => void,
	): () => void {
		this.allSignalSubscribers.add(cb);
		return () => {
			this.allSignalSubscribers.delete(cb);
		};
	}

	public setSignal(signal: string, value: RoutineSystemTypes.RoutineSignalValue): void {
		if (this.signals.has(signal) && this.signals.get(signal) === value) {
			return;
		}
		this.signals.set(signal, value);
		this.handlers.onSignalChange?.(signal, value, undefined, undefined);
		const subs = this.signalSubscribers.get(signal);
		if (subs) {
			for (const cb of subs) cb(value);
		}
		for (const cb of this.allSignalSubscribers) cb(signal, value);
	}

	public batchSetSignals(updates: Record<string, RoutineSystemTypes.RoutineSignalValue>): void {
		for (const [k, v] of Object.entries(updates)) {
			this.setSignal(k, v);
		}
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
		const map = this.getOrCreateScopeMap(scopeId);
		if (map.has(signal) && map.get(signal) === value) {
			return;
		}
		map.set(signal, value);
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

	public emitEvent(
		eventName: string,
		payload?: RoutineSystemTypes.RoutineSignalValue,
		depth = 0,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): void {
		if (!eventName) return;
		this.setSignal("lastEvent", eventName);
		if (payload !== undefined) {
			this.setSignal("lastEventPayload", payload);
		}
		this.handlers.emitEvent?.(eventName, payload, context);
		if (depth < 12) {
			const listenerId =
				this.loadedRoutines.has(`on_event:${eventName}`)
					? `on_event:${eventName}`
					: this.loadedRoutines.has(`on_event_${eventName}`)
						? `on_event_${eventName}`
						: null;
			if (listenerId) {
				this.executeRoutine(
					listenerId,
					payload !== undefined ? { eventPayload: payload } : undefined,
					depth + 1,
					context,
				);
			}
		}
	}

	private resolveSignalAddress(
		rawSignal: string,
		stepScope: RoutineSystemTypes.RoutineSignalScope | undefined,
		defaultContextMode: RoutineSystemTypes.RoutineContextMode,
		scopeId: string | undefined,
		context?: RoutineSystemTypes.RoutineExecutionContext,
	): { key: string; targetScopeId: string | undefined } {
		if (rawSignal.startsWith("@self.")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId };
		}
		if (rawSignal.startsWith("@part.")) {
			const partScope = context?.partInstanceId ? `part:${context.partInstanceId}` : scopeId;
			return { key: rawSignal.slice(6), targetScopeId: partScope };
		}
		if (rawSignal.startsWith("@fixture.")) {
			const fixScope = context?.fixtureId ? `fixture:${context.fixtureId}` : scopeId;
			return { key: rawSignal.slice(9), targetScopeId: fixScope };
		}
		if (rawSignal.startsWith("local:")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId };
		}
		if (rawSignal.startsWith("local.")) {
			return { key: rawSignal.slice(6), targetScopeId: scopeId };
		}
		if (rawSignal.startsWith("self.")) {
			return { key: rawSignal.slice(5), targetScopeId: scopeId };
		}
		if (rawSignal.startsWith("global:")) {
			return { key: rawSignal.slice(7), targetScopeId: undefined };
		}
		if (rawSignal.startsWith("global.")) {
			return { key: rawSignal.slice(7), targetScopeId: undefined };
		}
		if (stepScope === "local") {
			return { key: rawSignal, targetScopeId: scopeId };
		}
		if (stepScope === "global") {
			return { key: rawSignal, targetScopeId: undefined };
		}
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

	private lookupDefinitionAndEntry(routineId: string): {
		def?: RoutineSystemTypes.SubroutineDefinition;
		entrySubroutineName?: string;
	} {
		const pkgId = "samsoft.ghr.content";
		const direct =
			this.loadedRoutines.get(routineId) ??
			this.routineAliases.get(routineId) ??
			this.loadedRoutines.get(PackageIdResolver.getLocalId(pkgId, routineId));
		if (direct) {
			return { def: direct };
		}
		if (routineId.includes(".")) {
			const lastDot = routineId.lastIndexOf(".");
			const ownerId = routineId.slice(0, lastDot);
			const subName = routineId.slice(lastDot + 1);
			const candidate =
				this.loadedRoutines.get(ownerId) ??
				this.routineAliases.get(ownerId) ??
				this.loadedRoutines.get(PackageIdResolver.getLocalId(pkgId, ownerId));
			if (candidate && subName) {
				return { def: candidate, entrySubroutineName: subName };
			}
		}
		return {};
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
		const { def, entrySubroutineName } = this.lookupDefinitionAndEntry(routineId);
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
			def.storageMode === "bytecode" ||
			def.storageMode === "source" ||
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
				stepScope: scopeId ? "local" : "auto",
				resolvedScopeId: scopeId,
			};
		}
		if (rawKey.startsWith("@part.")) {
			const partScope = context?.partInstanceId ? `part:${context.partInstanceId}` : scopeId;
			return {
				signalKey: rawKey.slice(6),
				stepScope: partScope ? "local" : "auto",
				resolvedScopeId: partScope,
			};
		}
		if (rawKey.startsWith("@fixture.")) {
			const fixScope = context?.fixtureId ? `fixture:${context.fixtureId}` : scopeId;
			return {
				signalKey: rawKey.slice(9),
				stepScope: fixScope ? "local" : "auto",
				resolvedScopeId: fixScope,
			};
		}
		if (rawKey.startsWith("local.") || rawKey.startsWith("local:")) {
			return {
				signalKey: rawKey.slice(6),
				stepScope: scopeId ? "local" : "auto",
				resolvedScopeId: scopeId,
			};
		}
		if (rawKey.startsWith("self.")) {
			return {
				signalKey: rawKey.slice(5),
				stepScope: scopeId ? "local" : "auto",
				resolvedScopeId: scopeId,
			};
		}
		if (rawKey.startsWith("global.") || rawKey.startsWith("global:")) {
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
			return { ok: false, stepsExecuted: 0, error: `Routine "${def.id}" has no valid source or bytecode.` };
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
					if (
						key.startsWith("@self.") ||
						key.startsWith("local.") ||
						key.startsWith("local:") ||
						key.startsWith("self.")
					) {
						const normalizedKey = key.startsWith("local.")
							? `@self.${key.slice(6)}`
							: key.startsWith("local:")
								? `@self.${key.slice(6)}`
								: key.startsWith("self.")
									? `@self.${key.slice(5)}`
									: key;
						const parsed = RoutineSystem.splitSubpartSignalPath(normalizedKey);
						const targetId = context?.partInstanceId ?? context?.fixtureId ?? "@self";
						const stepCtx = parsed.subpartPath
							? { ...(context ?? {}), subpartPath: parsed.subpartPath, subpartId: parsed.subpartPath }
							: context;
						this.handlers.setSubpartSignal?.(targetId, parsed.cleanKey, val, stepCtx);
						const compParsed = RoutineSystem.parseComponentSignalPath(normalizedKey);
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
				deleteVar: (key) => {
					const addr = this.resolveVmVariableAddress(key, contextMode, scopeId, context);
					if (addr.resolvedScopeId && (addr.stepScope === "local" || (addr.stepScope === "auto" && contextMode === "part_local"))) {
						this.scopedSignals.get(addr.resolvedScopeId)?.delete(addr.signalKey);
					} else {
						this.signals.delete(addr.signalKey);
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
				callExternal: (fnName, args): RoutineBytecodeTypes.ExternalCallResult => {
					switch (fnName) {
						case "callRoutine": {
							const r = this.executeRoutine(String(args[0] ?? ""), undefined, depth + 1, context);
							return { handled: true, returnValue: r.returnValue };
						}
						case "logDebug": {
							const msg = formatMessageTemplate(String(args[0] ?? ""), localMap, this.signals, context);
							this.handlers.onDebugLog?.(String(args[1] ?? "debug"), msg);
							return { handled: true };
						}
						case "rotateObject": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							const stepCtx =
								resolved.subpartId && context
									? { ...context, subpartId: resolved.subpartId, subpartPath: resolved.subpartId }
									: context;
							this.handlers.rotateObject?.(
								resolved.targetId,
								[Number(args[1] ?? 0), Number(args[2] ?? 0), Number(args[3] ?? 0)],
								args[4] === "add" ? "add" : "set",
								stepCtx,
							);
							return { handled: true };
						}
						case "moveObject": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							const stepCtx =
								resolved.subpartId && context ? { ...context, subpartId: resolved.subpartId } : context;
							this.handlers.moveObject?.(
								resolved.targetId,
								[Number(args[1] ?? 0), Number(args[2] ?? 0), Number(args[3] ?? 0)],
								args[4] === "add" ? "add" : "set",
								stepCtx,
							);
							return { handled: true };
						}
						case "scaleObject": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							const stepCtx =
								resolved.subpartId && context ? { ...context, subpartId: resolved.subpartId } : context;
							this.handlers.scaleObject?.(
								resolved.targetId,
								[Number(args[1] ?? 1), Number(args[2] ?? 1), Number(args[3] ?? 1)],
								args[4] === "add" ? "add" : "set",
								stepCtx,
							);
							return { handled: true };
						}
						case "setObjectVisible": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							const stepCtx =
								resolved.subpartId && context ? { ...context, subpartId: resolved.subpartId } : context;
							this.handlers.setObjectVisible?.(resolved.targetId, Boolean(args[1] ?? true), stepCtx);
							return { handled: true };
						}
						case "setLightState": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							const col = String(args[2] ?? "");
							const inten = args[3] !== undefined ? Number(args[3]) : -1;
							this.handlers.setLightState?.(
								resolved.targetId,
								Boolean(args[1] ?? true),
								col || undefined,
								inten >= 0 ? inten : undefined,
								context,
							);
							return { handled: true };
						}
						case "setMaterialProp": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@self"), context);
							this.handlers.setMaterialProp?.(
								resolved.targetId,
								String(args[1] ?? "color"),
								args[2] ?? "#ffffff",
								context,
							);
							return { handled: true };
						}
						case "playSound":
							this.handlers.playSound?.(String(args[0] ?? "switch_on"));
							return { handled: true };
						case "stopSound":
							this.handlers.stopSound?.(String(args[0] ?? ""));
							return { handled: true };
						case "setBreaker":
							this.handlers.setBreaker?.(Boolean(args[0] ?? true));
							return { handled: true };
						case "toggleFixtureSwitch": {
							const resolved = RoutineSystem.resolveTargetToken(String(args[0] ?? "@fixture"), context);
							const rocker = (String(args[1] ?? "left") || "left") as "left" | "right" | "both";
							const state = args[2] === undefined ? undefined : Boolean(args[2]);
							this.handlers.toggleFixtureSwitch?.(resolved.targetId, rocker, state, context);
							return { handled: true };
						}
						case "hint": {
							const timeoutSec = Number(args[1] ?? 4) || 4;
							this.handlers.onHint?.({
								id: `hint_${++routineSeq}`,
								message: formatMessageTemplate(String(args[0] ?? ""), localMap, this.signals, context),
								timeoutSec,
								expiresAtMs: Date.now() + timeoutSec * 1000,
							});
							return { handled: true };
						}
						case "contextMessage": {
							this.handlers.onContextMessage?.({
								id: `ctx_msg_${++routineSeq}`,
								title: formatMessageTemplate(String(args[0] ?? "Notice"), localMap, this.signals, context),
								message: formatMessageTemplate(String(args[1] ?? ""), localMap, this.signals, context),
								buttonLabel: formatMessageTemplate(String(args[2] ?? "Continue"), localMap, this.signals, context),
							});
							return { handled: true };
						}
						case "readSolver": {
							const query = String(args[0] ?? "totalWatts");
							const targetId = String(args[1] ?? "") || undefined;
							if ((query === "signalExists" || query === "signal_exists") && targetId) {
								return {
									handled: true,
									returnValue:
										this.readScopedOrGlobalSignal(targetId, "auto", contextMode, scopeId, context) !==
										undefined,
								};
							}
							const resolved = targetId ? RoutineSystem.resolveTargetToken(targetId, context) : undefined;
							return {
								handled: true,
								returnValue: this.handlers.querySolver
									? this.handlers.querySolver(
											query as RoutineSystemTypes.SolverQueryKind,
											resolved?.targetId,
											context,
										)
									: 0,
							};
						}
						case "setComponentProp": {
							const rawTarget = String(args[0] ?? "@self");
							const component = String(args[1] ?? "Transform");
							const property = String(args[2] ?? "visible");
							const value = args[3] ?? true;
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
							return { handled: true };
						}
						case "emitEvent": {
							const rawPayload = args[1];
							const payload =
								typeof rawPayload === "string"
									? formatMessageTemplate(rawPayload, localMap, this.signals, context)
									: rawPayload;
							this.emitEvent(String(args[0] ?? ""), payload, depth + 1, context);
							return { handled: true };
						}
						case "setTimer":
							this.setNamedTimer(
								String(args[0] ?? "timer_1"),
								Number(args[1] ?? 1000) / 1000,
								String(args[2] ?? ""),
								Boolean(args[3] ?? false),
								context,
							);
							return { handled: true };
						case "cancelTimer":
							this.cancelNamedTimer(String(args[0] ?? "timer_1"));
							return { handled: true };
						case "cameraFx":
							this.handlers.cameraFx?.(
								(String(args[0] ?? "shake") as "shake" | "flash" | "fov_pulse") || "shake",
								Number(args[1] ?? 0.5),
								Number(args[2] ?? 0.4),
							);
							return { handled: true };
						case "completeTask":
							this.handlers.completeTask?.(String(args[0] ?? ""));
							return { handled: true };
						case "giveCash":
							this.handlers.giveCash?.(Number(args[0] ?? 0), args[1] ? String(args[1]) : undefined);
							return { handled: true };
						case "giveItem":
							this.handlers.giveItem?.(
								(String(args[0] ?? "bulb") as "bulb" | "switch" | "lamp_base" | "outlet" | "appliance"),
								String(args[1] ?? ""),
								Math.max(1, Math.round(Number(args[2] ?? 1))),
							);
							return { handled: true };
						case "teleportPlayer":
							this.handlers.teleportPlayer?.([
								Number(args[0] ?? 0),
								Number(args[1] ?? 0),
								Number(args[2] ?? 0),
							]);
							return { handled: true };
						case "spawnFx": {
							const targetRaw = args[1] ? String(args[1]) : undefined;
							const resolved = targetRaw ? RoutineSystem.resolveTargetToken(targetRaw, context) : undefined;
							this.handlers.spawnFx?.(
								(String(args[0] ?? "sparks") as "sparks" | "smoke" | "flash"),
								resolved?.targetId,
								undefined,
								context,
							);
							return { handled: true };
						}
						case "openUi":
							this.handlers.openUi?.(String(args[0] ?? "none"));
							return { handled: true };
						case "setUiProp":
							this.handlers.setUiProp?.(
								String(args[0] ?? ""),
								String(args[1] ?? ""),
								String(args[2] ?? "text"),
								args[3] ?? "",
							);
							return { handled: true };
						case "closeUi":
							this.handlers.closeUi?.(String(args[0] ?? ""));
							return { handled: true };
						case "setTimeOfDay": {
							const modeRaw = String(args[0] ?? "toggle");
							this.handlers.setTimeOfDay?.(modeRaw === "day" || modeRaw === "night" ? modeRaw : "toggle");
							return { handled: true };
						}
						case "startGrandmaInspection":
							this.handlers.startGrandmaInspection?.();
							return { handled: true };
						default:
							return { handled: false };
					}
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
					else if (step.op === "floor") next = Math.floor(cur);
					else if (step.op === "ceil") next = Math.ceil(cur);
					else if (step.op === "abs") next = Math.abs(cur);
					else if (step.op === "min") next = Math.min(cur, arg);
					else if (step.op === "max") next = Math.max(cur, arg);
					else if (step.op === "pow") next = Math.pow(cur, arg);
					else if (step.op === "sqrt") next = Math.sqrt(Math.max(0, cur));
					else if (step.op === "sin") next = Math.sin(cur);
					else if (step.op === "cos") next = Math.cos(cur);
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
				case "lerp_value": {
					const a = Number(step.from ?? 0);
					const b = Number(step.to ?? 1);
					const t = Number(step.t ?? 0.5);
					const next = Number((a + (b - a) * t).toFixed(4));
					this.writeScopedOrGlobalSignal(
						step.signal,
						next,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					break;
				}
				case "string_op": {
					const raw = String(
						this.readScopedOrGlobalSignal(step.signal, step.scope, defaultContextMode, scopeId, context) ??
							"",
					);
					let result: RoutineSystemTypes.RoutineSignalValue = raw;
					if (step.op === "upper") result = raw.toUpperCase();
					else if (step.op === "lower") result = raw.toLowerCase();
					else if (step.op === "trim") result = raw.trim();
					else if (step.op === "len") result = raw.length;
					else if (step.op === "concat") result = `${raw}${step.argA ?? ""}`;
					else if (step.op === "replace") {
						const search = step.argA ?? "";
						result = search ? raw.split(search).join(step.argB ?? "") : raw;
					}
					this.writeScopedOrGlobalSignal(
						step.storeSignal || step.signal,
						result,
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
					const val = step.integer ? Math.floor(raw) : Number(raw.toFixed(3));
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
					if ((step.query === "signalExists" || (step.query as string) === "signal_exists") && step.targetId) {
						const exists =
							this.readScopedOrGlobalSignal(
								step.targetId,
								step.scope,
								defaultContextMode,
								scopeId,
								context,
							) !== undefined;
						this.writeScopedOrGlobalSignal(
							step.storeSignal,
							exists,
							step.scope,
							defaultContextMode,
							scopeId,
							context,
						);
						break;
					}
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
				case "scale_object": {
					const scale: [number, number, number] = [
						Number(step.scale?.[0] ?? 1),
						Number(step.scale?.[1] ?? 1),
						Number(step.scale?.[2] ?? 1),
					];
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					const stepCtx =
						resolved.subpartId && context
							? { ...context, subpartId: resolved.subpartId }
							: context;
					this.handlers.scaleObject?.(resolved.targetId, scale, step.mode ?? "set", stepCtx);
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
				case "set_light_state": {
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					this.handlers.setLightState?.(
						resolved.targetId,
						Boolean(step.enabled),
						step.colorHex,
						step.intensity,
						context,
					);
					break;
				}
				case "set_material_prop": {
					const resolved = RoutineSystem.resolveTargetToken(step.targetId, context);
					this.handlers.setMaterialProp?.(resolved.targetId, step.property, step.value, context);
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
				case "stop_sound": {
					this.handlers.stopSound?.(step.soundId);
					break;
				}
				case "spawn_fx": {
					const resolved = step.targetId
						? RoutineSystem.resolveTargetToken(step.targetId, context)
						: undefined;
					this.handlers.spawnFx?.(step.fxKind, resolved?.targetId, step.pos, context);
					break;
				}
				case "camera_fx": {
					this.handlers.cameraFx?.(
						step.fxKind,
						Number(step.intensity ?? 0.5),
						Number(step.durationSec ?? 0.4),
					);
					break;
				}
				case "set_time_of_day": {
					this.handlers.setTimeOfDay?.(step.mode);
					break;
				}
				case "emit_event": {
					const localMap = scopeId ? this.scopedSignals.get(scopeId) : undefined;
					const payloadVal =
						typeof step.payload === "string"
							? formatMessageTemplate(step.payload, localMap, this.signals, context)
							: step.payload;
					this.emitEvent(step.eventName, payloadVal, depth + 1, context);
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
				case "complete_task": {
					this.handlers.completeTask?.(step.taskId);
					break;
				}
				case "open_ui": {
					this.handlers.openUi?.(step.screen);
					break;
				}
				case "set_ui_prop": {
					this.handlers.setUiProp?.(step.uiId, step.elementId, step.property, step.value);
					break;
				}
				case "close_ui": {
					this.handlers.closeUi?.(step.uiId);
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
							"loopIndex",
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
				case "while_loop": {
					const maxIter = Math.max(1, Math.min(256, Math.round(step.maxIterations ?? 64)));
					let iter = 0;
					while (iter < maxIter) {
						const currentVal = this.readScopedOrGlobalSignal(
							step.signal,
							step.scope,
							defaultContextMode,
							scopeId,
							context,
						);
						if (!evaluateComparison(currentVal, step.operator, step.operand)) {
							break;
						}
						iter++;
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
				case "switch_case": {
					const currentVal = this.readScopedOrGlobalSignal(
						step.signal,
						step.scope,
						defaultContextMode,
						scopeId,
						context,
					);
					const matched = step.cases.find((c) => c.value === currentVal);
					if (matched) {
						if (matched.steps && matched.steps.length > 0) {
							executed += this.executeSteps(matched.steps, depth + 1, context, defaultContextMode);
						}
						if (matched.routineId) {
							executed += this.executeRoutine(matched.routineId, undefined, depth + 1, context)
								.stepsExecuted;
						}
					} else {
						if (step.defaultSteps && step.defaultSteps.length > 0) {
							executed += this.executeSteps(
								step.defaultSteps,
								depth + 1,
								context,
								defaultContextMode,
							);
						}
						if (step.defaultRoutine) {
							executed += this.executeRoutine(step.defaultRoutine, undefined, depth + 1, context)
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
				case "set_timer": {
					this.setNamedTimer(
						step.timerId,
						step.intervalSec,
						step.routineId,
						Boolean(step.repeat),
						context,
					);
					break;
				}
				case "cancel_timer": {
					this.cancelNamedTimer(step.timerId);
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
						context,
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
						buttonLabel: formatMessageTemplate(step.buttonLabel ?? "Continue", localMap, this.signals, context),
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
				case "log_debug": {
					const localMap = scopeId ? this.scopedSignals.get(scopeId) : undefined;
					const msg = formatMessageTemplate(step.message, localMap, this.signals, context);
					this.handlers.onDebugLog?.(step.channel ?? "debug", msg);
					break;
				}
			}
		}
		return executed;
	}
}
