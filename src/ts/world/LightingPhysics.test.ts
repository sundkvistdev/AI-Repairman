import test from "node:test";
import assert from "node:assert/strict";
import { LightingPhysics } from "./LightingPhysics";

test("opacity shadow factor scales continuously with transparent material opacity", () => {
	assert.equal(LightingPhysics.computeOpacityShadowFactor(1, false), 1);
	assert.equal(LightingPhysics.computeOpacityShadowFactor(0, true), 0);
	const half = LightingPhysics.computeOpacityShadowFactor(0.5, true);
	const tenth = LightingPhysics.computeOpacityShadowFactor(0.1, true);
	assert.ok(half > 0.45 && half < 0.65);
	assert.ok(tenth > 0.05 && tenth < half);
});

test("light inside vs outside transparent enclosure exhibits distinct absorption, reflection, and transmission", () => {
	const dome = {
		id: "frosted_dome",
		bounds: {
			min: [-0.2, 2.3, -0.2] as [number, number, number],
			max: [0.2, 2.7, 0.2] as [number, number, number],
		},
		optical: {
			transparent: true,
			opacity: 0.65,
			absorption: 0.35,
			reflectivity: 0.4,
			tintHex: "#ffe6c0",
		},
	};

	const insideRes = LightingPhysics.evaluateTransparentLightTransport({
		lightWorldPos: [0, 2.5, 0],
		lightColorHex: "#ffffff",
		enclosures: [dome],
	});
	assert.equal(insideRes.lightIsInside, true);
	assert.ok(insideRes.transmittedIntensityScale < 0.72);
	assert.ok(insideRes.innerShellReflectionBoost > 0.35);

	const outsideRes = LightingPhysics.evaluateTransparentLightTransport({
		lightWorldPos: [2.0, 2.5, 0],
		lightColorHex: "#ffffff",
		enclosures: [dome],
	});
	assert.equal(outsideRes.lightIsInside, false);
	assert.equal(outsideRes.transmittedIntensityScale, 1);
	assert.equal(outsideRes.innerShellReflectionBoost, 0);
	assert.ok(outsideRes.outerSurfaceSpecularBoost > 0.2);
});

test("indirect lighting off/simple/complex keeps basement dark when unlit and synthesizes bounces in complex mode", () => {
	const offDark = LightingPhysics.computeIndirectLightingRig({
		mode: "off",
		timeOfDay: "day",
		activeLights: [],
		playerPos: [0, -2.0, 0],
		playerRoom: "basement",
	});
	assert.equal(offDark.bounceNodes.length, 0);
	assert.ok(offDark.hemisphereIntensity < 0.05);

	const complexLit = LightingPhysics.computeIndirectLightingRig({
		mode: "complex",
		timeOfDay: "night",
		activeLights: [
			{ id: "lamp_1", pos: [0, 2.4, 1], colorHex: "#ffcb80", intensity: 14, room: "living_room" },
		],
		playerPos: [0, 0, 1],
		playerRoom: "living_room",
	});
	assert.equal(complexLit.bounceNodes.length, 1);
	assert.ok(complexLit.bounceNodes[0].intensity > 0.5);

	const glowDark = LightingPhysics.computeIndicatorGlowLevel({
		activeRatio: 1,
		ambientLightLevel: 0.05,
		indirectMode: "complex",
	});
	const glowBright = LightingPhysics.computeIndicatorGlowLevel({
		activeRatio: 1,
		ambientLightLevel: 0.9,
		indirectMode: "complex",
	});
	assert.ok(glowDark.microPointIntensity > glowBright.microPointIntensity);
});
