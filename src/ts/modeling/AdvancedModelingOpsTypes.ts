import { MeshModelerTypes } from "./MeshModelerTypes";

export namespace AdvancedModelingOpsTypes {
	export type SymmetryAxis = "x" | "y" | "z";
	export type BisectClearSide = "none" | "positive" | "negative";

	export interface BevelResult {
		mesh: MeshModelerTypes.EditableMeshData;
		bevelFaceIndices: number[];
	}

	export interface BisectResult {
		mesh: MeshModelerTypes.EditableMeshData;
		cutVertexIndices: number[];
		capFaceIndex: number | null;
	}
}
