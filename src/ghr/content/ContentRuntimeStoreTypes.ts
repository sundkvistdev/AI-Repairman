import { AssetLibraryTypes } from "../../ts/assets/AssetLibraryTypes";
import { HouseLoaderTypes } from "../../ts/simulation/HouseLoaderTypes";
import { MissionCatalogTypes } from "../../ts/simulation/MissionCatalogTypes";
import { PartCatalogLoaderTypes } from "../../ts/simulation/PartCatalogLoaderTypes";
import { RoutineSystemTypes } from "../../ts/simulation/RoutineSystemTypes";
import { BaseGameOverridesTypes } from "../../ts/simulation/BaseGameOverridesTypes";
import { UiDefinitionTypes } from "../ui/UiDefinitionTypes";
import { ContentManifestTypes } from "./ContentManifestTypes";

export namespace ContentRuntimeStoreTypes {
	export interface LoadedPartEntry {
		meta: PartCatalogLoaderTypes.PartMetadataFile;
		geometry:
			| PartCatalogLoaderTypes.FixtureGeometryDefinition
			| PartCatalogLoaderTypes.BulbGeometryDefinition
			| null;
		relativePath: string;
		packageId: string;
	}

	export interface ContentRepositorySnapshot {
		hydrated: boolean;
		gameId: string;
		gameName: string;
		packageIds: string[];
		defaultPackageId: string;
		defaultMapId: string;
		defaultMissionId: string;
		activeLocale: string;
		textures: Record<string, AssetLibraryTypes.TextureAssetDef>;
		textureAliases: Record<string, AssetLibraryTypes.TextureAssetDef>;
		materials: Record<string, AssetLibraryTypes.MaterialAssetDef>;
		materialAliases: Record<string, AssetLibraryTypes.MaterialAssetDef>;
		meshes: Record<string, AssetLibraryTypes.MeshAssetDef>;
		meshAliases: Record<string, AssetLibraryTypes.MeshAssetDef>;
		sounds: Record<string, AssetLibraryTypes.SoundAssetDef>;
		soundAliases: Record<string, AssetLibraryTypes.SoundAssetDef>;
		parts: Record<string, LoadedPartEntry>;
		partAliases: Record<string, LoadedPartEntry>;
		partPathsOrder: string[];
		maps: Record<string, HouseLoaderTypes.LoadedHouseBundle>;
		mapAliases: Record<string, HouseLoaderTypes.LoadedHouseBundle>;
		missions: Record<string, MissionCatalogTypes.MissionDefinition>;
		missionAliases: Record<string, MissionCatalogTypes.MissionDefinition>;
		routines: Record<string, RoutineSystemTypes.SubroutineDefinition>;
		routineAliases: Record<string, RoutineSystemTypes.SubroutineDefinition>;
		uis: Record<string, UiDefinitionTypes.UiDefinition>;
		uiAliases: Record<string, UiDefinitionTypes.UiDefinition>;
		languages: Record<string, ContentManifestTypes.LanguageFileJson>;
		languageAliases: Record<string, ContentManifestTypes.LanguageFileJson>;
		baseGameOverrides?: BaseGameOverridesTypes.BaseGameOverrideConfig;
		checksumVerifiedCount: number;
		checksumFailures: string[];
		warnings: string[];
	}
}
