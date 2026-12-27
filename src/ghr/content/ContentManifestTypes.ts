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
		| "Other";

	export interface GameConfigurationJson {
		type: "ghr.GameConfiguration";
		gameDirectory: string;
		gameManifest: string;
	}

	export interface GameManifestJson {
		type: "samsoft.ghr.Game" | "ghr.Game";
		id: string;
		name: string;
		description: string;
		author: string;
		contentDirectory: string;
		contentManifest: string;
	}

	export interface GameContentManifestJson {
		type: "ghr.GameContent";
		contentDirectories: string[];
		contentDirectoryVersionedContentFile: string;
	}

	export interface VersionedContentManifestJson {
		type: "samsoft.ghr.VersionedContent" | "ghr.VersionedContent";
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
		contentFiles: string[];
		textureList?: string;
		materialList?: string;
		meshList?: string;
		audioList?: string;
		partList?: string;
		missionList?: string;
		mapList?: string;
		routineList?: string;
		baseGameOverrides?: string;
	}

	export interface ChecksumCollectionJson {
		type: "samsoft.ghr.ChecksumCollection";
		checksums: Record<string, string>;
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
