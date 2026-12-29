import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { ContentManifestTypes } from "../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../ghr/content/ContentPackageSystem";
import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { UiDefinitionTypes } from "../../ghr/ui/UiDefinitionTypes";
import { UiSchemaValidator } from "../../ghr/ui/UiSchemaValidator";
import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { ObjCodec } from "../modeling/ObjCodec";
import { BaseGameOverrides } from "../simulation/BaseGameOverrides";
import { DeveloperContentStoreTypes } from "../simulation/DeveloperContentStoreTypes";
import { HouseLoader } from "../simulation/HouseLoader";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { MissionCatalog } from "../simulation/MissionCatalog";
import { MissionCatalogTypes } from "../simulation/MissionCatalogTypes";
import { PartCatalogLoader } from "../simulation/PartCatalogLoader";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RoutineBytecode } from "../simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../simulation/RoutineSourceCodec";
import { RoutineSystemTypes } from "../simulation/RoutineSystemTypes";
import { Crc32Utils } from "./Crc32Utils";
import { RuntimeZipPackageTypes } from "./RuntimeZipPackageTypes";
import { VirtualPackageFs } from "./VirtualPackageFs";

function guessMimeFromExt(path: string): string {
	const l = path.toLowerCase();
	if (l.endsWith(".png")) return "image/png";
	if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
	if (l.endsWith(".webp")) return "image/webp";
	if (l.endsWith(".wav")) return "audio/wav";
	if (l.endsWith(".ogg")) return "audio/ogg";
	if (l.endsWith(".mp3")) return "audio/mpeg";
	if (l.endsWith(".rout")) return "text/plain";
	return "application/octet-stream";
}

function readCollectionOrListEntries(
	unpacked: Record<string, Uint8Array>,
	collectionFilePath: string,
	arrayKeys: string[],
	warnings: string[],
): { entries: string[]; parsedDoc: Record<string, unknown> | null } {
	const bytes = unpacked[collectionFilePath];
	if (!bytes) {
		warnings.push(`Referenced collection file not found: ${collectionFilePath}`);
		return { entries: [], parsedDoc: null };
	}
	try {
		const parsed = JSON.parse(strFromU8(bytes)) as unknown;
		let rawItems: unknown[] | null = null;
		let parsedDoc: Record<string, unknown> | null = null;

		if (Array.isArray(parsed)) {
			rawItems = parsed;
		} else if (parsed && typeof parsed === "object") {
			parsedDoc = parsed as Record<string, unknown>;
			for (const k of arrayKeys) {
				if (Array.isArray(parsedDoc[k])) {
					rawItems = parsedDoc[k] as unknown[];
					break;
				}
			}
		}

		if (!rawItems) {
			warnings.push(`Collection file "${collectionFilePath}" has no recognized entry list.`);
			return { entries: [], parsedDoc };
		}

		const resolved: string[] = [];
		for (const item of rawItems) {
			const rel =
				typeof item === "string"
					? item
					: item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string"
						? String((item as { path: string }).path)
						: null;
			if (!rel) continue;
			try {
				resolved.push(VirtualPackageFs.resolvePackagePath(collectionFilePath, rel));
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Invalid path "${rel}" in ${collectionFilePath}`);
			}
		}
		return { entries: resolved, parsedDoc };
	} catch {
		warnings.push(`Invalid JSON in collection file: ${collectionFilePath}`);
		return { entries: [], parsedDoc: null };
	}
}

export const RuntimeZipPackage = {
	buildCoreAssetPackBundle(
		customOverlay?: DeveloperContentStoreTypes.StoredCustomBundle | null,
		extraBakedObjs: Record<string, string> = {},
	): DeveloperContentStoreTypes.StoredCustomBundle {
		const builtinAssets: AssetLibraryTypes.AssetBundleSection = {
			textures: structuredClone(AssetLibrary.getBuiltinTextures()),
			materials: structuredClone(AssetLibrary.getBuiltinMaterials()),
			meshes: structuredClone(AssetLibrary.getBuiltinMeshes()),
			sounds: structuredClone(AssetLibrary.getBuiltinSounds()),
		};
		if (customOverlay?.assets) {
			Object.assign(builtinAssets.textures, structuredClone(customOverlay.assets.textures));
			Object.assign(builtinAssets.materials, structuredClone(customOverlay.assets.materials));
			Object.assign(builtinAssets.meshes, structuredClone(customOverlay.assets.meshes));
			Object.assign(builtinAssets.sounds, structuredClone(customOverlay.assets.sounds));
		}

		const parts: Record<
			string,
			{
				meta: PartCatalogLoaderTypes.PartMetadataFile;
				geometry: PartCatalogLoaderTypes.FixtureGeometryDefinition | PartCatalogLoaderTypes.BulbGeometryDefinition;
			}
		> = {};
		const coreRegistry = PartCatalogLoader.loadFromPartList(undefined, false);
		for (const meta of Object.values(coreRegistry.partMetas ?? {})) {
			let geo:
				| PartCatalogLoaderTypes.FixtureGeometryDefinition
				| PartCatalogLoaderTypes.BulbGeometryDefinition
				| undefined;
			if (meta.kind === "breaker") geo = coreRegistry.breakerGeometry ?? undefined;
			else if (meta.kind === "switch") geo = coreRegistry.switchGeometries[meta.id];
			else if (meta.kind === "lamp_base") geo = coreRegistry.lampBaseGeometries[meta.id];
			else if (meta.kind === "outlet") geo = coreRegistry.outletGeometries[meta.id];
			else if (meta.kind === "appliance") geo = coreRegistry.applianceGeometries[meta.id];
			else if (meta.kind === "bulb") geo = coreRegistry.bulbGeometries[meta.id];
			else if (meta.kind === "prop") geo = coreRegistry.propGeometries[meta.id];
			if (geo) {
				parts[meta.id] = { meta: structuredClone(meta), geometry: structuredClone(geo) };
			}
		}
		for (const [id, entry] of Object.entries(customOverlay?.parts ?? {})) {
			parts[id] = structuredClone(entry);
		}

		const houses: Record<string, HouseLoaderTypes.LoadedHouseBundle> = {};
		for (const houseId of HouseLoader.listHouseIds()) {
			try {
				houses[houseId] = structuredClone(HouseLoader.loadHouse(houseId));
			} catch {
				// Ignore unreadable entry
			}
		}
		for (const [id, house] of Object.entries(customOverlay?.houses ?? {})) {
			houses[id] = structuredClone(house);
		}

		const missions: Record<string, MissionCatalogTypes.MissionDefinition> = {};
		for (const m of MissionCatalog.getAll()) {
			missions[m.missionId] = structuredClone(m);
		}
		for (const [id, m] of Object.entries(customOverlay?.missions ?? {})) {
			missions[id] = structuredClone(m);
		}

		const routines: Record<string, RoutineSystemTypes.SubroutineDefinition> = {};
		const repoSnap = ContentRepositoryLoader.getStoreSnapshot();
		for (const [id, r] of Object.entries(repoSnap.routines)) {
			routines[id] = structuredClone(r);
		}
		for (const [id, r] of Object.entries(customOverlay?.routines ?? {})) {
			routines[id] = structuredClone(r);
		}

		const uis: Record<string, UiDefinitionTypes.UiDefinition> = {};
		for (const [id, u] of Object.entries(repoSnap.uis)) {
			uis[id] = structuredClone(u);
		}
		for (const [id, u] of Object.entries(customOverlay?.uis ?? {})) {
			uis[id] = structuredClone(u);
		}

		return {
			version: 1,
			parts,
			houses,
			missions,
			routines,
			uis,
			bakedObjs: {
				...(customOverlay?.bakedObjs ?? {}),
				...extraBakedObjs,
			},
			assets: builtinAssets,
			baseGameOverrides: BaseGameOverrides.normalize(
				customOverlay?.baseGameOverrides ?? repoSnap.baseGameOverrides ?? BaseGameOverrides.getDefaults(),
			),
		};
	},

	exportCoreAssetPackZip(
		customOverlay?: DeveloperContentStoreTypes.StoredCustomBundle | null,
		extraBakedObjs: Record<string, string> = {},
		options?: { packageId?: string; packageType?: RuntimeZipPackageTypes.ModPackageType },
	): Uint8Array {
		const coreBundle = RuntimeZipPackage.buildCoreAssetPackBundle(customOverlay, extraBakedObjs);
		return RuntimeZipPackage.exportManifestPackageZip(coreBundle, extraBakedObjs, {
			packageId: options?.packageId ?? "samsoft.ghr.core_pack",
			packageType: options?.packageType ?? "replace",
		});
	},

	exportManifestPackageZip(
		bundle: DeveloperContentStoreTypes.StoredCustomBundle,
		extraBakedObjs: Record<string, string> = {},
		options?: { packageId?: string; packageType?: RuntimeZipPackageTypes.ModPackageType },
	): Uint8Array {
		const vfs = VirtualPackageFs.createEmpty();
		const assets = AssetLibrary.normalizeAssetSection(bundle.assets);
		const allBakedObjs: Record<string, string> = {
			...(bundle.bakedObjs ?? {}),
			...extraBakedObjs,
		};

		const writeJson = (path: string, data: unknown) => {
			VirtualPackageFs.writeFileBytes(vfs, path, strToU8(JSON.stringify(data, null, "\t") + "\n"));
		};

		// 1. Textures
		const textureFilePaths: string[] = [];
		for (const [id, tex] of Object.entries(assets.textures)) {
			const fileName = `${id}.texture.json`;
			writeJson(`textures/${fileName}`, {
				type: "samsoft.ghr.Texture",
				...tex,
			});
			textureFilePaths.push(fileName);
			if (tex.dataUrl) {
				const decoded = VirtualPackageFs.dataUrlToBytes(tex.dataUrl);
				if (decoded) {
					const ext = decoded.mimeType.includes("webp")
						? "webp"
						: decoded.mimeType.includes("jpeg")
							? "jpg"
							: "png";
					VirtualPackageFs.writeFileBytes(vfs, `textures/${id}.${ext}`, decoded.bytes);
				}
			}
		}
		const texCol: ContentManifestTypes.TextureCollectionJson = {
			type: "samsoft.ghr.TextureCollection",
			id: "textures",
			textureFilePaths,
		};
		writeJson("textures/collection.json", texCol);

		// 2. Materials
		const materialFilePaths: string[] = [];
		for (const [id, mat] of Object.entries(assets.materials)) {
			const fileName = `${id}.material.json`;
			writeJson(`materials/${fileName}`, {
				type: "samsoft.ghr.Material",
				...mat,
			});
			materialFilePaths.push(fileName);
		}
		const matCol: ContentManifestTypes.MaterialCollectionJson = {
			type: "samsoft.ghr.MaterialCollection",
			id: "materials",
			materialFilePaths,
		};
		writeJson("materials/collection.json", matCol);

		// 3. Meshes (.mesh.json + .obj)
		const meshFilePaths: string[] = [];
		const writtenObjs = new Set<string>();
		for (const [id, meshAsset] of Object.entries(assets.meshes)) {
			const fileName = `${id}.mesh.json`;
			const meshDoc: Record<string, unknown> = {
				type: "samsoft.ghr.Mesh",
				...meshAsset,
			};
			if (meshAsset.objText) {
				const objFileName = `${id}.obj`;
				VirtualPackageFs.writeFileBytes(vfs, `meshes/${objFileName}`, strToU8(meshAsset.objText));
				meshDoc.objFilePath = objFileName;
				delete meshDoc.objText;
				writtenObjs.add(objFileName);
			}
			writeJson(`meshes/${fileName}`, meshDoc);
			meshFilePaths.push(fileName);
		}
		for (const [objName, objText] of Object.entries(allBakedObjs)) {
			const cleanName = objName.endsWith(".obj") ? objName : `${objName}.obj`;
			VirtualPackageFs.writeFileBytes(vfs, `meshes/${cleanName}`, strToU8(objText));
			if (!writtenObjs.has(cleanName)) {
				meshFilePaths.push(cleanName);
			}
		}
		const meshCol: ContentManifestTypes.MeshCollectionJson = {
			type: "samsoft.ghr.MeshCollection",
			id: "meshes",
			meshFilePaths,
		};
		writeJson("meshes/collection.json", meshCol);

		// 4. Audio / Sounds
		const soundFilePaths: string[] = [];
		for (const [id, snd] of Object.entries(assets.sounds)) {
			const fileName = `${id}.sound.json`;
			writeJson(`audio/${fileName}`, {
				type: "samsoft.ghr.Sound",
				...snd,
			});
			soundFilePaths.push(fileName);
			if (snd.dataUrl) {
				const decoded = VirtualPackageFs.dataUrlToBytes(snd.dataUrl);
				if (decoded) {
					const ext = decoded.mimeType.includes("ogg")
						? "ogg"
						: decoded.mimeType.includes("mpeg")
							? "mp3"
							: "wav";
					VirtualPackageFs.writeFileBytes(vfs, `audio/${id}.${ext}`, decoded.bytes);
				}
			}
		}
		const audioCol: ContentManifestTypes.AudioCollectionJson = {
			type: "samsoft.ghr.AudioCollection",
			id: "audio",
			soundFilePaths,
		};
		writeJson("audio/collection.json", audioCol);

		// 5. Parts
		const partFilePaths: string[] = [];
		for (const [id, entry] of Object.entries(bundle.parts ?? {})) {
			const metaName = `${id}.part.json`;
			const geoName = `${id}_geometry.json`;
			const metaClean: Record<string, unknown> = {
				type: "samsoft.ghr.Part",
				...entry.meta,
				geometryFilePath: geoName,
			};
			delete metaClean.geometryFile;
			writeJson(`parts/${metaName}`, metaClean);
			writeJson(`parts/${geoName}`, {
				type: "samsoft.ghr.PartGeometry",
				...entry.geometry,
			});
			partFilePaths.push(metaName);
		}
		const partCol: ContentManifestTypes.PartCollectionJson = {
			type: "samsoft.ghr.PartCollection",
			id: "parts",
			partFilePaths,
		};
		writeJson("parts/collection.json", partCol);

		// 6. Maps
		const mapFilePaths: string[] = [];
		const mapIds = Object.keys(bundle.houses ?? {});
		for (const [id, houseBundle] of Object.entries(bundle.houses ?? {})) {
			const metaName = `${id}.map.json`;
			const geoName = `${id}_geometry.json`;
			const metaClean: Record<string, unknown> = {
				type: "samsoft.ghr.Map",
				...houseBundle.meta,
				geometryFilePath: geoName,
			};
			delete metaClean.geometryFile;
			writeJson(`maps/${metaName}`, metaClean);
			writeJson(`maps/${geoName}`, {
				type: "samsoft.ghr.MapGeometry",
				...houseBundle.geometry,
			});
			mapFilePaths.push(metaName);
		}
		const mapCol: ContentManifestTypes.MapCollectionJson = {
			type: "samsoft.ghr.MapCollection",
			id: "maps",
			defaultMapId: mapIds[0],
			mapFilePaths,
		};
		writeJson("maps/collection.json", mapCol);

		// 7. Missions
		const missionFilePaths: string[] = [];
		const missionIds = Object.keys(bundle.missions ?? {});
		for (const [id, mission] of Object.entries(bundle.missions ?? {})) {
			const fileName = `${id}.mission.json`;
			writeJson(`missions/${fileName}`, {
				type: "samsoft.ghr.Mission",
				id: mission.missionId || id,
				...mission,
			});
			missionFilePaths.push(fileName);
		}
		const missionCol: ContentManifestTypes.MissionCollectionJson = {
			type: "samsoft.ghr.MissionCollection",
			id: "missions",
			defaultMissionId: missionIds[0],
			missionFilePaths,
		};
		writeJson("missions/collection.json", missionCol);

		// 8. Routines (strict exclusive: .rout OR .rb OR neither — NEVER both)
		const sourceFilePaths: string[] = [];
		const compiledFilePaths: string[] = [];
		for (const [id, routine] of Object.entries(bundle.routines ?? {})) {
			const cleanId = routine.id || id;
			const wantMode: RoutineSystemTypes.RoutineStorageMode =
				routine.storageMode === "none"
					? "none"
					: routine.compileForExport || routine.storageMode === "bytecode"
						? "bytecode"
						: "source";

			if (wantMode === "none") {
				continue;
			}
			if (wantMode === "bytecode") {
				const normalized = RoutineSourceCodec.normalizeExclusiveRoutineStorage(
					{ ...routine, id: cleanId },
					"bytecode",
				);
				if (normalized.bytecodeB64) {
					const binName = `${cleanId}.rb`;
					VirtualPackageFs.writeFileBytes(
						vfs,
						`routines/${binName}`,
						RoutineBytecode.base64ToBytes(normalized.bytecodeB64),
					);
					compiledFilePaths.push(binName);
					continue;
				}
			}
			// Fallback or explicit source mode -> write .rout only
			const normalizedSrc = RoutineSourceCodec.normalizeExclusiveRoutineStorage(
				{ ...routine, id: cleanId },
				"source",
			);
			const routName = `${cleanId}.rout`;
			VirtualPackageFs.writeFileBytes(
				vfs,
				`routines/${routName}`,
				strToU8(RoutineSourceCodec.serializeToRoutSource(normalizedSrc)),
			);
			sourceFilePaths.push(routName);
		}
		const routineCol: ContentManifestTypes.RoutineCollectionJson = {
			type: "samsoft.ghr.RoutineCollection",
			id: "routines",
			sourceFilePaths,
			compiledFilePaths,
		};
		writeJson("routines/collection.json", routineCol);

		// 8b. UIs (samsoft.ghr.UICollection)
		const uiFilePaths: string[] = [];
		for (const [id, uiDef] of Object.entries(bundle.uis ?? {})) {
			const cleanId = uiDef.id || id;
			const fileName = `${cleanId}.ui.json`;
			writeJson(`uis/${fileName}`, {
				...uiDef,
				type: "samsoft.ghr.UI",
				id: cleanId,
			});
			uiFilePaths.push(fileName);
		}
		if (uiFilePaths.length > 0) {
			const uiCol: ContentManifestTypes.UiCollectionJson = {
				type: "samsoft.ghr.UICollection",
				id: "uis",
				uiFilePaths,
			};
			writeJson("uis/collection.json", uiCol);
		}

		// 9. Base game overrides (if any)
		if (bundle.baseGameOverrides) {
			writeJson("baseGameOverrides.json", bundle.baseGameOverrides);
		}

		// 10. Custom / Other non-standard imported files
		for (const [otherKey, otherFile] of Object.entries(bundle.otherFiles ?? {})) {
			const cleanPath = otherFile.path?.startsWith("Other/")
				? otherFile.path
				: `Other/${otherKey.replace(/^\/+/, "")}`;
			try {
				const rawBytes = RoutineBytecode.base64ToBytes(otherFile.dataB64);
				VirtualPackageFs.writeFileBytes(vfs, cleanPath, rawBytes);
			} catch {
				// Ignore corrupt base64 other entry
			}
		}

		const pkgType = options?.packageType ?? bundle.packageMeta?.type ?? "addon";
		const contentFilePaths = [
			"checksums.json",
			"textures/collection.json",
			"materials/collection.json",
			"meshes/collection.json",
			"audio/collection.json",
			"parts/collection.json",
			"missions/collection.json",
			"maps/collection.json",
			"routines/collection.json",
			...(uiFilePaths.length > 0 ? ["uis/collection.json"] : []),
			...(bundle.baseGameOverrides ? ["baseGameOverrides.json"] : []),
		];

		const modernManifest: ContentManifestTypes.ContentPackageManifestJson = {
			type: "samsoft.ghr.Content",
			id: options?.packageId ?? bundle.packageMeta?.id ?? "samsoft.ghr.studio_export",
			name: bundle.packageMeta?.name ?? "Repairman Content Package",
			description: "Exported Repairman 2.0.0 content package.",
			author: "Samsoft Studio User",
			version: "1.0.0",
			kind: pkgType,
			checksumsFilePath: "checksums.json",
			textureCollectionFilePaths: ["textures/collection.json"],
			materialCollectionFilePaths: ["materials/collection.json"],
			meshCollectionFilePaths: ["meshes/collection.json"],
			audioCollectionFilePaths: ["audio/collection.json"],
			partCollectionFilePaths: ["parts/collection.json"],
			missionCollectionFilePaths: ["missions/collection.json"],
			mapCollectionFilePaths: ["maps/collection.json"],
			routineCollectionFilePaths: ["routines/collection.json"],
			...(uiFilePaths.length > 0 ? { uiCollectionFilePaths: ["uis/collection.json"] } : {}),
			baseGameOverridesFilePath: bundle.baseGameOverrides ? "baseGameOverrides.json" : undefined,
			contentFilePaths,
		};
		writeJson("index.json", modernManifest);

		const rawEntries = VirtualPackageFs.toRawZipEntries(vfs);
		const checksumCollection = ContentPackageSystem.buildChecksumCollection(rawEntries);
		writeJson("checksums.json", checksumCollection);

		return zipSync(VirtualPackageFs.toRawZipEntries(vfs), { level: 6 });
	},

	importManifestPackageFromZip(
		zipBytes: Uint8Array,
		baseBundle?: DeveloperContentStoreTypes.StoredCustomBundle,
	): {
		ok: boolean;
		isManifestPackage: boolean;
		manifest?: RuntimeZipPackageTypes.ModManifestJson;
		bundle: DeveloperContentStoreTypes.StoredCustomBundle;
		warnings: string[];
		checksumMismatches: number;
		counts: {
			parts: number;
			maps: number;
			missions: number;
			routines: number;
			uis: number;
			bakedObjs: number;
			textures: number;
			materials: number;
			meshes: number;
			sounds: number;
		};
	} {
		const warnings: string[] = [];
		const counts = {
			parts: 0,
			maps: 0,
			missions: 0,
			routines: 0,
			uis: 0,
			bakedObjs: 0,
			textures: 0,
			materials: 0,
			meshes: 0,
			sounds: 0,
		};

		const emptyBundle = (): DeveloperContentStoreTypes.StoredCustomBundle => ({
			version: 1,
			parts: {},
			houses: {},
			missions: {},
			routines: {},
			uis: {},
			bakedObjs: {},
			assets: AssetLibrary.createEmptyAssetSection(),
		});

		let unpackedRaw: Record<string, Uint8Array>;
		try {
			unpackedRaw = unzipSync(zipBytes);
		} catch (err) {
			return {
				ok: false,
				isManifestPackage: false,
				bundle: baseBundle ? structuredClone(baseBundle) : emptyBundle(),
				warnings: [err instanceof Error ? err.message : "Failed to unpack ZIP bytes"],
				checksumMismatches: 0,
				counts,
			};
		}

		const safeEntries: Record<string, Uint8Array> = {};
		for (const [rawPath, bytes] of Object.entries(unpackedRaw)) {
			if (!rawPath || rawPath.endsWith("/")) continue;
			try {
				const clean = VirtualPackageFs.resolvePackagePath("/", `/${rawPath}`);
				safeEntries[clean] = bytes;
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Rejected unsafe ZIP entry: ${rawPath}`);
			}
		}

		const indexBytes = safeEntries["index.json"];
		const legacyManifestBytes = safeEntries["manifest.json"];
		if (!indexBytes && !legacyManifestBytes) {
			return {
				ok: false,
				isManifestPackage: false,
				bundle: baseBundle ? structuredClone(baseBundle) : emptyBundle(),
				warnings,
				checksumMismatches: 0,
				counts,
			};
		}

		let parsedRaw: Record<string, unknown>;
		const manifestAnchor = indexBytes ? "index.json" : "manifest.json";
		try {
			parsedRaw = JSON.parse(strFromU8((indexBytes ?? legacyManifestBytes)!)) as Record<string, unknown>;
		} catch {
			return {
				ok: false,
				isManifestPackage: false,
				bundle: baseBundle ? structuredClone(baseBundle) : emptyBundle(),
				warnings: [`Invalid JSON in ${manifestAnchor}`],
				checksumMismatches: 0,
				counts,
			};
		}

		let modernManifest: ContentManifestTypes.ContentPackageManifestJson;
		let manifest: RuntimeZipPackageTypes.ModManifestJson;

		if (indexBytes && (parsedRaw.type === "samsoft.ghr.Content" || parsedRaw.type === "ghr.Content")) {
			const validation = ContentPackageSystem.validateContentPackageManifest(parsedRaw);
			if (!validation.ok || !validation.data) {
				return {
					ok: false,
					isManifestPackage: true,
					bundle: baseBundle ? structuredClone(baseBundle) : emptyBundle(),
					warnings: validation.errors,
					checksumMismatches: 0,
					counts,
				};
			}
			warnings.push(...validation.warnings);
			modernManifest = validation.data;
			manifest = {
				id: modernManifest.id,
				type: modernManifest.kind === "replace" ? "replace" : "addon",
				name: modernManifest.name,
				version: modernManifest.version,
				author: modernManifest.author,
				description: modernManifest.description,
				textureList: modernManifest.textureCollectionFilePaths?.[0] ?? modernManifest.textureList,
				materialList: modernManifest.materialCollectionFilePaths?.[0] ?? modernManifest.materialList,
				meshList: modernManifest.meshCollectionFilePaths?.[0] ?? modernManifest.meshList,
				audioList: modernManifest.audioCollectionFilePaths?.[0] ?? modernManifest.audioList,
				partList: modernManifest.partCollectionFilePaths?.[0] ?? modernManifest.partList,
				missionList: modernManifest.missionCollectionFilePaths?.[0] ?? modernManifest.missionList,
				mapList: modernManifest.mapCollectionFilePaths?.[0] ?? modernManifest.mapList,
				routineList: modernManifest.routineCollectionFilePaths?.[0] ?? modernManifest.routineList,
				baseGameOverrides: modernManifest.baseGameOverridesFilePath ?? modernManifest.baseGameOverrides,
				checksums: modernManifest.checksumsFilePath ?? "checksums.json",
			};
		} else {
			const isModManifest =
				typeof parsedRaw.id === "string" ||
				typeof parsedRaw.textureList === "string" ||
				typeof parsedRaw.meshList === "string" ||
				typeof parsedRaw.mapList === "string" ||
				typeof parsedRaw.routineList === "string" ||
				typeof parsedRaw.type === "string";

			if (!isModManifest) {
				return {
					ok: false,
					isManifestPackage: false,
					bundle: baseBundle ? structuredClone(baseBundle) : emptyBundle(),
					warnings,
					checksumMismatches: 0,
					counts,
				};
			}

			manifest = parsedRaw as unknown as RuntimeZipPackageTypes.ModManifestJson;
			const upgraded = ContentPackageSystem.upgradeLegacyManifest(manifest);
			modernManifest = upgraded.modern;
			warnings.push(...upgraded.warnings);
		}

		const modType: RuntimeZipPackageTypes.ModPackageType =
			manifest.type === "replace" ? "replace" : "addon";
		const packageId = modernManifest.id || "custom.mod";

		const out = modType === "replace" || !baseBundle ? emptyBundle() : structuredClone(baseBundle);
		if (!out.routines) out.routines = {};
		if (!out.bakedObjs) out.bakedObjs = {};
		if (!out.otherFiles) out.otherFiles = {};
		out.assets = AssetLibrary.normalizeAssetSection(out.assets);

		let checksumMismatches = 0;
		const checksumRef =
			modernManifest.checksumsFilePath ??
			manifest.checksums ??
			(safeEntries["checksums.json"] ? "checksums.json" : undefined);
		if (checksumRef) {
			try {
				const cPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, checksumRef);
				if (safeEntries[cPath]) {
					const parsedChecksum = ContentPackageSystem.validateChecksumCollection(
						JSON.parse(strFromU8(safeEntries[cPath])),
					);
					if (parsedChecksum.ok && parsedChecksum.data) {
						warnings.push(...parsedChecksum.warnings);
						const mismatches = Crc32Utils.verifyChecksums(safeEntries, parsedChecksum.data.checksums);
						checksumMismatches = mismatches.length;
						for (const m of mismatches) {
							warnings.push(
								m.actual === null
									? `Checksum failure: missing file ${m.path}`
									: `Checksum mismatch on ${m.path}: expected ${m.expected}, got ${m.actual}`,
							);
						}
					} else {
						warnings.push(...parsedChecksum.errors);
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed to verify checksums.json");
			}
		}

		if (modType === "replace") {
			warnings.push(
				`REPLACE MOD ACTIVE ("${packageId}"): Base game textures, materials, and meshes are hidden while this package is loaded.`,
			);
		}

		const vfsStore = VirtualPackageFs.fromRawZipEntries(safeEntries);
		out.virtualFs = vfsStore;
		out.packageMeta = {
			id: packageId,
			type: modType,
			name: manifest.name,
			replaceBaseAssets: modType === "replace",
			checksumMismatches,
			warnings: [...warnings],
		};

		for (const [entryPath, entryBytes] of Object.entries(safeEntries)) {
			if (entryPath.startsWith("Other/") || entryPath.startsWith("other/")) {
				const normPath = `Other/${entryPath.slice(6).replace(/^\/+/, "")}`;
				const fileName = normPath.split("/").pop() ?? normPath;
				out.otherFiles[normPath] = {
					path: normPath,
					name: fileName,
					mimeType: guessMimeFromExt(normPath),
					dataB64: RoutineBytecode.bytesToBase64(entryBytes),
					sizeBytes: entryBytes.byteLength,
				};
			}
		}

		const collectRefs = (explicit?: string[], legacy?: string): string[] => {
			const s = new Set<string>();
			for (const x of explicit ?? []) if (x) s.add(x);
			if (legacy) s.add(legacy);
			return Array.from(s);
		};

		// 1. Textures
		for (const colRef of collectRefs(modernManifest.textureCollectionFilePaths, manifest.textureList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["textureFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) {
						warnings.push(`Missing texture file: ${fp}`);
						continue;
					}
					if (fp.endsWith(".json")) {
						const tex = JSON.parse(strFromU8(b)) as AssetLibraryTypes.TextureAssetDef;
						if (tex?.id) {
							const localId = PackageIdResolver.getLocalId(packageId, tex.id);
							out.assets.textures[localId] = { ...tex, id: localId, isCustom: true };
							counts.textures++;
						}
					} else {
						const id = PackageIdResolver.stripExtension(fp);
						const mimeType = guessMimeFromExt(fp);
						out.assets.textures[id] = {
							id,
							name: id,
							category: "general",
							mimeType,
							dataUrl: VirtualPackageFs.bytesToDataUrl(b, mimeType),
							wrapMode: "tile_uniform",
							repeat: [1, 1],
							isCustom: true,
						};
						counts.textures++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 2. Materials
		for (const colRef of collectRefs(modernManifest.materialCollectionFilePaths, manifest.materialList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["materialFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					const mat = JSON.parse(strFromU8(b)) as AssetLibraryTypes.MaterialAssetDef;
					if (mat?.id) {
						const localId = PackageIdResolver.getLocalId(packageId, mat.id);
						out.assets.materials[localId] = { ...mat, id: localId, isCustom: true };
						counts.materials++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 3. Meshes
		for (const colRef of collectRefs(modernManifest.meshCollectionFilePaths, manifest.meshList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["meshFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					if (fp.endsWith(".obj")) {
						const objText = strFromU8(b);
						const key = fp.split("/").pop() ?? fp;
						out.bakedObjs[key] = objText;
						counts.bakedObjs++;
						const id = PackageIdResolver.stripExtension(fp);
						if (!out.assets.meshes[id]) {
							out.assets.meshes[id] = {
								id,
								name: id,
								meshClass: "prop",
								editableMesh: ObjCodec.parseFromObj(objText, id),
								objText,
								isCustom: true,
							};
							counts.meshes++;
						}
					} else if (fp.endsWith(".json")) {
						const m = JSON.parse(strFromU8(b)) as AssetLibraryTypes.MeshAssetDef & {
							objFilePath?: string;
						};
						if (m?.id) {
							const localId = PackageIdResolver.getLocalId(packageId, m.id);
							let objText = m.objText;
							if (!objText && m.objFilePath) {
								try {
									const objPath = VirtualPackageFs.resolvePackagePath(fp, m.objFilePath);
									if (safeEntries[objPath]) {
										objText = strFromU8(safeEntries[objPath]);
									}
								} catch {
									// Ignore invalid relative objFilePath
								}
							}
							out.assets.meshes[localId] = {
								...m,
								id: localId,
								objText,
								editableMesh: m.editableMesh ?? (objText ? ObjCodec.parseFromObj(objText, m.name) : undefined),
								isCustom: true,
							};
							counts.meshes++;
						}
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 4. Audio
		for (const colRef of collectRefs(
			modernManifest.audioCollectionFilePaths,
			manifest.audioList ?? manifest.soundList,
		)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["soundFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					if (fp.endsWith(".json")) {
						const s = JSON.parse(strFromU8(b)) as AssetLibraryTypes.SoundAssetDef;
						if (s?.id) {
							const localId = PackageIdResolver.getLocalId(packageId, s.id);
							out.assets.sounds[localId] = { ...s, id: localId, isCustom: true };
							counts.sounds++;
						}
					} else {
						const id = PackageIdResolver.stripExtension(fp);
						const mimeType = guessMimeFromExt(fp);
						out.assets.sounds[id] = {
							id,
							name: id,
							source: "uploaded",
							category: "Custom",
							mimeType,
							dataUrl: VirtualPackageFs.bytesToDataUrl(b, mimeType),
							isCustom: true,
						};
						counts.sounds++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 5. Parts
		for (const colRef of collectRefs(modernManifest.partCollectionFilePaths, manifest.partList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["partFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					const meta = JSON.parse(strFromU8(b)) as PartCatalogLoaderTypes.PartMetadataFile;
					if (!meta?.id) continue;
					const localId = PackageIdResolver.getLocalId(packageId, meta.id);
					let geo:
						| PartCatalogLoaderTypes.FixtureGeometryDefinition
						| PartCatalogLoaderTypes.BulbGeometryDefinition = {
						hitboxSize: [0.3, 0.3, 0.3],
						terminalPostMode: "linear",
						elements: [],
					};
					const geoRef = meta.geometryFilePath ?? meta.geometryFile;
					if (geoRef) {
						try {
							const gPath = VirtualPackageFs.resolvePackagePath(fp, geoRef);
							if (safeEntries[gPath]) {
								geo = JSON.parse(strFromU8(safeEntries[gPath])) as typeof geo;
							}
						} catch {
							// fallback geometry
						}
					}
					out.parts[localId] = {
						meta: { ...meta, id: localId, geometryFilePath: geoRef, isCustom: true },
						geometry: geo,
					};
					counts.parts++;
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 6. Maps
		for (const colRef of collectRefs(
			modernManifest.mapCollectionFilePaths,
			manifest.mapList ?? manifest.houseList,
		)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["mapFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					const meta = JSON.parse(strFromU8(b)) as HouseLoaderTypes.HouseMetaDefinition;
					if (!meta?.id) continue;
					const localId = PackageIdResolver.getLocalId(packageId, meta.id);
					const geoRef = meta.geometryFilePath ?? meta.geometryFile ?? `${localId}_geometry.json`;
					try {
						const gPath = VirtualPackageFs.resolvePackagePath(fp, geoRef);
						if (safeEntries[gPath]) {
							const geo = JSON.parse(strFromU8(safeEntries[gPath])) as HouseLoaderTypes.HouseGeometryDefinition;
							out.houses[localId] = {
								meta: { ...meta, id: localId, geometryFilePath: geoRef, isCustom: true },
								geometry: geo,
							};
							counts.maps++;
						}
					} catch {
						warnings.push(`Missing or invalid map geometry for ${meta.id}`);
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 7. Missions
		for (const colRef of collectRefs(modernManifest.missionCollectionFilePaths, manifest.missionList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["missionFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					const mission = JSON.parse(strFromU8(b)) as MissionCatalogTypes.MissionDefinition;
					const rawId = mission?.missionId ?? mission?.id;
					if (mission && rawId) {
						const localId = PackageIdResolver.getLocalId(packageId, rawId);
						out.missions[localId] = { ...mission, id: localId, missionId: localId, isCustom: true };
						counts.missions++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 8. Routines (samsoft.ghr.RoutineCollection with exclusive .rout / .rb OR legacy list)
		for (const colRef of collectRefs(
			modernManifest.routineCollectionFilePaths,
			manifest.routineList ?? manifest.subroutineList,
		)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const colBytes = safeEntries[listPath];
				if (!colBytes) {
					warnings.push(`Referenced routine collection not found: ${listPath}`);
					continue;
				}
				const parsedCol = JSON.parse(strFromU8(colBytes)) as unknown;
				if (
					parsedCol &&
					typeof parsedCol === "object" &&
					!Array.isArray(parsedCol) &&
					(parsedCol as { type?: unknown }).type === "samsoft.ghr.RoutineCollection"
				) {
					const val = ContentPackageSystem.validateRoutineCollection(parsedCol);
					if (!val.ok || !val.data) {
						warnings.push(...val.errors);
						continue;
					}
					for (const srcRel of val.data.sourceFilePaths ?? []) {
						const fp = VirtualPackageFs.resolvePackagePath(listPath, srcRel);
						const b = safeEntries[fp];
						if (!b) {
							warnings.push(`Missing routine source file: ${fp}`);
							continue;
						}
						const def = RoutineSourceCodec.parseRoutSource(
							strFromU8(b),
							PackageIdResolver.stripExtension(fp),
							packageId,
						);
						const localId = PackageIdResolver.getLocalId(packageId, def.id);
						out.routines[localId] = {
							...def,
							id: localId,
							packageId,
							storageMode: "source",
							bytecodeB64: undefined,
							isCustom: true,
						};
						counts.routines++;
					}
					for (const binRel of val.data.compiledFilePaths ?? []) {
						const fp = VirtualPackageFs.resolvePackagePath(listPath, binRel);
						const b = safeEntries[fp];
						if (!b) {
							warnings.push(`Missing compiled routine file: ${fp}`);
							continue;
						}
						const def = RoutineBytecode.deserializeToRoutineDefinition(
							b,
							PackageIdResolver.stripExtension(fp),
							packageId,
						);
						const localId = PackageIdResolver.getLocalId(packageId, def.id);
						out.routines[localId] = {
							...def,
							id: localId,
							packageId,
							storageMode: "bytecode",
							sourceCode: undefined,
							steps: [],
							isCustom: true,
						};
						counts.routines++;
					}
				} else {
					// Legacy list.json referencing .routine.json / .rout / .rb / .ghbc
					const { entries } = readCollectionOrListEntries(
						safeEntries,
						listPath,
						["sourceFilePaths", "compiledFilePaths"],
						warnings,
					);
					for (const fp of entries) {
						const b = safeEntries[fp];
						if (!b) continue;
						if (fp.endsWith(".rout")) {
							const def = RoutineSourceCodec.parseRoutSource(
								strFromU8(b),
								PackageIdResolver.stripExtension(fp),
								packageId,
							);
							const localId = PackageIdResolver.getLocalId(packageId, def.id);
							out.routines[localId] = { ...def, id: localId, packageId, isCustom: true };
							counts.routines++;
						} else if (fp.endsWith(".rb") || fp.endsWith(".ghbc")) {
							const def = RoutineBytecode.deserializeToRoutineDefinition(
								b,
								PackageIdResolver.stripExtension(fp),
								packageId,
							);
							const localId = PackageIdResolver.getLocalId(packageId, def.id);
							out.routines[localId] = { ...def, id: localId, packageId, isCustom: true };
							counts.routines++;
						} else if (fp.endsWith(".json")) {
							const routine = JSON.parse(strFromU8(b)) as RoutineSystemTypes.SubroutineDefinition;
							if (routine?.id) {
								const localId = PackageIdResolver.getLocalId(packageId, routine.id);
								let hydrated: RoutineSystemTypes.SubroutineDefinition = {
									...routine,
									id: localId,
									isCustom: true,
								};
								if (!hydrated.bytecodeB64) {
									const binSibling = fp.replace(/\.routine\.json$/i, ".ghbc");
									const binBytes = safeEntries[binSibling] ?? safeEntries[`routines/${localId}.ghbc`];
									if (binBytes) {
										hydrated = {
											...hydrated,
											bytecodeB64: RoutineBytecode.bytesToBase64(binBytes),
										};
									}
								}
								out.routines[localId] = hydrated;
								counts.routines++;
							}
						}
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 8b. UIs (samsoft.ghr.UICollection)
		for (const colRef of collectRefs(modernManifest.uiCollectionFilePaths, manifest.uiList)) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, colRef);
				const { entries } = readCollectionOrListEntries(safeEntries, listPath, ["uiFilePaths"], warnings);
				for (const fp of entries) {
					const b = safeEntries[fp];
					if (!b) continue;
					const uiVal = UiSchemaValidator.validateUiDefinition(JSON.parse(strFromU8(b)));
					if (!uiVal.ok || !uiVal.data) {
						warnings.push(...uiVal.errors);
						continue;
					}
					warnings.push(...uiVal.warnings);
					const localId = PackageIdResolver.getLocalId(packageId, uiVal.data.id);
					if (!out.uis) out.uis = {};
					out.uis[localId] = {
						...uiVal.data,
						id: localId,
						packageId,
						isCustom: true,
					};
					counts.uis++;
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Failed loading ${colRef}`);
			}
		}

		// 9. Optional Base Game Overrides
		const overridesRef = modernManifest.baseGameOverridesFilePath ?? manifest.baseGameOverrides;
		if (overridesRef) {
			try {
				const oPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, overridesRef);
				if (safeEntries[oPath]) {
					out.baseGameOverrides = JSON.parse(strFromU8(safeEntries[oPath]));
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading baseGameOverrides");
			}
		}

		return {
			ok: true,
			isManifestPackage: true,
			manifest,
			bundle: out,
			warnings,
			checksumMismatches,
			counts,
		};
	},
};
