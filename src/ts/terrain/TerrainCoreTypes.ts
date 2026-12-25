import { MeshModelerTypes } from "../modeling/MeshModelerTypes";

export namespace TerrainCoreTypes {
	export type TerrainWrapMode = "tile_uniform" | "stretch";

	export type TerrainBrushTool = "raise" | "lower" | "smooth" | "flatten" | "set_node";

	export interface TerrainDef {
		id: string;
		label?: string;
		layerId?: string;
		pos: [number, number, number];
		width: number;
		depth: number;
		resolutionX: number;
		resolutionZ: number;
		heights: number[];
		paintResX: number;
		paintResZ: number;
		paintBaseTextureId: string;
		wrapMode: TerrainWrapMode;
		uvScale: [number, number];
		paintCanvasDataUrl?: string;
		colliderEnabled?: boolean;
		mount?: boolean;
	}

	export type VegetationMode = "billboard" | "crossed_planes";

	export interface VegetationDef {
		id: string;
		label?: string;
		layerId?: string;
		mode: VegetationMode;
		textureId: string;
		pos: [number, number, number];
		areaSize: [number, number];
		count: number;
		minHeight: number;
		maxHeight: number;
		colorTint: string;
		alphaTest: number;
		seed: number;
	}

	export type TreeMode = "distant_crossed" | "local_mesh";

	export interface TreeDef {
		id: string;
		label?: string;
		layerId?: string;
		mode: TreeMode;
		pos: [number, number, number];
		rotDeg?: [number, number, number];
		scale?: [number, number, number];
		trunkHeight: number;
		trunkRadius: number;
		canopyRadius: number;
		canopyColor: string;
		trunkMaterialId: string;
		foliageTextureId: string;
		meshAssetId?: string;
		colliderEnabled?: boolean;
	}

	export interface BuildingMeshDef {
		id: string;
		label?: string;
		layerId?: string;
		meshClass: "exterior" | "interior" | "combined";
		meshAssetId?: string;
		editableMesh?: MeshModelerTypes.EditableMeshData;
		materialId?: string;
		pos: [number, number, number];
		rotDeg?: [number, number, number];
		scale?: [number, number, number];
		gapPadding?: number;
		colliderEnabled?: boolean;
		mount?: boolean;
	}

	export interface SkyboxDef {
		enabled: boolean;
		size: [number, number, number];
		pos?: [number, number, number];
		textureId?: string;
		dayTopColor: string;
		dayHorizonColor: string;
		nightTopColor: string;
		nightHorizonColor: string;
	}

	export interface VegetationScatterSample {
		x: number;
		y: number;
		z: number;
		height: number;
		width: number;
		yawRad: number;
	}
}
