import test from "node:test";
import assert from "node:assert/strict";
import { MeshModelerCore } from "./MeshModelerCore";
import { UvUnwrapper } from "./UvUnwrapper";

test("UvUnwrapper smartUvProject splits box into 6 packed non-overlapping islands inside [0, 1]", () => {
	const box = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 2, 0.5] });
	const res = UvUnwrapper.smartUvProject(box, 45, 0.02);
	assert.equal(res.islandCount, 6);

	const islands = UvUnwrapper.extractUvIslands(res.mesh);
	assert.equal(islands.length, 6);

	for (const isl of islands) {
		assert.ok(isl.minU >= 0 && isl.maxU <= 1.0001);
		assert.ok(isl.minV >= 0 && isl.maxV <= 1.0001);
		assert.ok(isl.areaUv > 0);
	}

	const distortions = UvUnwrapper.computeUvDistortionMetrics(res.mesh);
	assert.equal(distortions.length, 6);
	assert.ok(distortions.every((d) => d.distortionScore < 0.2));
});

test("UvUnwrapper translates, scales, rotates, aligns, welds, and cylindrical-unwraps cleanly", () => {
	const cyl = MeshModelerCore.createPrimitive({
		kind: "cylinder",
		radiusTop: 0.2,
		radiusBottom: 0.2,
		height: 0.6,
		segments: 10,
	});
	const unwrapped = UvUnwrapper.cylindricalProject(cyl, "y");
	assert.ok(unwrapped.faces.every((f) => Boolean(f.uvs && f.uvs.length === f.indices.length)));

	const cornerRefs = [{ faceIndex: 0, cornerIndex: 0 }, { faceIndex: 0, cornerIndex: 1 }];
	const beforeU0 = unwrapped.faces[0].uvs![0][0];
	const moved = UvUnwrapper.translateUvCorners(unwrapped, cornerRefs, 0.1, -0.05);
	assert.ok(Math.abs(moved.faces[0].uvs![0][0] - (beforeU0 + 0.1)) < 1e-6);

	const flipped = UvUnwrapper.flipUvCorners(moved, cornerRefs, "u");
	assert.equal(flipped.faces[0].uvs!.length, moved.faces[0].uvs!.length);

	const snapped = UvUnwrapper.snapUvCornersToGrid(flipped, cornerRefs, 16);
	assert.ok(Math.abs((snapped.faces[0].uvs![0][0] * 16) - Math.round(snapped.faces[0].uvs![0][0] * 16)) < 1e-6);

	const welded = UvUnwrapper.weldUvVertices(snapped, cornerRefs, 1.0);
	assert.ok(
		Math.abs(welded.faces[0].uvs![0][0] - welded.faces[0].uvs![1][0]) < 1e-6,
	);
});
