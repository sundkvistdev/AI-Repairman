import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, unzipSync, zipSync } from "fflate";
import { AssetLibrary } from "../assets/AssetLibrary";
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

test("RuntimeZipPackage compiles routines flagged compileForExport to exclusive .rb binary vs .rout source", () => {
	const bundle = {
		version: 1 as const,
		parts: {},
		houses: {},
		missions: {},
		assets: AssetLibrary.createEmptyAssetSection(),
		routines: {
			compiled_visual: {
				id: "compiled_visual",
				name: "Compiled Visual",
				contextMode: "part_local" as const,
				compileForExport: true,
				storageMode: "bytecode" as const,
				steps: [
					{ type: "set_signal" as const, signal: "@self.door.handle.lamp", value: true },
				],
			},
			uncompiled_visual: {
				id: "uncompiled_visual",
				name: "Source Only Visual",
				contextMode: "global" as const,
				compileForExport: false,
				storageMode: "source" as const,
				steps: [
					{ type: "set_signal" as const, signal: "plain_flag", value: true },
				],
			},
		},
	};
	const zipBytes = RuntimeZipPackage.exportManifestPackageZip(bundle, {}, { packageType: "addon" });
	const raw = unzipSync(zipBytes);
	assert.ok(raw["routines/compiled_visual.rb"], "Expected .rb binary for bytecode routine");
	assert.equal(raw["routines/compiled_visual.rout"], undefined, "Bytecode routine must not also emit .rout");
	assert.equal(raw["routines/compiled_visual.ghbc"], undefined, "Deprecated .ghbc must not be emitted");
	assert.ok(raw["routines/uncompiled_visual.rout"], "Expected .rout source for source routine");
	assert.equal(raw["routines/uncompiled_visual.rb"], undefined, "Source routine must not also emit .rb");
	assert.ok(raw["routines/collection.json"], "Expected samsoft.ghr.RoutineCollection");

	const col = JSON.parse(new TextDecoder().decode(raw["routines/collection.json"])) as {
		type: string;
		sourceFilePaths: string[];
		compiledFilePaths: string[];
	};
	assert.equal(col.type, "samsoft.ghr.RoutineCollection");
	assert.deepEqual(col.sourceFilePaths, ["uncompiled_visual.rout"]);
	assert.deepEqual(col.compiledFilePaths, ["compiled_visual.rb"]);

	const reimported = RuntimeZipPackage.importManifestPackageFromZip(zipBytes);
	assert.equal(reimported.ok, true);
	assert.equal(reimported.bundle.routines?.compiled_visual?.storageMode, "bytecode");
	assert.ok(reimported.bundle.routines?.compiled_visual?.bytecodeB64);
	assert.equal(reimported.bundle.routines?.compiled_visual?.sourceCode, undefined);
	assert.equal(reimported.bundle.routines?.uncompiled_visual?.storageMode, "source");
	assert.ok(reimported.bundle.routines?.uncompiled_visual?.sourceCode);
	assert.equal(reimported.bundle.routines?.uncompiled_visual?.bytecodeB64, undefined);
});

test("RuntimeZipPackage exports default Core Asset Pack ZIP and round-trips cleanly", () => {
	const coreZip = ZipArchiveCodec.exportCoreBundleToZipBytes(null, {}, { packageType: "replace" });
	const raw = unzipSync(coreZip);
	assert.ok(raw["index.json"], "New packages should emit index.json");
	assert.equal(raw["manifest.json"], undefined, "New packages must omit deprecated manifest.json");
	assert.ok(raw["checksums.json"]);
	assert.ok(raw["baseGameOverrides.json"]);

	const parsedIndex = JSON.parse(new TextDecoder().decode(raw["index.json"])) as { type: string; kind: string };
	assert.equal(parsedIndex.type, "samsoft.ghr.Content");
	assert.equal(parsedIndex.kind, "replace");
	const parsedChecksums = JSON.parse(new TextDecoder().decode(raw["checksums.json"])) as { type: string };
	assert.equal(parsedChecksums.type, "samsoft.ghr.ChecksumCollection");

	const reimported = ZipArchiveCodec.importBundleFromZipBytes(coreZip);
	assert.equal(reimported.ok, true);
	assert.equal(reimported.checksumMismatches, 0);
	assert.equal(reimported.packageMeta?.type, "replace");
	assert.ok((reimported.importedTextures ?? 0) >= 10);
	assert.ok((reimported.importedMaterials ?? 0) >= 5);
	assert.ok((reimported.importedParts ?? 0) >= 25);
	assert.ok(reimported.bundle.parts.pilot_indicator_panel !== undefined);
	assert.ok((reimported.importedHouses ?? 0) >= 1);
	assert.ok((reimported.importedRoutines ?? 0) >= 2);
});

