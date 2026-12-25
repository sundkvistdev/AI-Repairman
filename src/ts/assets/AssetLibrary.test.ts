import test from "node:test";
import assert from "node:assert/strict";
import { AssetLibrary } from "./AssetLibrary";

test("AssetLibrary merges builtin and custom textures, materials, meshes, and sounds", () => {
	const custom = AssetLibrary.createEmptyAssetSection();
	custom.textures.tex_custom_mud = {
		id: "tex_custom_mud",
		name: "Custom Mud",
		category: "terrain",
		mimeType: "image/png",
		width: 128,
		height: 128,
		wrapMode: "tile_uniform",
		repeat: [8, 8],
		dataUrl: "data:image/png;base64,iVBORw0KGgo=",
	};
	custom.sounds.sfx_custom_bell = {
		id: "sfx_custom_bell",
		name: "Custom Shop Bell",
		source: "uploaded",
		category: "World",
		mimeType: "audio/wav",
		dataUrl: "data:audio/wav;base64,UklGRg==",
	};

	const allTextures = AssetLibrary.listAllTextures(custom);
	assert.ok(allTextures.some((t) => t.id === "tex_grass"));
	assert.ok(allTextures.some((t) => t.id === "tex_custom_mud"));
	assert.equal(AssetLibrary.getTextureById("tex_custom_mud", custom)?.name, "Custom Mud");

	const allSounds = AssetLibrary.listAllSounds(custom);
	assert.ok(allSounds.some((s) => s.id === "switch_on"));
	assert.ok(allSounds.some((s) => s.id === "sfx_custom_bell"));
	assert.equal(AssetLibrary.getSoundById("sfx_custom_bell", custom)?.source, "uploaded");
});

test("AssetLibrary resolves editable mesh data from either editableMesh or serialized objText", () => {
	const shedExt = AssetLibrary.getMeshById("mesh_shed_exterior");
	assert.ok(shedExt);
	assert.equal(shedExt?.meshClass, "exterior");

	const cloned = AssetLibrary.resolveMeshEditableData(shedExt);
	assert.ok(cloned && cloned.vertices.length >= 8 && cloned.faces.length >= 6);

	const objOnlyMesh = {
		id: "obj_only",
		name: "ParsedObj",
		meshClass: "interior" as const,
		objText: shedExt!.objText!,
	};
	const parsed = AssetLibrary.resolveMeshEditableData(objOnlyMesh);
	assert.ok(parsed);
	assert.equal(parsed?.vertices.length, cloned?.vertices.length);
	assert.equal(parsed?.faces.length, cloned?.faces.length);
});
