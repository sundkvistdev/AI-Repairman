import test from "node:test";
import assert from "node:assert/strict";
import { MeshModelerCore } from "./MeshModelerCore";
import { ObjCodec } from "./ObjCodec";

test("ObjCodec.parseFromObj converts +Z up coordinate system, scales, and flips winding", () => {
	const rawObj = [
		"o TestZUp",
		"v 10 0 100",
		"v 20 50 100",
		"v 10 50 200",
		"f 1 2 3",
	].join("\n");

	const imported = ObjCodec.parseFromObj(rawObj, "TestZUp", {
		upAxis: "z",
		scale: 0.01,
		flipWinding: true,
	});
	// v0=(10,0,100) Z-up -> Y-up is (10, 100, 0) * 0.01 = (0.1, 1.0, 0)
	assert.ok(Math.abs(imported.vertices[0][0] - 0.1) < 1e-6);
	assert.ok(Math.abs(imported.vertices[0][1] - 1.0) < 1e-6);
	assert.ok(Math.abs(imported.vertices[0][2] - 0) < 1e-6);
	// v1=(20,50,100) -> (0.2, 1.0, -0.5)
	assert.ok(Math.abs(imported.vertices[1][2] + 0.5) < 1e-6);
	// Winding reversed from [0,1,2] -> [2,1,0]
	assert.deepEqual(imported.faces[0].indices, [2, 1, 0]);
});

test("MeshModelerCore.rotateSubObjects and scaleSubObjects transform selected face around its centroid", () => {
	const box = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 1, 1] });
	// Face 4 is +Y top face [3,2,6,7], vertices at y=+0.5 centered at (0, 0.5, 0)
	const scaled = MeshModelerCore.scaleSubObjects(box, "face", [4], [0.5, 1, 0.5]);
	assert.ok(Math.abs(scaled.vertices[3][0] + 0.25) < 1e-6);
	assert.ok(Math.abs(scaled.vertices[2][0] - 0.25) < 1e-6);
	assert.ok(Math.abs(scaled.vertices[3][1] - 0.5) < 1e-6);

	const rotated = MeshModelerCore.rotateSubObjects(box, "face", [4], [0, 90, 0]);
	// Vertex 3 starts at (-0.5, 0.5, 0.5); rotated 90 deg Y around (0, 0.5, 0):
	// x' = z = 0.5, z' = -x = 0.5
	assert.ok(Math.abs(rotated.vertices[3][0] - 0.5) < 1e-5);
	assert.ok(Math.abs(rotated.vertices[3][2] - 0.5) < 1e-5);
	// Bottom vertex 0 should remain untouched
	assert.deepEqual(rotated.vertices[0], box.vertices[0]);
});

test("MeshModelerCore.decimateMesh reduces triangle count on subdivided sphere", () => {
	const sphere = MeshModelerCore.createPrimitive({ kind: "sphere", radiusTop: 0.5, segments: 18 });
	const triBefore = MeshModelerCore.triangulate(sphere).faces.length;
	const decimated = MeshModelerCore.decimateMesh(sphere, 0.35);
	assert.ok(decimated.faces.length < triBefore, `expected < ${triBefore}, got ${decimated.faces.length}`);
	assert.ok(decimated.faces.length >= 4);
});
