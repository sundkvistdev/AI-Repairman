import { AssetLibraryTypes } from "../../ts/assets/AssetLibraryTypes";
import { ObjCodec } from "../../ts/modeling/ObjCodec";
import { BaseGameOverrides } from "../../ts/simulation/BaseGameOverrides";
import { BaseGameOverridesTypes } from "../../ts/simulation/BaseGameOverridesTypes";
import { HouseLoaderTypes } from "../../ts/simulation/HouseLoaderTypes";
import { MissionCatalogTypes } from "../../ts/simulation/MissionCatalogTypes";
import { PartCatalogLoaderTypes } from "../../ts/simulation/PartCatalogLoaderTypes";
import { RoutineBytecode } from "../../ts/simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../../ts/simulation/RoutineSourceCodec";
import { RoutineSystemTypes } from "../../ts/simulation/RoutineSystemTypes";
import { Crc32Utils } from "../../ts/storage/Crc32Utils";
import { UiDefinitionTypes } from "../ui/UiDefinitionTypes";
import { UiSchemaValidator } from "../ui/UiSchemaValidator";
import { ContentManifestTypes } from "./ContentManifestTypes";
import { ContentPackageSystem } from "./ContentPackageSystem";
import { ContentRuntimeStore } from "./ContentRuntimeStore";
import { ContentRuntimeStoreTypes } from "./ContentRuntimeStoreTypes";
import { PackageIdResolver } from "./PackageIdResolver";

const UTF8_DECODER = new TextDecoder("utf-8");

interface RepositoryIoAdapter {
	readBytes(relPath: string): Promise<Uint8Array | null>;
}

function joinRelPath(baseDir: string, rel: string): string {
	const cleanRel = rel.replace(/\\/g, "/").replace(/^\/+/, "");
	const cleanBase = baseDir.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
	const combined = cleanBase ? `${cleanBase}/${cleanRel}` : cleanRel;
	const parts: string[] = [];
	for (const seg of combined.split("/")) {
		if (!seg || seg === ".") continue;
		if (seg === "..") {
			if (parts.length > 0) parts.pop();
		} else {
			parts.push(seg);
		}
	}
	return parts.join("/");
}

function dirOfRelPath(filePath: string): string {
	const normalized = filePath.replace(/\\/g, "/");
	const idx = normalized.lastIndexOf("/");
	return idx >= 0 ? normalized.slice(0, idx) : "";
}

function decodeJsonBytes<T = unknown>(bytes: Uint8Array): T {
	return JSON.parse(UTF8_DECODER.decode(bytes)) as T;
}

function createNodeIoAdapter(publicRootDir: string): {
	readBytesSync(relPath: string): Uint8Array | null;
} {
	const getBuiltin = (
		process as unknown as { getBuiltinModule?: (name: string) => unknown }
	).getBuiltinModule;
	const fsMod = getBuiltin?.("node:fs") as typeof import("node:fs") | undefined;
	const pathMod = getBuiltin?.("node:path") as typeof import("node:path") | undefined;
	return {
		readBytesSync(relPath: string): Uint8Array | null {
			if (!fsMod || !pathMod) return null;
			const clean = relPath.replace(/^\/+/, "");
			const abs = pathMod.resolve(publicRootDir, clean);
			if (!fsMod.existsSync(abs)) return null;
			return new Uint8Array(fsMod.readFileSync(abs));
		},
	};
}

function loadFromSyncReader(
	readBytesSync: (relPath: string) => Uint8Array | null,
): ContentRuntimeStoreTypes.ContentRepositorySnapshot {
	const snapshot = ContentRuntimeStore.createEmptySnapshot();
	const readJsonSync = <T = unknown>(relPath: string): T | null => {
		const raw = readBytesSync(relPath);
		if (!raw) return null;
		return decodeJsonBytes<T>(raw);
	};

	const rawGameCfg = readJsonSync<unknown>("gameConfig.json");
	if (!rawGameCfg) {
		snapshot.warnings.push("Missing public/gameConfig.json.");
		return snapshot;
	}
	const cfgVal = ContentPackageSystem.validateGameConfiguration(rawGameCfg);
	if (!cfgVal.ok || !cfgVal.data) {
		snapshot.warnings.push(...cfgVal.errors);
		return snapshot;
	}
	snapshot.warnings.push(...cfgVal.warnings);

	const gameManifestPath = cfgVal.data.gameManifestFilePath;
	const rawGame = readJsonSync<unknown>(gameManifestPath);
	if (!rawGame) {
		snapshot.warnings.push(`Missing game manifest: ${gameManifestPath}`);
		return snapshot;
	}
	const gameVal = ContentPackageSystem.validateGameManifest(rawGame);
	if (!gameVal.ok || !gameVal.data) {
		snapshot.warnings.push(...gameVal.errors);
		return snapshot;
	}
	snapshot.warnings.push(...gameVal.warnings);
	snapshot.gameId = gameVal.data.id;
	snapshot.gameName = gameVal.data.name;

	const gameDir = dirOfRelPath(gameManifestPath);
	const gameContentManifestPath = joinRelPath(gameDir, gameVal.data.contentManifestFilePath);
	const rawGameContent = readJsonSync<unknown>(gameContentManifestPath);
	if (!rawGameContent) {
		snapshot.warnings.push(`Missing game content manifest: ${gameContentManifestPath}`);
		return snapshot;
	}
	const gcVal = ContentPackageSystem.validateGameContentManifest(rawGameContent);
	if (!gcVal.ok || !gcVal.data) {
		snapshot.warnings.push(...gcVal.errors);
		return snapshot;
	}
	snapshot.warnings.push(...gcVal.warnings);

	const contentRootDir = dirOfRelPath(gameContentManifestPath);
	for (const pkgDirRel of gcVal.data.contentDirectoryPaths) {
		const pkgRoot = joinRelPath(contentRootDir, pkgDirRel);
		const versionedPath = joinRelPath(pkgRoot, gcVal.data.versionedContentFilePath);
		const rawVersioned = readJsonSync<unknown>(versionedPath);
		if (!rawVersioned) {
			snapshot.warnings.push(`Missing versioned content manifest: ${versionedPath}`);
			continue;
		}
		const verVal = ContentPackageSystem.validateVersionedContentManifest(rawVersioned);
		if (!verVal.ok || !verVal.data) {
			snapshot.warnings.push(...verVal.errors);
			continue;
		}
		snapshot.warnings.push(...verVal.warnings);

		const orderedVersions = ContentPackageSystem.getOrderedVersionDirectories(verVal.data);
		for (const verDirRel of orderedVersions) {
			const verRoot = joinRelPath(pkgRoot, verDirRel);
			const pkgManifestPath = joinRelPath(verRoot, verVal.data.contentManifestFilePath);
			const pkgManifestBytes = readBytesSync(pkgManifestPath);
			if (!pkgManifestBytes) {
				snapshot.warnings.push(`Missing content manifest: ${pkgManifestPath}`);
				continue;
			}
			const pkgVal = ContentPackageSystem.validateContentPackageManifest(decodeJsonBytes(pkgManifestBytes));
			if (!pkgVal.ok || !pkgVal.data) {
				snapshot.warnings.push(...pkgVal.errors);
				continue;
			}
			snapshot.warnings.push(...pkgVal.warnings);
			const pkgManifest = pkgVal.data;
			const packageId = pkgManifest.id;
			if (!snapshot.packageIds.includes(packageId)) {
				snapshot.packageIds.push(packageId);
			}
			if (pkgManifest.kind === "replace") {
				snapshot.textures = {};
				snapshot.textureAliases = {};
				snapshot.materials = {};
				snapshot.materialAliases = {};
				snapshot.meshes = {};
				snapshot.meshAliases = {};
				snapshot.sounds = {};
				snapshot.soundAliases = {};
				snapshot.parts = {};
				snapshot.partAliases = {};
				snapshot.partPathsOrder = [];
				snapshot.maps = {};
				snapshot.mapAliases = {};
				snapshot.missions = {};
				snapshot.missionAliases = {};
				snapshot.routines = {};
				snapshot.routineAliases = {};
				snapshot.uis = {};
				snapshot.uiAliases = {};
				snapshot.languages = {};
				snapshot.languageAliases = {};
			}

			let expectedChecksums: Record<string, string> | null = null;
			const checksumsRel = pkgManifest.checksumsFilePath;
			if (checksumsRel) {
				const rawCsum = readJsonSync<unknown>(joinRelPath(verRoot, checksumsRel));
				if (rawCsum) {
					const csVal = ContentPackageSystem.validateChecksumCollection(rawCsum);
					if (csVal.ok && csVal.data) {
						expectedChecksums = csVal.data.checksums;
					}
				}
			}

			const verifyAndReadBytes = (relFromVerRoot: string): Uint8Array | null => {
				const cleanRel = relFromVerRoot.replace(/^\/+/, "").replace(/\\/g, "/");
				const fullPath = joinRelPath(verRoot, cleanRel);
				const bytes = readBytesSync(fullPath);
				if (!bytes) return null;
				if (expectedChecksums && expectedChecksums[cleanRel] !== undefined) {
					const actual = Crc32Utils.computeCrc32Hex(bytes).toLowerCase();
					const expected = expectedChecksums[cleanRel].toLowerCase();
					if (actual !== expected) {
						snapshot.checksumFailures.push(`${packageId}:${cleanRel} (${actual} != ${expected})`);
					} else {
						snapshot.checksumVerifiedCount++;
					}
				}
				return bytes;
			};

			// Verify manifest index.json checksum too if present
			if (expectedChecksums && expectedChecksums["index.json"] !== undefined) {
				const actualIdx = Crc32Utils.computeCrc32Hex(pkgManifestBytes).toLowerCase();
				if (actualIdx !== expectedChecksums["index.json"].toLowerCase()) {
					snapshot.checksumFailures.push(`${packageId}:index.json`);
				} else {
					snapshot.checksumVerifiedCount++;
				}
			}

			const verifyJson = <T = unknown>(relFromVerRoot: string): T | null => {
				const b = verifyAndReadBytes(relFromVerRoot);
				return b ? decodeJsonBytes<T>(b) : null;
			};

			const registerCollectionFiles = (
				explicitList: string[] | undefined,
				legacySingle: string | undefined,
			): string[] => {
				const out = new Set<string>();
				for (const item of explicitList ?? []) {
					if (item) out.add(item);
				}
				if (legacySingle) out.add(legacySingle);
				return Array.from(out);
			};

			// Textures
			for (const colRel of registerCollectionFiles(
				pkgManifest.textureCollectionFilePaths,
				pkgManifest.textureList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.TextureCollectionJson>(colRel);
				for (const texRel of colJson?.textureFilePaths ?? []) {
					const relPath = joinRelPath(colDir, texRel);
					const tex = verifyJson<AssetLibraryTypes.TextureAssetDef>(relPath);
					if (tex?.id) {
						const { localId } = PackageIdResolver.registerWithAliases(
							snapshot.textures,
							packageId,
							tex.id,
							{ ...tex, id: PackageIdResolver.getLocalId(packageId, tex.id) },
							snapshot.textureAliases,
						);
						snapshot.textures[localId] = snapshot.textureAliases[localId];
					}
				}
			}

			// Materials
			for (const colRel of registerCollectionFiles(
				pkgManifest.materialCollectionFilePaths,
				pkgManifest.materialList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.MaterialCollectionJson>(colRel);
				for (const matRel of colJson?.materialFilePaths ?? []) {
					const relPath = joinRelPath(colDir, matRel);
					const mat = verifyJson<AssetLibraryTypes.MaterialAssetDef>(relPath);
					if (mat?.id) {
						PackageIdResolver.registerWithAliases(
							snapshot.materials,
							packageId,
							mat.id,
							{ ...mat, id: PackageIdResolver.getLocalId(packageId, mat.id) },
							snapshot.materialAliases,
						);
					}
				}
			}

			// Meshes
			for (const colRel of registerCollectionFiles(
				pkgManifest.meshCollectionFilePaths,
				pkgManifest.meshList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.MeshCollectionJson>(colRel);
				for (const meshRel of colJson?.meshFilePaths ?? []) {
					const relPath = joinRelPath(colDir, meshRel);
					const meshDir = dirOfRelPath(relPath);
					const mesh = verifyJson<
						AssetLibraryTypes.MeshAssetDef & { objFilePath?: string }
					>(relPath);
					if (mesh?.id) {
						let objText = mesh.objText;
						if (!objText && mesh.objFilePath) {
							const objBytes = verifyAndReadBytes(joinRelPath(meshDir, mesh.objFilePath));
							if (objBytes) objText = UTF8_DECODER.decode(objBytes);
						}
						const hydratedMesh: AssetLibraryTypes.MeshAssetDef = {
							...mesh,
							id: PackageIdResolver.getLocalId(packageId, mesh.id),
							objText,
							editableMesh:
								mesh.editableMesh ??
								(objText ? ObjCodec.parseFromObj(objText, mesh.name) : undefined),
						};
						PackageIdResolver.registerWithAliases(
							snapshot.meshes,
							packageId,
							mesh.id,
							hydratedMesh,
							snapshot.meshAliases,
						);
					}
				}
			}

			// Audio / Sounds
			for (const colRel of registerCollectionFiles(
				pkgManifest.audioCollectionFilePaths,
				pkgManifest.audioList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.AudioCollectionJson>(colRel);
				for (const sndRel of colJson?.soundFilePaths ?? []) {
					const relPath = joinRelPath(colDir, sndRel);
					const snd = verifyJson<AssetLibraryTypes.SoundAssetDef>(relPath);
					if (snd?.id) {
						PackageIdResolver.registerWithAliases(
							snapshot.sounds,
							packageId,
							snd.id,
							{ ...snd, id: PackageIdResolver.getLocalId(packageId, snd.id) },
							snapshot.soundAliases,
						);
					}
				}
			}

			// Parts
			for (const colRel of registerCollectionFiles(
				pkgManifest.partCollectionFilePaths,
				pkgManifest.partList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.PartCollectionJson>(colRel);
				for (const partRel of colJson?.partFilePaths ?? []) {
					const metaRel = joinRelPath(colDir, partRel);
					const metaDir = dirOfRelPath(metaRel);
					const rawMeta = verifyJson<PartCatalogLoaderTypes.PartMetadataFile>(metaRel);
					if (!rawMeta?.id) continue;
					const geoFile = rawMeta.geometryFilePath ?? rawMeta.geometryFile ?? "";
					const rawGeo = geoFile
						? verifyJson<
								| PartCatalogLoaderTypes.FixtureGeometryDefinition
								| PartCatalogLoaderTypes.BulbGeometryDefinition
							>(joinRelPath(metaDir, geoFile))
						: null;
					const localId = PackageIdResolver.getLocalId(packageId, rawMeta.id);
					const entry: ContentRuntimeStoreTypes.LoadedPartEntry = {
						meta: {
							...rawMeta,
							id: localId,
							geometryFilePath: geoFile,
						},
						geometry: rawGeo,
						relativePath: partRel,
						packageId,
					};
					PackageIdResolver.registerWithAliases(
						snapshot.parts,
						packageId,
						rawMeta.id,
						entry,
						snapshot.partAliases,
					);
					if (!snapshot.partPathsOrder.includes(partRel)) {
						snapshot.partPathsOrder.push(partRel);
					}
				}
			}

			// Maps
			for (const colRel of registerCollectionFiles(
				pkgManifest.mapCollectionFilePaths,
				pkgManifest.mapList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.MapCollectionJson>(colRel);
				if (colJson?.defaultMapId) {
					snapshot.defaultMapId = PackageIdResolver.getLocalId(packageId, colJson.defaultMapId);
				}
				for (const mapRel of colJson?.mapFilePaths ?? []) {
					const mapMetaRel = joinRelPath(colDir, mapRel);
					const mapDir = dirOfRelPath(mapMetaRel);
					const rawMapMeta = verifyJson<HouseLoaderTypes.HouseMetaDefinition>(mapMetaRel);
					if (!rawMapMeta?.id) continue;
					const geoFile = rawMapMeta.geometryFilePath ?? rawMapMeta.geometryFile ?? "";
					const rawMapGeo = geoFile
						? verifyJson<HouseLoaderTypes.HouseGeometryDefinition>(joinRelPath(mapDir, geoFile))
						: null;
					if (!rawMapGeo) continue;
					const localId = PackageIdResolver.getLocalId(packageId, rawMapMeta.id);
					const bundle: HouseLoaderTypes.LoadedHouseBundle = {
						meta: {
							...rawMapMeta,
							id: localId,
							geometryFilePath: geoFile,
						},
						geometry: rawMapGeo,
					};
					PackageIdResolver.registerWithAliases(
						snapshot.maps,
						packageId,
						rawMapMeta.id,
						bundle,
						snapshot.mapAliases,
					);
				}
			}

			// Missions
			for (const colRel of registerCollectionFiles(
				pkgManifest.missionCollectionFilePaths,
				pkgManifest.missionList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const colJson = verifyJson<ContentManifestTypes.MissionCollectionJson>(colRel);
				if (colJson?.defaultMissionId) {
					snapshot.defaultMissionId = PackageIdResolver.getLocalId(packageId, colJson.defaultMissionId);
				}
				for (const missionRel of colJson?.missionFilePaths ?? []) {
					const relPath = joinRelPath(colDir, missionRel);
					const rawMission = verifyJson<MissionCatalogTypes.MissionDefinition>(relPath);
					const rawId = rawMission?.missionId ?? rawMission?.id;
					if (!rawMission || !rawId) continue;
					const localId = PackageIdResolver.getLocalId(packageId, rawId);
					PackageIdResolver.registerWithAliases(
						snapshot.missions,
						packageId,
						rawId,
						{
							...rawMission,
							id: localId,
							missionId: localId,
						},
						snapshot.missionAliases,
					);
				}
			}

			// Routines (exclusive .rout OR .rb)
			for (const colRel of registerCollectionFiles(
				pkgManifest.routineCollectionFilePaths,
				pkgManifest.routineList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const rawCol = verifyJson<unknown>(colRel);
				if (!rawCol) continue;
				const colVal = ContentPackageSystem.validateRoutineCollection(rawCol);
				if (!colVal.ok || !colVal.data) {
					snapshot.warnings.push(...colVal.errors);
					continue;
				}
				for (const srcRel of colVal.data.sourceFilePaths ?? []) {
					const relPath = joinRelPath(colDir, srcRel);
					const bytes = verifyAndReadBytes(relPath);
					if (!bytes) continue;
					const text = UTF8_DECODER.decode(bytes);
					const def = RoutineSourceCodec.parseRoutSource(
						text,
						PackageIdResolver.stripExtension(srcRel),
						packageId,
					);
					const localId = PackageIdResolver.getLocalId(packageId, def.id);
					const normalizedDef: RoutineSystemTypes.SubroutineDefinition = {
						...def,
						id: localId,
						packageId,
						storageMode: "source",
						bytecodeB64: undefined,
					};
					PackageIdResolver.registerWithAliases(
						snapshot.routines,
						packageId,
						def.id,
						normalizedDef,
						snapshot.routineAliases,
					);
				}
				for (const binRel of colVal.data.compiledFilePaths ?? []) {
					const relPath = joinRelPath(colDir, binRel);
					const bytes = verifyAndReadBytes(relPath);
					if (!bytes) continue;
					const def = RoutineBytecode.deserializeToRoutineDefinition(
						bytes,
						PackageIdResolver.stripExtension(binRel),
						packageId,
					);
					const localId = PackageIdResolver.getLocalId(packageId, def.id);
					const normalizedDef: RoutineSystemTypes.SubroutineDefinition = {
						...def,
						id: localId,
						packageId,
						storageMode: "bytecode",
						sourceCode: undefined,
						steps: [],
					};
					PackageIdResolver.registerWithAliases(
						snapshot.routines,
						packageId,
						def.id,
						normalizedDef,
						snapshot.routineAliases,
					);
				}
			}

			// UIs (samsoft.ghr.UICollection + samsoft.ghr.UI)
			for (const colRel of registerCollectionFiles(
				pkgManifest.uiCollectionFilePaths,
				pkgManifest.uiList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const rawCol = verifyJson<unknown>(colRel);
				if (!rawCol) continue;
				const colVal = UiSchemaValidator.validateUiCollection(rawCol);
				if (!colVal.ok || !colVal.data) {
					snapshot.warnings.push(...colVal.errors);
					continue;
				}
				for (const uiRel of colVal.data.uiFilePaths) {
					const relPath = joinRelPath(colDir, uiRel);
					const rawUi = verifyJson<unknown>(relPath);
					if (!rawUi) continue;
					const uiVal = UiSchemaValidator.validateUiDefinition(rawUi);
					if (!uiVal.ok || !uiVal.data) {
						snapshot.warnings.push(...uiVal.errors);
						continue;
					}
					snapshot.warnings.push(...uiVal.warnings);
					const localId = PackageIdResolver.getLocalId(packageId, uiVal.data.id);
					const normalizedUi: UiDefinitionTypes.UiDefinition = {
						...uiVal.data,
						id: localId,
						packageId,
					};
					PackageIdResolver.registerWithAliases(
						snapshot.uis,
						packageId,
						uiVal.data.id,
						normalizedUi,
						snapshot.uiAliases,
					);
				}
			}

			// Languages (samsoft.ghr.LanguageCollection + samsoft.ghr.Language)
			for (const colRel of registerCollectionFiles(
				pkgManifest.languageCollectionFilePaths,
				pkgManifest.languageList,
			)) {
				const colDir = dirOfRelPath(colRel);
				const rawCol = verifyJson<unknown>(colRel);
				if (!rawCol) continue;
				const colVal = ContentPackageSystem.validateLanguageCollection(rawCol);
				if (!colVal.ok || !colVal.data) {
					snapshot.warnings.push(...colVal.errors);
					continue;
				}
				if (colVal.data.defaultLocale) {
					snapshot.activeLocale = colVal.data.defaultLocale;
				}
				for (const langRel of colVal.data.languageFilePaths) {
					const relPath = joinRelPath(colDir, langRel);
					const rawLang = verifyJson<unknown>(relPath);
					if (!rawLang) continue;
					const langVal = ContentPackageSystem.validateLanguageFile(rawLang);
					if (!langVal.ok || !langVal.data) {
						snapshot.warnings.push(...langVal.errors);
						continue;
					}
					const localId = PackageIdResolver.getLocalId(packageId, langVal.data.id);
					const existing = snapshot.languages[localId];
					const mergedLang: ContentManifestTypes.LanguageFileJson = existing
						? {
								...langVal.data,
								id: localId,
								entries: { ...existing.entries, ...langVal.data.entries },
							}
						: {
								...langVal.data,
								id: localId,
							};
					PackageIdResolver.registerWithAliases(
						snapshot.languages,
						packageId,
						langVal.data.id,
						mergedLang,
						snapshot.languageAliases,
					);
				}
			}

			// Optional base game overrides
			const overridesRel = pkgManifest.baseGameOverridesFilePath ?? pkgManifest.baseGameOverrides;
			if (overridesRel) {
				const rawOverrides = verifyJson<Partial<BaseGameOverridesTypes.BaseGameOverrideConfig>>(
					overridesRel,
				);
				if (rawOverrides) {
					snapshot.baseGameOverrides = BaseGameOverrides.normalize(rawOverrides);
				}
			}
		}
	}

	snapshot.hydrated = true;
	return snapshot;
}

async function preloadViaBrowserFetch(baseUrl: string): Promise<Record<string, Uint8Array>> {
	const cache = new Map<string, Uint8Array>();
	const cleanBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;

	const fetchBytes = async (relPath: string): Promise<Uint8Array | null> => {
		const key = relPath.replace(/^\/+/, "").replace(/\\/g, "/");
		if (cache.has(key)) return cache.get(key)!;
		try {
			const res = await fetch(`${cleanBase}${key}`, { cache: "no-cache" });
			if (!res.ok) return null;
			const buf = new Uint8Array(await res.arrayBuffer());
			cache.set(key, buf);
			return buf;
		} catch {
			return null;
		}
	};

	const fetchJson = async <T = unknown>(relPath: string): Promise<T | null> => {
		const b = await fetchBytes(relPath);
		return b ? decodeJsonBytes<T>(b) : null;
	};

	const rawGameCfg = await fetchJson<unknown>("gameConfig.json");
	const cfgVal = rawGameCfg ? ContentPackageSystem.validateGameConfiguration(rawGameCfg) : null;
	if (!cfgVal?.ok || !cfgVal.data) return Object.fromEntries(cache);

	const gameManifestPath = cfgVal.data.gameManifestFilePath;
	const rawGame = await fetchJson<unknown>(gameManifestPath);
	const gameVal = rawGame ? ContentPackageSystem.validateGameManifest(rawGame) : null;
	if (!gameVal?.ok || !gameVal.data) return Object.fromEntries(cache);

	const gameDir = dirOfRelPath(gameManifestPath);
	const gcPath = joinRelPath(gameDir, gameVal.data.contentManifestFilePath);
	const rawGc = await fetchJson<unknown>(gcPath);
	const gcVal = rawGc ? ContentPackageSystem.validateGameContentManifest(rawGc) : null;
	if (!gcVal?.ok || !gcVal.data) return Object.fromEntries(cache);

	const contentRootDir = dirOfRelPath(gcPath);
	const queueTasks: Promise<void>[] = [];

	for (const pkgDirRel of gcVal.data.contentDirectoryPaths) {
		const pkgRoot = joinRelPath(contentRootDir, pkgDirRel);
		const verPath = joinRelPath(pkgRoot, gcVal.data.versionedContentFilePath);
		const rawVer = await fetchJson<unknown>(verPath);
		const verVal = rawVer ? ContentPackageSystem.validateVersionedContentManifest(rawVer) : null;
		if (!verVal?.ok || !verVal.data) continue;

		for (const verDirRel of ContentPackageSystem.getOrderedVersionDirectories(verVal.data)) {
			const verRoot = joinRelPath(pkgRoot, verDirRel);
			const pkgManifestPath = joinRelPath(verRoot, verVal.data.contentManifestFilePath);
			const rawPkg = await fetchJson<unknown>(pkgManifestPath);
			const pkgVal = rawPkg ? ContentPackageSystem.validateContentPackageManifest(rawPkg) : null;
			if (!pkgVal?.ok || !pkgVal.data) continue;
			const pkg = pkgVal.data;

			const topFiles = new Set<string>(pkg.contentFilePaths ?? []);
			if (pkg.checksumsFilePath) topFiles.add(pkg.checksumsFilePath);
			if (pkg.baseGameOverridesFilePath) topFiles.add(pkg.baseGameOverridesFilePath);
			for (const list of [
				pkg.textureCollectionFilePaths,
				pkg.materialCollectionFilePaths,
				pkg.meshCollectionFilePaths,
				pkg.audioCollectionFilePaths,
				pkg.partCollectionFilePaths,
				pkg.mapCollectionFilePaths,
				pkg.missionCollectionFilePaths,
				pkg.routineCollectionFilePaths,
				pkg.uiCollectionFilePaths,
				pkg.languageCollectionFilePaths,
			]) {
				for (const item of list ?? []) topFiles.add(item);
			}

			// Fetch all files in contentFilePaths + collections in parallel
			await Promise.all(
				Array.from(topFiles).map(async (rel) => {
					const fullRel = joinRelPath(verRoot, rel);
					const b = await fetchBytes(fullRel);
					if (!b || !rel.endsWith(".json")) return;
					try {
						const col = decodeJsonBytes<Record<string, unknown>>(b);
						const colDir = dirOfRelPath(rel);
						const referenced: string[] = [];
						for (const field of [
							"textureFilePaths",
							"materialFilePaths",
							"meshFilePaths",
							"soundFilePaths",
							"partFilePaths",
							"mapFilePaths",
							"missionFilePaths",
							"sourceFilePaths",
							"compiledFilePaths",
							"uiFilePaths",
							"languageFilePaths",
						]) {
							if (Array.isArray(col[field])) {
								for (const p of col[field] as unknown[]) {
									if (typeof p === "string") referenced.push(joinRelPath(colDir, p));
								}
							}
						}
						await Promise.all(
							referenced.map(async (itemRel) => {
								const itemBytes = await fetchBytes(joinRelPath(verRoot, itemRel));
								if (itemBytes && itemRel.endsWith(".json")) {
									try {
										const itemDoc = decodeJsonBytes<Record<string, unknown>>(itemBytes);
										const itemDir = dirOfRelPath(itemRel);
										const nestedRels: string[] = [];
										for (const key of ["geometryFilePath", "geometryFile", "objFilePath", "audioFilePath"]) {
											if (typeof itemDoc[key] === "string" && itemDoc[key]) {
												nestedRels.push(itemDoc[key] as string);
											}
										}
										if (Array.isArray(itemDoc.variationFilePaths)) {
											for (const vp of itemDoc.variationFilePaths) {
												if (typeof vp === "string" && vp) nestedRels.push(vp);
											}
										}
										for (const nestedRel of nestedRels) {
											await fetchBytes(joinRelPath(verRoot, joinRelPath(itemDir, nestedRel)));
										}
									} catch {
										// Ignore non-JSON or malformed item
									}
								}
							}),
						);
					} catch {
						// Ignore malformed collection
					}
				}),
			);
		}
	}

	await Promise.all(queueTasks);
	return Object.fromEntries(cache);
}

export const ContentRepositoryLoader = {
	async bootstrapBrowser(
		baseUrl = "/",
	): Promise<ContentRuntimeStoreTypes.ContentRepositorySnapshot> {
		if (typeof fetch !== "function") {
			return ContentRepositoryLoader.hydrateNodeSync();
		}
		const fileCache = await preloadViaBrowserFetch(baseUrl);
		const snapshot = loadFromSyncReader((relPath) => {
			const clean = relPath.replace(/^\/+/, "").replace(/\\/g, "/");
			return fileCache[clean] ?? null;
		});
		ContentRuntimeStore.setSnapshot(snapshot);
		return snapshot;
	},

	hydrateNodeSync(
		publicRootDir?: string,
	): ContentRuntimeStoreTypes.ContentRepositorySnapshot {
		if (typeof process === "undefined") {
			return ContentRuntimeStore.getSnapshot();
		}
		const getBuiltin = (
			process as unknown as { getBuiltinModule?: (name: string) => unknown }
		).getBuiltinModule;
		const pathMod = getBuiltin?.("node:path") as typeof import("node:path") | undefined;
		const resolvedPublic =
			publicRootDir ?? (pathMod ? pathMod.resolve(process.cwd(), "public") : "public");
		const adapter = createNodeIoAdapter(resolvedPublic);
		const snapshot = loadFromSyncReader(adapter.readBytesSync);
		ContentRuntimeStore.setSnapshot(snapshot);
		return snapshot;
	},

	getStoreSnapshot(): ContentRuntimeStoreTypes.ContentRepositorySnapshot {
		if (!ContentRuntimeStore.isHydrated() && typeof window === "undefined") {
			return ContentRepositoryLoader.hydrateNodeSync();
		}
		return ContentRuntimeStore.getSnapshot();
	},
};
