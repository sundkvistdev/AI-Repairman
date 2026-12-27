import { RoutineBytecodeTypes } from "./RoutineBytecodeTypes";
import type { RoutineSystemTypes } from "./RoutineSystemTypes";

const MAGIC_BYTES = [0x47, 0x48, 0x42, 0x43]; // "GHBC"
const FORMAT_VERSION = 1;
const UTF8_ENC = new TextEncoder();
const UTF8_DEC = new TextDecoder();

type Opcode = RoutineBytecodeTypes.Opcode;
const Op = RoutineBytecodeTypes.Opcode;

interface ParsedStatement {
	line: number;
	kind: "directive" | "label" | "instruction";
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
		let start = i;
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
		case Op.JMP:
		case Op.JMP_IF_FALSE:
		case Op.CALL_LOCAL:
		case Op.CALL_EXT:
		case Op.PLAY_SOUND:
			return 3; // u8 + u16
		case Op.SET_BREAKER:
			return 2; // u8 + u8
		case Op.SET_VISIBLE:
			return 4; // u8 + u16 + u8
		case Op.TOGGLE_FIXTURE:
			return 6; // u8 + u16 + u16 + u8
		case Op.HINT:
		case Op.READ_SOLVER:
			return 5; // u8 + u16 + u16
		case Op.CONTEXT_MSG:
			return 7; // u8 + u16 + u16 + u16
		case Op.ROTATE_OBJ:
		case Op.MOVE_OBJ:
			return 10; // u8 + 4*u16 + u8
		case Op.SET_COMP_PROP:
			return 9; // u8 + 4*u16
		default:
			return 1; // zero-operand stack instructions
	}
}

export class RoutineBytecode {
	public static readonly SAMPLE_PROGRAMS: Record<string, { label: string; source: string }> = {
		part_toggle_rotate: {
			label: "Part Toggle + Rotate (@self)",
			source: [
				"// Toggle local switch state and rotate hinge on interaction",
				"#routine part_toggle_rotate",
				"load_value @self.is_open",
				"not",
				"save_value @self.is_open",
				"load_value @self.is_open",
				"jmp_if_false @close_state",
				'rotate_object "@self" 0 90 0 set',
				'play_sound "switch_on"',
				'hint "Opened panel (90 deg)" 2.5',
				"return_value",
				"close_state:",
				'rotate_object "@self" 0 0 0 set',
				'play_sound "switch_off"',
				'hint "Closed panel (0 deg)" 2.5',
				"return_value",
			].join("\n"),
		},
		overcurrent_subroutine_check: {
			label: "Solver Load Check + Subroutine",
			source: [
				"// Reads live electrical load and warns when > 150W",
				"#routine check_house_load",
				'read_solver "total_watts" ""',
				"save_value @self.watts",
				"load_value @self.watts",
				"load_value 150",
				"gt",
				"jmp_if_false @load_ok",
				"call_routine warn_high_load",
				"return_value",
				"load_ok:",
				'hint "Electrical load nominal." 2',
				"return_value",
				"",
				"#subroutine warn_high_load",
				'play_sound "short_zap"',
				'print "High wattage detected"',
				'context_message "High Load Warning" "Circuit draw exceeds 150W!" "OK"',
				"return_value",
			].join("\n"),
		},
		counter_loop: {
			label: "Counter Loop & Math",
			source: [
				"// Sums 1..4 inside @self.total using a loop",
				"#routine sum_loop",
				"load_value 0",
				"save_value @self.total",
				"load_value 1",
				"save_value @self.i",
				"loop_top:",
				"load_value @self.i",
				"load_value 5",
				"lt",
				"jmp_if_false @loop_done",
				"load_value @self.total",
				"load_value @self.i",
				"add",
				"save_value @self.total",
				"load_value @self.i",
				"load_value 1",
				"add",
				"save_value @self.i",
				"jmp @loop_top",
				"loop_done:",
				"load_value @self.total",
				"print",
				"load_value @self.total",
				"return_value",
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
		}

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
		for (let i = 0; i < 4; i++) {
			if (bytes[i] !== MAGIC_BYTES[i]) {
				throw new Error("Invalid GHBC bytecode header.");
			}
		}
		let cursor = 4;
		const version = bytes[cursor++];
		if (version !== FORMAT_VERSION) {
			throw new Error(`Unsupported GHBC version ${version}.`);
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
			exports.push({ name, kind, offset });
		}

		const codeLen = readU32();
		const code = bytes.slice(cursor, cursor + codeLen);
		return { version, entryName, constants, code, labels, exports };
	}

	public static compile(source: string, fallbackEntryName = "main"): RoutineBytecodeTypes.CompileResult {
		const lines = source.split(/\r?\n/);
		const stmts: ParsedStatement[] = [];
		const errors: RoutineBytecodeTypes.CompileDiagnostic[] = [];

		for (let idx = 0; idx < lines.length; idx++) {
			const lineNum = idx + 1;
			const tokens = stripCommentsAndTokenizeLine(lines[idx]);
			if (tokens.length === 0) continue;

			const head = tokens[0];
			if (head === "#routine" || head === "#subroutine") {
				if (tokens.length < 2) {
					errors.push({ line: lineNum, severity: "error", message: `${head} requires a name.` });
					continue;
				}
				stmts.push({ line: lineNum, kind: "directive", name: head, args: tokens.slice(1) });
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
				// Label followed by inline instruction on the same line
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
		const exports: RoutineBytecodeTypes.CompiledExport[] = [];
		let entryName = fallbackEntryName;

		interface EmittedOp {
			line: number;
			op: Opcode;
			u16Args: number[];
			u8Args: number[];
			unresolvedTarget?: string;
			isCallRoutine?: boolean;
		}
		const ops: EmittedOp[] = [];
		let byteOffset = 0;

		const emit = (
			line: number,
			op: Opcode,
			u16Args: number[] = [],
			u8Args: number[] = [],
			unresolvedTarget?: string,
			isCallRoutine = false,
		) => {
			ops.push({ line, op, u16Args, u8Args, unresolvedTarget, isCallRoutine });
			byteOffset += getInstructionByteLength(op);
		};

		for (const st of stmts) {
			if (st.kind === "directive") {
				const targetName = normalizeLabelName(st.args[0]);
				const kind = st.name === "#routine" ? "routine" : "subroutine";
				if (kind === "routine" && exports.every((e) => e.kind !== "routine")) {
					entryName = targetName;
				}
				labels[targetName] = byteOffset;
				exports.push({ name: targetName, kind, offset: byteOffset });
				continue;
			}
			if (st.kind === "label") {
				if (labels[st.name] !== undefined) {
					errors.push({
						line: st.line,
						severity: "warning",
						message: `Duplicate label "${st.name}" overwritten.`,
					});
				}
				labels[st.name] = byteOffset;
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
				case "load_value": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "load_value requires a variable or literal." });
						break;
					}
					const parsed = parseLiteralToken(args[0]);
					if (parsed.isLiteral) {
						emit(st.line, Op.LOAD_CONST, [internConst(parsed.value)]);
					} else {
						emit(st.line, Op.LOAD_VAR, [internConst(String(parsed.value))]);
					}
					break;
				}
				case "save_value": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "save_value requires a target variable key." });
						break;
					}
					const keyLit = parseLiteralToken(args[0]);
					emit(st.line, Op.SAVE_VAR, [internConst(String(keyLit.value))]);
					break;
				}
				case "dup":
					emit(st.line, Op.DUP);
					break;
				case "pop":
					emit(st.line, Op.POP);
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
				case "jmp": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "jmp requires a target label." });
						break;
					}
					emit(st.line, Op.JMP, [0], [], normalizeLabelName(args[0]));
					break;
				}
				case "jmp_if_false": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "jmp_if_false requires a target label." });
						break;
					}
					emit(st.line, Op.JMP_IF_FALSE, [0], [], normalizeLabelName(args[0]));
					break;
				}
				case "call_routine": {
					if (args.length < 1) {
						errors.push({ line: st.line, severity: "error", message: "call_routine requires a subroutine or routine ID." });
						break;
					}
					const lit = parseLiteralToken(args[0]);
					const targetName = normalizeLabelName(String(lit.value));
					emit(st.line, Op.CALL_LOCAL, [0], [], targetName, true);
					break;
				}
				case "return_value":
				case "ret":
					emit(st.line, Op.RET);
					break;
				case "halt":
					emit(st.line, Op.HALT);
					break;
				case "print": {
					if (args.length >= 1) {
						const parsed = parseLiteralToken(args[0]);
						if (parsed.isLiteral) {
							emit(st.line, Op.LOAD_CONST, [internConst(parsed.value)]);
						} else {
							emit(st.line, Op.LOAD_VAR, [internConst(String(parsed.value))]);
						}
					}
					emit(st.line, Op.PRINT);
					break;
				}
				case "rotate_object": {
					const target = String(parseLiteralToken(args[0] ?? '"@self"').value);
					const rx = parseNumberArg(args[1], 0);
					const ry = parseNumberArg(args[2], 0);
					const rz = parseNumberArg(args[3], 0);
					const mode = args[4]?.toLowerCase() === "add" ? 1 : 0;
					emit(
						st.line,
						Op.ROTATE_OBJ,
						[internConst(target), internConst(rx), internConst(ry), internConst(rz)],
						[mode],
					);
					break;
				}
				case "move_object": {
					const target = String(parseLiteralToken(args[0] ?? '"@self"').value);
					const x = parseNumberArg(args[1], 0);
					const y = parseNumberArg(args[2], 0);
					const z = parseNumberArg(args[3], 0);
					const mode = args[4]?.toLowerCase() === "add" ? 1 : 0;
					emit(
						st.line,
						Op.MOVE_OBJ,
						[internConst(target), internConst(x), internConst(y), internConst(z)],
						[mode],
					);
					break;
				}
				case "set_object_visible": {
					const target = String(parseLiteralToken(args[0] ?? '"@self"').value);
					const visible = parseBoolArg(args[1], true) ? 1 : 0;
					emit(st.line, Op.SET_VISIBLE, [internConst(target)], [visible]);
					break;
				}
				case "play_sound": {
					const soundId = String(parseLiteralToken(args[0] ?? '"switch_on"').value);
					emit(st.line, Op.PLAY_SOUND, [internConst(soundId)]);
					break;
				}
				case "set_breaker": {
					const on = parseBoolArg(args[0], true) ? 1 : 0;
					emit(st.line, Op.SET_BREAKER, [], [on]);
					break;
				}
				case "toggle_fixture_switch": {
					const fixtureId = String(parseLiteralToken(args[0] ?? '"@fixture"').value);
					const rocker = String(parseLiteralToken(args[1] ?? '"left"').value);
					const stateFlag =
						args[2] === undefined ? 0 : parseBoolArg(args[2], true) ? 2 : 1;
					emit(
						st.line,
						Op.TOGGLE_FIXTURE,
						[internConst(fixtureId), internConst(rocker)],
						[stateFlag],
					);
					break;
				}
				case "hint": {
					const msg = String(parseLiteralToken(args[0] ?? '""').value);
					const sec = parseNumberArg(args[1], 4);
					emit(st.line, Op.HINT, [internConst(msg), internConst(sec)]);
					break;
				}
				case "context_message": {
					const title = String(parseLiteralToken(args[0] ?? '"Notice"').value);
					const msg = String(parseLiteralToken(args[1] ?? '""').value);
					const btn = String(parseLiteralToken(args[2] ?? '"Continue"').value);
					emit(st.line, Op.CONTEXT_MSG, [internConst(title), internConst(msg), internConst(btn)]);
					break;
				}
				case "read_solver": {
					const query = String(parseLiteralToken(args[0] ?? '"total_watts"').value);
					const target = String(parseLiteralToken(args[1] ?? '""').value);
					emit(st.line, Op.READ_SOLVER, [internConst(query), internConst(target)]);
					break;
				}
				case "set_component_prop": {
					const target = String(parseLiteralToken(args[0] ?? '"@self"').value);
					const comp = String(parseLiteralToken(args[1] ?? '"Transform"').value);
					const prop = String(parseLiteralToken(args[2] ?? '"visible"').value);
					const val = parseLiteralToken(args[3] ?? "true").value;
					emit(st.line, Op.SET_COMP_PROP, [
						internConst(target),
						internConst(comp),
						internConst(prop),
						internConst(val),
					]);
					break;
				}
				default:
					errors.push({
						line: st.line,
						severity: "error",
						message: `Unknown instruction "${st.name}".`,
					});
					break;
			}
		}

		// Pass 2: resolve labels & local/external routine calls
		for (const item of ops) {
			if (!item.unresolvedTarget) continue;
			const targetOffset = labels[item.unresolvedTarget];
			if (targetOffset !== undefined) {
				item.u16Args[0] = targetOffset;
			} else if (item.isCallRoutine) {
				// Convert to external routine call
				item.op = Op.CALL_EXT;
				item.u16Args[0] = internConst(item.unresolvedTarget);
			} else {
				errors.push({
					line: item.line,
					severity: "error",
					message: `Unresolved jump label "@${item.unresolvedTarget}".`,
				});
			}
		}

		// Pack code buffer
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

		const program: RoutineBytecodeTypes.CompiledProgram = {
			version: FORMAT_VERSION,
			entryName,
			constants,
			code,
			labels,
			exports,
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
			const arr = offsetToLabels.get(off) ?? [];
			arr.push(name);
			offsetToLabels.set(off, arr);
		}
		const exportByOffset = new Map<number, RoutineBytecodeTypes.CompiledExport[]>();
		for (const exp of program.exports) {
			const arr = exportByOffset.get(exp.offset) ?? [];
			arr.push(exp);
			exportByOffset.set(exp.offset, arr);
		}

		const lines: string[] = [
			`; GHBC v${program.version} | entry="${program.entryName}" | consts=${program.constants.length} | code=${program.code.length}B`,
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
					lines.push(`; === #${exp.kind} ${exp.name} ===`);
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
					lines.push(`  ${addrStr}: LOAD_CONST   ${fmtConst(readU16())}`);
					break;
				case Op.LOAD_VAR:
					lines.push(`  ${addrStr}: LOAD_VAR     ${fmtVar(readU16())}`);
					break;
				case Op.SAVE_VAR:
					lines.push(`  ${addrStr}: SAVE_VAR     ${fmtVar(readU16())}`);
					break;
				case Op.DUP:
					lines.push(`  ${addrStr}: DUP`);
					break;
				case Op.POP:
					lines.push(`  ${addrStr}: POP`);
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
				case Op.JMP:
					lines.push(`  ${addrStr}: JMP          ${fmtAddr(readU16())}`);
					break;
				case Op.JMP_IF_FALSE:
					lines.push(`  ${addrStr}: JMP_IF_FALSE ${fmtAddr(readU16())}`);
					break;
				case Op.CALL_LOCAL:
					lines.push(`  ${addrStr}: CALL_LOCAL   ${fmtAddr(readU16())}`);
					break;
				case Op.CALL_EXT:
					lines.push(`  ${addrStr}: CALL_EXT     ${fmtConst(readU16())}`);
					break;
				case Op.RET:
					lines.push(`  ${addrStr}: RET`);
					break;
				case Op.HALT:
					lines.push(`  ${addrStr}: HALT`);
					break;
				case Op.PRINT:
					lines.push(`  ${addrStr}: PRINT`);
					break;
				case Op.ROTATE_OBJ: {
					const t = fmtConst(readU16());
					const x = fmtConst(readU16());
					const y = fmtConst(readU16());
					const z = fmtConst(readU16());
					const mode = code[pc++] === 1 ? "add" : "set";
					lines.push(`  ${addrStr}: ROTATE_OBJ   ${t} [${x}, ${y}, ${z}] (${mode})`);
					break;
				}
				case Op.MOVE_OBJ: {
					const t = fmtConst(readU16());
					const x = fmtConst(readU16());
					const y = fmtConst(readU16());
					const z = fmtConst(readU16());
					const mode = code[pc++] === 1 ? "add" : "set";
					lines.push(`  ${addrStr}: MOVE_OBJ     ${t} [${x}, ${y}, ${z}] (${mode})`);
					break;
				}
				case Op.SET_VISIBLE: {
					const t = fmtConst(readU16());
					const v = code[pc++] !== 0;
					lines.push(`  ${addrStr}: SET_VISIBLE  ${t} = ${v}`);
					break;
				}
				case Op.PLAY_SOUND:
					lines.push(`  ${addrStr}: PLAY_SOUND   ${fmtConst(readU16())}`);
					break;
				case Op.SET_BREAKER:
					lines.push(`  ${addrStr}: SET_BREAKER  ${code[pc++] !== 0}`);
					break;
				case Op.TOGGLE_FIXTURE: {
					const f = fmtConst(readU16());
					const r = fmtConst(readU16());
					const s = code[pc++];
					const sLbl = s === 0 ? "toggle" : s === 1 ? "off" : "on";
					lines.push(`  ${addrStr}: TOGGLE_FIX   ${f} (${r}, ${sLbl})`);
					break;
				}
				case Op.HINT: {
					const m = fmtConst(readU16());
					const sec = fmtConst(readU16());
					lines.push(`  ${addrStr}: HINT         ${m} (${sec}s)`);
					break;
				}
				case Op.CONTEXT_MSG: {
					const t = fmtConst(readU16());
					const m = fmtConst(readU16());
					const b = fmtConst(readU16());
					lines.push(`  ${addrStr}: CONTEXT_MSG  ${t} | ${m} [${b}]`);
					break;
				}
				case Op.READ_SOLVER: {
					const q = fmtConst(readU16());
					const t = fmtConst(readU16());
					lines.push(`  ${addrStr}: READ_SOLVER  ${q} (${t})`);
					break;
				}
				case Op.SET_COMP_PROP: {
					const t = fmtConst(readU16());
					const c = fmtConst(readU16());
					const p = fmtConst(readU16());
					const v = fmtConst(readU16());
					lines.push(`  ${addrStr}: SET_COMP_PROP ${t}.${c}.${p} = ${v}`);
					break;
				}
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
		const callStack: number[] = [];
		const trace: string[] = [];

		let pc = 0;
		if (entrySubroutineName && program.labels[entrySubroutineName] !== undefined) {
			pc = program.labels[entrySubroutineName];
		} else {
			const entryExp = program.exports.find((e) => e.name === program.entryName && e.kind === "routine");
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
					case Op.LOAD_CONST: {
						stack.push(readConst(readU16()));
						break;
					}
					case Op.LOAD_VAR: {
						const key = String(readConst(readU16()));
						const loaded = host.loadVar(key);
						stack.push(loaded !== undefined ? loaded : false);
						break;
					}
					case Op.SAVE_VAR: {
						const key = String(readConst(readU16()));
						const val = popVal();
						host.saveVar(key, val);
						break;
					}
					case Op.DUP: {
						const top = stack.length > 0 ? stack[stack.length - 1] : 0;
						stack.push(top);
						break;
					}
					case Op.POP: {
						popVal();
						break;
					}
					case Op.NOT: {
						stack.push(!Boolean(popVal()));
						break;
					}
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
					case Op.JMP: {
						pc = readU16();
						break;
					}
					case Op.JMP_IF_FALSE: {
						const target = readU16();
						const cond = popVal();
						if (!cond) pc = target;
						break;
					}
					case Op.CALL_LOCAL: {
						const target = readU16();
						if (callStack.length >= 64) {
							return { ok: false, cycles, stepsExecuted, trace, error: "VM call stack overflow (64)." };
						}
						callStack.push(pc);
						pc = target;
						break;
					}
					case Op.CALL_EXT: {
						const id = String(readConst(readU16()));
						const extRes = host.callExternalRoutine?.(id);
						if (extRes && extRes.returnValue !== undefined) {
							stack.push(extRes.returnValue);
						}
						trace.push(`call_ext ${id}`);
						break;
					}
					case Op.RET: {
						if (callStack.length > 0) {
							pc = callStack.pop()!;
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
						const val = popVal();
						const text = String(val);
						trace.push(`print: ${text}`);
						host.print?.(text);
						break;
					}
					case Op.ROTATE_OBJ: {
						const target = String(readConst(readU16()));
						const rx = Number(readConst(readU16()));
						const ry = Number(readConst(readU16()));
						const rz = Number(readConst(readU16()));
						const mode = code[pc++] === 1 ? "add" : "set";
						host.rotateObject?.(target, [rx, ry, rz], mode);
						break;
					}
					case Op.MOVE_OBJ: {
						const target = String(readConst(readU16()));
						const x = Number(readConst(readU16()));
						const y = Number(readConst(readU16()));
						const z = Number(readConst(readU16()));
						const mode = code[pc++] === 1 ? "add" : "set";
						host.moveObject?.(target, [x, y, z], mode);
						break;
					}
					case Op.SET_VISIBLE: {
						const target = String(readConst(readU16()));
						const visible = code[pc++] !== 0;
						host.setObjectVisible?.(target, visible);
						break;
					}
					case Op.PLAY_SOUND: {
						const soundId = String(readConst(readU16()));
						host.playSound?.(soundId);
						break;
					}
					case Op.SET_BREAKER: {
						const on = code[pc++] !== 0;
						host.setBreaker?.(on);
						break;
					}
					case Op.TOGGLE_FIXTURE: {
						const fixId = String(readConst(readU16()));
						const rocker = String(readConst(readU16())) as "left" | "right" | "both";
						const flag = code[pc++];
						const state = flag === 0 ? undefined : flag === 2;
						host.toggleFixtureSwitch?.(fixId, rocker || "left", state);
						break;
					}
					case Op.HINT: {
						const msg = String(readConst(readU16()));
						const sec = Number(readConst(readU16()));
						host.hint?.(msg, sec > 0 ? sec : 4);
						break;
					}
					case Op.CONTEXT_MSG: {
						const title = String(readConst(readU16()));
						const msg = String(readConst(readU16()));
						const btn = String(readConst(readU16()));
						host.contextMessage?.(title, msg, btn);
						break;
					}
					case Op.READ_SOLVER: {
						const query = String(readConst(readU16()));
						const target = String(readConst(readU16()));
						const val = host.readSolver ? host.readSolver(query, target || undefined) : 0;
						stack.push(val);
						break;
					}
					case Op.SET_COMP_PROP: {
						const target = String(readConst(readU16()));
						const comp = String(readConst(readU16()));
						const prop = String(readConst(readU16()));
						const val = readConst(readU16());
						host.setComponentProp?.(target, comp, prop, val);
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
		const lines: string[] = [`#routine ${def.id || "main"}`];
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
						lines.push(`load_value ${fmtLiteral(s.value)}`);
						lines.push(`save_value ${fmtSignalKey(s.signal, s.scope)}`);
						break;
					}
					case "toggle_signal": {
						const k = fmtSignalKey(s.signal, s.scope);
						lines.push(`load_value ${k}`);
						lines.push("not");
						lines.push(`save_value ${k}`);
						break;
					}
					case "math_op": {
						const k = fmtSignalKey(s.signal, s.scope);
						if (s.op === "add" || s.op === "sub" || s.op === "mul" || s.op === "div") {
							lines.push(`load_value ${k}`);
							lines.push(`load_value ${Number(s.value ?? 0)}`);
							lines.push(s.op);
							lines.push(`save_value ${k}`);
						}
						break;
					}
					case "read_solver": {
						lines.push(`read_solver ${JSON.stringify(s.query)} ${JSON.stringify(s.targetId ?? "")}`);
						lines.push(`save_value ${fmtSignalKey(s.storeSignal, s.scope)}`);
						break;
					}
					case "rotate_object":
						lines.push(
							`rotate_object ${JSON.stringify(s.targetId)} ${s.rotDeg?.[0] ?? 0} ${s.rotDeg?.[1] ?? 0} ${s.rotDeg?.[2] ?? 0} ${s.mode ?? "set"}`,
						);
						break;
					case "move_object":
						lines.push(
							`move_object ${JSON.stringify(s.targetId)} ${s.pos?.[0] ?? 0} ${s.pos?.[1] ?? 0} ${s.pos?.[2] ?? 0} ${s.mode ?? "set"}`,
						);
						break;
					case "set_object_visible":
						lines.push(`set_object_visible ${JSON.stringify(s.targetId)} ${s.visible ? "true" : "false"}`);
						break;
					case "set_subpart_signal": {
						const k = fmtSignalKey(s.signal, s.scope ?? "local");
						lines.push(`load_value ${fmtLiteral(s.value)}`);
						lines.push(`save_value ${k}`);
						break;
					}
					case "set_component_prop": {
						lines.push(
							`set_component_prop ${JSON.stringify(s.targetId)} ${JSON.stringify(s.component)} ${JSON.stringify(s.property)} ${fmtLiteral(s.value)}`,
						);
						break;
					}
					case "play_sound":
						lines.push(`play_sound ${JSON.stringify(s.soundId)}`);
						break;
					case "set_breaker":
						lines.push(`set_breaker ${s.on ? "true" : "false"}`);
						break;
					case "toggle_fixture_switch":
						lines.push(
							`toggle_fixture_switch ${JSON.stringify(s.fixtureId)} ${JSON.stringify(s.rocker ?? "left")}${s.state !== undefined ? ` ${s.state}` : ""}`,
						);
						break;
					case "hint":
						lines.push(`hint ${JSON.stringify(s.message)} ${s.timeoutSec ?? 4}`);
						break;
					case "context_message":
						lines.push(
							`context_message ${JSON.stringify(s.title ?? "Information")} ${JSON.stringify(s.message)} ${JSON.stringify(s.buttonLabel ?? "Continue")}`,
						);
						break;
					case "call_subroutine":
						lines.push(`call_routine ${JSON.stringify(s.routineId)}`);
						break;
					case "if": {
						const lblElse = `else_${++seq}`;
						const lblEnd = `endif_${seq}`;
						lines.push(`load_value ${fmtSignalKey(s.signal, s.scope)}`);
						lines.push(`load_value ${fmtLiteral(s.operand)}`);
						const cmpMap: Record<string, string> = {
							"==": "eq",
							"!=": "neq",
							">": "gt",
							">=": "gte",
							"<": "lt",
							"<=": "lte",
						};
						lines.push(cmpMap[s.operator] ?? "eq");
						lines.push(`jmp_if_false @${lblElse}`);
						if (s.thenSteps) emitSteps(s.thenSteps);
						if (s.thenRoutine) lines.push(`call_routine ${JSON.stringify(s.thenRoutine)}`);
						lines.push(`jmp @${lblEnd}`);
						lines.push(`${lblElse}:`);
						if (s.elseSteps) emitSteps(s.elseSteps);
						if (s.elseRoutine) lines.push(`call_routine ${JSON.stringify(s.elseRoutine)}`);
						lines.push(`${lblEnd}:`);
						break;
					}
					case "repeat": {
						const idxKey = `@self.__rep_${++seq}`;
						const lblTop = `rep_top_${seq}`;
						const lblDone = `rep_done_${seq}`;
						const maxCount = Math.max(0, Math.min(32, Math.round(s.count ?? 0)));
						lines.push("load_value 0");
						lines.push(`save_value ${idxKey}`);
						lines.push(`${lblTop}:`);
						lines.push(`load_value ${idxKey}`);
						lines.push(`load_value ${maxCount}`);
						lines.push("lt");
						lines.push(`jmp_if_false @${lblDone}`);
						if (s.steps) emitSteps(s.steps);
						if (s.routineId) lines.push(`call_routine ${JSON.stringify(s.routineId)}`);
						lines.push(`load_value ${idxKey}`);
						lines.push("load_value 1");
						lines.push("add");
						lines.push(`save_value ${idxKey}`);
						lines.push(`jmp @${lblTop}`);
						lines.push(`${lblDone}:`);
						break;
					}
				}
			}
		};

		emitSteps(def.steps ?? []);
		lines.push("return_value");
		return lines.join("\n");
	}
}
