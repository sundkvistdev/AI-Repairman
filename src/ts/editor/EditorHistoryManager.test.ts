import test from "node:test";
import assert from "node:assert/strict";
import { EditorHistoryManager } from "./EditorHistoryManager";

test("EditorHistoryManager push, undo, redo and branch pruning", () => {
	const mgr = new EditorHistoryManager(20, 400);
	let value = "initial";

	mgr.push({
		label: "Set A",
		tab: "parts",
		timestamp: 1000,
		undo: () => { value = "initial"; },
		redo: () => { value = "A"; },
	});
	value = "A";

	mgr.push({
		label: "Set B",
		tab: "routines",
		timestamp: 2000,
		undo: () => { value = "A"; },
		redo: () => { value = "B"; },
	});
	value = "B";

	assert.equal(mgr.canUndo(), true);
	assert.equal(mgr.canRedo(), false);
	const undone1 = mgr.undo();
	assert.equal(undone1?.tab, "routines");
	assert.equal(value, "A");
	assert.equal(mgr.canRedo(), true);

	const redone = mgr.redo();
	assert.equal(redone?.label, "Set B");
	assert.equal(value, "B");

	mgr.undo();
	assert.equal(value, "A");
	mgr.push({
		label: "Branch C",
		tab: "house",
		timestamp: 3000,
		undo: () => { value = "A"; },
		redo: () => { value = "C"; },
	});
	value = "C";
	assert.equal(mgr.canRedo(), false);
	assert.equal(mgr.getSnapshot().undoCount, 2);
});

test("EditorHistoryManager coalesces entries with same mergeKey inside mergeWindow", () => {
	const mgr = new EditorHistoryManager(20, 450);
	let count = 0;

	mgr.push({
		label: "Opacity 0.8",
		tab: "parts",
		mergeKey: "domeOpacity",
		timestamp: 1000,
		undo: () => { count = 0; },
		redo: () => { count = 8; },
	});
	count = 8;

	mgr.push({
		label: "Opacity 0.5",
		tab: "parts",
		mergeKey: "domeOpacity",
		timestamp: 1200,
		undo: () => { count = 8; },
		redo: () => { count = 5; },
	});
	count = 5;

	assert.equal(mgr.getSnapshot().undoCount, 1);
	assert.equal(mgr.getSnapshot().undoLabel, "Opacity 0.5");
	mgr.undo();
	assert.equal(count, 0);
	mgr.redo();
	assert.equal(count, 5);
});

test("EditorHistoryManager prevents recursive pushes during replay", () => {
	const mgr = new EditorHistoryManager();
	let state = 1;
	mgr.push({
		label: "Change to 2",
		tab: "assets",
		undo: () => {
			state = 1;
			mgr.push({
				label: "Should be ignored",
				tab: "assets",
				undo: () => {},
				redo: () => {},
			});
		},
		redo: () => {
			state = 2;
		},
	});
	state = 2;
	mgr.undo();
	assert.equal(state, 1);
	assert.equal(mgr.getSnapshot().undoCount, 0);
	assert.equal(mgr.getSnapshot().redoCount, 1);
});

