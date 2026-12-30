import test from "node:test";
import assert from "node:assert/strict";
import { RoutineBytecode } from "./RoutineBytecode";
import { RoutineBytecodeTypes } from "./RoutineBytecodeTypes";
import { RoutineSystem } from "./RoutineSystem";

test("RoutineBytecode compiles, serializes/deserializes, and disassembles GHRB v3 stack + control-flow opcodes", () => {
	const src = RoutineBytecode.SAMPLE_PROGRAMS.counter_loop.source;
	const res = RoutineBytecode.compile(src);
	assert.equal(res.ok, true);
	assert.ok(res.program);
	assert.ok(res.bytecode.length > 16);
	assert.equal(res.program.version, 3);
	assert.equal(res.program.entryName, "sumLoop");

	const raw = RoutineBytecode.base64ToBytes(res.bytecodeB64);
	assert.equal(raw[4], 3);
	const decoded = RoutineBytecode.deserializeProgram(raw);
	assert.equal(decoded.entryName, "sumLoop");
	assert.deepEqual(Array.from(decoded.code), Array.from(res.program.code));

	const disasm = RoutineBytecode.disassemble(decoded);
	assert.match(disasm, /GHRB v3/);
	assert.match(disasm, /LOAD_CONST/);
	assert.match(disasm, /LOAD_LOCAL/);
	assert.match(disasm, /JMP_IF_FALSE/);
	assert.match(disasm, /RET/);
});

test("RoutineBytecode VM computes sum 1..4 = 10 using local frame slots", () => {
	const src = RoutineBytecode.SAMPLE_PROGRAMS.counter_loop.source;
	const compiled = RoutineBytecode.compile(src);
	assert.ok(compiled.program);

	const vars = new Map<string, RoutineBytecodeTypes.ConstValue>();
	const prints: string[] = [];
	const execRes = RoutineBytecode.executeVm(compiled.program, {
		loadVar: (k) => vars.get(k),
		saveVar: (k, v) => vars.set(k, v),
		print: (msg) => prints.push(msg),
	});

	assert.equal(execRes.ok, true);
	assert.equal(execRes.returnValue, 10);
	assert.deepEqual(prints, ["10"]);
});

test("RoutineBytecode supports #subroutine calls, CALL_EXT host dispatch, and RoutineSystem integration", () => {
	const src = RoutineBytecode.SAMPLE_PROGRAMS.overcurrent_subroutine_check.source;
	const compiled = RoutineBytecode.compile(src);
	assert.equal(compiled.ok, true);
	assert.match(compiled.disassembly, /CALL_EXT/);
	assert.match(compiled.disassembly, /CALL_SUB/);

	const hints: string[] = [];
	const sounds: string[] = [];
	const ctxMsgs: string[] = [];

	const sys = new RoutineSystem({
		querySolver: (q) => (q === "totalWatts" ? 220 : 0),
		onHint: (h) => hints.push(h.message),
		onContextMessage: (c) => ctxMsgs.push(c.message),
		playSound: (s) => sounds.push(s),
	});
	void hints;

	sys.registerInlineRoutine({
		id: "testVmRoutine",
		name: "VM Load Check",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: src,
		bytecodeB64: compiled.bytecodeB64,
		steps: [],
		isCustom: true,
	});

	const run = sys.executeRoutine("testVmRoutine", undefined, 0, {
		partInstanceId: "breaker_sub_1",
	});
	assert.equal(run.ok, true);
	assert.ok(run.stepsExecuted > 5);
	assert.deepEqual(sounds, ["short_zap"]);
	assert.deepEqual(ctxMsgs, ["Circuit draw exceeds 150W!"]);
	assert.equal(sys.getScopedSignal("part:breaker_sub_1", "watts"), 220);
});

test("RoutineBytecode enforces #subroutine/#end structure, intra-subroutine jumps, and diagnostics", () => {
	const bad = RoutineBytecode.compile(`
#entry broken
#subroutine broken
	load_var 1
	unknown_instr 42
	jmp @missingLabel
#end
`);
	assert.equal(bad.ok, false);
	assert.equal(bad.errors.length, 2);
	assert.equal(bad.errors[0].line, 5);
	assert.equal(bad.errors[1].line, 6);

	const unclosed = RoutineBytecode.compile(`
#entry openOnly
#subroutine openOnly
	load_const 1
	ret
`);
	assert.equal(unclosed.ok, false);
	assert.match(unclosed.errors[0].message, /Unclosed #subroutine/);

	const crossJump = RoutineBytecode.compile(`
#entry firstSub
#subroutine firstSub
	jmp @insideSecond
	ret
#end
#subroutine secondSub
insideSecond:
	ret
#end
`);
	assert.equal(crossJump.ok, false);
	assert.match(crossJump.errors[0].message, /intra-subroutine jumps only/);

	const outsideCode = RoutineBytecode.compile(`
	load_const 1
#subroutine orphan
	ret
#end
`);
	assert.equal(outsideCode.ok, false);
	assert.match(outsideCode.errors[0].message, /must appear inside a #subroutine/);
});

test("RoutineBytecode executes expanded VM opcodes (stack, bitwise, math, HAS_VAR/DEL_VAR, CALL_EXT)", () => {
	const src = [
		"#entry vmOpsTest",
		"",
		"#subroutine vmOpsTest",
		"\tload_const 12",
		"\tload_const 10",
		"\tbit_and",
		"\tload_const 2",
		"\tshl",
		"\tneg",
		"\tabs",
		"\tsave_var bitResult",
		"\thas_var bitResult",
		"\tsave_var hasBitResult",
		"\tload_var bitResult",
		"\tdel_var bitResult",
		"\thas_var bitResult",
		"\tsave_var afterDelete",
		"\tload_const 10",
		"\tload_const 20",
		"\tswap",
		"\tsub",
		"\tsave_var swapDiff",
		"\tload_const 1",
		"\tload_const 2",
		"\tload_const 3",
		"\trot",
		"\tstack_depth",
		"\tsave_var depthBeforeExt",
		"\tpop",
		"\tpop",
		"\tpop",
		'\tcall_ext "customHook" 7 8',
		"\tsave_var extOut",
		"\tload_const true",
		"\tjmp_if_true @okPath",
		"\tload_const 0",
		"\tret",
		"okPath:",
		"\tload_var extOut",
		"\tret",
		"#end",
	].join("\n");

	const compiled = RoutineBytecode.compile(src);
	assert.equal(compiled.ok, true);
	assert.ok(compiled.program);

	const vars = new Map<string, RoutineBytecodeTypes.ConstValue>();
	const extCalls: Array<{ fn: string; args: RoutineBytecodeTypes.ConstValue[] }> = [];
	const vmRes = RoutineBytecode.executeVm(compiled.program, {
		loadVar: (k) => vars.get(k),
		saveVar: (k, v) => vars.set(k, v),
		deleteVar: (k) => {
			vars.delete(k);
		},
		callExternal: (fn, args) => {
			extCalls.push({ fn, args });
			if (fn === "customHook") {
				return { handled: true, returnValue: Number(args[0]) + Number(args[1]) };
			}
			return { handled: false };
		},
	});

	assert.equal(vmRes.ok, true);
	assert.equal(vmRes.returnValue, 15);
	assert.equal(vars.get("hasBitResult"), true);
	assert.equal(vars.get("afterDelete"), false);
	assert.equal(vars.get("bitResult"), undefined);
	assert.equal(vars.get("swapDiff"), 10);
	assert.equal(vars.get("depthBeforeExt"), 4);
	assert.deepEqual(extCalls, [{ fn: "customHook", args: [7, 8] }]);
});

test("RoutineBytecode transpiles visual steps cleanly and invokes otherRoutine.subRoutine across VMs", () => {
	const visualSrc = RoutineBytecode.transpileStepsToSource({
		id: "visDoor",
		name: "Visual Door",
		contextMode: "part_local",
		steps: [
			{ type: "set_signal", signal: "@self.door.handle.lamp", value: true },
			{ type: "call_subroutine", routineId: "libMod.announce" },
		],
	});
	const compiledVis = RoutineBytecode.compile(visualSrc, "visDoor");
	assert.equal(compiledVis.ok, true);

	const hints: string[] = [];
	const sys = new RoutineSystem({
		onHint: (h) => hints.push(h.message),
	});
	sys.registerInlineRoutine({
		id: "libMod",
		name: "Library Module",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: [
			"#entry libMod",
			"#subroutine libMod",
			"\tret",
			"#end",
			"#subroutine announce",
			"\tload_const 42",
			"\tret",
			"#end",
		].join("\n"),
		steps: [],
	});
	sys.registerInlineRoutine({
		id: "vmCaller",
		name: "VM Caller",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: [
			"#entry vmCaller",
			"#subroutine vmCaller",
			'\tcall_sub "libMod.announce"',
			"\tsave_var @self.door.handle.result",
			"\tret",
			"#end",
		].join("\n"),
		steps: [],
	});

	const r = sys.executeRoutine("vmCaller", undefined, 0, { partInstanceId: "p9" });
	assert.equal(r.ok, true);
	assert.equal(sys.getScopedSignal("part:p9", "door.handle.result"), 42);
	void hints;
});

test("RoutineBytecode GHRB v3 embeds routine metadata in standalone .rb binaries and supports math/string/flow opcodes", () => {
	const src = [
		"#entry v3Demo",
		"#subroutine v3Demo",
		"\tload_const 9",
		"\tsqrt",
		"\tsave_var rootVal",
		'\tload_const "repair"',
		'\tload_const "Ok"',
		'\tstr_op "concat"',
		'\tstr_op "upper"',
		"\tsave_var labelVal",
		"\tret",
		"#end",
	].join("\n");

	const compiled = RoutineBytecode.compile(src, "v3Demo", {
		id: "v3Demo",
		name: "V3 Standalone Binary",
		description: "Compiled GHRB v3 test",
		contextMode: "part_local",
		contextPartId: "street_light",
		defaultSignals: { rootVal: 0, labelVal: "none" },
	});
	assert.equal(compiled.ok, true);
	assert.ok(compiled.program);

	const rawBytes = RoutineBytecode.base64ToBytes(compiled.bytecodeB64);
	assert.equal(rawBytes[4], 3);
	const decoded = RoutineBytecode.deserializeProgram(rawBytes);
	assert.equal(decoded.metadata?.id, "v3Demo");
	assert.equal(decoded.metadata?.name, "V3 Standalone Binary");
	assert.equal(decoded.metadata?.contextMode, "part_local");
	assert.equal(decoded.metadata?.contextPartId, "street_light");
	assert.deepEqual(decoded.metadata?.defaultSignals, { rootVal: 0, labelVal: "none" });

	const vars = new Map<string, RoutineBytecodeTypes.ConstValue>();
	const execRes = RoutineBytecode.executeVm(decoded, {
		loadVar: (k) => vars.get(k),
		saveVar: (k, v) => vars.set(k, v),
	});
	assert.equal(execRes.ok, true);
	assert.equal(vars.get("rootVal"), 3);
	assert.equal(vars.get("labelVal"), "REPAIROK");
});

test("RoutineSourceCodec round-trips .rout headers/source and enforces exclusive storage normalization", async () => {
	const { RoutineSourceCodec } = await import("./RoutineSourceCodec");
	const sampleDef = {
		id: "codecRoundtrip",
		name: "Codec Roundtrip",
		description: "Tests .rout parsing and exclusive storage",
		contextMode: "part_local" as const,
		contextPartId: "wall_switch_1",
		defaultSignals: { count: 2, active: true },
		steps: [
			{ type: "set_signal" as const, signal: "@self.active", value: false },
			{ type: "math_op" as const, signal: "count", op: "pow" as const, value: 3 },
		],
	};

	const routText = RoutineSourceCodec.serializeToRoutSource(sampleDef);
	assert.match(routText, /#meta id "codecRoundtrip"/);
	assert.match(routText, /#default count 2/);
	assert.match(routText, /#subroutine codecRoundtrip/);
	assert.match(routText, /#end/);

	const parsed = RoutineSourceCodec.parseRoutSource(routText, "fallbackId", "samsoft.ghr.content");
	assert.equal(parsed.id, "codecRoundtrip");
	assert.equal(parsed.packageId, "samsoft.ghr.content");
	assert.equal(parsed.storageMode, "source");
	assert.equal(parsed.bytecodeB64, undefined);
	assert.equal(parsed.defaultSignals?.count, 2);

	const asBytecode = RoutineSourceCodec.normalizeExclusiveRoutineStorage(parsed, "bytecode");
	assert.equal(asBytecode.storageMode, "bytecode");
	assert.ok(asBytecode.bytecodeB64);
	assert.equal(asBytecode.sourceCode, undefined);

	const asNone = RoutineSourceCodec.normalizeExclusiveRoutineStorage(asBytecode, "none");
	assert.equal(asNone.storageMode, "none");
	assert.equal(asNone.sourceCode, undefined);
	assert.equal(asNone.bytecodeB64, undefined);
});
