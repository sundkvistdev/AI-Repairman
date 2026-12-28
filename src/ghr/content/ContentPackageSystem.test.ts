import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { ENGINE_VERSION } from "../EngineVersion";
import { ContentPackageSystem } from "./ContentPackageSystem";
import { AssetLibrary } from "../../ts/assets/AssetLibrary";
import { RuntimeZipPackage } from "../../ts/storage/RuntimeZipPackage";
import { DeveloperContentStoreTypes } from "../../ts/simulation/DeveloperContentStoreTypes";

test("Engine version is upgraded to 2.0.0", () => {
	assert.equal(ENGINE_VERSION, "2.0.0");
});

test("Semver parser and <100 rollover math", () => {
	assert.equal(ContentPackageSystem.incrementSemver("1.8.99", "patch"), "1.9.0");
	assert.equal(ContentPackageSystem.incrementSemver("1.99.99", "patch"), "2.0.0");
	assert.equal(ContentPackageSystem.incrementSemver("1.99.12", "minor"), "2.0.0");
	assert.equal(ContentPackageSystem.incrementSemver("1.4.22", "major"), "2.0.0");
	assert.equal(ContentPackageSystem.compareSemver("1.9.0", "1.10.0") < 0, true);
});

test("VersionedContent orders version directories numerically", () => {
	const vRes = ContentPackageSystem.validateVersionedContentManifest({
		type: "samsoft.ghr.VersionedContent",
		contentVersionDirectories: ["1.10.0/", "1.2.0/", "1.9.99/"],
	});
	assert.equal(vRes.ok, true);
	const ordered = ContentPackageSystem.getOrderedVersionDirectories(vRes.data!);
	assert.deepEqual(ordered, ["1.2.0/", "1.9.99/", "1.10.0/"]);
});

test("Package layer resolution supports addon blank shadowing and replace mode", () => {
	const resolved = ContentPackageSystem.resolvePackageLayers([
		{
			id: "samsoft.core",
			version: "1.0.0",
			kind: "addon",
			items: { wallA: { color: "red" }, wallB: { color: "blue" } },
		},
		{
			id: "community.addon",
			version: "1.0.0",
			kind: "addon",
			items: { wallB: { __blank: true }, wallC: { color: "green" } },
		},
	]);
	assert.equal("wallA" in resolved.items, true);
	assert.equal("wallB" in resolved.items, false);
	assert.equal("wallC" in resolved.items, true);
	assert.deepEqual(resolved.shadowedIds, ["wallB"]);

	const replaced = ContentPackageSystem.resolvePackageLayers([
		{
			id: "samsoft.core",
			version: "1.0.0",
			kind: "addon",
			items: { wallA: { color: "red" } },
		},
		{
			id: "total.overhaul",
			version: "2.0.0",
			kind: "replace",
			items: { wallX: { color: "black" } },
		},
	]);
	assert.equal("wallA" in replaced.items, false);
	assert.equal("wallX" in replaced.items, true);
	assert.equal(replaced.replacedByPackageId, "total.overhaul");
});

test("Legacy manifest.json upgrades cleanly to index.json schema", () => {
	const up = ContentPackageSystem.upgradeLegacyManifest({
		id: "mod.legacy",
		name: "Legacy Pack",
		version: "1.2.0",
		type: "addon",
		mapList: "Maps/maps.json",
		routineList: "Routines/routines.json",
	});
	assert.equal(up.modern.type, "samsoft.ghr.Content");
	assert.equal(up.warnings.length > 0, true);
	const val = ContentPackageSystem.validateContentPackageManifest(up.modern);
	assert.equal(val.ok, true);
});

test("Save As category validation allows nested paths and blocks cross-category saves", () => {
	const good = ContentPackageSystem.validateSaveCategoryPath("Meshes", "Meshes/MyMeshes/TestMesh1");
	assert.equal(good.ok, true);
	assert.equal(good.normalizedPath, "Meshes/MyMeshes/TestMesh1");

	const autoPrefixed = ContentPackageSystem.validateSaveCategoryPath("Maps", "CustomMaps/Barn");
	assert.equal(autoPrefixed.ok, true);
	assert.equal(autoPrefixed.normalizedPath, "Maps/CustomMaps/Barn");

	const illegal = ContentPackageSystem.validateSaveCategoryPath("Meshes", "Maps/MyIllegalMesh");
	assert.equal(illegal.ok, false);
	assert.match(illegal.error ?? "", /Maps/);
});

test("RuntimeZipPackage emits v2.0.0 index.json + checksums.json and roundtrips Other/ files", () => {
	const bundle: DeveloperContentStoreTypes.StoredCustomBundle = {
		version: 1,
		parts: {},
		houses: {},
		missions: {},
		routines: {},
		bakedObjs: {},
		assets: AssetLibrary.createEmptyAssetSection(),
		otherFiles: {
			"Other/notes.bin": {
				path: "Other/notes.bin",
				name: "notes.bin",
				mimeType: "application/octet-stream",
				dataB64: Buffer.from("REPAIRMAN2", "utf8").toString("base64"),
				sizeBytes: 10,
			},
		},
	};
	const zipBytes = RuntimeZipPackage.exportManifestPackageZip(bundle, {}, { packageType: "addon" });
	const entries = unzipSync(zipBytes);
	assert.ok(entries["index.json"], "index.json must exist in exported ZIP");
	assert.ok(entries["checksums.json"], "checksums.json must exist in exported ZIP");
	assert.ok(entries["Other/notes.bin"], "Other/notes.bin must exist in exported ZIP");

	const indexObj = JSON.parse(strFromU8(entries["index.json"]));
	assert.equal(indexObj.type, "samsoft.ghr.Content");

	const imported = RuntimeZipPackage.importManifestPackageFromZip(zipBytes);
	assert.equal(imported.ok, true);
	assert.equal(imported.checksumMismatches, 0);
	assert.ok(imported.bundle.otherFiles?.["Other/notes.bin"]);
	assert.equal(imported.bundle.otherFiles["Other/notes.bin"].sizeBytes, 10);
});

test("RoutineCollection rejects listing the same routine in both sourceFilePaths and compiledFilePaths", () => {
	const valid = ContentPackageSystem.validateRoutineCollection({
		type: "samsoft.ghr.RoutineCollection",
		id: "routines",
		sourceFilePaths: ["interact_front_door.rout"],
		compiledFilePaths: ["on_shift_start.rb"],
	});
	assert.equal(valid.ok, true);

	const invalid = ContentPackageSystem.validateRoutineCollection({
		type: "samsoft.ghr.RoutineCollection",
		id: "routines",
		sourceFilePaths: ["safety_notice.rout"],
		compiledFilePaths: ["safety_notice.rb"],
	});
	assert.equal(invalid.ok, false);
	assert.match(invalid.errors[0] ?? "", /never both/i);
});

test("PackageIdResolver resolves package-local and fully qualified samsoft.ghr.content.* IDs", async () => {
	const { PackageIdResolver } = await import("./PackageIdResolver");
	assert.equal(
		PackageIdResolver.qualifyId("samsoft.ghr.content", "tex_grass"),
		"samsoft.ghr.content.tex_grass",
	);
	assert.equal(
		PackageIdResolver.qualifyId("samsoft.ghr.content", "samsoft.ghr.content.tex_grass"),
		"samsoft.ghr.content.tex_grass",
	);
	assert.equal(
		PackageIdResolver.getLocalId("samsoft.ghr.content", "samsoft.ghr.content.tex_grass"),
		"tex_grass",
	);

	const texObj = { id: "tex_grass" };
	const map: Record<string, { id: string }> = {
		tex_grass: texObj,
	};
	const aliases: Record<string, { id: string }> = {
		"samsoft.ghr.content.tex_grass": texObj,
	};
	assert.equal(PackageIdResolver.lookup(map, "tex_grass", "samsoft.ghr.content", aliases)?.id, "tex_grass");
	assert.equal(
		PackageIdResolver.lookup(map, "samsoft.ghr.content.tex_grass", "samsoft.ghr.content", aliases)?.id,
		"tex_grass",
	);
});

