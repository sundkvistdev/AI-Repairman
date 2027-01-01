import { MeshModelerTypes } from "../modeling/MeshModelerTypes";

export namespace AssetLibraryTypes {
	export type AssetWrappingMode = "tile_uniform" | "stretch";

	export type TextureCategory = "terrain" | "surface" | "foliage" | "skybox" | "general";

	export type TextureChannelKind = "albedo" | "normal" | "roughness" | "metalness" | "ao" | "emissive";

	export type ProceduralTexturePreset =
		| "grass"
		| "dirt"
		| "gravel"
		| "stone"
		| "brick"
		| "plaster"
		| "wood_bark"
		| "wood_planks"
		| "foliage_leaf"
		| "foliage_pine"
		| "roof_shingle"
		| "metal_panel"
		| "copper_brushed"
		| "diamond_plate"
		| "concrete_weathered"
		| "circuit_pcb"
		| "checker_uv"
		| "hazard_stripes"
		| "fabric_weave"
		| "cable_sheath"
		| "sky_gradient";

	export interface TextureAssetDef {
		id: string;
		name: string;
		category: TextureCategory;
		channelKind?: TextureChannelKind;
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
		normalTextureId?: string;
		normalScale?: number;
		roughnessTextureId?: string;
		metalnessTextureId?: string;
		aoTextureId?: string;
		aoIntensity?: number;
		emissiveTextureId?: string;
		clearcoat?: number;
		clearcoatRoughness?: number;
		anisotropy?: number;
		wrapMode: AssetWrappingMode;
		tileScale: [number, number];
		uvOffset: [number, number];
		uvRotationDeg: number;
		alphaTest: number;
		transparent: boolean;
		opacity?: number;
		absorption?: number;
		reflectivity?: number;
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
		audioFilePath?: string;
		variationFilePaths?: string[];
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
