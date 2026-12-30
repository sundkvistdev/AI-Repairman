import test from "node:test";
import assert from "node:assert/strict";
import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { RoutineSystem } from "../../simulation/RoutineSystem";

test("RoutineSystem fires fine-grained subscribers only when exact signal changes", () => {
	const rs = new RoutineSystem();
	let cashCalls = 0;
	let roomCalls = 0;
	rs.subscribeSignal("cash", () => {
		cashCalls++;
	});
	rs.subscribeSignal("room", () => {
		roomCalls++;
	});

	rs.setSignal("cash", 100);
	rs.setSignal("cash", 100); // identical value -> no redundant notification
	rs.setSignal("cash", 125);
	assert.equal(cashCalls, 2);
	assert.equal(roomCalls, 0);
});

test("RoutineBytecode compiles and dispatches open_ui, set_ui_prop, and subroutine entry points", () => {
	const opened: string[] = [];
	const propCalls: Array<{ uiId: string; elementId: string; prop: string; val: unknown }> = [];
	const rs = new RoutineSystem({
		openUi: (screen) => opened.push(screen),
		setUiProp: (uiId, elementId, prop, val) => propCalls.push({ uiId, elementId, prop, val }),
	});

	const src = [
		"#entry titleScreenRoutine",
		"#subroutine titleScreenRoutine",
		"\tret",
		"#end",
		"",
		"#subroutine openSettingsClick",
		'\tcall_ext "openUi" "settings"',
		'\tcall_ext "setUiProp" "titleScreen" "startBtn" "disabled" false',
		"\tret",
		"#end",
	].join("\n");

	const compiled = RoutineBytecode.compile(src, "titleScreenRoutine");
	assert.equal(compiled.ok, true);

	rs.registerInlineRoutine({
		id: "titleScreenRoutine",
		name: "Title Screen Routine",
		steps: [],
		storageMode: "source",
		sourceCode: src,
	});

	const res = rs.executeRoutine("titleScreenRoutine.openSettingsClick");
	assert.equal(res.ok, true);
	assert.deepEqual(opened, ["settings"]);
	assert.equal(propCalls.length, 1);
	assert.equal(propCalls[0]?.elementId, "startBtn");
	assert.equal(propCalls[0]?.val, false);
});

test("Shipped titleScreenRoutine and hudRoutine handle UI navigation and HUD toggles", () => {
	const events: Array<{ name: string; payload: unknown }> = [];
	const opened: string[] = [];
	const rs = new RoutineSystem({
		emitEvent: (name, payload) => events.push({ name, payload }),
		openUi: (screen) => opened.push(screen),
	});
	rs.executeRoutine("titleScreenRoutine.toggleAppMenu");
	assert.equal(rs.getSignal("titleMenuOpen"), "app");
	rs.executeRoutine("titleScreenRoutine.startBtnClick");
	assert.equal(rs.getSignal("titleMenuOpen"), "");
	assert.equal(events[0]?.name, "ui_start_shift");

	rs.executeRoutine("hudRoutine.openShop");
	rs.executeRoutine("hudRoutine.selectToolWire");
	rs.executeRoutine("hudRoutine.toggleTasksDrawer");
	assert.deepEqual(opened, ["shop"]);
	assert.equal(events[1]?.name, "ui_select_tool");
	assert.equal(events[1]?.payload, "wire");
	assert.equal(rs.getSignal("hudTasksOpen"), true);
});
