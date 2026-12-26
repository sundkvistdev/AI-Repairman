import test from "node:test";
import assert from "node:assert/strict";
import { AdvancedModelingOps } from "./AdvancedModelingOps";
import { MeshModelerCore } from "./MeshModelerCore";
import { ObjCodec } from "./ObjCodec";

test("AdvancedModelingOps bevelEdges, insetFaces, and smoothVertices preserve closed topology", () => {
	const box = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 1, 1] });
	const edges = MeshModelerCore.listUniqueEdges(box);
	assert.equal(edges.length, 12);

	const bevelRes = AdvancedModelingOps.bevelEdges(box, [edges[0], edges[1]], 0.08, 2);
	assert.ok(bevelRes.mesh.vertices.length > box.vertices.length);
	assert.ok(bevelRes.mesh.faces.length > box.faces.length);
	const baked = ObjCodec.buildNormalizedMeshArrays(bevelRes.mesh);
	assert.ok(baked.triangleCount >= 12);

	const insetRes = AdvancedModelingOps.insetFaces(box, [0], 0.25, 0.05);
	assert.equal(insetRes.innerFaceIndices.length, 1);
	assert.equal(insetRes.mesh.faces.length, box.faces.length + 4);

	const smoothed = AdvancedModelingOps.smoothVertices(bevelRes.mesh, undefined, 0.4, 2);
	assert.equal(smoothed.vertices.length, bevelRes.mesh.vertices.length);
});

test("AdvancedModelingOps bisectMeshPlane, mirrorMesh, lathe, extrude2d, and arrayDuplicate work accurately", () => {
	const box = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 1, 1] });
	const cut = AdvancedModelingOps.bisectMeshPlane(box, "y", 0, "positive", true);
	assert.ok(cut.mesh.vertices.every((v) => v[1] <= 1e-5));
	assert.ok(cut.cutVertexIndices.length >= 4);

	const offsetWedge = MeshModelerCore.createPrimitive({
		kind: "wedge",
		pos: [0.5, 0, 0],
		size: [0.4, 0.4, 0.4],
	});
	const mirrored = AdvancedModelingOps.mirrorMesh(offsetWedge, "x", 0.005, true);
	assert.ok(mirrored.faces.length === offsetWedge.faces.length * 2);
	assert.ok(mirrored.vertices.some((v) => v[0] < -0.5));

	const lathe = AdvancedModelingOps.revolveLatheProfile(
		[[0.02, -0.3], [0.22, -0.1], [0.14, 0.2], [0.2, 0.35]],
		12,
		360,
	);
	assert.ok(lathe.faces.length >= 36);

	const extrude2d = AdvancedModelingOps.extrudePolygon2d(
		[[-0.2, -0.1], [0.2, -0.1], [0.25, 0.15], [0, 0.25], [-0.25, 0.15]],
		0.24,
	);
	assert.equal(extrude2d.faces.length, 7);

	const arr = AdvancedModelingOps.arrayDuplicate(box, 3, [1.2, 0, 0]);
	assert.equal(arr.faces.length, box.faces.length * 3);
});
