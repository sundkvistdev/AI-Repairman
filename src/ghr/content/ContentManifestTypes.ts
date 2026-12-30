export namespace ContentManifestTypes {
	export type PackageKind = "addon" | "replace";

	export type SemverChangeKind = "patch" | "minor" | "major";

	export type PackageCategory =
		| "Maps"
		| "Parts"
		| "Meshes"
		| "Textures"
		| "Materials"
		| "Audio"
		| "Missions"
		| "Routines"
		| "UIs"
		| "Lang"
		| "Other";

	export type BuiltinSchemaType =
		| "samsoft.ghr.GameConfiguration"
		| "samsoft.ghr.Game"
		| "samsoft.ghr.GameContent"
		| "samsoft.ghr.VersionedContent"
		| "samsoft.ghr.Content"
		| "samsoft.ghr.ChecksumCollection"
		| "samsoft.ghr.Texture"
		| "samsoft.ghr.TextureCollection"
		| "samsoft.ghr.Material"
		| "samsoft.ghr.MaterialCollection"
		| "samsoft.ghr.Mesh"
		| "samsoft.ghr.MeshCollection"
		| "samsoft.ghr.Sound"
		| "samsoft.ghr.AudioCollection"
		| "samsoft.ghr.Part"
		| "samsoft.ghr.PartGeometry"
		| "samsoft.ghr.PartCollection"
		| "samsoft.ghr.Map"
		| "samsoft.ghr.MapGeometry"
		| "samsoft.ghr.MapCollection"
		| "samsoft.ghr.Mission"
		| "samsoft.ghr.MissionCollection"
		| "samsoft.ghr.Routine"
		| "samsoft.ghr.RoutineCollection"
		| "samsoft.ghr.UI"
		| "samsoft.ghr.UICollection"
		| "samsoft.ghr.Language"
		| "samsoft.ghr.LanguageCollection";

	export interface GameConfigurationJson {
		type: "samsoft.ghr.GameConfiguration" | "ghr.GameConfiguration";
		gameDirectoryPath: string;
		gameManifestFilePath: string;
		gameDirectory?: string;
		gameManifest?: string;
	}

	export interface GameManifestJson {
		type: "samsoft.ghr.Game" | "ghr.Game";
		id: string;
		name: string;
		description: string;
		author: string;
		contentDirectoryPath: string;
		contentManifestFilePath: string;
		contentDirectory?: string;
		contentManifest?: string;
	}

	export interface GameContentManifestJson {
		type: "samsoft.ghr.GameContent" | "ghr.GameContent";
		contentDirectoryPaths: string[];
		versionedContentFilePath: string;
		contentDirectories?: string[];
		contentDirectoryVersionedContentFile?: string;
	}

	export interface VersionedContentManifestJson {
		type: "samsoft.ghr.VersionedContent" | "ghr.VersionedContent";
		contentVersionDirectoryPaths: string[];
		contentManifestFilePath: string;
		contentVersionDirectories?: string[];
		contentDirectories?: string[];
		contentDirectoryManifest?: string;
	}

	export interface ContentPackageManifestJson {
		type: "samsoft.ghr.Content" | "ghr.Content";
		id: string;
		name: string;
		description?: string;
		author?: string;
		version: string;
		kind?: PackageKind;
		checksumsFilePath?: string;
		textureCollectionFilePaths?: string[];
		materialCollectionFilePaths?: string[];
		meshCollectionFilePaths?: string[];
		audioCollectionFilePaths?: string[];
		partCollectionFilePaths?: string[];
		mapCollectionFilePaths?: string[];
		missionCollectionFilePaths?: string[];
		routineCollectionFilePaths?: string[];
		uiCollectionFilePaths?: string[];
		languageCollectionFilePaths?: string[];
		baseGameOverridesFilePath?: string;
		contentFilePaths?: string[];
		// Legacy alias support for backward-compatible community mod loading
		contentFiles?: string[];
		textureList?: string;
		materialList?: string;
		meshList?: string;
		audioList?: string;
		partList?: string;
		missionList?: string;
		mapList?: string;
		routineList?: string;
		uiList?: string;
		languageList?: string;
		baseGameOverrides?: string;
	}

	export interface ChecksumCollectionJson {
		type: "samsoft.ghr.ChecksumCollection";
		checksums: Record<string, string>;
	}

	export interface BaseCollectionJson {
		type: BuiltinSchemaType;
		id: string;
	}

	export interface TextureCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.TextureCollection";
		textureFilePaths: string[];
	}

	export interface MaterialCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.MaterialCollection";
		materialFilePaths: string[];
	}

	export interface MeshCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.MeshCollection";
		meshFilePaths: string[];
	}

	export interface AudioCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.AudioCollection";
		soundFilePaths: string[];
	}

	export interface PartCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.PartCollection";
		partFilePaths: string[];
	}

	export interface MapCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.MapCollection";
		defaultMapId?: string;
		mapFilePaths: string[];
	}

	export interface MissionCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.MissionCollection";
		defaultMissionId?: string;
		missionFilePaths: string[];
	}

	export interface RoutineCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.RoutineCollection";
		sourceFilePaths?: string[];
		compiledFilePaths?: string[];
	}

	export interface UiCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.UICollection";
		uiFilePaths: string[];
	}

	export interface LanguageCollectionJson extends BaseCollectionJson {
		type: "samsoft.ghr.LanguageCollection";
		defaultLocale?: string;
		languageFilePaths: string[];
	}

	export interface LanguageFileJson {
		type: "samsoft.ghr.Language";
		id: string;
		locale: string;
		name?: string;
		entries: Record<string, string>;
	}

	export interface ParsedSemver {
		major: number;
		minor: number;
		patch: number;
		raw: string;
	}

	export interface OtherImportedFile {
		path: string;
		name: string;
		mimeType: string;
		dataB64: string;
		sizeBytes: number;
	}

	export interface PackageEntryRecord {
		id: string;
		version: string;
		kind: PackageKind;
		items: Record<string, unknown>;
	}

	export interface ResolvedPackageView {
		items: Record<string, unknown>;
		shadowedIds: string[];
		replacedByPackageId: string | null;
	}

	export interface ManifestValidationResult<T> {
		ok: boolean;
		data?: T;
		errors: string[];
		warnings: string[];
	}
}
