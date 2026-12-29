import { DeveloperContentStoreTypes } from "../simulation/DeveloperContentStoreTypes";
import { RuntimeZipPackageTypes } from "./RuntimeZipPackageTypes";

export namespace ZipArchiveCodecTypes {
	export interface BundleZipManifest {
		format: "ghr_studio_bundle_v1";
		exportedAtIso: string;
		parts: number;
		houses: number;
		missions: number;
		routines: number;
		uis?: number;
		bakedObjs: number;
		textures?: number;
		materials?: number;
		meshes?: number;
		sounds?: number;
	}

	export interface ZipImportResult {
		ok: boolean;
		bundle: DeveloperContentStoreTypes.StoredCustomBundle;
		importedParts: number;
		importedHouses: number;
		importedMissions: number;
		importedRoutines: number;
		importedUis?: number;
		importedBakedObjs: number;
		importedTextures?: number;
		importedMaterials?: number;
		importedMeshAssets?: number;
		importedSounds?: number;
		checksumMismatches?: number;
		packageMeta?: RuntimeZipPackageTypes.ModPackageMetadata;
		warnings: string[];
	}
}

