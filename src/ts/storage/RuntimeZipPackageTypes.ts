export namespace RuntimeZipPackageTypes {
	export type ModPackageType = "addon" | "replace";

	export interface ModManifestJson {
		id: string;
		type: ModPackageType;
		name?: string;
		version?: string;
		author?: string;
		description?: string;
		textureList?: string;
		materialList?: string;
		meshList?: string;
		audioList?: string;
		soundList?: string;
		partList?: string;
		missionList?: string;
		mapList?: string;
		houseList?: string;
		routineList?: string;
		subroutineList?: string;
		uiList?: string;
		baseGameOverrides?: string;
		checksums?: string;
	}

	export interface ModPackageMetadata {
		id: string;
		type: ModPackageType;
		name?: string;
		replaceBaseAssets: boolean;
		checksumMismatches: number;
		warnings: string[];
	}
}
