import test from "node:test";
import assert from "node:assert/strict";
import { TerrainCore } from "./TerrainCore";

test("TerrainCore creates flat terrain, resamples resolution bilinearly, and reads/writes node heights", () => {
	const t = TerrainCore.createFlatTerrain({
		id: "test_ground",
		width: 20,
		depth: 20,
		resolutionX: 4,
		resolutionZ: 4,
		pos: [0, 0, 0],
	});
	assert.equal(t.heights.length, 25);

	// Raise center node (col=2, row=2) -> world (0, 0)
	const raised = TerrainCore.setTerrainNodeHeight(t, 2, 2, 2.0);
	const centerH = TerrainCore.getTerrainHeightAtWorld(raised, 0, 0);
	assert.ok(centerH !== null && Math.abs(centerH - 2.0) < 1e-4);

	// Outside terrain returns null
	assert.equal(TerrainCore.getTerrainHeightAtWorld(raised, 50, 50), null);

	// Double resolution via bilinear resampling preserves center height
	const hiRes = TerrainCore.setTerrainResolution(raised, 8, 8);
	assert.equal(hiRes.resolutionX, 8);
	assert.equal(hiRes.resolutionZ, 8);
	assert.equal(hiRes.heights.length, 81);
	const hiCenter = TerrainCore.getTerrainHeightAtWorld(hiRes, 0, 0);
	assert.ok(hiCenter !== null && Math.abs(hiCenter - 2.0) < 1e-4);
});

test("TerrainCore applyHeightBrush supports raise, lower, smooth, and flatten brushes", () => {
	let t = TerrainCore.createFlatTerrain({
		width: 10,
		depth: 10,
		resolutionX: 10,
		resolutionZ: 10,
		pos: [0, 0, 0],
	});

	t = TerrainCore.applyHeightBrush(t, 0, 0, "raise", 2.5, 0.8);
	const peak = TerrainCore.getTerrainHeightAtWorld(t, 0, 0) ?? 0;
	assert.ok(peak > 0.7);

	t = TerrainCore.applyHeightBrush(t, 0, 0, "lower", 2.5, 0.3);
	const afterLower = TerrainCore.getTerrainHeightAtWorld(t, 0, 0) ?? 0;
	assert.ok(afterLower < peak);

	t = TerrainCore.applyHeightBrush(t, 0, 0, "smooth", 3.0, 0.6);
	const smoothed = TerrainCore.getTerrainHeightAtWorld(t, 0, 0) ?? 0;
	assert.ok(smoothed <= afterLower);

	t = TerrainCore.applyHeightBrush(t, 0, 0, "flatten", 4.0, 1.0, 1.25);
	const flattened = TerrainCore.getTerrainHeightAtWorld(t, 0, 0) ?? 0;
	assert.ok(Math.abs(flattened - 1.25) < 0.25);
});

test("TerrainCore buildTerrainGeometryBuffers generates tile_uniform vs stretch UVs and normalized paintUvs", () => {
	const tiled = TerrainCore.createFlatTerrain({
		width: 12,
		depth: 8,
		resolutionX: 6,
		resolutionZ: 4,
		wrapMode: "tile_uniform",
		uvScale: [0.5, 0.5],
	});
	const bufTiled = TerrainCore.buildTerrainGeometryBuffers(tiled);
	const cols = tiled.resolutionX + 1;
	const rows = tiled.resolutionZ + 1;
	assert.equal(bufTiled.positions.length, cols * rows * 3);
	assert.equal(bufTiled.indices.length, tiled.resolutionX * tiled.resolutionZ * 6);

	// Far corner in tile_uniform should equal (width * uvScaleX, depth * uvScaleZ) = (6, 4)
	const lastIdx = cols * rows - 1;
	assert.ok(Math.abs(bufTiled.uvs[lastIdx * 2] - 6) < 1e-4);
	assert.ok(Math.abs(bufTiled.uvs[lastIdx * 2 + 1] - 4) < 1e-4);
	assert.ok(Math.abs(bufTiled.paintUvs[lastIdx * 2] - 1) < 1e-5);
	assert.ok(Math.abs(bufTiled.paintUvs[lastIdx * 2 + 1] - 0) < 1e-5);

	const stretched = { ...tiled, wrapMode: "stretch" as const, uvScale: [2, 3] as [number, number] };
	const bufStretched = TerrainCore.buildTerrainGeometryBuffers(stretched);
	assert.ok(Math.abs(bufStretched.uvs[lastIdx * 2] - 2) < 1e-4);
	assert.ok(Math.abs(bufStretched.uvs[lastIdx * 2 + 1] - 3) < 1e-4);
});
