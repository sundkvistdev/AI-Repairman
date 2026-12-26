import test from "node:test";
import assert from "node:assert/strict";
import { ProceduralPbrGenerator } from "./ProceduralPbrGenerator";

test("ProceduralPbrGenerator synthesizes aligned albedo, Sobel normal, roughness, AO, and metalness maps", () => {
	const set = ProceduralPbrGenerator.generatePbrTextureSet("diamond_plate", 64, 42);
	const expectedBytes = 64 * 64 * 4;
	assert.equal(set.albedoRgba.length, expectedBytes);
	assert.equal(set.normalRgba.length, expectedBytes);
	assert.equal(set.roughnessRgba.length, expectedBytes);
	assert.equal(set.aoRgba.length, expectedBytes);
	assert.equal(set.metalnessRgba.length, expectedBytes);

	// Tangent normal B channel points outward (>= 128 on average)
	let avgB = 0;
	for (let i = 2; i < set.normalRgba.length; i += 4) {
		avgB += set.normalRgba[i];
	}
	avgB /= 64 * 64;
	assert.ok(avgB > 180);

	const derived = ProceduralPbrGenerator.bakeDerivedMapsFromAlbedoRgba(set.albedoRgba, 64, 64, 2.8);
	assert.equal(derived.normalRgba.length, expectedBytes);
	assert.equal(derived.roughnessRgba.length, expectedBytes);
	assert.equal(derived.aoRgba.length, expectedBytes);
});
