import { AssetLibraryTypes } from "./AssetLibraryTypes";

export namespace ProceduralPbrGeneratorTypes {
	export interface GeneratedPbrTextureSet {
		width: number;
		height: number;
		albedoRgba: Uint8ClampedArray;
		normalRgba: Uint8ClampedArray;
		roughnessRgba: Uint8ClampedArray;
		aoRgba: Uint8ClampedArray;
		metalnessRgba: Uint8ClampedArray;
	}

	export interface BakedDerivedMaps {
		width: number;
		height: number;
		normalRgba: Uint8ClampedArray;
		roughnessRgba: Uint8ClampedArray;
		aoRgba: Uint8ClampedArray;
	}

	export type ExtendedPbrPreset = AssetLibraryTypes.ProceduralTexturePreset;
}
