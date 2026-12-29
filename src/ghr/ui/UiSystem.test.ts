import test from "node:test";
import assert from "node:assert/strict";
import { UiLayoutEngine } from "./UiLayoutEngine";
import { UiSchemaValidator } from "./UiSchemaValidator";

test("UiSchemaValidator validates samsoft.ghr.UICollection and samsoft.ghr.UI", () => {
	const colRes = UiSchemaValidator.validateUiCollection({
		type: "samsoft.ghr.UICollection",
		id: "uis",
		uiFilePaths: ["title_screen.ui.json"],
	});
	assert.equal(colRes.ok, true);
	assert.deepEqual(colRes.data?.uiFilePaths, ["title_screen.ui.json"]);

	const uiRes = UiSchemaValidator.validateUiDefinition({
		type: "samsoft.ghr.UI",
		id: "titleScreen",
		mode: "fullScreen",
		layoutMode: "flow",
		flowDirection: "down",
		children: [
			{
				type: "samsoft.ghr.UIContainer",
				layoutMode: "flow",
				flowDirection: "right",
				alignItems: "center",
				children: [
					{
						type: "samsoft.ghr.UIButton",
						id: "startBtn",
						label: "Start Shift",
						clickSubroutine: "titleScreenRoutine.startBtnClick",
					},
				],
			},
		],
	});
	assert.equal(uiRes.ok, true);
	assert.equal(uiRes.data?.id, "titleScreen");
	assert.equal(uiRes.data?.children.length, 1);
});

test("UiLayoutEngine resolves 9-point anchors without manual -0.5 centering math", () => {
	const centered = UiLayoutEngine.resolveRootPlacementStyles({
		type: "samsoft.ghr.UI",
		id: "dialogBox",
		mode: "dialog",
		anchor: "center",
		size: [480, "auto"],
		children: [],
	});
	assert.equal(centered.top, "50%");
	assert.equal(centered.left, "50%");
	assert.equal(centered.transform, "translate(-50%, -50%)");
	assert.equal(centered.width, "480px");
	assert.equal(centered.height, "auto");
});

test("UiLayoutEngine interpolates signal templates and evaluates boolean conditions", () => {
	const signals: Record<string, string | number | boolean> = {
		cash: 125,
		room: "Kitchen",
		mains_on: true,
		game_state: "playing",
	};
	const lookup = (k: string) => signals[k];
	assert.equal(
		UiLayoutEngine.interpolateTemplate("Room: {{room}} · {{cash:currency}} · Mains {{mains_on}}", lookup),
		"Room: Kitchen · $125 · Mains ON",
	);
	assert.equal(UiLayoutEngine.evaluateSignalExpression("game_state==playing && mains_on", lookup), true);
	assert.equal(UiLayoutEngine.evaluateSignalExpression("!mains_on", lookup), false);
	assert.deepEqual(
		UiLayoutEngine.extractSignalDependencies("game_state==playing && !is_paused"),
		["game_state", "is_paused"],
	);
});
