export namespace UvUnwrapperTypes {
	export type UvEditSelectionMode = "vertex" | "edge" | "face" | "island";
	export type UvAlignEdge = "left" | "right" | "top" | "bottom" | "center_u" | "center_v";
	export type UvCylinderAxis = "x" | "y" | "z";

	export interface UvIslandInfo {
		id: number;
		faceIndices: number[];
		minU: number;
		maxU: number;
		minV: number;
		maxV: number;
		areaUv: number;
		area3d: number;
	}

	export interface UvCornerRef {
		faceIndex: number;
		cornerIndex: number;
	}

	export interface UvFaceDistortion {
		faceIndex: number;
		area3d: number;
		areaUv: number;
		/** Normalized 0 = ideal proportional scale, 1 = extreme stretch/squash */
		distortionScore: number;
	}
}
