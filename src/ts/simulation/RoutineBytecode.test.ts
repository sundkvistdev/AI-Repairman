import test from "node:test";
import assert from "node:assert/strict";
import { RoutineBytecode } from "./RoutineBytecode";
import { RoutineBytecodeTypes } from "./RoutineBytecodeTypes";
import { RoutineSystem } from "./RoutineSystem";

test("RoutineBytecode compiles, serializes/deserializes, and disassembles stack + control-flow opcodes", () => {
	const src = RoutineBytecode.SAMPLE_PROGRAMS.counter_loop.source;
	const res = RoutineBytecode.compile(src);
	assert.equal(res.ok, true);
	assert.ok(res.program);
	assert.ok(res.bytecode.length > 16);
	assert.equal(res.program.entryName, "sum_loop");

	// Round-trip binary buffer through Base64 + deserializer
	const raw = RoutineBytecode.base64ToBytes(res.bytecodeB64);
	const decoded = RoutineBytecode.deserializeProgram(raw);
	assert.equal(decoded.entryName, "sum_loop");
	assert.deepEqual(Array.from(decoded.code), Array.from(res.program.code));

	const disasm = RoutineBytecode.disassemble(decoded);
	assert.match(disasm, /LOAD_CONST/);
	assert.match(disasm, /JMP_IF_FALSE/);
	assert.match(disasm, /RET/);
});

test("RoutineBytecode VM computes sum 1..4 = 10 and supports @self/global scoping", () => {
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

test("RoutineBytecode supports #subroutine calls, world opcodes, and integrates with RoutineSystem", () => {
	const src = RoutineBytecode.SAMPLE_PROGRAMS.overcurrent_subroutine_check.source;
	const compiled = RoutineBytecode.compile(src);
	assert.equal(compiled.ok, true);

	const hints: string[] = [];
	const sounds: string[] = [];
	const ctxMsgs: string[] = [];

	const sys = new RoutineSystem({
		querySolver: (q) => (q === "total_watts" ? 220 : 0),
		onHint: (h) => hints.push(h.message),
		onContextMessage: (c) => ctxMsgs.push(c.message),
		playSound: (s) => sounds.push(s),
	});
	void hints;

	sys.registerInlineRoutine({
		id: "test_vm_routine",
		name: "VM Load Check",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: src,
		bytecodeB64: compiled.bytecodeB64,
		steps: [],
		isCustom: true,
	});

	const run = sys.executeRoutine("test_vm_routine", undefined, 0, {
		partInstanceId: "breaker_sub_1",
	});
	assert.equal(run.ok, true);
	assert.ok(run.stepsExecuted > 5);
	assert.deepEqual(sounds, ["short_zap"]);
	assert.deepEqual(ctxMsgs, ["Circuit draw exceeds 150W!"]);
	assert.equal(sys.getScopedSignal("part:breaker_sub_1", "watts"), 220);
});

test("RoutineBytecode reports line diagnostics for unknown opcode or bad jump label", () => {
	const bad = RoutineBytecode.compile(`
#routine broken
load_value 1
unknown_instr 42
jmp @missing_label
`);
	assert.equal(bad.ok, false);
	assert.equal(bad.errors.length, 2);
	assert.equal(bad.errors[0].line, 4);
	assert.equal(bad.errors[1].line, 5);
});

test("RoutineBytecode transpiles visual steps cleanly and invokes other_routine.sub_routine across VMs", () => {
	const visualSrc = RoutineBytecode.transpileStepsToSource({
		id: "vis_door",
		name: "Visual Door",
		contextMode: "part_local",
		steps: [
			{ type: "set_signal", signal: "@self.door.handle.lamp", value: true },
			{ type: "call_subroutine", routineId: "lib_mod.announce" },
		],
	});
	const compiledVis = RoutineBytecode.compile(visualSrc, "vis_door");
	assert.equal(compiledVis.ok, true);

	const hints: string[] = [];
	const sys = new RoutineSystem({
		onHint: (h) => hints.push(h.message),
	});
	sys.registerInlineRoutine({
		id: "lib_mod",
		name: "Library Module",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: [
			"#routine lib_mod",
			"return_value",
			"#subroutine announce",
			"load_value 42",
			"return_value",
		].join("\n"),
		steps: [],
	});
	sys.registerInlineRoutine({
		id: "vm_caller",
		name: "VM Caller",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: [
			"#routine vm_caller",
			'call_routine "lib_mod.announce"',
			"save_value @self.door.handle.result",
			"return_value",
		].join("\n"),
		steps: [],
	});

	const r = sys.executeRoutine("vm_caller", undefined, 0, { partInstanceId: "p9" });
	assert.equal(r.ok, true);
	assert.equal(sys.getScopedSignal("part:p9", "door.handle.result"), 42);
	void hints;
});

test("RoutineBytecode GHRB v2 embeds routine metadata in standalone .rb binaries and supports math/string/flow opcodes", () => {
	const src = [
		"#routine v2_demo",
		"load_value 9",
		"sqrt",
		"save_value root_val",
		'load_value "repair"',
		'load_value "_ok"',
		'str_op "concat"',
		'str_op "upper"',
		"save_value label_val",
		"return_value",
	].join("\n");

	const compiled = RoutineBytecode.compile(src, "v2_demo", {
		id: "v2_demo",
		name: "V2 Standalone Binary",
		description: "Compiled GHRB v2 test",
		contextMode: "part_local",
		contextPartId: "street_light",
		defaultSignals: { root_val: 0, label_val: "none" },
	});
	assert.equal(compiled.ok, true);
	assert.ok(compiled.program);

	const rawBytes = RoutineBytecode.base64ToBytes(compiled.bytecodeB64);
	assert.equal(rawBytes[4], 2);
	const decoded = RoutineBytecode.deserializeProgram(rawBytes);
	assert.equal(decoded.metadata?.id, "v2_demo");
	assert.equal(decoded.metadata?.name, "V2 Standalone Binary");
	assert.equal(decoded.metadata?.contextMode, "part_local");
	assert.equal(decoded.metadata?.contextPartId, "street_light");
	assert.deepEqual(decoded.metadata?.defaultSignals, { root_val: 0, label_val: "none" });

	const vars = new Map<string, RoutineBytecodeTypes.ConstValue>();
	const execRes = RoutineBytecode.executeVm(decoded, {
		loadVar: (k) => vars.get(k),
		saveVar: (k, v) => vars.set(k, v),
	});
	assert.equal(execRes.ok, true);
	assert.equal(vars.get("root_val"), 3);
	assert.equal(vars.get("label_val"), "REPAIR_OK");
});

test("RoutineSourceCodec round-trips .rout headers/source and enforces exclusive storage normalization", async () => {
	const { RoutineSourceCodec } = await import("./RoutineSourceCodec");
	const sampleDef = {
		id: "codec_roundtrip",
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
	assert.match(routText, /#meta id "codec_roundtrip"/);
	assert.match(routText, /#default count 2/);

	const parsed = RoutineSourceCodec.parseRoutSource(routText, "fallback_id", "samsoft.ghr.content");
	assert.equal(parsed.id, "codec_roundtrip");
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


