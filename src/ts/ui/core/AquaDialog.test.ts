import assert from "node:assert/strict";
import test from "node:test";
import { AquaDialog } from "./AquaDialog";

test("AquaDialog.clampPosition keeps titlebar reachable inside desktop viewport", () => {
	const clampedTopLeft = AquaDialog.clampPosition(-500, -120, 420, 1440, 900);
	assert.equal(clampedTopLeft.y, 0);
	assert.ok(clampedTopLeft.x >= 96 - 420);

	const clampedBottomRight = AquaDialog.clampPosition(2000, 1200, 420, 1440, 900);
	assert.equal(clampedBottomRight.x, 1440 - 96);
	assert.equal(clampedBottomRight.y, 900 - 34);
});

test("AquaDialog.clampPosition handles narrow mobile viewport without inverting bounds", () => {
	const clamped = AquaDialog.clampPosition(250, 750, 360, 390, 844);
	assert.equal(clamped.x, 250);
	assert.equal(clamped.y, 750);

	const overshot = AquaDialog.clampPosition(500, 900, 360, 390, 844);
	assert.equal(overshot.x, 390 - 96);
	assert.equal(overshot.y, 844 - 34);
});

test("AquaDialog.clampOnResize keeps dragged desktop dialogs centered/visible on mobile resize", () => {
	const mobileFit = AquaDialog.clampOnResize(380, 220, 366, 517, 390, 844);
	assert.equal(mobileFit.x, 12);
	assert.equal(mobileFit.y, 220);

	const desktopFit = AquaDialog.clampOnResize(1200, 700, 420, 300, 1024, 768);
	assert.equal(desktopFit.x, 1024 - 420 - 8);
	assert.equal(desktopFit.y, 768 - 300 - 8);
});

