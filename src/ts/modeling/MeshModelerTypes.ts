export namespace MeshModelerTypes {
	export type MeshEditSelectionMode = "object" | "vertex" | "edge" | "face";

	export type PrimitivePresetKind =
		| "box"
		| "cylinder"
		| "cone"
		| "sphere"
		| "wedge"
		| "triangle"
		| "plane"
		| "crossed_planes";

	export type MeshBuildingClass = "standard" | "exterior" | "interior" | "combined";

	export type UvProjectionKind = "box" | "planar_xy" | "planar_xz" | "planar_yz" | "spherical";

	export type CsgBooleanOp = "union" | "subtract" | "intersect" | "xor";

	export type Vec3Tuple = [number, number, number];
	export type Vec2Tuple = [number, number];

	export interface MeshFace {
		/** Ordered vertex indices (>= 3 vertices, convex fan triangulable) */
		indices: number[];
		materialIndex?: number;
		groupName?: string;
		/** Optional explicit UV per corner matching indices length */
		uvs?: Vec2Tuple[];
	}

	export interface EditableMeshData {
		name: string;
		meshClass?: MeshBuildingClass;
		materialSlots?: string[];
		vertices: Vec3Tuple[];
		uvs?: Vec2Tuple[];
		faces: MeshFace[];
	}

	export interface PrimitiveBuildParams {
		kind: PrimitivePresetKind;
		pos?: Vec3Tuple;
		rotDeg?: Vec3Tuple;
		scale?: Vec3Tuple;
		size?: Vec3Tuple;
		radiusTop?: number;
		radiusBottom?: number;
		height?: number;
		segments?: number;
		/** Optional explicit 3 points when kind === "triangle" */
		triPoints?: [Vec3Tuple, Vec3Tuple, Vec3Tuple];
	}

	export interface CsgRecipeStep {
		op: CsgBooleanOp;
		/** Either another element id/index or inline primitive definition */
		operand: PrimitiveBuildParams | { objData: string; pos?: Vec3Tuple; rotDeg?: Vec3Tuple; scale?: Vec3Tuple };
	}

	export interface MeshBakeStats {
		partId: string;
		elementCount: number;
		bakedElementCount: number;
		triangleCount: number;
		vertexCount: number;
	}

	export interface ObjImportOptions {
		/** Source OBJ up-axis converted into engine Y-up ("y" = native, "z" = Blender/CAD +Z up, "-z" = -Z up) */
		upAxis?: "y" | "z" | "-z";
		/** Uniform scale multiplier (e.g. 0.01 for cm->m, 1 for native meters) */
		scale?: number;
		/** Reverse face winding order */
		flipWinding?: boolean;
		/** Recenter mesh bounding box origin at [0, 0, 0] */
		centerOrigin?: boolean;
	}
}

