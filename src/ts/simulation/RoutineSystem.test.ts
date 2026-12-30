import test from "node:test";
import assert from "node:assert/strict";
import { RoutineSystem } from "./RoutineSystem";
import { RoutineBytecode } from "./RoutineBytecode";

test("RoutineSystem executes set_component_prop and @self.<Component>.<prop> routing", () => {
	const calls: Array<{
		targetId: string;
		component: string;
		property: string;
		value: unknown;
		partInstanceId?: string;
	}> = [];

	const sys = new RoutineSystem({
		setComponentProp: (targetId, component, property, value, context) => {
			calls.push({
				targetId,
				component,
				property,
				value,
				partInstanceId: context?.partInstanceId,
			});
		},
	});

	sys.registerInlineRoutine({
		id: "test_comp_prop",
		name: "Test Component Props",
		contextMode: "part_local",
		steps: [
			{
				type: "set_component_prop",
				targetId: "@self",
				component: "Light",
				property: "intensity",
				value: 3.5,
				scope: "local",
			},
			{
				type: "set_subpart_signal",
				targetId: "@self",
				signal: "@self.Collider.enabled",
				value: false,
				scope: "local",
			},
		],
	});

	const ctx = { partInstanceId: "fx_hall_01", fixtureId: "fx_hall_01" };
	const res = sys.executeRoutine("test_comp_prop", undefined, 0, ctx);
	assert.equal(res.ok, true);
	assert.equal(res.stepsExecuted, 2);
	assert.equal(calls.length, 2);
	assert.deepEqual(calls[0], {
		targetId: "fx_hall_01",
		component: "Light",
		property: "intensity",
		value: 3.5,
		partInstanceId: "fx_hall_01",
	});
	assert.deepEqual(calls[1], {
		targetId: "fx_hall_01",
		component: "Collider",
		property: "enabled",
		value: false,
		partInstanceId: "fx_hall_01",
	});

	assert.equal(sys.getScopedSignal("part:fx_hall_01", "Light.intensity"), 3.5);
	assert.equal(sys.getScopedSignal("part:fx_hall_01", "Collider.enabled"), false);
});

test("RoutineBytecode compiles, disassembles, and executes setComponentProp CALL_EXT + @self scoping", () => {
	const compiled = RoutineBytecode.compile(
		[
			"#entry lampControl",
			"#subroutine lampControl",
			"\tload_const 1",
			"\tsave_var @self.door.handle.lamp",
			'\tcall_ext "setComponentProp" "@self" "Light" "color" "#ffaa33"',
			"\tload_var @self.door.handle.lamp",
			"\tret",
			"#end",
		].join("\n"),
	);
	assert.equal(compiled.ok, true);
	assert.ok(compiled.program);
	assert.match(compiled.disassembly, /CALL_EXT\s+"setComponentProp"/);

	const decoded = RoutineBytecode.deserializeProgram(compiled.bytecode);
	const propCalls: Array<{ target: string; comp: string; prop: string; val: unknown }> = [];
	const vars = new Map<string, string | number | boolean>();

	const vmRes = RoutineBytecode.executeVm(decoded, {
		loadVar: (k) => vars.get(k),
		saveVar: (k, v) => vars.set(k, v),
		setComponentProp: (target, comp, prop, val) => {
			propCalls.push({ target, comp, prop, val });
		},
	});

	assert.equal(vmRes.ok, true);
	assert.equal(vmRes.returnValue, 1);
	assert.equal(propCalls.length, 1);
	assert.deepEqual(propCalls[0], {
		target: "@self",
		comp: "Light",
		prop: "color",
		val: "#ffaa33",
	});
});
