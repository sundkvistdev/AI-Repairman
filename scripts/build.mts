import * as fs from "node:fs";
import * as path from "node:path";
import { ContentManifestTypes } from "../src/ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../src/ghr/content/ContentPackageSystem";
import { PackageIdResolver } from "../src/ghr/content/PackageIdResolver";
import { AssetLibrary } from "../src/ts/assets/AssetLibrary";
import { ObjCodec } from "../src/ts/modeling/ObjCodec";
import { RoutineBytecode } from "../src/ts/simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../src/ts/simulation/RoutineSourceCodec";
import { RoutineSystemTypes } from "../src/ts/simulation/RoutineSystemTypes";

interface BuildConfiguration {
	type: string;
	gameConfigFilePath: string;
	targetPackageId: string;
	targetPackageVersion: string;
	targetContentDirectoryPath: string;
	legacySourceJsonDirectoryPath: string;
	legacyContentDirectoryPath: string;
	buildLogFilePath: string;
	compiledRoutineIds: string[];
}

function ensureDir(dirPath: string): void {
	fs.mkdirSync(dirPath, { recursive: true });
}

function writeUtf8Text(filePath: string, text: string): void {
	ensureDir(path.dirname(filePath));
	const normalized = text.endsWith("\n") ? text : `${text}\n`;
	fs.writeFileSync(filePath, normalized, "utf-8");
}

function writeJsonFile(filePath: string, data: unknown): void {
	writeUtf8Text(filePath, JSON.stringify(data, null, "\t"));
}

function writeBinaryFile(filePath: string, bytes: Uint8Array): void {
	ensureDir(path.dirname(filePath));
	fs.writeFileSync(filePath, bytes);
}

function readJsonFile<T = Record<string, unknown>>(filePath: string): T {
	return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

function collectAllFilesRecursive(rootDir: string, currentDir = rootDir): string[] {
	const out: string[] = [];
	if (!fs.existsSync(currentDir)) return out;
	const entries = fs.readdirSync(currentDir, { withFileTypes: true });
	for (const entry of entries) {
		const abs = path.join(currentDir, entry.name);
		if (entry.isDirectory()) {
			out.push(...collectAllFilesRecursive(rootDir, abs));
		} else {
			out.push(path.relative(rootDir, abs).replace(/\\/g, "/"));
		}
	}
	return out.sort();
}

function migrateBuiltinAssets(
	versionRoot: string,
): {
	textureCount: number;
	materialCount: number;
	meshCount: number;
	soundCount: number;
} {
	const builtinTextures = AssetLibrary.getBuiltinTextures();
	const textureFilePaths: string[] = [];
	for (const [id, tex] of Object.entries(builtinTextures)) {
		const rel = `${id}.texture.json`;
		const doc: Record<string, unknown> = {
			type: "samsoft.ghr.Texture",
			...tex,
		};
		writeJsonFile(path.join(versionRoot, "textures", rel), doc);
		textureFilePaths.push(rel);
	}
	textureFilePaths.sort();
	const texCollection: ContentManifestTypes.TextureCollectionJson = {
		type: "samsoft.ghr.TextureCollection",
		id: "textures",
		textureFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "textures", "collection.json"), texCollection);

	const builtinMaterials = AssetLibrary.getBuiltinMaterials();
	const materialFilePaths: string[] = [];
	for (const [id, mat] of Object.entries(builtinMaterials)) {
		const rel = `${id}.material.json`;
		const doc: Record<string, unknown> = {
			type: "samsoft.ghr.Material",
			...mat,
		};
		writeJsonFile(path.join(versionRoot, "materials", rel), doc);
		materialFilePaths.push(rel);
	}
	materialFilePaths.sort();
	const matCollection: ContentManifestTypes.MaterialCollectionJson = {
		type: "samsoft.ghr.MaterialCollection",
		id: "materials",
		materialFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "materials", "collection.json"), matCollection);

	const builtinMeshes = AssetLibrary.getBuiltinMeshes();
	const meshFilePaths: string[] = [];
	for (const [id, mesh] of Object.entries(builtinMeshes)) {
		const rel = `${id}.mesh.json`;
		const cloned: Record<string, unknown> = {
			type: "samsoft.ghr.Mesh",
			id: mesh.id,
			name: mesh.name,
			meshClass: mesh.meshClass,
			defaultMaterialId: mesh.defaultMaterialId,
			gapPadding: mesh.gapPadding,
		};
		if (mesh.objText && mesh.objText.trim().length > 0) {
			const objFileName = `${id}.obj`;
			writeUtf8Text(path.join(versionRoot, "meshes", objFileName), mesh.objText);
			cloned.objFilePath = objFileName;
		} else if (mesh.editableMesh) {
			cloned.editableMesh = mesh.editableMesh;
			const objFileName = `${id}.obj`;
			writeUtf8Text(
				path.join(versionRoot, "meshes", objFileName),
				ObjCodec.serializeToObj(mesh.editableMesh, mesh.name),
			);
			cloned.objFilePath = objFileName;
		}
		writeJsonFile(path.join(versionRoot, "meshes", rel), cloned);
		meshFilePaths.push(rel);
	}
	meshFilePaths.sort();
	const meshCollection: ContentManifestTypes.MeshCollectionJson = {
		type: "samsoft.ghr.MeshCollection",
		id: "meshes",
		meshFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "meshes", "collection.json"), meshCollection);

	const builtinSounds = AssetLibrary.getBuiltinSounds();
	const soundFilePaths: string[] = [];
	for (const [id, snd] of Object.entries(builtinSounds)) {
		const rel = `${id}.sound.json`;
		const doc: Record<string, unknown> = {
			type: "samsoft.ghr.Sound",
			...snd,
		};
		writeJsonFile(path.join(versionRoot, "audio", rel), doc);
		soundFilePaths.push(rel);
	}
	soundFilePaths.sort();
	const audioCollection: ContentManifestTypes.AudioCollectionJson = {
		type: "samsoft.ghr.AudioCollection",
		id: "audio",
		soundFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "audio", "collection.json"), audioCollection);

	return {
		textureCount: textureFilePaths.length,
		materialCount: materialFilePaths.length,
		meshCount: meshFilePaths.length,
		soundCount: soundFilePaths.length,
	};
}

function migratePartsFromLegacy(srcJsonDir: string, versionRoot: string): number {
	const partListPath = path.join(srcJsonDir, "parts", "partlist.json");
	const partList = readJsonFile<{ parts: string[] }>(partListPath);
	const partFilePaths: string[] = [];

	for (const relMetaPath of partList.parts) {
		const absMetaPath = path.join(srcJsonDir, "parts", relMetaPath);
		const rawMeta = readJsonFile<Record<string, unknown>>(absMetaPath);
		const legacyGeomRel = String(rawMeta.geometryFilePath ?? rawMeta.geometryFile ?? "");
		const metaDirRel = path.dirname(relMetaPath);
		const outMetaRel = relMetaPath.replace(/\\/g, "/");
		const outMetaAbs = path.join(versionRoot, "parts", outMetaRel);

		const migratedMeta: Record<string, unknown> = {
			type: "samsoft.ghr.Part",
			...rawMeta,
		};
		delete migratedMeta.geometryFile;
		if (legacyGeomRel) {
			migratedMeta.geometryFilePath = legacyGeomRel;
			const absGeomSrc = path.join(path.dirname(absMetaPath), legacyGeomRel);
			const rawGeom = readJsonFile<Record<string, unknown>>(absGeomSrc);
			const migratedGeom: Record<string, unknown> = {
				type: "samsoft.ghr.PartGeometry",
				...rawGeom,
			};
			const outGeomAbs = path.join(versionRoot, "parts", metaDirRel, legacyGeomRel);
			writeJsonFile(outGeomAbs, migratedGeom);
		}
		writeJsonFile(outMetaAbs, migratedMeta);
		partFilePaths.push(outMetaRel);
	}

	const partCollection: ContentManifestTypes.PartCollectionJson = {
		type: "samsoft.ghr.PartCollection",
		id: "parts",
		partFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "parts", "collection.json"), partCollection);
	return partFilePaths.length;
}

function migrateMapsFromLegacy(srcJsonDir: string, versionRoot: string): number {
	const houseListPath = path.join(srcJsonDir, "houses", "houselist.json");
	const houseList = readJsonFile<{ houses: string[]; defaultHouse?: string }>(houseListPath);
	const mapFilePaths: string[] = [];

	for (const relMapPath of houseList.houses) {
		const absMapPath = path.join(srcJsonDir, "houses", relMapPath);
		const rawMap = readJsonFile<Record<string, unknown>>(absMapPath);
		const legacyGeomRel = String(rawMap.geometryFilePath ?? rawMap.geometryFile ?? "");
		const outMapName = relMapPath.replace(/\.house\.json$/i, ".map.json");
		const outMapAbs = path.join(versionRoot, "maps", outMapName);

		const migratedMap: Record<string, unknown> = {
			type: "samsoft.ghr.Map",
			...rawMap,
		};
		delete migratedMap.geometryFile;
		if (legacyGeomRel) {
			migratedMap.geometryFilePath = legacyGeomRel;
			const absGeomSrc = path.join(path.dirname(absMapPath), legacyGeomRel);
			const rawGeom = readJsonFile<Record<string, unknown>>(absGeomSrc);
			const migratedGeom: Record<string, unknown> = {
				type: "samsoft.ghr.MapGeometry",
				...rawGeom,
			};
			writeJsonFile(path.join(versionRoot, "maps", legacyGeomRel), migratedGeom);
		}
		writeJsonFile(outMapAbs, migratedMap);
		mapFilePaths.push(outMapName);
	}

	const mapCollection: ContentManifestTypes.MapCollectionJson = {
		type: "samsoft.ghr.MapCollection",
		id: "maps",
		defaultMapId: houseList.defaultHouse ?? "house0",
		mapFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "maps", "collection.json"), mapCollection);
	return mapFilePaths.length;
}

function migrateMissionsFromLegacy(srcJsonDir: string, versionRoot: string): number {
	const missionListPath = path.join(srcJsonDir, "missionlist.json");
	const missionList = readJsonFile<{ defaultMission?: string; missions: string[] }>(missionListPath);
	const missionFilePaths: string[] = [];

	for (const relMissionPath of missionList.missions) {
		const absMissionPath = path.join(srcJsonDir, relMissionPath);
		const rawMission = readJsonFile<Record<string, unknown>>(absMissionPath);
		const missionId = String(rawMission.missionId ?? rawMission.id ?? PackageIdResolver.stripExtension(relMissionPath));
		const outFileName = `${missionId}.mission.json`;
		const migratedMission: Record<string, unknown> = {
			type: "samsoft.ghr.Mission",
			id: missionId,
			...rawMission,
			missionId,
		};
		writeJsonFile(path.join(versionRoot, "missions", outFileName), migratedMission);
		missionFilePaths.push(outFileName);
	}

	const missionCollection: ContentManifestTypes.MissionCollectionJson = {
		type: "samsoft.ghr.MissionCollection",
		id: "missions",
		defaultMissionId: missionList.defaultMission ?? "mission0",
		missionFilePaths,
	};
	writeJsonFile(path.join(versionRoot, "missions", "collection.json"), missionCollection);
	return missionFilePaths.length;
}

function migrateRoutinesFromLegacy(
	srcJsonDir: string,
	versionRoot: string,
	compiledIds: Set<string>,
): { sourceCount: number; compiledCount: number } {
	const listPath = path.join(srcJsonDir, "subroutines", "subroutinelist.json");
	const subList = readJsonFile<{ subroutines: string[] }>(listPath);
	const sourceFilePaths: string[] = [];
	const compiledFilePaths: string[] = [];

	for (const relPath of subList.subroutines) {
		const absPath = path.join(srcJsonDir, "subroutines", relPath);
		const rawDef = readJsonFile<RoutineSystemTypes.SubroutineDefinition>(absPath);
		const routineId = rawDef.id || PackageIdResolver.stripExtension(relPath);

		if (compiledIds.has(routineId)) {
			const normalized = RoutineSourceCodec.normalizeExclusiveRoutineStorage(
				{ ...rawDef, id: routineId },
				"bytecode",
			);
			if (!normalized.bytecodeB64) {
				throw new Error(`Failed to compile stock routine "${routineId}" into .rb binary.`);
			}
			const fileName = `${routineId}.rb`;
			const bytes = RoutineBytecode.base64ToBytes(normalized.bytecodeB64);
			writeBinaryFile(path.join(versionRoot, "routines", fileName), bytes);
			compiledFilePaths.push(fileName);
		} else {
			const normalized = RoutineSourceCodec.normalizeExclusiveRoutineStorage(
				{ ...rawDef, id: routineId },
				"source",
			);
			const routText = RoutineSourceCodec.serializeToRoutSource(normalized);
			const fileName = `${routineId}.rout`;
			writeUtf8Text(path.join(versionRoot, "routines", fileName), routText);
			sourceFilePaths.push(fileName);
		}
	}

	sourceFilePaths.sort();
	compiledFilePaths.sort();

	const collection: ContentManifestTypes.RoutineCollectionJson = {
		type: "samsoft.ghr.RoutineCollection",
		id: "routines",
		sourceFilePaths,
		compiledFilePaths,
	};
	const validation = ContentPackageSystem.validateRoutineCollection(collection);
	if (!validation.ok) {
		throw new Error(`RoutineCollection validation failed: ${validation.errors.join("; ")}`);
	}
	writeJsonFile(path.join(versionRoot, "routines", "collection.json"), validation.data);
	return {
		sourceCount: sourceFilePaths.length,
		compiledCount: compiledFilePaths.length,
	};
}

export async function main(args: string[] = []): Promise<void> {
	const rootDir = process.cwd();
	const configPath = path.resolve(rootDir, "scripts/build/configuration.json");
	const config = readJsonFile<BuildConfiguration>(configPath);

	const versionRoot = path.resolve(rootDir, config.targetContentDirectoryPath);
	const packageRoot = path.dirname(versionRoot);
	const srcJsonDir = path.resolve(rootDir, config.legacySourceJsonDirectoryPath);
	const legacyPublicDir = path.resolve(rootDir, config.legacyContentDirectoryPath);
	const verifyOnly = args.includes("--verify-only") || !fs.existsSync(srcJsonDir);

	let counts = {
		textureCount: 0,
		materialCount: 0,
		meshCount: 0,
		soundCount: 0,
		partCount: 0,
		mapCount: 0,
		missionCount: 0,
		routineSourceCount: 0,
		routineCompiledCount: 0,
	};

	if (!verifyOnly) {
		if (fs.existsSync(versionRoot)) {
			fs.rmSync(versionRoot, { recursive: true, force: true });
		}
		ensureDir(versionRoot);

		const assetCounts = migrateBuiltinAssets(versionRoot);
		const partCount = migratePartsFromLegacy(srcJsonDir, versionRoot);
		const mapCount = migrateMapsFromLegacy(srcJsonDir, versionRoot);
		const missionCount = migrateMissionsFromLegacy(srcJsonDir, versionRoot);
		const routineCounts = migrateRoutinesFromLegacy(
			srcJsonDir,
			versionRoot,
			new Set(config.compiledRoutineIds),
		);

		counts = {
			...assetCounts,
			partCount,
			mapCount,
			missionCount,
			routineSourceCount: routineCounts.sourceCount,
			routineCompiledCount: routineCounts.compiledCount,
		};
	}

	// Validate RoutineCollection inside target directory
	const routineColPath = path.join(versionRoot, "routines", "collection.json");
	if (fs.existsSync(routineColPath)) {
		const routineCheck = ContentPackageSystem.validateRoutineCollection(readJsonFile(routineColPath));
		if (!routineCheck.ok) {
			throw new Error(`RoutineCollection invalid: ${routineCheck.errors.join("; ")}`);
		}
	}

	// Write VersionedContent manifest (samsoft.ghr.content/index.json)
	const versionedManifest: ContentManifestTypes.VersionedContentManifestJson = {
		type: "samsoft.ghr.VersionedContent",
		contentVersionDirectoryPaths: [`${config.targetPackageVersion}/`],
		contentManifestFilePath: "index.json",
	};
	writeJsonFile(path.join(packageRoot, "index.json"), versionedManifest);

	// Collect all content files under 1.0.0/ before writing index.json and checksums.json
	const existingFiles = collectAllFilesRecursive(versionRoot).filter(
		(f) => f !== "index.json" && f !== "checksums.json",
	);

	const langColExists = fs.existsSync(path.join(versionRoot, "lang", "collection.json"));
	const contentManifest: ContentManifestTypes.ContentPackageManifestJson = {
		type: "samsoft.ghr.Content",
		id: config.targetPackageId,
		name: "Repairman Core Content",
		description: "Built-in stock assets, parts, maps, missions, and routines for Repairman.",
		author: "Samsoft",
		version: config.targetPackageVersion,
		kind: "addon",
		checksumsFilePath: "checksums.json",
		textureCollectionFilePaths: ["textures/collection.json"],
		materialCollectionFilePaths: ["materials/collection.json"],
		meshCollectionFilePaths: ["meshes/collection.json"],
		audioCollectionFilePaths: ["audio/collection.json"],
		partCollectionFilePaths: ["parts/collection.json"],
		mapCollectionFilePaths: ["maps/collection.json"],
		missionCollectionFilePaths: ["missions/collection.json"],
		routineCollectionFilePaths: ["routines/collection.json"],
		uiCollectionFilePaths: ["uis/collection.json"],
		...(langColExists ? { languageCollectionFilePaths: ["lang/collection.json"] } : {}),
		contentFilePaths: ["checksums.json", ...existingFiles],
	};
	writeJsonFile(path.join(versionRoot, "index.json"), contentManifest);

	// Compute CRC32 checksums for every file inside 1.0.0/ (including index.json, excluding checksums.json)
	const checksumEntries: Record<string, Uint8Array> = {};
	for (const relPath of collectAllFilesRecursive(versionRoot)) {
		if (relPath === "checksums.json") continue;
		checksumEntries[relPath] = new Uint8Array(fs.readFileSync(path.join(versionRoot, relPath)));
	}
	const checksumDoc = ContentPackageSystem.buildChecksumCollection(checksumEntries);
	writeJsonFile(path.join(versionRoot, "checksums.json"), checksumDoc);

	// Remove deprecated ghr.content folder if present
	if (fs.existsSync(legacyPublicDir)) {
		fs.rmSync(legacyPublicDir, { recursive: true, force: true });
	}

	// Write build log
	const logDoc = {
		type: "samsoft.ghr.BuildLog",
		timestamp: new Date().toISOString(),
		mode: verifyOnly ? "verify-and-rechecksum" : "full-migration",
		packageId: config.targetPackageId,
		version: config.targetPackageVersion,
		totalChecksummedFiles: Object.keys(checksumDoc.checksums).length,
		counts,
	};
	writeJsonFile(path.resolve(rootDir, config.buildLogFilePath), logDoc);
	console.log(
		`[Samsoft Build] Built ${config.targetPackageId}@${config.targetPackageVersion} (${Object.keys(checksumDoc.checksums).length} checksummed files).`,
	);
}

void main(process.argv.slice(2));
