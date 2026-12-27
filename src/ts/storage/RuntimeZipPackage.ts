import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { ContentManifestTypes } from "../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../ghr/content/ContentPackageSystem";
import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { ObjCodec } from "../modeling/ObjCodec";
import { BaseGameOverrides } from "../simulation/BaseGameOverrides";
import { DeveloperContentStoreTypes } from "../simulation/DeveloperContentStoreTypes";
import { HouseLoader } from "../simulation/HouseLoader";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { JsonAssetDiscovery } from "../simulation/JsonAssetDiscovery";
import { MissionCatalog } from "../simulation/MissionCatalog";
import { MissionCatalogTypes } from "../simulation/MissionCatalogTypes";
import { PartCatalogLoader } from "../simulation/PartCatalogLoader";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RoutineBytecode } from "../simulation/RoutineBytecode";
import { RoutineSystemTypes } from "../simulation/RoutineSystemTypes";
import { Crc32Utils } from "./Crc32Utils";
import { RuntimeZipPackageTypes } from "./RuntimeZipPackageTypes";
import { VirtualPackageFs } from "./VirtualPackageFs";

function stripExtension(path: string): string {
	const file = path.split("/").pop() ?? path;
	return file
		.replace(/\.(texture|material|mesh|sound|part|house|map|mission|routine)\.json$/i, "")
		.replace(/\.[^.]+$/i, "");
}

function guessMimeFromExt(path: string): string {
	const l = path.toLowerCase();
	if (l.endsWith(".png")) return "image/png";
	if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
	if (l.endsWith(".webp")) return "image/webp";
	if (l.endsWith(".wav")) return "audio/wav";
	if (l.endsWith(".ogg")) return "audio/ogg";
	if (l.endsWith(".mp3")) return "audio/mpeg";
	return "application/octet-stream";
}

function readListEntries(
	unpacked: Record<string, Uint8Array>,
	listFilePath: string,
	warnings: string[],
): string[] {
	const bytes = unpacked[listFilePath];
	if (!bytes) {
		warnings.push(`Referenced list file not found: ${listFilePath}`);
		return [];
	}
	try {
		const parsed = JSON.parse(strFromU8(bytes)) as unknown;
		if (!Array.isArray(parsed)) {
			warnings.push(`List file "${listFilePath}" is not a JSON array.`);
			return [];
		}
		const resolved: string[] = [];
		for (const item of parsed) {
			const rel =
				typeof item === "string"
					? item
					: item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string"
						? String((item as { path: string }).path)
						: null;
			if (!rel) continue;
			try {
				resolved.push(VirtualPackageFs.resolvePackagePath(listFilePath, rel));
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : `Invalid path "${rel}" in ${listFilePath}`);
			}
		}
		return resolved;
	} catch {
		warnings.push(`Invalid JSON in list file: ${listFilePath}`);
		return [];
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

		// Collect all builtin parts (+ custom overlay)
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

		// Collect houses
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

		// Collect missions
		const missions: Record<string, MissionCatalogTypes.MissionDefinition> = {};
		for (const m of MissionCatalog.getAll()) {
			missions[m.missionId] = structuredClone(m);
		}
		for (const [id, m] of Object.entries(customOverlay?.missions ?? {})) {
			missions[id] = structuredClone(m);
		}

		// Collect builtin & custom routines
		const routines: Record<string, RoutineSystemTypes.SubroutineDefinition> = {};
		const rManifest = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineListFile>(
			"subroutines/subroutinelist.json",
		);
		for (const file of rManifest?.subroutines ?? []) {
			const clean = file.replace(/^\/+/, "");
			const def = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineDefinition>(
				`subroutines/${clean}`,
			);
			if (def?.id) {
				routines[def.id] = structuredClone(def);
			}
		}
		for (const [id, r] of Object.entries(customOverlay?.routines ?? {})) {
			routines[id] = structuredClone(r);
		}

		return {
			version: 1,
			parts,
			houses,
			missions,
			routines,
			bakedObjs: {
				...(customOverlay?.bakedObjs ?? {}),
				...extraBakedObjs,
			},
			assets: builtinAssets,
			baseGameOverrides: BaseGameOverrides.normalize(
				customOverlay?.baseGameOverrides ?? BaseGameOverrides.getDefaults(),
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
			packageId: options?.packageId ?? "samsoft.ghr_core_pack",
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

		// 1. Textures (both descriptor JSON and binary PNG when dataUrl exists)
		const textureList: string[] = [];
		for (const [id, tex] of Object.entries(assets.textures)) {
			const fileName = `${id}.texture.json`;
			writeJson(`textures/${fileName}`, tex);
			textureList.push(fileName);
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
		writeJson("textures/list.json", textureList);

		// 2. Materials
		const materialList: string[] = [];
		for (const [id, mat] of Object.entries(assets.materials)) {
			const fileName = `${id}.material.json`;
			writeJson(`materials/${fileName}`, mat);
			materialList.push(fileName);
		}
		writeJson("materials/list.json", materialList);

		// 3. Meshes (.mesh.json + .obj)
		const meshList: string[] = [];
		for (const [id, meshAsset] of Object.entries(assets.meshes)) {
			const fileName = `${id}.mesh.json`;
			writeJson(`meshes/${fileName}`, meshAsset);
			meshList.push(fileName);
		}
		for (const [objName, objText] of Object.entries(allBakedObjs)) {
			const cleanName = objName.endsWith(".obj") ? objName : `${objName}.obj`;
			VirtualPackageFs.writeFileBytes(vfs, `meshes/${cleanName}`, strToU8(objText));
			meshList.push(cleanName);
		}
		writeJson("meshes/list.json", meshList);

		// 4. Audio / Sounds
		const audioList: string[] = [];
		for (const [id, snd] of Object.entries(assets.sounds)) {
			const fileName = `${id}.sound.json`;
			writeJson(`audio/${fileName}`, snd);
			audioList.push(fileName);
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
		writeJson("audio/list.json", audioList);

		// 5. Parts
		const partList: string[] = [];
		for (const [id, entry] of Object.entries(bundle.parts ?? {})) {
			const metaName = `${id}.part.json`;
			writeJson(`parts/${metaName}`, entry.meta);
			writeJson(`parts/${id}_geometry.json`, entry.geometry);
			partList.push(metaName);
		}
		writeJson("parts/list.json", partList);

		// 6. Maps (written under maps/ + listed in mapList)
		const mapList: string[] = [];
		for (const [id, houseBundle] of Object.entries(bundle.houses ?? {})) {
			const metaName = `${id}.house.json`;
			writeJson(`maps/${metaName}`, houseBundle.meta);
			writeJson(`maps/${id}_geometry.json`, houseBundle.geometry);
			mapList.push(metaName);
		}
		writeJson("maps/list.json", mapList);

		// 7. Missions
		const missionList: string[] = [];
		for (const [id, mission] of Object.entries(bundle.missions ?? {})) {
			const fileName = `${id}.mission.json`;
			writeJson(`missions/${fileName}`, mission);
			missionList.push(fileName);
		}
		writeJson("missions/list.json", missionList);

		// 8. Routines (compiling any routine flagged compileForExport === true to .ghbc + bytecodeB64)
		const routineList: string[] = [];
		for (const [id, routine] of Object.entries(bundle.routines ?? {})) {
			let exportedRoutine: RoutineSystemTypes.SubroutineDefinition = routine;
			if (routine.compileForExport) {
				const src =
					routine.sourceCode && routine.sourceCode.trim().length > 0
						? routine.sourceCode
						: RoutineBytecode.transpileStepsToSource(routine);
				const compiled = RoutineBytecode.compile(src, routine.id || id);
				if (compiled.ok) {
					exportedRoutine = {
						...routine,
						sourceCode: src,
						bytecodeB64: compiled.bytecodeB64,
						routineMode: routine.routineMode ?? "bytecode",
					};
					VirtualPackageFs.writeFileBytes(vfs, `routines/${id}.ghbc`, compiled.bytecode);
				}
			}
			const fileName = `${id}.routine.json`;
			writeJson(`routines/${fileName}`, exportedRoutine);
			routineList.push(fileName);
		}
		writeJson("routines/list.json", routineList);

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
				const binStr = atob(otherFile.dataB64);
				const rawBytes = new Uint8Array(binStr.length);
				for (let i = 0; i < binStr.length; i++) {
					rawBytes[i] = binStr.charCodeAt(i);
				}
				VirtualPackageFs.writeFileBytes(vfs, cleanPath, rawBytes);
			} catch {
				// Ignore corrupt base64 other entry
			}
		}

		const pkgType = options?.packageType ?? bundle.packageMeta?.type ?? "addon";
		const contentFiles = [
			"checksums.json",
			"textures/list.json",
			"materials/list.json",
			"meshes/list.json",
			"audio/list.json",
			"parts/list.json",
			"missions/list.json",
			"maps/list.json",
			"routines/list.json",
			...(bundle.baseGameOverrides ? ["baseGameOverrides.json"] : []),
		];

		const modernManifest: ContentManifestTypes.ContentPackageManifestJson = {
			type: "samsoft.ghr.Content",
			id: options?.packageId ?? bundle.packageMeta?.id ?? "samsoft.ghr_studio_export",
			name: bundle.packageMeta?.name ?? "Repairman Content Package",
			description: "Exported Repairman 2.0.0 content package.",
			author: "Samsoft Studio User",
			version: "1.0.0",
			kind: pkgType,
			contentFiles,
			textureList: "textures/list.json",
			materialList: "materials/list.json",
			meshList: "meshes/list.json",
			audioList: "audio/list.json",
			partList: "parts/list.json",
			missionList: "missions/list.json",
			mapList: "maps/list.json",
			routineList: "routines/list.json",
			baseGameOverrides: bundle.baseGameOverrides ? "baseGameOverrides.json" : undefined,
		};
		writeJson("index.json", modernManifest);

		// Compute CRC32 map for every virtual file stored so far and wrap as samsoft.ghr.ChecksumCollection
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

		// Sanitize every zip path strictly via VirtualPackageFs containment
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

		let modernManifest: ContentManifestTypes.ContentPackageManifestJson | null = null;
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
				textureList: modernManifest.textureList,
				materialList: modernManifest.materialList,
				meshList: modernManifest.meshList,
				audioList: modernManifest.audioList,
				partList: modernManifest.partList,
				missionList: modernManifest.missionList,
				mapList: modernManifest.mapList,
				routineList: modernManifest.routineList,
				baseGameOverrides: modernManifest.baseGameOverrides,
				checksums: modernManifest.contentFiles.find((f) => f.endsWith("checksums.json")) ?? "checksums.json",
			};
		} else {
			// Check if it is our legacy manifest format (has id + type or *List refs) rather than ghr_studio_bundle_v1 stats manifest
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

		// In "replace" mode, start completely fresh (all base assets & prior bundle items are hidden/replaced)
		const out = modType === "replace" || !baseBundle ? emptyBundle() : structuredClone(baseBundle);
		if (!out.routines) out.routines = {};
		if (!out.bakedObjs) out.bakedObjs = {};
		if (!out.otherFiles) out.otherFiles = {};
		out.assets = AssetLibrary.normalizeAssetSection(out.assets);

		// Optional CRC32 checksum verification (modern samsoft.ghr.ChecksumCollection or legacy flat map)
		let checksumMismatches = 0;
		const checksumRef = manifest.checksums ?? (safeEntries["checksums.json"] ? "checksums.json" : undefined);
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
				`REPLACE MOD ACTIVE ("${manifest.id || "mod"}"): Base game textures, materials, and meshes are hidden while this package is loaded.`,
			);
		}

		const vfsStore = VirtualPackageFs.fromRawZipEntries(safeEntries);
		out.virtualFs = vfsStore;
		out.packageMeta = {
			id: manifest.id || "custom.mod",
			type: modType,
			name: manifest.name,
			replaceBaseAssets: modType === "replace",
			checksumMismatches,
			warnings: [...warnings],
		};

		// Import unknown/miscellaneous files located under Other/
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

		// 1. Textures list
		if (manifest.textureList) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.textureList);
				const files = readListEntries(safeEntries, listPath, warnings);
				for (const fp of files) {
					const b = safeEntries[fp];
					if (!b) {
						warnings.push(`Missing texture file: ${fp}`);
						continue;
					}
					if (fp.endsWith(".json")) {
						const tex = JSON.parse(strFromU8(b)) as AssetLibraryTypes.TextureAssetDef;
						if (tex?.id) {
							out.assets.textures[tex.id] = { ...tex, isCustom: true };
							counts.textures++;
						}
					} else {
						const id = stripExtension(fp);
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
				warnings.push(err instanceof Error ? err.message : "Failed loading textureList");
			}
		}

		// 2. Material list
		if (manifest.materialList) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.materialList);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					const mat = JSON.parse(strFromU8(b)) as AssetLibraryTypes.MaterialAssetDef;
					if (mat?.id) {
						out.assets.materials[mat.id] = { ...mat, isCustom: true };
						counts.materials++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading materialList");
			}
		}

		// 3. Mesh list
		if (manifest.meshList) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.meshList);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					if (fp.endsWith(".obj")) {
						const objText = strFromU8(b);
						const key = fp.split("/").pop() ?? fp;
						out.bakedObjs[key] = objText;
						counts.bakedObjs++;
						const id = stripExtension(fp);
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
						const m = JSON.parse(strFromU8(b)) as AssetLibraryTypes.MeshAssetDef;
						if (m?.id) {
							out.assets.meshes[m.id] = { ...m, isCustom: true };
							counts.meshes++;
						}
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading meshList");
			}
		}

		// 4. Audio list
		const audioListRef = manifest.audioList ?? manifest.soundList;
		if (audioListRef) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, audioListRef);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					if (fp.endsWith(".json")) {
						const s = JSON.parse(strFromU8(b)) as AssetLibraryTypes.SoundAssetDef;
						if (s?.id) {
							out.assets.sounds[s.id] = { ...s, isCustom: true };
							counts.sounds++;
						}
					} else {
						const id = stripExtension(fp);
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
				warnings.push(err instanceof Error ? err.message : "Failed loading audioList");
			}
		}

		// 5. Part list
		if (manifest.partList) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.partList);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					const meta = JSON.parse(strFromU8(b)) as PartCatalogLoaderTypes.PartMetadataFile;
					if (!meta?.id) continue;
					let geo:
						| PartCatalogLoaderTypes.FixtureGeometryDefinition
						| PartCatalogLoaderTypes.BulbGeometryDefinition = {
						hitboxSize: [0.3, 0.3, 0.3],
						terminalPostMode: "linear",
						elements: [],
					};
					if (meta.geometryFile) {
						try {
							const gPath = VirtualPackageFs.resolvePackagePath(fp, meta.geometryFile);
							if (safeEntries[gPath]) {
								geo = JSON.parse(strFromU8(safeEntries[gPath])) as typeof geo;
							}
						} catch {
							// fallback geometry
						}
					}
					out.parts[meta.id] = { meta: { ...meta, isCustom: true }, geometry: geo };
					counts.parts++;
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading partList");
			}
		}

		// 6. Map / House list
		const mapListRef = manifest.mapList ?? manifest.houseList;
		if (mapListRef) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, mapListRef);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					const meta = JSON.parse(strFromU8(b)) as HouseLoaderTypes.HouseMetaDefinition;
					if (!meta?.id) continue;
					const geoRef = meta.geometryFile || `${meta.id}_geometry.json`;
					try {
						const gPath = VirtualPackageFs.resolvePackagePath(fp, geoRef);
						if (safeEntries[gPath]) {
							const geo = JSON.parse(strFromU8(safeEntries[gPath])) as HouseLoaderTypes.HouseGeometryDefinition;
							out.houses[meta.id] = { meta: { ...meta, isCustom: true }, geometry: geo };
							counts.maps++;
						}
					} catch {
						warnings.push(`Missing or invalid map geometry for ${meta.id}`);
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading mapList");
			}
		}

		// 7. Mission list
		if (manifest.missionList) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.missionList);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					const mission = JSON.parse(strFromU8(b)) as MissionCatalogTypes.MissionDefinition;
					if (mission?.missionId) {
						out.missions[mission.missionId] = { ...mission, isCustom: true };
						counts.missions++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading missionList");
			}
		}

		// 8. Routine list
		const routineListRef = manifest.routineList ?? manifest.subroutineList;
		if (routineListRef) {
			try {
				const listPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, routineListRef);
				for (const fp of readListEntries(safeEntries, listPath, warnings)) {
					const b = safeEntries[fp];
					if (!b) continue;
					const routine = JSON.parse(strFromU8(b)) as RoutineSystemTypes.SubroutineDefinition;
					if (routine?.id) {
						let hydrated: RoutineSystemTypes.SubroutineDefinition = { ...routine, isCustom: true };
						if (!hydrated.bytecodeB64) {
							const ghbcSibling = fp.replace(/\.routine\.json$/i, ".ghbc");
							const ghbcById = `routines/${routine.id}.ghbc`;
							const ghbcBytes = safeEntries[ghbcSibling] ?? safeEntries[ghbcById];
							if (ghbcBytes) {
								hydrated = {
									...hydrated,
									bytecodeB64: RoutineBytecode.bytesToBase64(ghbcBytes),
								};
							}
						}
						out.routines[routine.id] = hydrated;
						counts.routines++;
					}
				}
			} catch (err) {
				warnings.push(err instanceof Error ? err.message : "Failed loading routineList");
			}
		}

		// 9. Optional Base Game Overrides
		if (manifest.baseGameOverrides) {
			try {
				const oPath = VirtualPackageFs.resolvePackagePath(manifestAnchor, manifest.baseGameOverrides);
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
