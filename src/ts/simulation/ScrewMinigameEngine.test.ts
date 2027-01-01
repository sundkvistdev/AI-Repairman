import test from "node:test";
import assert from "node:assert/strict";
import { ScrewMinigameEngine } from "./ScrewMinigameEngine";
import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";

test("hasRemovableCover detects cover/screw parts and rejects solid props", () => {
	assert.equal(ScrewMinigameEngine.hasRemovableCover(null), false);

	const solidProp: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.6, 0.8, 0.6],
		elements: [
			{ id: "bench_slats", role: "base", layerId: "housing", shape: "box", material: "woodFloor" },
		],
	};
	assert.equal(ScrewMinigameEngine.hasRemovableCover(solidProp), false);

	const coverPart: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.16, 0.16, 0.08],
		screws: [
			{ id: "center_screw", label: "Center Screw", pos: [0, 0, 0.04], headType: "slotted", turnsRequired: 2 },
		],
		elements: [
			{ id: "faceplate", role: "cover", layerId: "cover", shape: "box", material: "plasticCheap" },
		],
	};
	assert.equal(ScrewMinigameEngine.hasRemovableCover(coverPart), true);
});

test("resolveScrewsForPart prefers geoDef.screws, then screw elements, then fallback", () => {
	const explicitGeo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.2, 0.2, 0.1],
		screws: [
			{ id: "tl", label: "Top Left", pos: [-0.05, 0.05, 0.04], headType: "hex", turnsRequired: 4 },
			{ id: "br", label: "Bottom Right", pos: [0.05, -0.05, 0.04], headType: "slotted", turnsRequired: 2 },
		],
		elements: [
			{ id: "el_screw", role: "screw", layerId: "cover", shape: "cylinder", material: "steelBrushed", pos: [0, 0, 0.04] },
		],
	};
	const resolvedExplicit = ScrewMinigameEngine.resolveScrewsForPart(explicitGeo);
	assert.equal(resolvedExplicit.length, 2);
	assert.equal(resolvedExplicit[0].id, "tl");
	assert.equal(resolvedExplicit[0].headType, "hex");
	assert.equal(resolvedExplicit[0].turnsRequired, 4);

	const elementDerivedGeo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.2, 0.2, 0.1],
		elements: [
			{
				id: "mounting_screw_a",
				label: "Mount Screw A",
				role: "screw",
				layerId: "cover",
				shape: "cylinder",
				material: "brassPolished",
				pos: [0.01, -0.02, 0.05],
				headType: "slotted",
				turnsRequired: 3,
			},
		],
	};
	const resolvedElements = ScrewMinigameEngine.resolveScrewsForPart(elementDerivedGeo);
	assert.equal(resolvedElements.length, 1);
	assert.equal(resolvedElements[0].id, "mounting_screw_a");
	assert.equal(resolvedElements[0].headType, "slotted");

	const fallbackResolved = ScrewMinigameEngine.resolveScrewsForPart({
		hitboxSize: [0.2, 0.2, 0.1],
		elements: [{ role: "cover", layerId: "cover", shape: "box", material: "plasticCheap" }],
	});
	assert.equal(fallbackResolved.length, 2);
});

test("createSession, selectScrew, and applyScrewTurn progress and auto-advance properly", () => {
	const geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.2, 0.2, 0.1],
		screws: [
			{ id: "s1", label: "Screw 1", pos: [-0.04, 0, 0.04], headType: "slotted", turnsRequired: 2 },
			{ id: "s2", label: "Screw 2", pos: [0.04, 0, 0.04], headType: "phillips", turnsRequired: 2 },
		],
		elements: [
			{ id: "plate", role: "cover", layerId: "cover", shape: "box", size: [0.14, 0.14, 0.02], material: "plasticCheap" },
		],
	};

	const loosenSession = ScrewMinigameEngine.createSession({
		fixtureId: "out_1",
		fixtureLabel: "Single Outlet",
		lidLabel: "Outlet Cover",
		mode: "loosen",
		geoDef,
	});
	assert.equal(loosenSession.activeScrewId, "s1");
	assert.equal(loosenSession.totalTurnsRequired, 4);
	assert.equal(loosenSession.screws[0].rotationDeg, 0);

	// Select second screw explicitly, turn once
	let state = ScrewMinigameEngine.selectScrew(loosenSession, "s2");
	assert.equal(state.activeScrewId, "s2");

	const step1 = ScrewMinigameEngine.applyScrewTurn(state);
	assert.equal(step1.turned, true);
	assert.equal(step1.screwJustFinished, false);
	assert.equal(step1.isFinalSound, false);
	assert.equal(step1.allCompleted, false);
	assert.equal(step1.nextState.screws[1].turnsDone, 1);
	assert.equal(step1.nextState.screws[1].rotationDeg, -110);

	// Finish second screw -> isFinalSound should trigger and auto-advance back to unfinished s1
	const step2 = ScrewMinigameEngine.applyScrewTurn(step1.nextState);
	assert.equal(step2.turned, true);
	assert.equal(step2.screwJustFinished, true);
	assert.equal(step2.isFinalSound, true);
	assert.equal(step2.allCompleted, false);
	assert.equal(step2.nextState.screws[1].completed, true);
	assert.equal(step2.nextState.activeScrewId, "s1");

	// Turning already completed screw is a no-op
	const redundant = ScrewMinigameEngine.applyScrewTurn(step2.nextState, "s2");
	assert.equal(redundant.turned, false);

	// Finish s1
	const step3 = ScrewMinigameEngine.applyScrewTurn(step2.nextState, "s1");
	assert.equal(step3.screwJustFinished, false);
	const step4 = ScrewMinigameEngine.applyScrewTurn(step3.nextState, "s1");
	assert.equal(step4.screwJustFinished, true);
	assert.equal(step4.isFinalSound, true);
	assert.equal(step4.allCompleted, true);
	assert.equal(step4.nextState.completed, true);
	assert.equal(step4.nextState.totalTurnsDone, 4);

	// Tighten mode starts screws backed out and turns clockwise
	const tightenSession = ScrewMinigameEngine.createSession({
		fixtureId: "out_1",
		fixtureLabel: "Single Outlet",
		lidLabel: "Outlet Cover",
		mode: "tighten",
		geoDef,
	});
	assert.equal(tightenSession.screws[0].rotationDeg, -220);
	const tightStep = ScrewMinigameEngine.applyScrewTurn(tightenSession, "s1");
	assert.equal(tightStep.nextState.screws[0].rotationDeg, -110);
});
