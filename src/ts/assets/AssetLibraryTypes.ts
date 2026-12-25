import { MeshModelerTypes } from "../modeling/MeshModelerTypes";

export namespace AssetLibraryTypes {
	export type AssetWrappingMode = "tile_uniform" | "stretch";

	export type TextureCategory = "terrain" | "surface" | "foliage" | "skybox" | "general";

	export type ProceduralTexturePreset =
		| "grass"
		| "dirt"
		| "gravel"
		| "stone"
		| "brick"
		| "plaster"
		| "wood_bark"
		| "foliage_leaf"
		| "foliage_pine"
		| "roof_shingle"
		| "metal_panel"
		| "sky_gradient";

	export interface TextureAssetDef {
		id: string;
		name: string;
		category: TextureCategory;
		dataUrl?: string;
		proceduralPreset?: ProceduralTexturePreset;
		mimeType: string;
		width?: number;
		height?: number;
		wrapMode: AssetWrappingMode;
		repeat: [number, number];
		isCustom?: boolean;
	}

	export interface MaterialAssetDef {
		id: string;
		name: string;
		color: string;
		roughness: number;
		metalness: number;
		albedoTextureId?: string;
		wrapMode: AssetWrappingMode;
		tileScale: [number, number];
		uvOffset: [number, number];
		uvRotationDeg: number;
		alphaTest: number;
		transparent: boolean;
		doubleSided: boolean;
		emissiveColor?: string;
		emissiveIntensity?: number;
		isCustom?: boolean;
	}

	export type MeshAssetClass =
		| "prop"
		| "exterior"
		| "interior"
		| "combined"
		| "tree"
		| "subpart"
		| "general";

	export interface MeshAssetDef {
		id: string;
		name: string;
		meshClass: MeshAssetClass;
		editableMesh?: MeshModelerTypes.EditableMeshData;
		objText?: string;
		defaultMaterialId?: string;
		gapPadding?: number;
		isCustom?: boolean;
	}

	export interface SoundAssetDef {
		id: string;
		name: string;
		source: "builtin" | "uploaded";
		category: string;
		mimeType: string;
		dataUrl?: string;
		durationSec?: number;
		isCustom?: boolean;
	}

	export interface AssetBundleSection {
		textures: Record<string, TextureAssetDef>;
		materials: Record<string, MaterialAssetDef>;
		meshes: Record<string, MeshAssetDef>;
		sounds: Record<string, SoundAssetDef>;
	}
}
