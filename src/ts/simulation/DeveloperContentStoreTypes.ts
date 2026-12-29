import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { RuntimeZipPackageTypes } from "../storage/RuntimeZipPackageTypes";
import { VirtualPackageFsTypes } from "../storage/VirtualPackageFsTypes";
import { BaseGameOverridesTypes } from "./BaseGameOverridesTypes";
import { HouseLoaderTypes } from "./HouseLoaderTypes";
import { MissionCatalogTypes } from "./MissionCatalogTypes";
import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";
import { RoutineSystemTypes } from "./RoutineSystemTypes";
import { UiDefinitionTypes } from "../../ghr/ui/UiDefinitionTypes";

export namespace DeveloperContentStoreTypes {
	export interface StoredCustomPart {
		meta: PartCatalogLoaderTypes.PartMetadataFile;
		geometry:
			| PartCatalogLoaderTypes.FixtureGeometryDefinition
			| PartCatalogLoaderTypes.BulbGeometryDefinition;
	}

	export interface StoredCustomBundle {
		version: number;
		parts: Record<string, StoredCustomPart>;
		houses: Record<string, HouseLoaderTypes.LoadedHouseBundle>;
		missions: Record<string, MissionCatalogTypes.MissionDefinition>;
		routines?: Record<string, RoutineSystemTypes.SubroutineDefinition>;
		uis?: Record<string, UiDefinitionTypes.UiDefinition>;
		bakedObjs?: Record<string, string>;
		assets?: AssetLibraryTypes.AssetBundleSection;
		otherFiles?: Record<
			string,
			{ path: string; name: string; mimeType: string; dataB64: string; sizeBytes: number }
		>;
		virtualFs?: VirtualPackageFsTypes.SerializedVirtualPackageStore;
		packageMeta?: RuntimeZipPackageTypes.ModPackageMetadata;
		baseGameOverrides?: BaseGameOverridesTypes.BaseGameOverrideConfig;
	}

	export interface ExportSummary {
		partCount: number;
		houseCount: number;
		missionCount: number;
		routineCount: number;
		uiCount?: number;
		bakedObjCount?: number;
		textureAssetCount?: number;
		materialAssetCount?: number;
		meshAssetCount?: number;
		soundAssetCount?: number;
		otherFileCount?: number;
	}
}
