import test from "node:test";
import assert from "node:assert/strict";
import { RoutineSystem } from "./RoutineSystem";
import { HouseLayout } from "./HouseLayout";
import { ElectricalCatalog } from "./ElectricalCatalog";

test("RoutineSystem executes math_op, read_solver, repeat, string interpolation, and all world/player handlers", () => {
	const log: string[] = [];
	const cashAwarded: number[] = [];
	const sounds: string[] = [];
	const fxList: string[] = [];
	const hints: string[] = [];
	const contextMessages: string[] = [];
	const moved: Array<{ id: string; pos: [number, number, number]; mode: string }> = [];

	const rs = new RoutineSystem({
		querySolver: (query) => {
			if (query === "totalWatts") return 1840;
			if (query === "tasksCompleted") return 3;
			return 1;
		},
		moveObject: (targetId, pos, mode) => moved.push({ id: targetId, pos, mode }),
		rotateObject: (targetId, rotDeg) => log.push(`rot:${targetId}:${rotDeg.join(",")}`),
		setObjectVisible: (targetId, vis) => log.push(`vis:${targetId}:${vis}`),
		toggleFixtureSwitch: (fid, rocker, state) => log.push(`sw:${fid}:${rocker}:${String(state)}`),
		setBreaker: (on) => log.push(`brk:${on}`),
		setSubpartSignal: (tid, sig, val) => log.push(`sub:${tid}:${sig}=${String(val)}`),
		playSound: (sid) => sounds.push(sid),
		spawnFx: (kind, tid) => fxList.push(`${kind}:${tid ?? ""}`),
		setTimeOfDay: (mode) => log.push(`tod:${mode}`),
		giveCash: (amt) => cashAwarded.push(amt),
		giveItem: (kind, itemId, qty) => log.push(`item:${kind}:${itemId}x${qty}`),
		openUi: (scr) => log.push(`ui:${scr}`),
		startGrandmaInspection: () => log.push("grandma_start"),
		teleportPlayer: (pos) => log.push(`tp:${pos.join(",")}`),
		onHint: (h) => hints.push(h.message),
		onContextMessage: (m) => contextMessages.push(m.message),
	});

	rs.registerInlineRoutine({
		id: "test_expanded_pipeline",
		name: "Expanded Test",
		description: "Exercises all RoutineSystem instructions",
		steps: [
			{ type: "read_solver", query: "totalWatts", storeSignal: "w" },
			{ type: "math_op", signal: "w", op: "div", value: 10 },
			{ type: "math_op", signal: "w", op: "add", value: 16 },
			{ type: "math_op", signal: "w", op: "clamp", min: 0, max: 250 },
			{ type: "set_signal", signal: "statusTxt", value: "nominal_load" },
			{
				type: "if",
				signal: "statusTxt",
				operator: "contains",
				operand: "nominal",
				thenSteps: [
					{ type: "give_cash", amount: 75, reason: "Bonus" },
					{ type: "give_item", kind: "bulb", itemId: "led_9", quantity: 2 },
					{ type: "play_sound", soundId: "switch_click" },
					{ type: "spawn_fx", fxKind: "sparks", targetId: "brk_1" },
					{ type: "move_object", targetId: "drawer_1", pos: [0, 0, 0.3], mode: "add" },
					{ type: "set_object_visible", targetId: "marker_1", visible: false },
					{ type: "set_breaker", on: true },
					{ type: "set_time_of_day", mode: "night" },
					{ type: "open_ui", screen: "shop" },
					{ type: "teleport_player", pos: [1, 0, 4] },
				],
			},
			{
				type: "repeat",
				count: 3,
				steps: [{ type: "toggle_signal", signal: "pulseFlag" }],
			},
			{ type: "hint", message: "Load metric={{w}} status={{statusTxt}}", timeoutSec: 2 },
		],
	});

	const res = rs.executeRoutine("test_expanded_pipeline");
	assert.equal(res.ok, true);
	assert.equal(rs.getSignal("w"), 200);
	assert.equal(rs.getSignal("pulseFlag"), true);
	assert.deepEqual(cashAwarded, [75]);
	assert.ok(sounds.includes("switch_click"));
	assert.ok(fxList.includes("sparks:brk_1"));
	assert.equal(moved.length, 1);
	assert.ok(log.includes("item:bulb:led_9x2"));
	assert.ok(log.includes("brk:true"));
	assert.ok(log.includes("tod:night"));
	assert.ok(log.includes("ui:shop"));
	assert.ok(log.includes("tp:1,0,4"));
	assert.equal(hints[0], "Load metric=200 status=nominal_load");
});

test("Built-in JSON routines execute gameplay interactions cleanly", () => {
	const subSignals: Array<{ targetId: string; signal: string; value: unknown }> = [];
	const rotated: Array<{ targetId: string; rotDeg: [number, number, number] }> = [];
	const meterMsgs: string[] = [];

	const rs = new RoutineSystem({
		querySolver: (q) => {
			if (q === "mainsOn") return true;
			if (q === "totalWatts") return 120;
			if (q === "totalAmps") return 0.52;
			if (q === "hazardCount") return 0;
			if (q === "shortCircuit") return false;
			return 0;
		},
		rotateObject: (targetId, rotDeg) => rotated.push({ targetId, rotDeg }),
		setSubpartSignal: (targetId, signal, value) => subSignals.push({ targetId, signal, value }),
		onContextMessage: (m) => meterMsgs.push(m.message),
	});

	const ids = rs.listRoutines().map((r) => r.id);
	assert.ok(ids.includes("interact_front_door"));
	assert.ok(ids.includes("interact_street_light"));
	assert.ok(ids.includes("interact_utility_meter"));
	assert.ok(ids.includes("on_shift_start"));
	assert.ok(ids.includes("on_short_circuit"));
	assert.ok(ids.includes("on_breaker_toggle"));
	assert.ok(ids.includes("on_task_completed"));

	// Toggle street light ON then OFF
	rs.setSignal("streetLightOn", false);
	rs.executeRoutine("interact_street_light");
	assert.equal(rs.getSignal("streetLightOn"), true);
	assert.equal(subSignals[subSignals.length - 1]?.value, true);

	rs.executeRoutine("interact_street_light");
	assert.equal(rs.getSignal("streetLightOn"), false);
	assert.equal(subSignals[subSignals.length - 1]?.value, false);

	// Front door opens and closes
	rs.executeRoutine("interact_front_door");
	assert.equal(rs.getSignal("frontDoorOpen"), true);
	assert.deepEqual(rotated[rotated.length - 1], { targetId: "frontDoor", rotDeg: [0, -82, 0] });

	// Utility meter queries solver metrics and displays live telemetry modal
	rs.executeRoutine("interact_utility_meter");
	assert.ok(meterMsgs.some((m) => m.includes("120 W") && m.includes("Main Breaker: ON")));
});

test("Exterior/interior modular props generate active colliders and frontDoor state controls walkthrough", () => {
	assert.ok(ElectricalCatalog.PROPS.pine_tree !== undefined);
	assert.ok(ElectricalCatalog.PROPS.street_light !== undefined);
	assert.ok(ElectricalCatalog.PROPS.utility_meter_box !== undefined);
	assert.ok(ElectricalCatalog.PROPS.mailbox_post !== undefined);
	assert.ok(ElectricalCatalog.PROPS.garden_bench !== undefined);

	HouseLayout.setActiveHouse("house0");
	const cols = HouseLayout.getWallColliders(true);
	assert.ok(cols.some((c) => c.id?.includes("prop_pine_west_front")));
	assert.ok(cols.some((c) => c.id?.includes("prop_street_light")));
	assert.ok(cols.some((c) => c.id?.includes("prop_garden_bench")));

	// Front door closed (frontDoorOpen=false) blocks crossing threshold at z=7.0
	const closedStep = HouseLayout.resolvePlayerMovement(
		{ x: 0, y: 0, z: 6.4 },
		{ x: 0, y: 0, z: 7.8 },
		false,
	);
	assert.ok(closedStep.z < 7.0);

	// Front door open (frontDoorOpen=true) allows stepping outside onto the porch!
	const openStep = HouseLayout.resolvePlayerMovement(
		{ x: 0, y: 0, z: 6.4 },
		{ x: 0, y: 0, z: 7.8 },
		true,
	);
	assert.ok(openStep.z > 7.4);

	// Pine tree trunk at (-10.5, 0, 4.5) blocks walking straight through trunk center
	const treeBlocked = HouseLayout.resolvePlayerMovement(
		{ x: -10.5, y: 0, z: 3.4 },
		{ x: -10.5, y: 0, z: 5.2 },
		true,
	);
	assert.ok(treeBlocked.z < 4.5);
});

test("Part-local subroutine context isolates local signals and resolves @self / @subpart per instance", () => {
	const rotated: Array<{ targetId: string; rotDeg: [number, number, number]; owner?: string; sub?: string }> = [];
	const subpartUpdates: Array<{ targetId: string; signal: string; value: unknown; scopeId?: string }> = [];
	const hints: string[] = [];

	const rs = new RoutineSystem({
		rotateObject: (targetId, rotDeg, _mode, ctx) => {
			rotated.push({
				targetId,
				rotDeg,
				owner: ctx?.partInstanceId,
				sub: ctx?.subpartId,
			});
		},
		setSubpartSignal: (targetId, signal, value, ctx) => {
			subpartUpdates.push({
				targetId,
				signal,
				value,
				scopeId: RoutineSystem.resolveScopeKey(ctx),
			});
		},
		onHint: (h) => hints.push(h.message),
	});

	rs.registerInlineRoutine({
		id: "test_part_local_lamp",
		name: "Part Local Lamp Toggle",
		contextMode: "part_local",
		contextPartId: "street_light",
		defaultSignals: { isLit: false, clicks: 0 },
		steps: [
			{ type: "toggle_signal", signal: "isLit" },
			{ type: "math_op", signal: "clicks", op: "add", value: 1 },
			{ type: "math_op", signal: "totalAllClicks", op: "add", value: 1, scope: "global" },
			{ type: "set_subpart_signal", targetId: "@self", signal: "isLit", value: true },
			{ type: "rotate_object", targetId: "@subpart:door_pivot", rotDeg: [0, 90, 0], mode: "set" },
			{
				type: "hint",
				message: "{{@part}} in {{@room}} lit={{isLit}} localClicks={{clicks}} globalClicks={{global.totalAllClicks}}",
			},
		],
	});

	const ctxA = {
		partInstanceId: "prop_lamp_a",
		partAssetId: "street_light",
		subpartId: "mantle_switch",
		room: "Yard",
	};
	const ctxB = {
		partInstanceId: "prop_lamp_b",
		partAssetId: "street_light",
		subpartId: "mantle_switch",
		room: "Porch",
	};

	rs.executeRoutine("test_part_local_lamp", undefined, 0, ctxA);
	rs.executeRoutine("test_part_local_lamp", undefined, 0, ctxB);
	rs.executeRoutine("test_part_local_lamp", undefined, 0, ctxA);

	assert.equal(rs.getSignal("isLit"), undefined);
	assert.equal(rs.getSignal("clicks"), undefined);
	assert.equal(rs.getSignal("totalAllClicks"), 3);

	assert.equal(rs.getScopedSignal("part:prop_lamp_a", "clicks"), 2);
	assert.equal(rs.getScopedSignal("part:prop_lamp_b", "clicks"), 1);

	assert.equal(subpartUpdates[0]?.targetId, "prop_lamp_a");
	assert.equal(subpartUpdates[1]?.targetId, "prop_lamp_b");
	assert.equal(rotated[0]?.targetId, "door_pivot");
	assert.equal(rotated[0]?.owner, "prop_lamp_a");
	assert.equal(rotated[1]?.owner, "prop_lamp_b");

	assert.ok(hints[0]?.includes("prop_lamp_a in Yard"));
	assert.ok(hints[1]?.includes("prop_lamp_b in Porch"));
	assert.ok(hints[2]?.includes("localClicks=2 globalClicks=3"));
});

test("Nested subpart signal paths (@self.door.handle.lamp) and cross-routine subroutine calls (otherRoutine.subRoutine)", () => {
	const rotated: Array<{ targetId: string; subpartId?: string; rotDeg: [number, number, number] }> = [];
	const subpartWrites: Array<{ targetId: string; signal: string; value: unknown; subpartPath?: string }> = [];
	const hints: string[] = [];

	const rs = new RoutineSystem({
		rotateObject: (targetId, rotDeg, _mode, ctx) => {
			rotated.push({ targetId, subpartId: ctx?.subpartId, rotDeg });
		},
		setSubpartSignal: (targetId, signal, value, ctx) => {
			subpartWrites.push({ targetId, signal, value, subpartPath: ctx?.subpartPath });
		},
		onHint: (h) => hints.push(h.message),
	});

	rs.registerInlineRoutine({
		id: "otherRoutine",
		name: "Shared Subroutines Library",
		contextMode: "part_local",
		routineMode: "bytecode",
		sourceCode: [
			"#entry otherRoutine",
			"#subroutine otherRoutine",
			"\tret",
			"#end",
			"#subroutine subRoutine",
			"\tload_const true",
			"\tsave_var @self.door.handle.lamp",
			'\tcall_ext "hint" "Lamp={{@self.door.handle.lamp}}" 2',
			"\tret",
			"#end",
		].join("\n"),
		steps: [],
	});

	rs.registerInlineRoutine({
		id: "callerVisual",
		name: "Visual Cross Caller",
		contextMode: "part_local",
		steps: [
			{ type: "set_signal", signal: "@self.door.handle.lamp", value: false },
			{ type: "call_subroutine", routineId: "otherRoutine.subRoutine" },
			{ type: "rotate_object", targetId: "@self.door.handle", rotDeg: [0, 35, 0], mode: "set" },
		],
	});

	const ctx = { partInstanceId: "pilot_inst_1", partAssetId: "pilot_indicator_panel" };
	const res = rs.executeRoutine("callerVisual", undefined, 0, ctx);
	assert.equal(res.ok, true);
	assert.equal(rs.getScopedSignal("part:pilot_inst_1", "door.handle.lamp"), true);
	assert.equal(subpartWrites[0]?.signal, "door.handle.lamp");
	assert.equal(subpartWrites[0]?.subpartPath, "door.handle");
	assert.equal(rotated[0]?.targetId, "door.handle");
	assert.equal(rotated[0]?.subpartId, "door.handle");
	assert.ok(hints.some((m) => m === "Lamp=ON"));
});

test("Expanded RoutineSystem instructions execute lerp, string_op, scale_object, light/material, events, timers, switch_case, while_loop, and complete_task", async () => {
	const scaled: Array<{ id: string; scale: [number, number, number]; mode: string }> = [];
	const lights: Array<{ id: string; on: boolean; intensity?: number; color?: string }> = [];
	const mats: Array<{ id: string; prop: string; value: unknown }> = [];
	const events: Array<{ name: string; payload: unknown }> = [];
	const completedTasks: string[] = [];
	const debugLogs: Array<{ ch: string; msg: string }> = [];

	const rs = new RoutineSystem({
		querySolver: (q, tid) => {
			if (q === "playerPosX") return 1.5;
			if (q === "distanceToSelf") return tid === "lamp_1" ? 2.25 : 9;
			if (q === "signalExists") return tid === "phaseLabel";
			return 0;
		},
		scaleObject: (targetId, scale, mode) => scaled.push({ id: targetId, scale, mode }),
		setLightState: (targetId, enabled, colorHex, intensity) =>
			lights.push({ id: targetId, on: enabled, intensity, color: colorHex }),
		setMaterialProp: (targetId, property, value) => mats.push({ id: targetId, prop: property, value }),
		emitEvent: (eventName, payload) => events.push({ name: eventName, payload }),
		completeTask: (taskId) => completedTasks.push(taskId),
		onDebugLog: (ch, msg) => debugLogs.push({ ch, msg }),
	});

	rs.registerInlineRoutine({
		id: "testFullStepPalette",
		name: "Full Step Palette Test",
		steps: [
			{ type: "lerp_value", signal: "fade", from: 0, to: 100, t: 0.25 },
			{ type: "math_op", signal: "fade", op: "sqrt" },
			{ type: "set_signal", signal: "phaseLabel", value: "alpha" },
			{ type: "string_op", signal: "phaseLabel", op: "concat", argA: "_01", storeSignal: "phaseLabel" },
			{ type: "string_op", signal: "phaseLabel", op: "upper" },
			{ type: "read_solver", query: "playerPosX", storeSignal: "px" },
			{ type: "read_solver", query: "distanceToSelf", targetId: "lamp_1", storeSignal: "dist" },
			{ type: "scale_object", targetId: "lamp_1", scale: [1.5, 1.5, 1.5], mode: "set" },
			{ type: "set_light_state", targetId: "lamp_1", enabled: true, intensity: 2.5, colorHex: "#ffeeaa" },
			{ type: "set_material_prop", targetId: "lamp_1", property: "emissiveIntensity", value: 1.8 },
			{
				type: "switch_case",
				signal: "phaseLabel",
				cases: [
					{
						value: "ALPHA_01",
						steps: [
							{ type: "emit_event", eventName: "lamp_ready", payload: "{{fade}}" },
							{ type: "complete_task", taskId: "task_verify_lamp" },
						],
					},
				],
			},
			{ type: "set_signal", signal: "loopI", value: 0 },
			{
				type: "while_loop",
				signal: "loopI",
				operator: "<",
				operand: 3,
				maxIterations: 10,
				steps: [{ type: "math_op", signal: "loopI", op: "add", value: 1 }],
			},
			{ type: "log_debug", channel: "info", message: "dist={{dist}} loop={{loopI}}" },
		],
	});

	const res = rs.executeRoutine("testFullStepPalette");
	assert.equal(res.ok, true);
	assert.equal(rs.getSignal("fade"), 5);
	assert.equal(rs.getSignal("phaseLabel"), "ALPHA_01");
	assert.equal(rs.getSignal("px"), 1.5);
	assert.equal(rs.getSignal("dist"), 2.25);
	assert.equal(rs.getSignal("loopI"), 3);
	assert.equal(scaled[0]?.id, "lamp_1");
	assert.deepEqual(lights[0], { id: "lamp_1", on: true, intensity: 2.5, color: "#ffeeaa" });
	assert.deepEqual(mats[0], { id: "lamp_1", prop: "emissiveIntensity", value: 1.8 });
	assert.deepEqual(events[0], { name: "lamp_ready", payload: "5" });
	assert.deepEqual(completedTasks, ["task_verify_lamp"]);
	assert.deepEqual(debugLogs[0], { ch: "info", msg: "dist=2.25 loop=3" });

	// Test set_timer & cancel_timer cleanup
	rs.registerInlineRoutine({
		id: "timer_target",
		name: "Timer Target",
		steps: [{ type: "set_signal", signal: "timer_fired", value: true }],
	});
	rs.registerInlineRoutine({
		id: "timer_driver",
		name: "Timer Driver",
		steps: [
			{ type: "set_timer", timerId: "t1", intervalSec: 0.05, routineId: "timer_target", repeat: true },
			{ type: "cancel_timer", timerId: "t1" },
		],
	});
	const timerRes = rs.executeRoutine("timer_driver");
	assert.equal(timerRes.ok, true);
	await new Promise((resolve) => setTimeout(resolve, 90));
	assert.equal(rs.getSignal("timer_fired"), undefined);
	rs.disposePendingWaits();
});


