import { RoutineBytecodeTypes } from "./RoutineBytecodeTypes";
import type { RoutineSystemTypes } from "./RoutineSystemTypes";

const MAGIC_BYTES = [0x47, 0x48, 0x52, 0x42]; // "GHRB"
const FORMAT_VERSION = 3;
const UTF8_ENC = new TextEncoder();
const UTF8_DEC = new TextDecoder();

type Opcode = RoutineBytecodeTypes.Opcode;
const Op = RoutineBytecodeTypes.Opcode;

interface ParsedStatement {
	line: number;
	kind: "entry" | "subroutine" | "end" | "label" | "instruction";
	name: string;
	args: string[];
}

function stripCommentsAndTokenizeLine(rawLine: string): string[] {
	const tokens: string[] = [];
	let i = 0;
	const n = rawLine.length;

	while (i < n) {
		const ch = rawLine[i];
		if (ch === " " || ch === "\t" || ch === "\r") {
			i++;
			continue;
		}
		if (ch === "/" && rawLine[i + 1] === "/") {
			break;
		}
		if (ch === '"' || ch === "'") {
			const quote = ch;
			let val = quote;
			i++;
			while (i < n) {
				const c = rawLine[i];
				if (c === "\\" && i + 1 < n) {
					const next = rawLine[i + 1];
					if (next === "n") val += "\n";
					else if (next === "t") val += "\t";
					else val += next;
					i += 2;
					continue;
				}
				if (c === quote) {
					val += quote;
					i++;
					break;
				}
				val += c;
				i++;
			}
			tokens.push(val);
			continue;
		}
		if (ch === ",") {
			i++;
			continue;
		}
		const start = i;
		while (i < n) {
			const c = rawLine[i];
			if (c === " " || c === "\t" || c === "\r" || c === ",") break;
			if (c === "/" && rawLine[i + 1] === "/") break;
			i++;
		}
		tokens.push(rawLine.slice(start, i));
	}
	return tokens;
}

function parseLiteralToken(token: string): { isLiteral: boolean; value: RoutineBytecodeTypes.ConstValue } {
	if (
		(token.startsWith('"') && token.endsWith('"') && token.length >= 2) ||
		(token.startsWith("'") && token.endsWith("'") && token.length >= 2)
	) {
		return { isLiteral: true, value: token.slice(1, -1) };
	}
	if (token === "true") return { isLiteral: true, value: true };
	if (token === "false") return { isLiteral: true, value: false };
	if (/^-?\d+(\.\d+)?$/.test(token)) {
		return { isLiteral: true, value: Number(token) };
	}
	return { isLiteral: false, value: token };
}

function parseNumberArg(token: string | undefined, fallback = 0): number {
	if (!token) return fallback;
	const parsed = parseLiteralToken(token);
	if (typeof parsed.value === "number" && Number.isFinite(parsed.value)) return parsed.value;
	const num = Number(token);
	return Number.isFinite(num) ? num : fallback;
}

function parseBoolArg(token: string | undefined, fallback = false): boolean {
	if (!token) return fallback;
	if (token === "true" || token === "1" || token === "on") return true;
	if (token === "false" || token === "0" || token === "off") return false;
	return fallback;
}

function normalizeLabelName(raw: string): string {
	return raw.trim().replace(/^@+/, "").replace(/:+$/, "");
}

function getInstructionByteLength(op: Opcode): number {
	switch (op) {
		case Op.LOAD_CONST:
		case Op.LOAD_VAR:
		case Op.SAVE_VAR:
		case Op.HAS_VAR:
		case Op.DEL_VAR:
		case Op.STR_OP:
		case Op.JMP:
		case Op.JMP_IF_FALSE:
		case Op.JMP_IF_TRUE:
		case Op.CALL_SUB:
			return 3; // u8 + u16
		case Op.LOAD_LOCAL:
		case Op.SAVE_LOCAL:
			return 2; // u8 + u8
		case Op.CALL_EXT:
			return 4; // u8 + u16 + u8
		default:
			return 1; // stack / ALU / control ops
	}
}

function invokeTypedFallback(
	fnName: string,
	args: RoutineBytecodeTypes.ConstValue[],
	host: RoutineBytecodeTypes.VmHostApi,
): RoutineBytecodeTypes.ExternalCallResult {
	switch (fnName) {
		case "callRoutine": {
			const res = host.callExternalRoutine?.(String(args[0] ?? ""));
			return { handled: true, returnValue: res?.returnValue };
		}
		case "logDebug":
			host.logDebug?.(String(args[1] ?? "debug"), String(args[0] ?? ""));
			return { handled: true };
		case "rotateObject":
			host.rotateObject?.(
				String(args[0] ?? "@self"),
				[Number(args[1] ?? 0), Number(args[2] ?? 0), Number(args[3] ?? 0)],
				args[4] === "add" ? "add" : "set",
			);
			return { handled: true };
		case "moveObject":
			host.moveObject?.(
				String(args[0] ?? "@self"),
				[Number(args[1] ?? 0), Number(args[2] ?? 0), Number(args[3] ?? 0)],
				args[4] === "add" ? "add" : "set",
			);
			return { handled: true };
		case "scaleObject":
			host.scaleObject?.(
				String(args[0] ?? "@self"),
				[Number(args[1] ?? 1), Number(args[2] ?? 1), Number(args[3] ?? 1)],
				args[4] === "add" ? "add" : "set",
			);
			return { handled: true };
		case "setObjectVisible":
			host.setObjectVisible?.(String(args[0] ?? "@self"), Boolean(args[1] ?? true));
			return { handled: true };
		case "setLightState": {
			const col = String(args[2] ?? "");
			const inten = args[3] !== undefined ? Number(args[3]) : -1;
			host.setLightState?.(
				String(args[0] ?? "@self"),
				Boolean(args[1] ?? true),
				col || undefined,
				inten >= 0 ? inten : undefined,
			);
			return { handled: true };
		}
		case "setMaterialProp":
			host.setMaterialProp?.(
				String(args[0] ?? "@self"),
				String(args[1] ?? "color"),
				args[2] ?? "#ffffff",
			);
			return { handled: true };
		case "playSound":
			host.playSound?.(String(args[0] ?? "switch_on"));
			return { handled: true };
		case "stopSound":
			host.stopSound?.(String(args[0] ?? ""));
			return { handled: true };
		case "setBreaker":
			host.setBreaker?.(Boolean(args[0] ?? true));
			return { handled: true };
		case "toggleFixtureSwitch": {
			const rocker = String(args[1] ?? "left") as "left" | "right" | "both";
			const state = args[2] === undefined ? undefined : Boolean(args[2]);
			host.toggleFixtureSwitch?.(String(args[0] ?? "@fixture"), rocker || "left", state);
			return { handled: true };
		}
		case "hint":
			host.hint?.(String(args[0] ?? ""), Number(args[1] ?? 4) || 4);
			return { handled: true };
		case "contextMessage":
			host.contextMessage?.(
				String(args[0] ?? "Notice"),
				String(args[1] ?? ""),
				String(args[2] ?? "Continue"),
			);
			return { handled: true };
		case "readSolver": {
			const val = host.readSolver
				? host.readSolver(String(args[0] ?? "totalWatts"), String(args[1] ?? "") || undefined)
				: 0;
			return { handled: true, returnValue: val };
		}
		case "setComponentProp":
			host.setComponentProp?.(
				String(args[0] ?? "@self"),
				String(args[1] ?? "Transform"),
				String(args[2] ?? "visible"),
				args[3] ?? true,
			);
			return { handled: true };
		case "emitEvent":
			host.emitEvent?.(String(args[0] ?? ""), args[1] === "" ? undefined : args[1]);
			return { handled: true };
		case "setTimer":
			host.setTimer?.(
				String(args[0] ?? "timer_1"),
				Number(args[1] ?? 1000),
				String(args[2] ?? ""),
				Boolean(args[3] ?? false),
			);
			return { handled: true };
		case "cancelTimer":
			host.cancelTimer?.(String(args[0] ?? "timer_1"));
			return { handled: true };
		case "cameraFx":
			host.cameraFx?.(
				(String(args[0] ?? "shake") as "shake" | "flash" | "fov_pulse") || "shake",
				Number(args[1] ?? 0.5),
				Number(args[2] ?? 0.4),
			);
			return { handled: true };
		case "completeTask":
			host.completeTask?.(String(args[0] ?? ""));
			return { handled: true };
		case "openUi":
			host.openUi?.(String(args[0] ?? "none"));
			return { handled: true };
		case "setUiProp":
			host.setUiProp?.(
				String(args[0] ?? ""),
				String(args[1] ?? ""),
				String(args[2] ?? "text"),
				args[3] ?? "",
			);
			return { handled: true };
		case "closeUi":
			host.closeUi?.(String(args[0] ?? ""));
			return { handled: true };
		case "setTimeOfDay": {
			const raw = String(args[0] ?? "toggle");
			host.setTimeOfDay?.(raw === "day" || raw === "night" ? raw : "toggle");
			return { handled: true };
		}
		case "startGrandmaInspection":
			host.startGrandmaInspection?.();
			return { handled: true };
		default:
			return { handled: false };
	}
}

export class RoutineBytecode {
	public static readonly CORE_MNEMONICS: readonly string[] = [
		"nop",
		"load_const",
		"load_var",
		"load_value",
		"save_var",
		"save_value",
		"has_var",
		"del_var",
		"load_local",
		"save_local",
		"dup",
		"pop",
		"swap",
		"rot",
		"over",
		"stack_depth",
		"not",
		"and",
		"or",
		"xor",
		"add",
		"sub",
		"mul",
		"div",
		"mod",
		"neg",
		"pow",
		"sqrt",
		"abs",
		"round",
		"floor",
		"ceil",
		"min",
		"max",
		"sin",
		"cos",
		"atan2",
		"clamp",
		"lerp",
		"rand_range",
		"bit_and",
		"bit_or",
		"bit_xor",
		"bit_not",
		"shl",
		"shr",
		"eq",
		"neq",
		"gt",
		"lt",
		"gte",
		"lte",
		"str_op",
		"to_num",
		"to_str",
		"to_bool",
		"jmp",
		"jmp_if_false",
		"jmp_if_true",
		"call_sub",
		"call_ext",
		"call_ext_stack",
		"ret",
		"return_value",
		"halt",
		"print",
	];

	public static readonly HOST_FUNCTIONS: readonly { name: string; params: string }[] = [
		{ name: "hint", params: '"text" timeoutSec' },
		{ name: "contextMessage", params: '"title" "body" "buttonLabel"' },
		{ name: "playSound", params: '"soundId"' },
		{ name: "stopSound", params: '"soundId"' },
		{ name: "readSolver", params: '"query" "targetId"' },
		{ name: "setBreaker", params: "true" },
		{ name: "toggleFixtureSwitch", params: '"@fixture" "left" true' },
		{ name: "rotateObject", params: '"@self" rx ry rz "set"' },
		{ name: "moveObject", params: '"@self" x y z "set"' },
		{ name: "scaleObject", params: '"@self" sx sy sz "set"' },
		{ name: "setObjectVisible", params: '"@self" true' },
		{ name: "setLightState", params: '"@self" true "#ffeeaa" 2' },
		{ name: "setMaterialProp", params: '"@self" "emissiveIntensity" 1.5' },
		{ name: "setComponentProp", params: '"@self" "Light" "color" "#ffffff"' },
		{ name: "emitEvent", params: '"eventName" payload' },
		{ name: "setTimer", params: '"timerId" intervalMs "routineId" repeat' },
		{ name: "cancelTimer", params: '"timerId"' },
		{ name: "cameraFx", params: '"shake" 0.4 0.35' },
		{ name: "completeTask", params: '"taskId"' },
		{ name: "openUi", params: '"shop"' },
		{ name: "setUiProp", params: '"uiId" "elementId" "text" "value"' },
		{ name: "closeUi", params: '"uiId"' },
		{ name: "setTimeOfDay", params: '"toggle"' },
		{ name: "startGrandmaInspection", params: "" },
		{ name: "logDebug", params: '"message" "debug"' },
		{ name: "giveCash", params: '50 "Bonus"' },
		{ name: "giveItem", params: '"bulb" "led_9" 1' },
		{ name: "teleportPlayer", params: "0 0 0" },
		{ name: "spawnFx", params: '"sparks" "@self"' },
	];

	public static readonly SAMPLE_PROGRAMS: Record<string, { label: string; source: string }> = {
		part_toggle_rotate: {
			label: "Part Toggle + Rotate (@self)",
			source: [
				"// Toggle local switch state and rotate hinge on interaction",
				"#entry partToggleRotate",
				"",
				"#subroutine partToggleRotate",
				"\tload_var @self.isOpen",
				"\tnot",
				"\tsave_var @self.isOpen",
				"\tload_var @self.isOpen",
				"\tjmp_if_false @closeState",
				'\tcall_ext "rotateObject" "@self" 0 90 0 "set"',
				'\tcall_ext "playSound" "switch_on"',
				'\tcall_ext "hint" "Opened panel (90 deg)" 2.5',
				"\tret",
				"closeState:",
				'\tcall_ext "rotateObject" "@self" 0 0 0 "set"',
				'\tcall_ext "playSound" "switch_off"',
				'\tcall_ext "hint" "Closed panel (0 deg)" 2.5',
				"\tret",
				"#end",
			].join("\n"),
		},
		overcurrent_subroutine_check: {
			label: "Solver Load Check + Subroutine",
			source: [
				"// Reads live electrical load and calls internal subroutine when > 150W",
				"#entry checkHouseLoad",
				"",
				"#subroutine checkHouseLoad",
				'\tcall_ext "readSolver" "totalWatts" ""',
				"\tsave_var @self.watts",
				"\tload_var @self.watts",
				"\tload_const 150",
				"\tgt",
				"\tjmp_if_false @loadOk",
				"\tcall_sub warnHighLoad",
				"\tret",
				"loadOk:",
				'\tcall_ext "hint" "Electrical load nominal." 2',
				"\tret",
				"#end",
				"",
				"#subroutine warnHighLoad",
				'\tcall_ext "playSound" "short_zap"',
				'\tload_const "High wattage detected"',
				"\tprint",
				'\tcall_ext "contextMessage" "High Load Warning" "Circuit draw exceeds 150W!" "OK"',
				"\tret",
				"#end",
			].join("\n"),
		},
		counter_loop: {
			label: "Counter Loop & Local Registers",
			source: [
				"// Sums 1..4 using frame-local registers and loop jump",
				"#entry sumLoop",
				"",
				"#subroutine sumLoop",
				"\tload_const 0",
				"\tsave_local 0",
				"\tload_const 1",
				"\tsave_local 1",
				"loopTop:",
				"\tload_local 1",
				"\tload_const 5",
				"\tlt",
				"\tjmp_if_false @loopDone",
				"\tload_local 0",
				"\tload_local 1",
				"\tadd",
				"\tsave_local 0",
				"\tload_local 1",
				"\tload_const 1",
				"\tadd",
				"\tsave_local 1",
				"\tjmp @loopTop",
				"loopDone:",
				"\tload_local 0",
				"\tdup",
				"\tsave_var @self.total",
				"\tdup",
				"\tprint",
				"\tret",
				"#end",
			].join("\n"),
		},
	};

	public static bytesToBase64(bytes: Uint8Array): string {
		let bin = "";
		for (let i = 0; i < bytes.length; i++) {
			bin += String.fromCharCode(bytes[i]);
		}
		if (typeof btoa === "function") {
			return btoa(bin);
		}
		return Buffer.from(bytes).toString("base64");
	}

	public static base64ToBytes(b64: string): Uint8Array {
		if (typeof atob === "function") {
			const bin = atob(b64);
			const out = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
			return out;
		}
		return new Uint8Array(Buffer.from(b64, "base64"));
	}

	public static serializeProgram(program: RoutineBytecodeTypes.CompiledProgram): Uint8Array {
		const parts: number[] = [...MAGIC_BYTES, FORMAT_VERSION & 0xff];
		const pushU16 = (val: number) => {
			parts.push((val >> 8) & 0xff, val & 0xff);
		};
		const pushU32 = (val: number) => {
			parts.push((val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff);
		};
		const pushStr = (text: string) => {
			const encoded = UTF8_ENC.encode(text);
			pushU16(encoded.length);
			for (let i = 0; i < encoded.length; i++) parts.push(encoded[i]);
		};

		pushStr(program.entryName);
		pushU16(program.constants.length);
		const f64Buf = new ArrayBuffer(8);
		const f64View = new DataView(f64Buf);
		const f64Bytes = new Uint8Array(f64Buf);

		for (const c of program.constants) {
			if (typeof c === "number") {
				parts.push(0);
				f64View.setFloat64(0, c, false);
				for (let i = 0; i < 8; i++) parts.push(f64Bytes[i]);
			} else if (typeof c === "boolean") {
				parts.push(1, c ? 1 : 0);
			} else {
				parts.push(2);
				pushStr(c);
			}
		}

		const labelEntries = Object.entries(program.labels);
		pushU16(labelEntries.length);
		for (const [name, offset] of labelEntries) {
			pushStr(name);
			pushU16(offset);
		}

		pushU16(program.exports.length);
		for (const exp of program.exports) {
			pushStr(exp.name);
			parts.push(exp.kind === "routine" ? 1 : 2);
			pushU16(exp.offset);
			pushU16(exp.endOffset ?? exp.offset);
		}

		const metaJson = program.metadata ? JSON.stringify(program.metadata) : "";
		pushStr(metaJson);

		pushU32(program.code.length);
		for (let i = 0; i < program.code.length; i++) {
			parts.push(program.code[i]);
		}

		return new Uint8Array(parts);
	}

	public static deserializeProgram(bytes: Uint8Array): RoutineBytecodeTypes.CompiledProgram {
		if (bytes.length < 12) {
			throw new Error("Bytecode buffer too short.");
		}
		if (!MAGIC_BYTES.every((b, idx) => bytes[idx] === b)) {
			throw new Error("Invalid GHRB bytecode header.");
		}
		let cursor = 4;
		const version = bytes[cursor++];
		if (version !== FORMAT_VERSION) {
			throw new Error(`Unsupported GHRB bytecode version ${version} (expected v${FORMAT_VERSION}).`);
		}

		const readU16 = (): number => {
			const v = (bytes[cursor] << 8) | bytes[cursor + 1];
			cursor += 2;
			return v;
		};
		const readU32 = (): number => {
			const v =
				((bytes[cursor] << 24) |
					(bytes[cursor + 1] << 16) |
					(bytes[cursor + 2] << 8) |
					bytes[cursor + 3]) >>>
				0;
			cursor += 4;
			return v;
		};
		const readStr = (): string => {
			const len = readU16();
			const slice = bytes.subarray(cursor, cursor + len);
			cursor += len;
			return UTF8_DEC.decode(slice);
		};

		const entryName = readStr();
		const constCount = readU16();
		const constants: RoutineBytecodeTypes.ConstValue[] = [];
		const f64Buf = new ArrayBuffer(8);
		const f64View = new DataView(f64Buf);
		const f64Bytes = new Uint8Array(f64Buf);

		for (let i = 0; i < constCount; i++) {
			const tag = bytes[cursor++];
			if (tag === 0) {
				for (let b = 0; b < 8; b++) f64Bytes[b] = bytes[cursor++];
				constants.push(f64View.getFloat64(0, false));
			} else if (tag === 1) {
				constants.push(bytes[cursor++] !== 0);
			} else {
				constants.push(readStr());
			}
		}

		const labelCount = readU16();
		const labels: Record<string, number> = {};
		for (let i = 0; i < labelCount; i++) {
			const name = readStr();
			const off = readU16();
			labels[name] = off;
		}

		const exportCount = readU16();
		const exports: RoutineBytecodeTypes.CompiledExport[] = [];
		for (let i = 0; i < exportCount; i++) {
			const name = readStr();
			const kind = bytes[cursor++] === 1 ? "routine" : "subroutine";
			const offset = readU16();
			const endOffset = readU16();
			exports.push({ name, kind, offset, endOffset });
		}

		let metadata: RoutineBytecodeTypes.CompiledMetadata | undefined;
		const metaRaw = readStr();
		if (metaRaw) {
			try {
				metadata = JSON.parse(metaRaw) as RoutineBytecodeTypes.CompiledMetadata;
			} catch {
				metadata = undefined;
			}
		}

		const codeLen = readU32();
		const code = bytes.slice(cursor, cursor + codeLen);
		return { version, entryName, constants, code, labels, exports, metadata };
	}

	public static deserializeToRoutineDefinition(
		bytes: Uint8Array,
		fallbackId = "compiled_routine",
		packageId?: string,
	): RoutineSystemTypes.SubroutineDefinition {
		const prog = RoutineBytecode.deserializeProgram(bytes);
		const meta = prog.metadata ?? {};
		const id = meta.id?.trim() || prog.entryName || fallbackId;
		return {
			type: "samsoft.ghr.Routine",
			id,
			packageId,
			name: meta.name?.trim() || id,
			description: meta.description ?? "Compiled Repairman GHRB v3 bytecode routine (.rb)",
			contextMode: meta.contextMode ?? "global",
			contextPartId: meta.contextPartId,
			defaultSignals: meta.defaultSignals ? structuredClone(meta.defaultSignals) : undefined,
			steps: [],
			routineMode: "bytecode",
			storageMode: "bytecode",
			bytecodeB64: RoutineBytecode.bytesToBase64(bytes),
		};
	}

	public static compile(
		source: string,
		fallbackEntryName = "main",
		metadataOverride?: RoutineBytecodeTypes.CompiledMetadata,
	): RoutineBytecodeTypes.CompileResult {
		const lines = source.split(/\r?\n/);
		const stmts: ParsedStatement[] = [];
		const errors: RoutineBytecodeTypes.CompileDiagnostic[] = [];
		const extractedMeta: RoutineBytecodeTypes.CompiledMetadata = {
			...(metadataOverride ?? {}),
			defaultSignals: metadataOverride?.defaultSignals
				? { ...metadataOverride.defaultSignals }
				: undefined,
		};

		for (let idx = 0; idx < lines.length; idx++) {
			const lineNum = idx + 1;
			const tokens = stripCommentsAndTokenizeLine(lines[idx]);
			if (tokens.length === 0) continue;

			const head = tokens[0];
			if (head === "#meta") {
				const key = tokens[1];
				const valToken = tokens.slice(2).join(" ");
				const parsedVal = parseLiteralToken(tokens[2] ?? "");
				const strVal =
					tokens.length === 3 ? String(parsedVal.value) : String(parseLiteralToken(valToken).value);
				if (key === "id") extractedMeta.id = strVal;
				else if (key === "name") extractedMeta.name = strVal;
				else if (key === "description") extractedMeta.description = strVal;
				else if (key === "contextMode" && (strVal === "global" || strVal === "part_local")) {
					extractedMeta.contextMode = strVal;
				} else if (key === "contextPartId") {
					extractedMeta.contextPartId = strVal;
				}
				continue;
			}
			if (head === "#default") {
				if (tokens.length >= 3) {
					const sigKey = String(parseLiteralToken(tokens[1]).value);
					const sigVal = parseLiteralToken(tokens[2]).value;
					if (!extractedMeta.defaultSignals) extractedMeta.defaultSignals = {};
					extractedMeta.defaultSignals[sigKey] = sigVal;
				}
				continue;
			}
			if (head === "#entry") {
				if (tokens.length < 2) {
					errors.push({ line: lineNum, severity: "error", message: "#entry requires a subroutine name." });
					continue;
				}
				stmts.push({ line: lineNum, kind: "entry", name: head, args: tokens.slice(1) });
				continue;
			}
			if (head === "#subroutine" || head === "#routine") {
				if (tokens.length < 2) {
					errors.push({ line: lineNum, severity: "error", message: `${head} requires a subroutine name.` });
					continue;
				}
				stmts.push({ line: lineNum, kind: "subroutine", name: head, args: tokens.slice(1) });
				continue;
			}
			if (head === "#end" || head === "#endsub") {
				stmts.push({ line: lineNum, kind: "end", name: head, args: tokens.slice(1) });
				continue;
			}
			if (head.startsWith("#")) {
				errors.push({ line: lineNum, severity: "error", message: `Unknown directive "${head}".` });
				continue;
			}
			if (head.endsWith(":") && tokens.length === 1) {
				stmts.push({
					line: lineNum,
					kind: "label",
					name: normalizeLabelName(head),
					args: [],
				});
				continue;
			}
			if (head.endsWith(":")) {
				stmts.push({ line: lineNum, kind: "label", name: normalizeLabelName(head), args: [] });
				stmts.push({
					line: lineNum,
					kind: "instruction",
					name: tokens[1].toLowerCase(),
					args: tokens.slice(2),
				});
				continue;
			}
			stmts.push({
				line: lineNum,
				kind: "instruction",
				name: head.toLowerCase(),
				args: tokens.slice(1),
			});
		}

		const constants: RoutineBytecodeTypes.ConstValue[] = [];
		const constMap = new Map<string, number>();
		const internConst = (val: RoutineBytecodeTypes.ConstValue): number => {
			const mapKey = `${typeof val}:${String(val)}`;
			const existing = constMap.get(mapKey);
			if (existing !== undefined) return existing;
			const idx = constants.length;
			constants.push(val);
			constMap.set(mapKey, idx);
			return idx;
		};

		const labels: Record<string, number> = {};
		const subLabels = new Map<string, Map<string, number>>();
		const labelOwnerMap = new Map<string, string[]>();
		const exports: RoutineBytecodeTypes.CompiledExport[] = [];
		let explicitEntryName: string | null = null;
		let defaultFirstSub: string | null = null;
		let currentSubName: string | null = null;
		let currentSubStartOffset = 0;

		interface EmittedOp {
			line: number;
			op: Opcode;
			u16Args: number[];
			u8Args: number[];
			ownerSub: string;
			jumpLabel?: string;
			callTargetSub?: string;
		}
		const ops: EmittedOp[] = [];
		let byteOffset = 0;

		const emit = (
			line: number,
			op: Opcode,
			u16Args: number[] = [],
			u8Args: number[] = [],
			opts: { jumpLabel?: string; callTargetSub?: string } = {},
		) => {
			ops.push({
				line,
				op,
				u16Args,
				u8Args,
				ownerSub: currentSubName ?? "",
				jumpLabel: opts.jumpLabel,
				callTargetSub: opts.callTargetSub,
			});
			byteOffset += getInstructionByteLength(op);
		};

		const emitPushToken = (line: number, rawToken: string) => {
			const parsed = parseLiteralToken(rawToken);
			if (parsed.isLiteral) {
				emit(line, Op.LOAD_CONST, [internConst(parsed.value)]);
			} else {
				emit(line, Op.LOAD_VAR, [internConst(String(parsed.value))]);
			}
		};

		const emitExternalCall = (line: number, fnName: string, rawArgs: RoutineBytecodeTypes.ConstValue[]) => {
			for (const a of rawArgs) {
				emit(line, Op.LOAD_CONST, [internConst(a)]);
			}
			emit(line, Op.CALL_EXT, [internConst(fnName)], [Math.min(255, rawArgs.length)]);
		};

		for (const st of stmts) {
			if (st.kind === "entry") {
				explicitEntryName = normalizeLabelName(st.args[0]);
				continue;
			}
			if (st.kind === "subroutine") {
				const targetName = normalizeLabelName(st.args[0]);
				if (currentSubName !== null) {
					errors.push({
						line: st.line,
						severity: "error",
						message: `Missing #end for #subroutine "${currentSubName}" before opening "${targetName}".`,
					});
					const prev = exports.find((e) => e.name === currentSubName);
					if (prev) prev.endOffset = byteOffset;
				}
				if (exports.some((e) => e.name === targetName)) {
					errors.push({
						line: st.line,
						severity: "error",
						message: `Duplicate #subroutine "${targetName}".`,
					});
				}
				if (st.name === "#routine" && !explicitEntryName) {
					explicitEntryName = targetName;
				}
				if (!defaultFirstSub) {
					defaultFirstSub = targetName;
				}
				currentSubName = targetName;
				currentSubStartOffset = byteOffset;
				subLabels.set(targetName, new Map<string, number>());
				labels[targetName] = byteOffset;
				exports.push({
					name: targetName,
					kind: targetName === explicitEntryName ? "routine" : "subroutine",
					offset: byteOffset,
				});
				continue;
			}
			if (st.kind === "end") {
				if (currentSubName === null) {
					errors.push({
						line: st.line,
						severity: "error",
						message: "Unexpected #end outside any #subroutine block.",
					});
					continue;
				}
				if (st.args[0]) {
					const endName = normalizeLabelName(st.args[0]);
					if (endName !== currentSubName) {
						errors.push({
							line: st.line,
							severity: "error",
							message: `#end "${endName}" does not match open #subroutine "${currentSubName}".`,
						});
					}
				}
				const closed = exports.find((e) => e.name === currentSubName && e.offset === currentSubStartOffset);
				if (closed) closed.endOffset = byteOffset;
				currentSubName = null;
				continue;
			}

			if (currentSubName === null) {
				errors.push({
					line: st.line,
					severity: "error",
					message: `Statement "${st.name}" must appear inside a #subroutine ... #end block.`,
				});
				continue;
			}

			if (st.kind === "label") {
				const scopedMap = subLabels.get(currentSubName)!;
				if (scopedMap.has(st.name)) {
					errors.push({
						line: st.line,
						severity: "error",
						message: `Duplicate label "@${st.name}" in #subroutine "${currentSubName}".`,
					});
				}
				scopedMap.set(st.name, byteOffset);
				const owners = labelOwnerMap.get(st.name) ?? [];
				owners.push(currentSubName);
				labelOwnerMap.set(st.name, owners);
				labels[`${currentSubName}::${st.name}`] = byteOffset;
				if (labels[st.name] === undefined) {
					labels[st.name] = byteOffset;
				}
				continue;
			}

			const args = st.args;
			switch (st.name) {
				case "nop":
					emit(st.line, Op.NOP);
					break;
				case "load_const": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "load_const requires a literal argument." });
						break;
					}
					const parsed = parseLiteralToken(args[0]);
					emit(st.line, Op.LOAD_CONST, [internConst(parsed.value)]);
					break;
				}
				case "load_var":
				case "load_value": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: `${st.name} requires a variable key or literal.` });
						break;
					}
					emitPushToken(st.line, args[0]);
					break;
				}
				case "save_var":
				case "save_value": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: `${st.name} requires a target variable key.` });
						break;
					}
					const keyLit = parseLiteralToken(args[0]);
					emit(st.line, Op.SAVE_VAR, [internConst(String(keyLit.value))]);
					break;
				}
				case "has_var": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "has_var requires a variable key." });
						break;
					}
					const keyLit = parseLiteralToken(args[0]);
					emit(st.line, Op.HAS_VAR, [internConst(String(keyLit.value))]);
					break;
				}
				case "del_var": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "del_var requires a variable key." });
						break;
					}
					const keyLit = parseLiteralToken(args[0]);
					emit(st.line, Op.DEL_VAR, [internConst(String(keyLit.value))]);
					break;
				}
				case "load_local": {
					const slot = Math.max(0, Math.min(255, Math.floor(parseNumberArg(args[0], -1))));
					if (args.length < 1 || slot < 0) {
						errors.push({ line: st.line, severity: "error", message: "load_local requires slot index 0..255." });
						break;
					}
					emit(st.line, Op.LOAD_LOCAL, [], [slot]);
					break;
				}
				case "save_local": {
					const slot = Math.max(0, Math.min(255, Math.floor(parseNumberArg(args[0], -1))));
					if (args.length < 1 || slot < 0) {
						errors.push({ line: st.line, severity: "error", message: "save_local requires slot index 0..255." });
						break;
					}
					emit(st.line, Op.SAVE_LOCAL, [], [slot]);
					break;
				}
				case "dup":
					emit(st.line, Op.DUP);
					break;
				case "pop":
					emit(st.line, Op.POP);
					break;
				case "swap":
					emit(st.line, Op.SWAP);
					break;
				case "rot":
					emit(st.line, Op.ROT);
					break;
				case "over":
					emit(st.line, Op.OVER);
					break;
				case "stack_depth":
					emit(st.line, Op.STACK_DEPTH);
					break;
				case "not":
					emit(st.line, Op.NOT);
					break;
				case "and":
					emit(st.line, Op.AND);
					break;
				case "or":
					emit(st.line, Op.OR);
					break;
				case "xor":
					emit(st.line, Op.XOR);
					break;
				case "add":
					emit(st.line, Op.ADD);
					break;
				case "sub":
					emit(st.line, Op.SUB);
					break;
				case "mul":
					emit(st.line, Op.MUL);
					break;
				case "div":
					emit(st.line, Op.DIV);
					break;
				case "mod":
					emit(st.line, Op.MOD);
					break;
				case "neg":
					emit(st.line, Op.NEG);
					break;
				case "pow":
					emit(st.line, Op.POW);
					break;
				case "sqrt":
					emit(st.line, Op.SQRT);
					break;
				case "abs":
					emit(st.line, Op.ABS);
					break;
				case "round":
					emit(st.line, Op.ROUND);
					break;
				case "floor":
					emit(st.line, Op.FLOOR);
					break;
				case "ceil":
					emit(st.line, Op.CEIL);
					break;
				case "min":
					emit(st.line, Op.MIN);
					break;
				case "max":
					emit(st.line, Op.MAX);
					break;
				case "sin":
					emit(st.line, Op.SIN);
					break;
				case "cos":
					emit(st.line, Op.COS);
					break;
				case "atan2":
					emit(st.line, Op.ATAN2);
					break;
				case "clamp":
					emit(st.line, Op.CLAMP);
					break;
				case "lerp":
					emit(st.line, Op.LERP);
					break;
				case "rand_range":
					emit(st.line, Op.RAND_RANGE);
					break;
				case "bit_and":
					emit(st.line, Op.BIT_AND);
					break;
				case "bit_or":
					emit(st.line, Op.BIT_OR);
					break;
				case "bit_xor":
					emit(st.line, Op.BIT_XOR);
					break;
				case "bit_not":
					emit(st.line, Op.BIT_NOT);
					break;
				case "shl":
					emit(st.line, Op.SHL);
					break;
				case "shr":
					emit(st.line, Op.SHR);
					break;
				case "eq":
					emit(st.line, Op.EQ);
					break;
				case "neq":
					emit(st.line, Op.NEQ);
					break;
				case "gt":
					emit(st.line, Op.GT);
					break;
				case "lt":
					emit(st.line, Op.LT);
					break;
				case "gte":
					emit(st.line, Op.GTE);
					break;
				case "lte":
					emit(st.line, Op.LTE);
					break;
				case "str_op": {
					const opKind = String(parseLiteralToken(args[0] ?? '"trim"').value);
					if (args.length >= 2) {
						const sigTok = args[1];
						emitPushToken(st.line, sigTok);
						if (args[2] !== undefined) emitPushToken(st.line, args[2]);
						if (args[3] !== undefined) emitPushToken(st.line, args[3]);
						emit(st.line, Op.STR_OP, [internConst(opKind)]);
						const sigParsed = parseLiteralToken(sigTok);
						if (!sigParsed.isLiteral) {
							emit(st.line, Op.SAVE_VAR, [internConst(String(sigParsed.value))]);
						}
					} else {
						emit(st.line, Op.STR_OP, [internConst(opKind)]);
					}
					break;
				}
				case "to_num":
					emit(st.line, Op.TO_NUM);
					break;
				case "to_str":
					emit(st.line, Op.TO_STR);
					break;
				case "to_bool":
					emit(st.line, Op.TO_BOOL);
					break;
				case "jmp": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "jmp requires a target label." });
						break;
					}
					emit(st.line, Op.JMP, [0], [], { jumpLabel: normalizeLabelName(args[0]) });
					break;
				}
				case "jmp_if_false": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "jmp_if_false requires a target label." });
						break;
					}
					emit(st.line, Op.JMP_IF_FALSE, [0], [], { jumpLabel: normalizeLabelName(args[0]) });
					break;
				}
				case "jmp_if_true": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "jmp_if_true requires a target label." });
						break;
					}
					emit(st.line, Op.JMP_IF_TRUE, [0], [], { jumpLabel: normalizeLabelName(args[0]) });
					break;
				}
				case "call_sub":
				case "call_routine": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: `${st.name} requires a subroutine name.` });
						break;
					}
					const lit = parseLiteralToken(args[0]);
					const targetName = normalizeLabelName(String(lit.value));
					if (targetName.includes(".")) {
						emitExternalCall(st.line, "callRoutine", [targetName]);
					} else {
						emit(st.line, Op.CALL_SUB, [0], [], { callTargetSub: targetName });
					}
					break;
				}
				case "call_ext": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "call_ext requires a host function name." });
						break;
					}
					const fnName = String(parseLiteralToken(args[0]).value);
					const argTokens = args.slice(1);
					for (const tok of argTokens) {
						emitPushToken(st.line, tok);
					}
					emit(st.line, Op.CALL_EXT, [internConst(fnName)], [Math.min(255, argTokens.length)]);
					break;
				}
				case "call_ext_stack": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "call_ext_stack requires fnName and argc." });
						break;
					}
					const fnName = String(parseLiteralToken(args[0]).value);
					const argc = Math.max(0, Math.min(255, Math.floor(parseNumberArg(args[1], 0))));
					emit(st.line, Op.CALL_EXT, [internConst(fnName)], [argc]);
					break;
				}
				case "ret":
				case "return_value":
					emit(st.line, Op.RET);
					break;
				case "halt":
					emit(st.line, Op.HALT);
					break;
				case "print": {
					if (args.length >= 1) emitPushToken(st.line, args[0]);
					emit(st.line, Op.PRINT);
					break;
				}

				// Shorthand assembler macros lowering strictly to Op.CALL_EXT
				case "log_debug": {
					const msgTok = args[0] ?? '""';
					const channel = String(parseLiteralToken(args[1] ?? '"debug"').value);
					emitPushToken(st.line, msgTok);
					emit(st.line, Op.LOAD_CONST, [internConst(channel)]);
					emit(st.line, Op.CALL_EXT, [internConst("logDebug")], [2]);
					break;
				}
				case "rotate_object":
					emitExternalCall(st.line, "rotateObject", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						parseNumberArg(args[1], 0),
						parseNumberArg(args[2], 0),
						parseNumberArg(args[3], 0),
						args[4]?.toLowerCase() === "add" ? "add" : "set",
					]);
					break;
				case "move_object":
					emitExternalCall(st.line, "moveObject", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						parseNumberArg(args[1], 0),
						parseNumberArg(args[2], 0),
						parseNumberArg(args[3], 0),
						args[4]?.toLowerCase() === "add" ? "add" : "set",
					]);
					break;
				case "scale_object":
					emitExternalCall(st.line, "scaleObject", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						parseNumberArg(args[1], 1),
						parseNumberArg(args[2], 1),
						parseNumberArg(args[3], 1),
						args[4]?.toLowerCase() === "add" ? "add" : "set",
					]);
					break;
				case "set_object_visible":
					emitExternalCall(st.line, "setObjectVisible", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						parseBoolArg(args[1], true),
					]);
					break;
				case "set_light_state":
					emitExternalCall(st.line, "setLightState", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						parseBoolArg(args[1], true),
						String(parseLiteralToken(args[2] ?? '""').value),
						parseNumberArg(args[3], -1),
					]);
					break;
				case "set_material_prop":
					emitExternalCall(st.line, "setMaterialProp", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						String(parseLiteralToken(args[1] ?? '"color"').value),
						parseLiteralToken(args[2] ?? '"#ffffff"').value,
					]);
					break;
				case "play_sound":
					emitExternalCall(st.line, "playSound", [
						String(parseLiteralToken(args[0] ?? '"switch_on"').value),
					]);
					break;
				case "stop_sound":
					emitExternalCall(st.line, "stopSound", [
						String(parseLiteralToken(args[0] ?? '""').value),
					]);
					break;
				case "set_breaker":
					emitExternalCall(st.line, "setBreaker", [parseBoolArg(args[0], true)]);
					break;
				case "toggle_fixture_switch": {
					const callArgs: RoutineBytecodeTypes.ConstValue[] = [
						String(parseLiteralToken(args[0] ?? '"@fixture"').value),
						String(parseLiteralToken(args[1] ?? '"left"').value),
					];
					if (args[2] !== undefined) {
						callArgs.push(parseBoolArg(args[2], true));
					}
					emitExternalCall(st.line, "toggleFixtureSwitch", callArgs);
					break;
				}
				case "hint":
					emitExternalCall(st.line, "hint", [
						String(parseLiteralToken(args[0] ?? '""').value),
						parseNumberArg(args[1], 4),
					]);
					break;
				case "context_message":
					emitExternalCall(st.line, "contextMessage", [
						String(parseLiteralToken(args[0] ?? '"Notice"').value),
						String(parseLiteralToken(args[1] ?? '""').value),
						String(parseLiteralToken(args[2] ?? '"Continue"').value),
					]);
					break;
				case "read_solver":
					emitExternalCall(st.line, "readSolver", [
						String(parseLiteralToken(args[0] ?? '"totalWatts"').value),
						String(parseLiteralToken(args[1] ?? '""').value),
					]);
					break;
				case "set_component_prop":
					emitExternalCall(st.line, "setComponentProp", [
						String(parseLiteralToken(args[0] ?? '"@self"').value),
						String(parseLiteralToken(args[1] ?? '"Transform"').value),
						String(parseLiteralToken(args[2] ?? '"visible"').value),
						parseLiteralToken(args[3] ?? "true").value,
					]);
					break;
				case "emit_event": {
					const callArgs: RoutineBytecodeTypes.ConstValue[] = [
						String(parseLiteralToken(args[0] ?? '"customEvent"').value),
					];
					if (args[1] !== undefined) {
						callArgs.push(parseLiteralToken(args[1]).value);
					}
					emitExternalCall(st.line, "emitEvent", callArgs);
					break;
				}
				case "set_timer":
					emitExternalCall(st.line, "setTimer", [
						String(parseLiteralToken(args[0] ?? '"timer_1"').value),
						Math.max(25, Math.round(parseNumberArg(args[1], 1) * 1000)),
						String(parseLiteralToken(args[2] ?? '""').value),
						parseBoolArg(args[3], false),
					]);
					break;
				case "cancel_timer":
					emitExternalCall(st.line, "cancelTimer", [
						String(parseLiteralToken(args[0] ?? '"timer_1"').value),
					]);
					break;
				case "camera_fx":
					emitExternalCall(st.line, "cameraFx", [
						String(parseLiteralToken(args[0] ?? '"shake"').value),
						parseNumberArg(args[1], 0.5),
						parseNumberArg(args[2], 0.4),
					]);
					break;
				case "complete_task":
					emitExternalCall(st.line, "completeTask", [
						String(parseLiteralToken(args[0] ?? '""').value),
					]);
					break;
				case "open_ui":
					emitExternalCall(st.line, "openUi", [
						String(parseLiteralToken(args[0] ?? '"none"').value),
					]);
					break;
				case "set_ui_prop":
					emitExternalCall(st.line, "setUiProp", [
						String(parseLiteralToken(args[0] ?? '""').value),
						String(parseLiteralToken(args[1] ?? '""').value),
						String(parseLiteralToken(args[2] ?? '"text"').value),
						parseLiteralToken(args[3] ?? '""').value,
					]);
					break;
				case "close_ui":
					emitExternalCall(st.line, "closeUi", [
						String(parseLiteralToken(args[0] ?? '""').value),
					]);
					break;
				case "set_time_of_day":
					emitExternalCall(st.line, "setTimeOfDay", [
						String(parseLiteralToken(args[0] ?? '"toggle"').value),
					]);
					break;
				case "start_grandma_inspection":
					emitExternalCall(st.line, "startGrandmaInspection", []);
					break;
				default:
					errors.push({
						line: st.line,
						severity: "error",
						message: `Unknown instruction "${st.name}".`,
					});
					break;
			}
		}

		// Rigid structural check: ensure every #subroutine is closed with #end
		if (currentSubName !== null) {
			errors.push({
				line: lines.length,
				severity: "error",
				message: `Unclosed #subroutine "${currentSubName}" — add #end at block end.`,
			});
		}

		if (exports.length === 0) {
			errors.push({
				line: 1,
				severity: "error",
				message: "Program must declare at least one #subroutine ... #end block.",
			});
		}

		const resolvedEntryName = explicitEntryName || defaultFirstSub || extractedMeta.id || fallbackEntryName;
		if (exports.length > 0 && !exports.some((e) => e.name === resolvedEntryName)) {
			errors.push({
				line: 1,
				severity: "error",
				message: `#entry "${resolvedEntryName}" does not match any declared #subroutine.`,
			});
		}
		for (const exp of exports) {
			exp.kind = exp.name === resolvedEntryName ? "routine" : "subroutine";
		}

		// Pass 2: resolve intra-subroutine jump labels and subroutine calls cleanly
		for (const item of ops) {
			if (item.jumpLabel) {
				const scoped = subLabels.get(item.ownerSub);
				const localOff = scoped?.get(item.jumpLabel);
				if (localOff !== undefined) {
					item.u16Args[0] = localOff;
				} else {
					const otherOwners = labelOwnerMap.get(item.jumpLabel);
					if (otherOwners && otherOwners.length > 0) {
						errors.push({
							line: item.line,
							severity: "error",
							message: `Jump target "@${item.jumpLabel}" belongs to #subroutine "${otherOwners[0]}" — intra-subroutine jumps only.`,
						});
					} else {
						errors.push({
							line: item.line,
							severity: "error",
							message: `Unresolved jump label "@${item.jumpLabel}" in #subroutine "${item.ownerSub}".`,
						});
					}
				}
			} else if (item.callTargetSub) {
				const subExp = exports.find((e) => e.name === item.callTargetSub);
				if (subExp) {
					item.u16Args[0] = subExp.offset;
				} else {
					// Unknown local subroutine -> treat as external routine invocation
					item.op = Op.CALL_EXT;
					item.u16Args = [internConst("callRoutine")];
					item.u8Args = [0];
					errors.push({
						line: item.line,
						severity: "error",
						message: `Subroutine "${item.callTargetSub}" is not defined. Use "routineId.sub" with quotes for external routines.`,
					});
				}
			}
		}

		const code = new Uint8Array(byteOffset);
		let pos = 0;
		for (const item of ops) {
			code[pos++] = item.op & 0xff;
			for (const u16 of item.u16Args) {
				code[pos++] = (u16 >> 8) & 0xff;
				code[pos++] = u16 & 0xff;
			}
			for (const u8 of item.u8Args) {
				code[pos++] = u8 & 0xff;
			}
		}

		const hasMetadata =
			Boolean(extractedMeta.id) ||
			Boolean(extractedMeta.name) ||
			Boolean(extractedMeta.description) ||
			Boolean(extractedMeta.contextMode) ||
			Boolean(extractedMeta.contextPartId) ||
			Boolean(extractedMeta.defaultSignals);

		const program: RoutineBytecodeTypes.CompiledProgram = {
			version: FORMAT_VERSION,
			entryName: resolvedEntryName,
			constants,
			code,
			labels,
			exports,
			metadata: hasMetadata ? extractedMeta : undefined,
		};
		const bytecode = this.serializeProgram(program);
		const bytecodeB64 = this.bytesToBase64(bytecode);
		const disassembly = this.disassemble(program);
		const hasFatal = errors.some((e) => e.severity === "error");

		return {
			ok: !hasFatal,
			program: hasFatal ? null : program,
			bytecode,
			bytecodeB64,
			errors,
			disassembly,
		};
	}

	public static disassemble(input: RoutineBytecodeTypes.CompiledProgram | Uint8Array): string {
		const program = input instanceof Uint8Array ? this.deserializeProgram(input) : input;
		const offsetToLabels = new Map<number, string[]>();
		for (const [name, off] of Object.entries(program.labels)) {
			const clean = name.includes("::") ? name.split("::")[1] : name;
			const arr = offsetToLabels.get(off) ?? [];
			if (!arr.includes(clean)) arr.push(clean);
			offsetToLabels.set(off, arr);
		}
		const exportByOffset = new Map<number, RoutineBytecodeTypes.CompiledExport[]>();
		for (const exp of program.exports) {
			const arr = exportByOffset.get(exp.offset) ?? [];
			arr.push(exp);
			exportByOffset.set(exp.offset, arr);
		}

		const lines: string[] = [
			`; GHRB v${program.version} | entry="${program.entryName}" | consts=${program.constants.length} | code=${program.code.length}B`,
		];
		const code = program.code;
		let pc = 0;

		const readU16 = (): number => {
			const v = (code[pc] << 8) | code[pc + 1];
			pc += 2;
			return v;
		};
		const fmtConst = (idx: number): string => {
			const c = program.constants[idx];
			return c === undefined ? `#${idx}?` : JSON.stringify(c);
		};
		const fmtVar = (idx: number): string => {
			const c = program.constants[idx];
			return c === undefined ? `#${idx}?` : String(c);
		};
		const fmtAddr = (off: number): string => {
			const lbl = offsetToLabels.get(off)?.[0];
			const hex = off.toString(16).padStart(4, "0");
			return lbl ? `@${lbl} (0x${hex})` : `0x${hex}`;
		};

		while (pc < code.length) {
			const exps = exportByOffset.get(pc);
			if (exps) {
				for (const exp of exps) {
					lines.push(`; === #subroutine ${exp.name}${exp.name === program.entryName ? " [entry]" : ""} ===`);
				}
			}
			const lbls = offsetToLabels.get(pc);
			if (lbls) {
				for (const l of lbls) {
					if (!exps?.some((e) => e.name === l)) {
						lines.push(`${l}:`);
					}
				}
			}
			const addrStr = pc.toString(16).padStart(4, "0");
			const op = code[pc++] as Opcode;
			switch (op) {
				case Op.NOP:
					lines.push(`  ${addrStr}: NOP`);
					break;
				case Op.LOAD_CONST:
					lines.push(`  ${addrStr}: LOAD_CONST     ${fmtConst(readU16())}`);
					break;
				case Op.LOAD_VAR:
					lines.push(`  ${addrStr}: LOAD_VAR       ${fmtVar(readU16())}`);
					break;
				case Op.SAVE_VAR:
					lines.push(`  ${addrStr}: SAVE_VAR       ${fmtVar(readU16())}`);
					break;
				case Op.HAS_VAR:
					lines.push(`  ${addrStr}: HAS_VAR        ${fmtVar(readU16())}`);
					break;
				case Op.DEL_VAR:
					lines.push(`  ${addrStr}: DEL_VAR        ${fmtVar(readU16())}`);
					break;
				case Op.LOAD_LOCAL:
					lines.push(`  ${addrStr}: LOAD_LOCAL     r${code[pc++]}`);
					break;
				case Op.SAVE_LOCAL:
					lines.push(`  ${addrStr}: SAVE_LOCAL     r${code[pc++]}`);
					break;
				case Op.DUP:
					lines.push(`  ${addrStr}: DUP`);
					break;
				case Op.POP:
					lines.push(`  ${addrStr}: POP`);
					break;
				case Op.SWAP:
					lines.push(`  ${addrStr}: SWAP`);
					break;
				case Op.ROT:
					lines.push(`  ${addrStr}: ROT`);
					break;
				case Op.OVER:
					lines.push(`  ${addrStr}: OVER`);
					break;
				case Op.STACK_DEPTH:
					lines.push(`  ${addrStr}: STACK_DEPTH`);
					break;
				case Op.NOT:
					lines.push(`  ${addrStr}: NOT`);
					break;
				case Op.AND:
					lines.push(`  ${addrStr}: AND`);
					break;
				case Op.OR:
					lines.push(`  ${addrStr}: OR`);
					break;
				case Op.XOR:
					lines.push(`  ${addrStr}: XOR`);
					break;
				case Op.ADD:
					lines.push(`  ${addrStr}: ADD`);
					break;
				case Op.SUB:
					lines.push(`  ${addrStr}: SUB`);
					break;
				case Op.MUL:
					lines.push(`  ${addrStr}: MUL`);
					break;
				case Op.DIV:
					lines.push(`  ${addrStr}: DIV`);
					break;
				case Op.MOD:
					lines.push(`  ${addrStr}: MOD`);
					break;
				case Op.NEG:
					lines.push(`  ${addrStr}: NEG`);
					break;
				case Op.POW:
					lines.push(`  ${addrStr}: POW`);
					break;
				case Op.SQRT:
					lines.push(`  ${addrStr}: SQRT`);
					break;
				case Op.ABS:
					lines.push(`  ${addrStr}: ABS`);
					break;
				case Op.ROUND:
					lines.push(`  ${addrStr}: ROUND`);
					break;
				case Op.FLOOR:
					lines.push(`  ${addrStr}: FLOOR`);
					break;
				case Op.CEIL:
					lines.push(`  ${addrStr}: CEIL`);
					break;
				case Op.MIN:
					lines.push(`  ${addrStr}: MIN`);
					break;
				case Op.MAX:
					lines.push(`  ${addrStr}: MAX`);
					break;
				case Op.SIN:
					lines.push(`  ${addrStr}: SIN`);
					break;
				case Op.COS:
					lines.push(`  ${addrStr}: COS`);
					break;
				case Op.ATAN2:
					lines.push(`  ${addrStr}: ATAN2`);
					break;
				case Op.CLAMP:
					lines.push(`  ${addrStr}: CLAMP`);
					break;
				case Op.LERP:
					lines.push(`  ${addrStr}: LERP`);
					break;
				case Op.RAND_RANGE:
					lines.push(`  ${addrStr}: RAND_RANGE`);
					break;
				case Op.BIT_AND:
					lines.push(`  ${addrStr}: BIT_AND`);
					break;
				case Op.BIT_OR:
					lines.push(`  ${addrStr}: BIT_OR`);
					break;
				case Op.BIT_XOR:
					lines.push(`  ${addrStr}: BIT_XOR`);
					break;
				case Op.BIT_NOT:
					lines.push(`  ${addrStr}: BIT_NOT`);
					break;
				case Op.SHL:
					lines.push(`  ${addrStr}: SHL`);
					break;
				case Op.SHR:
					lines.push(`  ${addrStr}: SHR`);
					break;
				case Op.EQ:
					lines.push(`  ${addrStr}: EQ`);
					break;
				case Op.NEQ:
					lines.push(`  ${addrStr}: NEQ`);
					break;
				case Op.GT:
					lines.push(`  ${addrStr}: GT`);
					break;
				case Op.LT:
					lines.push(`  ${addrStr}: LT`);
					break;
				case Op.GTE:
					lines.push(`  ${addrStr}: GTE`);
					break;
				case Op.LTE:
					lines.push(`  ${addrStr}: LTE`);
					break;
				case Op.STR_OP:
					lines.push(`  ${addrStr}: STR_OP         ${fmtConst(readU16())}`);
					break;
				case Op.TO_NUM:
					lines.push(`  ${addrStr}: TO_NUM`);
					break;
				case Op.TO_STR:
					lines.push(`  ${addrStr}: TO_STR`);
					break;
				case Op.TO_BOOL:
					lines.push(`  ${addrStr}: TO_BOOL`);
					break;
				case Op.JMP:
					lines.push(`  ${addrStr}: JMP            ${fmtAddr(readU16())}`);
					break;
				case Op.JMP_IF_FALSE:
					lines.push(`  ${addrStr}: JMP_IF_FALSE   ${fmtAddr(readU16())}`);
					break;
				case Op.JMP_IF_TRUE:
					lines.push(`  ${addrStr}: JMP_IF_TRUE    ${fmtAddr(readU16())}`);
					break;
				case Op.CALL_SUB:
					lines.push(`  ${addrStr}: CALL_SUB       ${fmtAddr(readU16())}`);
					break;
				case Op.CALL_EXT: {
					const fnName = fmtConst(readU16());
					const argc = code[pc++];
					lines.push(`  ${addrStr}: CALL_EXT       ${fnName} (argc=${argc})`);
					break;
				}
				case Op.RET:
					lines.push(`  ${addrStr}: RET`);
					break;
				case Op.HALT:
					lines.push(`  ${addrStr}: HALT`);
					break;
				case Op.PRINT:
					lines.push(`  ${addrStr}: PRINT`);
					break;
				default:
					lines.push(`  ${addrStr}: UNKNOWN(0x${(op as number).toString(16)})`);
					break;
			}
		}

		return lines.join("\n");
	}

	public static executeVm(
		program: RoutineBytecodeTypes.CompiledProgram,
		host: RoutineBytecodeTypes.VmHostApi,
		entrySubroutineName?: string,
		maxCycles = 4096,
	): RoutineBytecodeTypes.VmExecutionResult {
		const code = program.code;
		const stack: RoutineBytecodeTypes.ConstValue[] = [];
		const callStack: Array<{ returnPc: number; locals: RoutineBytecodeTypes.ConstValue[] }> = [];
		let locals: RoutineBytecodeTypes.ConstValue[] = [];
		const trace: string[] = [];

		let pc = 0;
		if (entrySubroutineName) {
			const subExp = program.exports.find((e) => e.name === entrySubroutineName);
			if (subExp) {
				pc = subExp.offset;
			} else if (program.labels[entrySubroutineName] !== undefined) {
				pc = program.labels[entrySubroutineName];
			} else {
				return {
					ok: false,
					cycles: 0,
					stepsExecuted: 0,
					trace,
					error: `Entry subroutine "${entrySubroutineName}" not found.`,
				};
			}
		} else {
			const entryExp =
				program.exports.find((e) => e.name === program.entryName) ?? program.exports[0];
			if (entryExp) pc = entryExp.offset;
		}

		let cycles = 0;
		let stepsExecuted = 0;
		const readU16 = (): number => {
			if (pc + 1 >= code.length) {
				throw new Error(`Bytecode readU16 out of bounds at pc=${pc}`);
			}
			const v = (code[pc] << 8) | code[pc + 1];
			pc += 2;
			return v;
		};
		const popVal = (): RoutineBytecodeTypes.ConstValue => {
			if (stack.length === 0) return 0;
			return stack.pop()!;
		};
		const readConst = (idx: number): RoutineBytecodeTypes.ConstValue => {
			return program.constants[idx] ?? 0;
		};

		try {
			while (pc < code.length) {
				if (cycles++ >= maxCycles) {
					return {
						ok: false,
						cycles,
						stepsExecuted,
						trace,
						error: `VM cycle budget exceeded (${maxCycles}). Check loop condition.`,
					};
				}

				const op = code[pc++] as Opcode;
				stepsExecuted++;

				switch (op) {
					case Op.NOP:
						break;
					case Op.LOAD_CONST:
						stack.push(readConst(readU16()));
						break;
					case Op.LOAD_VAR: {
						const key = String(readConst(readU16()));
						const loaded = host.loadVar(key);
						stack.push(loaded !== undefined ? loaded : false);
						break;
					}
					case Op.SAVE_VAR: {
						const key = String(readConst(readU16()));
						host.saveVar(key, popVal());
						break;
					}
					case Op.HAS_VAR: {
						const key = String(readConst(readU16()));
						stack.push(host.loadVar(key) !== undefined);
						break;
					}
					case Op.DEL_VAR: {
						const key = String(readConst(readU16()));
						host.deleteVar?.(key);
						break;
					}
					case Op.LOAD_LOCAL: {
						const slot = code[pc++];
						stack.push(locals[slot] ?? 0);
						break;
					}
					case Op.SAVE_LOCAL: {
						const slot = code[pc++];
						locals[slot] = popVal();
						break;
					}
					case Op.DUP:
						stack.push(stack.length > 0 ? stack[stack.length - 1] : 0);
						break;
					case Op.POP:
						popVal();
						break;
					case Op.SWAP: {
						const b = popVal();
						const a = popVal();
						stack.push(b, a);
						break;
					}
					case Op.ROT: {
						const c = popVal();
						const b = popVal();
						const a = popVal();
						stack.push(b, c, a);
						break;
					}
					case Op.OVER: {
						const second = stack.length >= 2 ? stack[stack.length - 2] : 0;
						stack.push(second);
						break;
					}
					case Op.STACK_DEPTH:
						stack.push(stack.length);
						break;
					case Op.NOT:
						stack.push(!Boolean(popVal()));
						break;
					case Op.AND: {
						const b = popVal();
						const a = popVal();
						stack.push(Boolean(a) && Boolean(b));
						break;
					}
					case Op.OR: {
						const b = popVal();
						const a = popVal();
						stack.push(Boolean(a) || Boolean(b));
						break;
					}
					case Op.XOR: {
						const b = Boolean(popVal());
						const a = Boolean(popVal());
						stack.push(a !== b);
						break;
					}
					case Op.ADD: {
						const b = popVal();
						const a = popVal();
						if (typeof a === "string" || typeof b === "string") {
							stack.push(`${String(a)}${String(b)}`);
						} else {
							stack.push(Number(a) + Number(b));
						}
						break;
					}
					case Op.SUB: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a - b);
						break;
					}
					case Op.MUL: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a * b);
						break;
					}
					case Op.DIV: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(Math.abs(b) > 1e-9 ? a / b : 0);
						break;
					}
					case Op.MOD: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(Math.abs(b) > 1e-9 ? a % b : 0);
						break;
					}
					case Op.NEG:
						stack.push(-Number(popVal()));
						break;
					case Op.POW: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(Math.pow(a, b));
						break;
					}
					case Op.SQRT:
						stack.push(Math.sqrt(Math.max(0, Number(popVal()))));
						break;
					case Op.ABS:
						stack.push(Math.abs(Number(popVal())));
						break;
					case Op.ROUND:
						stack.push(Math.round(Number(popVal())));
						break;
					case Op.FLOOR:
						stack.push(Math.floor(Number(popVal())));
						break;
					case Op.CEIL:
						stack.push(Math.ceil(Number(popVal())));
						break;
					case Op.MIN: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(Math.min(a, b));
						break;
					}
					case Op.MAX: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(Math.max(a, b));
						break;
					}
					case Op.SIN:
						stack.push(Math.sin(Number(popVal())));
						break;
					case Op.COS:
						stack.push(Math.cos(Number(popVal())));
						break;
					case Op.ATAN2: {
						const x = Number(popVal());
						const y = Number(popVal());
						stack.push(Math.atan2(y, x));
						break;
					}
					case Op.CLAMP: {
						const maxV = Number(popVal());
						const minV = Number(popVal());
						const v = Number(popVal());
						stack.push(Math.max(minV, Math.min(maxV, v)));
						break;
					}
					case Op.LERP: {
						const t = Number(popVal());
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a + (b - a) * t);
						break;
					}
					case Op.RAND_RANGE: {
						const hi = Number(popVal());
						const lo = Number(popVal());
						stack.push(lo + Math.random() * (hi - lo));
						break;
					}
					case Op.BIT_AND: {
						const b = Number(popVal()) | 0;
						const a = Number(popVal()) | 0;
						stack.push(a & b);
						break;
					}
					case Op.BIT_OR: {
						const b = Number(popVal()) | 0;
						const a = Number(popVal()) | 0;
						stack.push(a | b);
						break;
					}
					case Op.BIT_XOR: {
						const b = Number(popVal()) | 0;
						const a = Number(popVal()) | 0;
						stack.push(a ^ b);
						break;
					}
					case Op.BIT_NOT:
						stack.push(~(Number(popVal()) | 0));
						break;
					case Op.SHL: {
						const shift = Number(popVal()) | 0;
						const a = Number(popVal()) | 0;
						stack.push(a << shift);
						break;
					}
					case Op.SHR: {
						const shift = Number(popVal()) | 0;
						const a = Number(popVal()) | 0;
						stack.push(a >> shift);
						break;
					}
					case Op.STR_OP: {
						const opKind = String(readConst(readU16()));
						if (opKind === "upper") {
							stack.push(String(popVal()).toUpperCase());
						} else if (opKind === "lower") {
							stack.push(String(popVal()).toLowerCase());
						} else if (opKind === "trim") {
							stack.push(String(popVal()).trim());
						} else if (opKind === "len") {
							stack.push(String(popVal()).length);
						} else if (opKind === "concat") {
							const b = String(popVal());
							const a = String(popVal());
							stack.push(`${a}${b}`);
						} else if (opKind === "replace") {
							const repl = String(popVal());
							const search = String(popVal());
							const src = String(popVal());
							stack.push(search ? src.split(search).join(repl) : src);
						} else if (opKind === "contains") {
							const needle = String(popVal());
							const hay = String(popVal());
							stack.push(hay.includes(needle));
						} else if (opKind === "startsWith") {
							const prefix = String(popVal());
							const src = String(popVal());
							stack.push(src.startsWith(prefix));
						} else if (opKind === "endsWith") {
							const suffix = String(popVal());
							const src = String(popVal());
							stack.push(src.endsWith(suffix));
						} else if (opKind === "slice") {
							const endIdx = Number(popVal());
							const startIdx = Number(popVal());
							const src = String(popVal());
							stack.push(src.slice(startIdx, endIdx));
						} else {
							stack.push(String(popVal()));
						}
						break;
					}
					case Op.TO_NUM: {
						const v = Number(popVal());
						stack.push(Number.isFinite(v) ? v : 0);
						break;
					}
					case Op.TO_STR:
						stack.push(String(popVal()));
						break;
					case Op.TO_BOOL:
						stack.push(Boolean(popVal()));
						break;
					case Op.EQ: {
						const b = popVal();
						const a = popVal();
						stack.push(a === b);
						break;
					}
					case Op.NEQ: {
						const b = popVal();
						const a = popVal();
						stack.push(a !== b);
						break;
					}
					case Op.GT: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a > b);
						break;
					}
					case Op.LT: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a < b);
						break;
					}
					case Op.GTE: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a >= b);
						break;
					}
					case Op.LTE: {
						const b = Number(popVal());
						const a = Number(popVal());
						stack.push(a <= b);
						break;
					}
					case Op.JMP:
						pc = readU16();
						break;
					case Op.JMP_IF_FALSE: {
						const target = readU16();
						if (!popVal()) pc = target;
						break;
					}
					case Op.JMP_IF_TRUE: {
						const target = readU16();
						if (popVal()) pc = target;
						break;
					}
					case Op.CALL_SUB: {
						const target = readU16();
						if (callStack.length >= 64) {
							return { ok: false, cycles, stepsExecuted, trace, error: "VM call stack overflow (64)." };
						}
						callStack.push({ returnPc: pc, locals });
						locals = [];
						pc = target;
						break;
					}
					case Op.CALL_EXT: {
						const fnName = String(readConst(readU16()));
						const argc = code[pc++];
						const callArgs = new Array<RoutineBytecodeTypes.ConstValue>(argc);
						for (let i = argc - 1; i >= 0; i--) {
							callArgs[i] = popVal();
						}
						trace.push(`call_ext ${fnName}(${argc})`);
						const extRes = host.callExternal
							? host.callExternal(fnName, callArgs)
							: invokeTypedFallback(fnName, callArgs, host);
						if (!extRes.handled) {
							return {
								ok: false,
								cycles,
								stepsExecuted,
								trace,
								error: `Unhandled external extension "${fnName}".`,
							};
						}
						if (extRes.returnValue !== undefined) {
							stack.push(extRes.returnValue);
						}
						break;
					}
					case Op.RET: {
						if (callStack.length > 0) {
							const frame = callStack.pop()!;
							locals = frame.locals;
							pc = frame.returnPc;
						} else {
							const returnValue = stack.length > 0 ? stack[stack.length - 1] : undefined;
							return { ok: true, cycles, stepsExecuted, returnValue, stackTop: returnValue, trace };
						}
						break;
					}
					case Op.HALT: {
						const stackTop = stack.length > 0 ? stack[stack.length - 1] : undefined;
						return { ok: true, cycles, stepsExecuted, returnValue: stackTop, stackTop, trace };
					}
					case Op.PRINT: {
						const text = String(popVal());
						trace.push(`print: ${text}`);
						host.print?.(text);
						break;
					}
					default:
						return {
							ok: false,
							cycles,
							stepsExecuted,
							trace,
							error: `Illegal opcode 0x${(op as number).toString(16)} at pc=${pc - 1}.`,
						};
				}
			}

			const stackTop = stack.length > 0 ? stack[stack.length - 1] : undefined;
			return { ok: true, cycles, stepsExecuted, returnValue: stackTop, stackTop, trace };
		} catch (err) {
			return {
				ok: false,
				cycles,
				stepsExecuted,
				trace,
				error: (err as Error).message,
			};
		}
	}

	public static transpileStepsToSource(def: RoutineSystemTypes.SubroutineDefinition): string {
		if (def.sourceCode && def.sourceCode.trim().length > 0) {
			return def.sourceCode;
		}
		const entryName = def.id || "main";
		const lines: string[] = [`#entry ${entryName}`, "", `#subroutine ${entryName}`];
		let seq = 0;
		const fmtLiteral = (val: RoutineSystemTypes.RoutineSignalValue): string =>
			typeof val === "string" ? JSON.stringify(val) : String(val);
		const fmtSignalKey = (sig: string, scope?: RoutineSystemTypes.RoutineSignalScope): string => {
			if (
				sig.startsWith("@self.") ||
				sig.startsWith("@part.") ||
				sig.startsWith("@fixture.") ||
				sig.startsWith("local.") ||
				sig.startsWith("global.")
			) {
				return sig;
			}
			if (scope === "local") return `local.${sig}`;
			if (scope === "global") return `global.${sig}`;
			return def.contextMode === "part_local" ? `@self.${sig}` : sig;
		};

		const emitSteps = (steps: RoutineSystemTypes.RoutineStep[]) => {
			for (const s of steps) {
				switch (s.type) {
					case "set_signal": {
						lines.push(`\tload_const ${fmtLiteral(s.value)}`);
						lines.push(`\tsave_var ${fmtSignalKey(s.signal, s.scope)}`);
						break;
					}
					case "toggle_signal": {
						const k = fmtSignalKey(s.signal, s.scope);
						lines.push(`\tload_var ${k}`);
						lines.push("\tnot");
						lines.push(`\tsave_var ${k}`);
						break;
					}
					case "math_op": {
						const k = fmtSignalKey(s.signal, s.scope);
						if (
							s.op === "add" ||
							s.op === "sub" ||
							s.op === "mul" ||
							s.op === "div" ||
							s.op === "mod" ||
							s.op === "pow" ||
							s.op === "min" ||
							s.op === "max"
						) {
							lines.push(`\tload_var ${k}`);
							lines.push(`\tload_const ${Number(s.value ?? 0)}`);
							lines.push(`\t${s.op}`);
							lines.push(`\tsave_var ${k}`);
						} else if (
							s.op === "abs" ||
							s.op === "round" ||
							s.op === "floor" ||
							s.op === "ceil" ||
							s.op === "sqrt" ||
							s.op === "sin" ||
							s.op === "cos"
						) {
							lines.push(`\tload_var ${k}`);
							lines.push(`\t${s.op}`);
							lines.push(`\tsave_var ${k}`);
						} else if (s.op === "clamp") {
							lines.push(`\tload_var ${k}`);
							lines.push(`\tload_const ${Number(s.min ?? 0)}`);
							lines.push(`\tload_const ${Number(s.max ?? 100)}`);
							lines.push("\tclamp");
							lines.push(`\tsave_var ${k}`);
						}
						break;
					}
					case "lerp_value": {
						lines.push(`\tload_const ${Number(s.from ?? 0)}`);
						lines.push(`\tload_const ${Number(s.to ?? 1)}`);
						lines.push(`\tload_const ${Number(s.t ?? 0.5)}`);
						lines.push("\tlerp");
						lines.push(`\tsave_var ${fmtSignalKey(s.signal, s.scope)}`);
						break;
					}
					case "string_op": {
						const k = fmtSignalKey(s.signal, s.scope);
						const targetKey = s.storeSignal ? fmtSignalKey(s.storeSignal, s.scope) : k;
						lines.push(`\tload_var ${k}`);
						if (s.op === "concat") {
							lines.push(`\tload_const ${JSON.stringify(s.argA ?? "")}`);
						} else if (s.op === "replace") {
							lines.push(`\tload_const ${JSON.stringify(s.argA ?? "")}`);
							lines.push(`\tload_const ${JSON.stringify(s.argB ?? "")}`);
						}
						lines.push(`\tstr_op ${JSON.stringify(s.op)}`);
						lines.push(`\tsave_var ${targetKey}`);
						break;
					}
					case "read_solver": {
						lines.push(`\tcall_ext "readSolver" ${JSON.stringify(s.query)} ${JSON.stringify(s.targetId ?? "")}`);
						lines.push(`\tsave_var ${fmtSignalKey(s.storeSignal, s.scope)}`);
						break;
					}
					case "rotate_object":
						lines.push(
							`\tcall_ext "rotateObject" ${JSON.stringify(s.targetId)} ${s.rotDeg?.[0] ?? 0} ${s.rotDeg?.[1] ?? 0} ${s.rotDeg?.[2] ?? 0} ${JSON.stringify(s.mode ?? "set")}`,
						);
						break;
					case "move_object":
						lines.push(
							`\tcall_ext "moveObject" ${JSON.stringify(s.targetId)} ${s.pos?.[0] ?? 0} ${s.pos?.[1] ?? 0} ${s.pos?.[2] ?? 0} ${JSON.stringify(s.mode ?? "set")}`,
						);
						break;
					case "scale_object":
						lines.push(
							`\tcall_ext "scaleObject" ${JSON.stringify(s.targetId)} ${s.scale?.[0] ?? 1} ${s.scale?.[1] ?? 1} ${s.scale?.[2] ?? 1} ${JSON.stringify(s.mode ?? "set")}`,
						);
						break;
					case "set_object_visible":
						lines.push(`\tcall_ext "setObjectVisible" ${JSON.stringify(s.targetId)} ${s.visible ? "true" : "false"}`);
						break;
					case "set_light_state":
						lines.push(
							`\tcall_ext "setLightState" ${JSON.stringify(s.targetId)} ${s.enabled ? "true" : "false"} ${JSON.stringify(s.colorHex ?? "")} ${s.intensity ?? -1}`,
						);
						break;
					case "set_material_prop":
						lines.push(
							`\tcall_ext "setMaterialProp" ${JSON.stringify(s.targetId)} ${JSON.stringify(s.property)} ${fmtLiteral(s.value)}`,
						);
						break;
					case "set_subpart_signal": {
						const k = fmtSignalKey(s.signal, s.scope ?? "local");
						lines.push(`\tload_const ${fmtLiteral(s.value)}`);
						lines.push(`\tsave_var ${k}`);
						break;
					}
					case "set_component_prop": {
						lines.push(
							`\tcall_ext "setComponentProp" ${JSON.stringify(s.targetId)} ${JSON.stringify(s.component)} ${JSON.stringify(s.property)} ${fmtLiteral(s.value)}`,
						);
						break;
					}
					case "play_sound":
						lines.push(`\tcall_ext "playSound" ${JSON.stringify(s.soundId)}`);
						break;
					case "stop_sound":
						lines.push(`\tcall_ext "stopSound" ${JSON.stringify(s.soundId)}`);
						break;
					case "set_breaker":
						lines.push(`\tcall_ext "setBreaker" ${s.on ? "true" : "false"}`);
						break;
					case "toggle_fixture_switch":
						lines.push(
							`\tcall_ext "toggleFixtureSwitch" ${JSON.stringify(s.fixtureId)} ${JSON.stringify(s.rocker ?? "left")}${s.state !== undefined ? ` ${s.state}` : ""}`,
						);
						break;
					case "hint":
						lines.push(`\tcall_ext "hint" ${JSON.stringify(s.message)} ${s.timeoutSec ?? 4}`);
						break;
					case "context_message":
						lines.push(
							`\tcall_ext "contextMessage" ${JSON.stringify(s.title ?? "Notice")} ${JSON.stringify(s.message)} ${JSON.stringify(s.buttonLabel ?? "Continue")}`,
						);
						break;
					case "emit_event":
						lines.push(
							`\tcall_ext "emitEvent" ${JSON.stringify(s.eventName)}${s.payload !== undefined ? ` ${fmtLiteral(s.payload)}` : ""}`,
						);
						break;
					case "set_timer":
						lines.push(
							`\tcall_ext "setTimer" ${JSON.stringify(s.timerId)} ${Math.max(25, Math.round((s.intervalSec ?? 1) * 1000))} ${JSON.stringify(s.routineId)} ${s.repeat ? "true" : "false"}`,
						);
						break;
					case "cancel_timer":
						lines.push(`\tcall_ext "cancelTimer" ${JSON.stringify(s.timerId)}`);
						break;
					case "camera_fx":
						lines.push(
							`\tcall_ext "cameraFx" ${JSON.stringify(s.fxKind)} ${s.intensity ?? 0.5} ${s.durationSec ?? 0.4}`,
						);
						break;
					case "complete_task":
						lines.push(`\tcall_ext "completeTask" ${JSON.stringify(s.taskId)}`);
						break;
					case "open_ui":
						lines.push(`\tcall_ext "openUi" ${JSON.stringify(s.screen)}`);
						break;
					case "set_ui_prop":
						lines.push(
							`\tcall_ext "setUiProp" ${JSON.stringify(s.uiId)} ${JSON.stringify(s.elementId)} ${JSON.stringify(s.property)} ${fmtLiteral(s.value)}`,
						);
						break;
					case "close_ui":
						lines.push(`\tcall_ext "closeUi" ${JSON.stringify(s.uiId)}`);
						break;
					case "set_time_of_day":
						lines.push(`\tcall_ext "setTimeOfDay" ${JSON.stringify(s.mode)}`);
						break;
					case "start_grandma_inspection":
						lines.push('\tcall_ext "startGrandmaInspection"');
						break;
					case "log_debug":
						lines.push(`\tcall_ext "logDebug" ${JSON.stringify(s.message)} ${JSON.stringify(s.channel ?? "debug")}`);
						break;
					case "call_subroutine":
						lines.push(`\tcall_sub ${JSON.stringify(s.routineId)}`);
						break;
					case "if": {
						const lblElse = `else_${++seq}`;
						const lblEnd = `endif_${seq}`;
						lines.push(`\tload_var ${fmtSignalKey(s.signal, s.scope)}`);
						lines.push(`\tload_const ${fmtLiteral(s.operand)}`);
						const cmpMap: Record<string, string> = {
							"==": "eq",
							"!=": "neq",
							">": "gt",
							">=": "gte",
							"<": "lt",
							"<=": "lte",
						};
						lines.push(`\t${cmpMap[s.operator] ?? "eq"}`);
						lines.push(`\tjmp_if_false @${lblElse}`);
						if (s.thenSteps) emitSteps(s.thenSteps);
						if (s.thenRoutine) lines.push(`\tcall_sub ${JSON.stringify(s.thenRoutine)}`);
						lines.push(`\tjmp @${lblEnd}`);
						lines.push(`${lblElse}:`);
						if (s.elseSteps) emitSteps(s.elseSteps);
						if (s.elseRoutine) lines.push(`\tcall_sub ${JSON.stringify(s.elseRoutine)}`);
						lines.push(`${lblEnd}:`);
						break;
					}
					case "repeat": {
						const idxKey = `@self.__rep_${++seq}`;
						const lblTop = `repTop_${seq}`;
						const lblDone = `repDone_${seq}`;
						const maxCount = Math.max(0, Math.min(32, Math.round(s.count ?? 0)));
						lines.push("\tload_const 0");
						lines.push(`\tsave_var ${idxKey}`);
						lines.push(`${lblTop}:`);
						lines.push(`\tload_var ${idxKey}`);
						lines.push(`\tload_const ${maxCount}`);
						lines.push("\tlt");
						lines.push(`\tjmp_if_false @${lblDone}`);
						if (s.steps) emitSteps(s.steps);
						if (s.routineId) lines.push(`\tcall_sub ${JSON.stringify(s.routineId)}`);
						lines.push(`\tload_var ${idxKey}`);
						lines.push("\tload_const 1");
						lines.push("\tadd");
						lines.push(`\tsave_var ${idxKey}`);
						lines.push(`\tjmp @${lblTop}`);
						lines.push(`${lblDone}:`);
						break;
					}
					case "while_loop": {
						const lblTop = `whileTop_${++seq}`;
						const lblDone = `whileDone_${seq}`;
						const guardKey = `@self.__wh_${seq}`;
						const maxIter = Math.max(1, Math.min(128, Math.round(s.maxIterations ?? 32)));
						const cmpMap: Record<string, string> = {
							"==": "eq",
							"!=": "neq",
							">": "gt",
							">=": "gte",
							"<": "lt",
							"<=": "lte",
						};
						lines.push("\tload_const 0");
						lines.push(`\tsave_var ${guardKey}`);
						lines.push(`${lblTop}:`);
						lines.push(`\tload_var ${guardKey}`);
						lines.push(`\tload_const ${maxIter}`);
						lines.push("\tlt");
						lines.push(`\tjmp_if_false @${lblDone}`);
						lines.push(`\tload_var ${fmtSignalKey(s.signal, s.scope)}`);
						lines.push(`\tload_const ${fmtLiteral(s.operand)}`);
						lines.push(`\t${cmpMap[s.operator] ?? "eq"}`);
						lines.push(`\tjmp_if_false @${lblDone}`);
						if (s.steps) emitSteps(s.steps);
						if (s.routineId) lines.push(`\tcall_sub ${JSON.stringify(s.routineId)}`);
						lines.push(`\tload_var ${guardKey}`);
						lines.push("\tload_const 1");
						lines.push("\tadd");
						lines.push(`\tsave_var ${guardKey}`);
						lines.push(`\tjmp @${lblTop}`);
						lines.push(`${lblDone}:`);
						break;
					}
					case "switch_case": {
						const lblEnd = `switchEnd_${++seq}`;
						const keyExpr = fmtSignalKey(s.signal, s.scope);
						for (let cIdx = 0; cIdx < s.cases.length; cIdx++) {
							const br = s.cases[cIdx];
							const lblNext = `caseNext_${seq}_${cIdx}`;
							lines.push(`\tload_var ${keyExpr}`);
							lines.push(`\tload_const ${fmtLiteral(br.value)}`);
							lines.push("\teq");
							lines.push(`\tjmp_if_false @${lblNext}`);
							if (br.steps) emitSteps(br.steps);
							if (br.routineId) lines.push(`\tcall_sub ${JSON.stringify(br.routineId)}`);
							lines.push(`\tjmp @${lblEnd}`);
							lines.push(`${lblNext}:`);
						}
						if (s.defaultSteps) emitSteps(s.defaultSteps);
						if (s.defaultRoutine) lines.push(`\tcall_sub ${JSON.stringify(s.defaultRoutine)}`);
						lines.push(`${lblEnd}:`);
						break;
					}
				}
			}
		};

		emitSteps(def.steps ?? []);
		lines.push("\tret");
		lines.push("#end");
		return lines.join("\n");
	}
}
