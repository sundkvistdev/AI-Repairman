import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { ContentRepositoryLoader } from "./ContentRepositoryLoader";
import { PackageIdResolver } from "./PackageIdResolver";

test("ContentRepositoryLoader hydrates public/gameConfig.json -> samsoft.ghr.content/1.0.0 with zero checksum failures", () => {
	const publicDir = path.resolve(process.cwd(), "public");
	const snap = ContentRepositoryLoader.hydrateNodeSync(publicDir);

	assert.equal(snap.hydrated, true);
	assert.equal(snap.gameId, "samsoft.ghr.game");
	assert.ok(snap.packageIds.includes("samsoft.ghr.content"));
	assert.equal(snap.checksumFailures.length, 0, `Unexpected checksum failures: ${snap.checksumFailures.join("; ")}`);
	assert.ok(snap.checksumVerifiedCount >= 140);

	// Verify asset category counts from public/ghr/content/samsoft.ghr.content/1.0.0/
	assert.equal(Object.keys(snap.textures).length, 18);
	assert.equal(Object.keys(snap.materials).length, 14);
	assert.equal(Object.keys(snap.meshes).length, 6);
	assert.equal(Object.keys(snap.sounds).length, 20);
	assert.equal(snap.sounds.breaker_pop?.mimeType, "audio/mpeg");
	assert.equal(snap.sounds.breaker_pop?.variationFilePaths?.length, 3);
	assert.equal(snap.sounds.hammer_thud?.variationFilePaths?.length, 7);
	assert.equal(snap.sounds.door_close?.audioFilePath, "mp3/door_close.mp3");
	assert.equal(Object.keys(snap.parts).length, 30);
	assert.equal(Object.keys(snap.maps).length, 1);
	assert.equal(Object.keys(snap.missions).length, 2);
	assert.equal(Object.keys(snap.routines).length, 14);
	assert.ok(Object.keys(snap.uis).length >= 2);
	assert.ok(snap.uis.titleScreen);
	assert.ok(snap.uis.gameHud);

	// Verify exclusive routine storage modes across migrated stock routines (12 .rout + 2 .rb)
	let sourceCount = 0;
	let bytecodeCount = 0;
	for (const routine of Object.values(snap.routines)) {
		if (routine.storageMode === "source") {
			sourceCount++;
			assert.ok(routine.sourceCode && routine.sourceCode.length > 0);
			assert.equal(routine.bytecodeB64, undefined);
		} else if (routine.storageMode === "bytecode") {
			bytecodeCount++;
			assert.ok(routine.bytecodeB64 && routine.bytecodeB64.length > 0);
			assert.equal(routine.sourceCode, undefined);
		} else {
			assert.fail(`Unexpected stock routine storageMode for ${routine.id}`);
		}
	}
	assert.equal(sourceCount, 12);
	assert.equal(bytecodeCount, 2);
	assert.equal(snap.routines.on_shift_start?.storageMode, "bytecode");
	assert.equal(snap.routines.safety_notice?.storageMode, "bytecode");

	// Verify package-local vs qualified samsoft.ghr.content.* ID lookup
	const texLocal = PackageIdResolver.lookup(
		snap.textures,
		"tex_grass",
		"samsoft.ghr.content",
		snap.textureAliases,
	);
	const texQual = PackageIdResolver.lookup(
		snap.textures,
		"samsoft.ghr.content.tex_grass",
		"samsoft.ghr.content",
		snap.textureAliases,
	);
	assert.ok(texLocal);
	assert.equal(texLocal?.id, texQual?.id);

	const missionQual = PackageIdResolver.lookup(
		snap.missions,
		"samsoft.ghr.content.mission0",
		"samsoft.ghr.content",
		snap.missionAliases,
	);
	assert.equal(missionQual?.id, "mission0");

	// Legacy locations must stay deleted
	assert.equal(existsSync(path.resolve(process.cwd(), "src/json")), false);
	assert.equal(existsSync(path.resolve(publicDir, "ghr/content/ghr.content")), false);
});
