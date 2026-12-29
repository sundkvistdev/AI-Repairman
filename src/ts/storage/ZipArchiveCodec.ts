import { strFromU8, unzipSync } from "fflate";
import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { DeveloperContentStoreTypes } from "../simulation/DeveloperContentStoreTypes";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { MissionCatalogTypes } from "../simulation/MissionCatalogTypes";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RoutineSystemTypes } from "../simulation/RoutineSystemTypes";
import { RuntimeZipPackage } from "./RuntimeZipPackage";
import { RuntimeZipPackageTypes } from "./RuntimeZipPackageTypes";
import { ZipArchiveCodecTypes } from "./ZipArchiveCodecTypes";

export const ZipArchiveCodec = {
	exportBundleToZipBytes(
		bundle: DeveloperContentStoreTypes.StoredCustomBundle,
		extraBakedObjs: Record<string, string> = {},
		options?: { packageId?: string; packageType?: RuntimeZipPackageTypes.ModPackageType },
	): Uint8Array {
		return RuntimeZipPackage.exportManifestPackageZip(bundle, extraBakedObjs, options);
	},

	exportCoreBundleToZipBytes(
		bundle?: DeveloperContentStoreTypes.StoredCustomBundle | null,
		extraBakedObjs: Record<string, string> = {},
		options?: { packageId?: string; packageType?: RuntimeZipPackageTypes.ModPackageType },
	): Uint8Array {
		return RuntimeZipPackage.exportCoreAssetPackZip(bundle, extraBakedObjs, options);
	},

	importBundleFromZipBytes(
		zipBytes: Uint8Array,
		baseBundle?: DeveloperContentStoreTypes.StoredCustomBundle,
	): ZipArchiveCodecTypes.ZipImportResult {
		const manifestRes = RuntimeZipPackage.importManifestPackageFromZip(zipBytes, baseBundle);
		if (manifestRes.isManifestPackage) {
			return {
				ok: manifestRes.ok,
				bundle: manifestRes.bundle,
				importedParts: manifestRes.counts.parts,
				importedHouses: manifestRes.counts.maps,
				importedMissions: manifestRes.counts.missions,
				importedRoutines: manifestRes.counts.routines,
				importedUis: manifestRes.counts.uis,
				importedBakedObjs: manifestRes.counts.bakedObjs,
				importedTextures: manifestRes.counts.textures,
				importedMaterials: manifestRes.counts.materials,
				importedMeshAssets: manifestRes.counts.meshes,
				importedSounds: manifestRes.counts.sounds,
				checksumMismatches: manifestRes.checksumMismatches,
				packageMeta: manifestRes.bundle.packageMeta,
				warnings: manifestRes.warnings,
			};
		}

		const warnings: string[] = [...manifestRes.warnings];
		const out: DeveloperContentStoreTypes.StoredCustomBundle = baseBundle
			? structuredClone(baseBundle)
			: {
					version: 1,
					parts: {},
					houses: {},
					missions: {},
					routines: {},
					bakedObjs: {},
					assets: AssetLibrary.createEmptyAssetSection(),
			  };
		if (!out.routines) out.routines = {};
		if (!out.bakedObjs) out.bakedObjs = {};
		out.assets = AssetLibrary.normalizeAssetSection(out.assets);

		let importedParts = 0;
		let importedHouses = 0;
		let importedMissions = 0;
		let importedRoutines = 0;
		let importedBakedObjs = 0;
		let importedTextures = 0;
		let importedMaterials = 0;
		let importedMeshAssets = 0;
		let importedSounds = 0;

		try {
			const unpacked = unzipSync(zipBytes);
			const partMetas = new Map<string, PartCatalogLoaderTypes.PartMetadataFile>();
			const partGeos = new Map<
				string,
				PartCatalogLoaderTypes.FixtureGeometryDefinition | PartCatalogLoaderTypes.BulbGeometryDefinition
			>();
			const houseMetas = new Map<string, HouseLoaderTypes.HouseMetaDefinition>();
			const houseGeos = new Map<string, HouseLoaderTypes.HouseGeometryDefinition>();

			for (const [path, bytes] of Object.entries(unpacked)) {
				const cleanPath = path.replace(/^\/+/, "");
				if (!cleanPath || cleanPath.endsWith("/")) continue;

				if (cleanPath.startsWith("meshes/") && cleanPath.endsWith(".obj")) {
					const meshKey = cleanPath.slice("meshes/".length);
					out.bakedObjs[meshKey] = strFromU8(bytes);
					importedBakedObjs++;
					continue;
				}

				if (!cleanPath.endsWith(".json")) continue;
				const text = strFromU8(bytes);
				let parsed: unknown;
				try {
					parsed = JSON.parse(text);
				} catch {
					warnings.push(`Skipped invalid JSON: ${cleanPath}`);
					continue;
				}

				if (cleanPath.startsWith("parts/") && cleanPath.endsWith(".part.json")) {
					const meta = parsed as PartCatalogLoaderTypes.PartMetadataFile;
					if (meta?.id) {
						partMetas.set(meta.id, meta);
					}
				} else if (cleanPath.startsWith("parts/") && cleanPath.endsWith("_geometry.json")) {
					const base = cleanPath.slice("parts/".length, -"_geometry.json".length);
					partGeos.set(
						base,
						parsed as
							| PartCatalogLoaderTypes.FixtureGeometryDefinition
							| PartCatalogLoaderTypes.BulbGeometryDefinition,
					);
				} else if (cleanPath.startsWith("houses/") && cleanPath.endsWith(".house.json")) {
					const meta = parsed as HouseLoaderTypes.HouseMetaDefinition;
					if (meta?.id) {
						houseMetas.set(meta.id, meta);
					}
				} else if (cleanPath.startsWith("houses/") && cleanPath.endsWith("_geometry.json")) {
					const base = cleanPath.slice("houses/".length, -"_geometry.json".length);
					houseGeos.set(base, parsed as HouseLoaderTypes.HouseGeometryDefinition);
				} else if (cleanPath.startsWith("missions/")) {
					const mission = parsed as MissionCatalogTypes.MissionDefinition;
					if (mission?.missionId) {
						out.missions[mission.missionId] = { ...mission, isCustom: true };
						importedMissions++;
					}
				} else if (cleanPath.startsWith("subroutines/") || cleanPath.startsWith("routines/")) {
					const routine = parsed as RoutineSystemTypes.SubroutineDefinition;
					if (routine?.id && Array.isArray(routine.steps)) {
						out.routines[routine.id] = { ...routine, isCustom: true };
						importedRoutines++;
					}
				} else if (cleanPath.startsWith("assets/textures/")) {
					const tex = parsed as AssetLibraryTypes.TextureAssetDef;
					if (tex?.id) {
						out.assets.textures[tex.id] = { ...tex, isCustom: true };
						importedTextures++;
					}
				} else if (cleanPath.startsWith("assets/materials/")) {
					const mat = parsed as AssetLibraryTypes.MaterialAssetDef;
					if (mat?.id) {
						out.assets.materials[mat.id] = { ...mat, isCustom: true };
						importedMaterials++;
					}
				} else if (cleanPath.startsWith("assets/meshes/")) {
					const meshAsset = parsed as AssetLibraryTypes.MeshAssetDef;
					if (meshAsset?.id) {
						out.assets.meshes[meshAsset.id] = { ...meshAsset, isCustom: true };
						importedMeshAssets++;
					}
				} else if (cleanPath.startsWith("assets/sounds/")) {
					const soundAsset = parsed as AssetLibraryTypes.SoundAssetDef;
					if (soundAsset?.id) {
						out.assets.sounds[soundAsset.id] = { ...soundAsset, isCustom: true };
						importedSounds++;
					}
				}
			}

			for (const [id, meta] of partMetas) {
				const geoKey = (meta.geometryFilePath ?? meta.geometryFile)?.replace(/_geometry\.json$/, "");
				const geo =
					partGeos.get(id) ??
					(geoKey ? partGeos.get(geoKey) : undefined) ?? {
						hitboxSize: [0.3, 0.3, 0.3],
						terminalPostMode: "linear",
						elements: [],
					};
				out.parts[id] = {
					meta: { ...meta, isCustom: true },
					geometry: geo,
				};
				importedParts++;
			}

			for (const [id, meta] of houseMetas) {
				const geoKey = (meta.geometryFilePath ?? meta.geometryFile)?.replace(/_geometry\.json$/, "");
				const geo = houseGeos.get(id) ?? (geoKey ? houseGeos.get(geoKey) : undefined);
				if (!geo) {
					warnings.push(`House "${id}" missing matching geometry JSON.`);
					continue;
				}
				out.houses[id] = {
					meta: { ...meta, isCustom: true },
					geometry: geo,
				};
				importedHouses++;
			}

			return {
				ok: true,
				bundle: out,
				importedParts,
				importedHouses,
				importedMissions,
				importedRoutines,
				importedBakedObjs,
				importedTextures,
				importedMaterials,
				importedMeshAssets,
				importedSounds,
				warnings,
			};
		} catch (err) {
			warnings.push(err instanceof Error ? err.message : "Failed to unpack ZIP archive");
			return {
				ok: false,
				bundle: out,
				importedParts,
				importedHouses,
				importedMissions,
				importedRoutines,
				importedBakedObjs,
				importedTextures,
				importedMaterials,
				importedMeshAssets,
				importedSounds,
				warnings,
			};
		}
	},
};
