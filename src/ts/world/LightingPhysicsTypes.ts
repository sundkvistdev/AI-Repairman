export namespace LightingPhysicsTypes {
	export type IndirectLightingMode = "off" | "simple" | "complex";

	export interface OpticalMaterialProps {
		transparent: boolean;
		opacity: number;
		absorption: number;
		reflectivity: number;
		tintHex?: string;
	}

	export interface Bounds3 {
		min: [number, number, number];
		max: [number, number, number];
	}

	export interface TransparentEnclosure {
		id: string;
		bounds: Bounds3;
		optical: OpticalMaterialProps;
	}

	export interface LightTransportResult {
		lightIsInside: boolean;
		enclosureCountInside: number;
		transmittedIntensityScale: number;
		exitingColorHex: string;
		innerShellReflectionBoost: number;
		outerSurfaceSpecularBoost: number;
		shadowIntensityScale: number;
	}

	export interface ActiveLightSample {
		id: string;
		pos: [number, number, number];
		colorHex: string;
		intensity: number;
		room?: string;
	}

	export interface IndirectBounceNode {
		id: string;
		pos: [number, number, number];
		colorHex: string;
		intensity: number;
		distance: number;
	}

	export interface IndirectLightingRig {
		mode: IndirectLightingMode;
		hemisphereIntensity: number;
		skyColorHex: string;
		groundColorHex: string;
		environmentIntensity: number;
		bounceNodes: IndirectBounceNode[];
	}
}
