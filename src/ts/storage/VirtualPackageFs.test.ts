import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { Crc32Utils } from "./Crc32Utils";
import { VirtualPackageFs } from "./VirtualPackageFs";
import { RuntimeZipPackage } from "./RuntimeZipPackage";
import { ZipArchiveCodec } from "./ZipArchiveCodec";

test("VirtualPackageFs enforces strict containment and resolves relative & root-anchored paths", () => {
	assert.equal(
		VirtualPackageFs.resolvePackagePath("textures/list.json", "texture0.png"),
		"textures/texture0.png",
	);
	assert.equal(
		VirtualPackageFs.resolvePackagePath("parts/sub/sw.part.json", "../shared/geo.json"),
		"parts/shared/geo.json",
	);
	assert.equal(
		VirtualPackageFs.resolvePackagePath("parts/sub/sw.part.json", "/meshes/cube.obj"),
		"meshes/cube.obj",
	);
	assert.throws(() => {
		VirtualPackageFs.resolvePackagePath("textures/list.json", "../../etc/passwd");
	}, /Path traversal blocked/);
	assert.throws(() => {
		VirtualPackageFs.resolvePackagePath("manifest.json", "../secret.txt");
	}, /Path traversal blocked/);
});

test("RuntimeZipPackage round-trips manifest addon/replace packages with CRC32 verification", () => {
	const texBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);
	const listJson = JSON.stringify(["../raw/tex0.png", "/textures/tex1.png"]);
	const manifestJson = JSON.stringify({
		id: "samsoft.ghrmodtest",
		type: "replace",
		textureList: "textures/nested/list.json",
		checksums: "checksums.json",
	});
	const checksums = JSON.stringify({
		"textures/raw/tex0.png": Crc32Utils.computeCrc32Hex(texBytes),
		"textures/tex1.png": Crc32Utils.computeCrc32Hex(texBytes),
		"textures/nested/list.json": Crc32Utils.computeCrc32Hex(strToU8(listJson)),
	});

	const zipBytes = zipSync({
		"manifest.json": strToU8(manifestJson),
		"textures/nested/list.json": strToU8(listJson),
		"textures/raw/tex0.png": texBytes,
		"textures/tex1.png": texBytes,
		"checksums.json": strToU8(checksums),
	});

	const imported = RuntimeZipPackage.importManifestPackageFromZip(zipBytes);
	assert.equal(imported.ok, true);
	assert.equal(imported.isManifestPackage, true);
	assert.equal(imported.bundle.packageMeta?.type, "replace");
	assert.equal(imported.bundle.packageMeta?.replaceBaseAssets, true);
	assert.equal(imported.checksumMismatches, 0);
	assert.ok(imported.bundle.assets?.textures.tex0?.dataUrl?.startsWith("data:image/png;base64,"));
	assert.ok(imported.bundle.assets?.textures.tex1?.dataUrl?.startsWith("data:image/png;base64,"));

	// Verify ZipArchiveCodec delegates manifest mods AND still exports checksums
	const exportedZip = ZipArchiveCodec.exportBundleToZipBytes(imported.bundle);
	const reimported = ZipArchiveCodec.importBundleFromZipBytes(exportedZip);
	assert.equal(reimported.ok, true);
	assert.equal(reimported.packageMeta?.replaceBaseAssets, true);
	assert.equal(Object.keys(reimported.bundle.assets?.textures ?? {}).length, 2);
});
