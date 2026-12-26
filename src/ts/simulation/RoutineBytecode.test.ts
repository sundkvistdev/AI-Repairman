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
