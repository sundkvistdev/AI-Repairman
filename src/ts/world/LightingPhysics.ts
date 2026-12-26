import { LightingPhysicsTypes } from "./LightingPhysicsTypes";

function clamp01(v: number): number {
	if (!Number.isFinite(v)) return 0;
	return Math.max(0, Math.min(1, v));
}

function parseHexRgb(hex: string | undefined): [number, number, number] {
	if (!hex || typeof hex !== "string") return [255, 255, 255];
	const clean = hex.trim().replace(/^#/, "");
	if (clean.length === 3) {
		return [
			parseInt(clean[0] + clean[0], 16) || 0,
			parseInt(clean[1] + clean[1], 16) || 0,
			parseInt(clean[2] + clean[2], 16) || 0,
		];
	}
	if (clean.length >= 6) {
		return [
			parseInt(clean.slice(0, 2), 16) || 0,
			parseInt(clean.slice(2, 4), 16) || 0,
			parseInt(clean.slice(4, 6), 16) || 0,
		];
	}
	return [255, 255, 255];
}

function toHex(r: number, g: number, b: number): string {
	const cr = Math.max(0, Math.min(255, Math.round(r)));
	const cg = Math.max(0, Math.min(255, Math.round(g)));
	const cb = Math.max(0, Math.min(255, Math.round(b)));
	return `#${cr.toString(16).padStart(2, "0")}${cg.toString(16).padStart(2, "0")}${cb.toString(16).padStart(2, "0")}`;
}

function multiplyTintHex(baseHex: string, filterHex: string, strength: number): string {
	const [br, bg, bb] = parseHexRgb(baseHex);
	const [fr, fg, fb] = parseHexRgb(filterHex);
	const k = clamp01(strength);
	const r = br * (1 - k + k * (fr / 255));
	const g = bg * (1 - k + k * (fg / 255));
	const b = bb * (1 - k + k * (fb / 255));
	return toHex(r, g, b);
}

export const LightingPhysics = {
	pointInsideBounds(
		point: [number, number, number],
		bounds: LightingPhysicsTypes.Bounds3,
		margin = 0.02,
	): boolean {
		return (
			point[0] >= bounds.min[0] - margin &&
			point[0] <= bounds.max[0] + margin &&
			point[1] >= bounds.min[1] - margin &&
			point[1] <= bounds.max[1] + margin &&
			point[2] >= bounds.min[2] - margin &&
			point[2] <= bounds.max[2] + margin
		);
	},

	computeOpacityShadowFactor(opacity: number, transparent: boolean): number {
		const op = clamp01(opacity);
		if (!transparent && op >= 0.98) {
			return 1;
		}
		if (op <= 0.02) {
			return 0;
		}
		return Math.pow(op, 0.85);
	},

	evaluateTransparentLightTransport(params: {
		lightWorldPos: [number, number, number];
		lightColorHex: string;
		enclosures: LightingPhysicsTypes.TransparentEnclosure[];
		margin?: number;
	}): LightingPhysicsTypes.LightTransportResult {
		const margin = params.margin ?? 0.03;
		let transmittedScale = 1;
		let exitingColorHex = params.lightColorHex;
		let innerReflectionAccum = 0;
		let outerSpecularMax = 0;
		let shadowIntensityScale = 1;
		let enclosureCountInside = 0;

		for (const enc of params.enclosures) {
			const op = enc.optical.transparent ? clamp01(enc.optical.opacity) : 1;
			const abs = clamp01(enc.optical.absorption);
			const refl = clamp01(enc.optical.reflectivity);
			const isInside = LightingPhysics.pointInsideBounds(params.lightWorldPos, enc.bounds, margin);

			if (isInside) {
				enclosureCountInside++;
				// Light trapped inside shell: partial reflection back inward + Beer-like absorption + opacity scatter
				const exitTransmit = (1 - op * (0.3 + abs * 0.65)) * (1 - refl * 0.35);
				transmittedScale *= Math.max(0.05, Math.min(1, exitTransmit));
				if (enc.optical.tintHex) {
					exitingColorHex = multiplyTintHex(exitingColorHex, enc.optical.tintHex, op * (0.35 + abs * 0.5));
				}
				// Internal bounce illuminates translucent dome material strongly
				const innerBoost = (0.35 + refl * 0.75) * (0.35 + op * 0.65) * (1 - abs * 0.45);
				innerReflectionAccum = Math.min(1.6, innerReflectionAccum + innerBoost);
				shadowIntensityScale = Math.min(
					shadowIntensityScale,
					LightingPhysics.computeOpacityShadowFactor(op, enc.optical.transparent),
				);
			} else {
				// Light hitting outside surface of transparent object reflects off Fresnel outer layer and casts reduced shadow
				const outerSpec = refl * (0.45 + 0.55 * op);
				outerSpecularMax = Math.max(outerSpecularMax, clamp01(outerSpec));
				shadowIntensityScale = Math.min(
					shadowIntensityScale,
					LightingPhysics.computeOpacityShadowFactor(op, enc.optical.transparent),
				);
			}
		}

		return {
			lightIsInside: enclosureCountInside > 0,
			enclosureCountInside,
			transmittedIntensityScale: Math.max(0.04, Math.min(1, transmittedScale)),
			exitingColorHex,
			innerShellReflectionBoost: innerReflectionAccum,
			outerSurfaceSpecularBoost: outerSpecularMax,
			shadowIntensityScale,
		};
	},

	computeIndirectLightingRig(params: {
		mode: LightingPhysicsTypes.IndirectLightingMode;
		timeOfDay: "day" | "night";
		activeLights: LightingPhysicsTypes.ActiveLightSample[];
		playerPos: [number, number, number];
		playerRoom?: string;
	}): LightingPhysicsTypes.IndirectLightingRig {
		const isDay = params.timeOfDay === "day";
		const isBasement = params.playerRoom === "basement" || params.playerPos[1] < -0.5;

		// Sum weighted light energy in the current room / proximity without bleeding outdoor daylight into dark basement
		let weightedIndoorLight = 0;
		for (const l of params.activeLights) {
			const dx = l.pos[0] - params.playerPos[0];
			const dy = l.pos[1] - params.playerPos[1];
			const dz = l.pos[2] - params.playerPos[2];
			const dist = Math.hypot(dx, dy, dz);
			const atten = 1 / (1 + dist * dist * 0.16);
			weightedIndoorLight += Math.max(0, l.intensity) * atten * 0.08;
		}
		const localBounceEnergy = Math.min(1.3, weightedIndoorLight);

		if (params.mode === "off") {
			return {
				mode: "off",
				hemisphereIntensity: isDay ? (isBasement ? 0.025 : 0.07) : 0.028,
				skyColorHex: isDay ? "#8fa8c7" : "#1c2842",
				groundColorHex: isDay ? "#1f1b16" : "#090807",
				environmentIntensity: isDay ? (isBasement ? 0.015 : 0.05) : 0.02,
				bounceNodes: [],
			};
		}

		if (params.mode === "simple") {
			const baseHemi = isDay ? (isBasement ? 0.035 : 0.15) : isBasement ? 0.02 : 0.055;
			return {
				mode: "simple",
				hemisphereIntensity: baseHemi + localBounceEnergy * 0.14,
				skyColorHex: isDay ? "#bfd2e8" : "#2e4670",
				groundColorHex: isDay ? "#3a2f24" : "#1b1510",
				environmentIntensity: (isDay ? (isBasement ? 0.025 : 0.1) : 0.04) + localBounceEnergy * 0.11,
				bounceNodes: [],
			};
		}

		// "complex": simple hemisphere floor + synthesized virtual wall/floor bounce nodes from top nearby powered lights
		const sorted = [...params.activeLights]
			.filter((l) => l.intensity > 0.25)
			.sort((a, b) => b.intensity - a.intensity)
			.slice(0, 4);

		const bounceNodes: LightingPhysicsTypes.IndirectBounceNode[] = sorted.map((l, idx) => {
			// Shift bounce fill slightly toward center of room / floor height to approximate diffuse wall scatter
			const bounceY = l.pos[1] < -0.4 ? -1.45 : Math.max(0.45, l.pos[1] - 0.95);
			return {
				id: `indirect_bounce_${idx}_${l.id}`,
				pos: [l.pos[0] * 0.72, bounceY, l.pos[2] * 0.72],
				colorHex: multiplyTintHex(l.colorHex, "#ffe3be", 0.35),
				intensity: Math.min(3.2, l.intensity * 0.18),
				distance: 9.5,
			};
		});

		const complexBaseHemi = isDay ? (isBasement ? 0.04 : 0.19) : isBasement ? 0.022 : 0.068;
		return {
			mode: "complex",
			hemisphereIntensity: complexBaseHemi + localBounceEnergy * 0.18,
			skyColorHex: isDay ? "#cbe0f5" : "#385485",
			groundColorHex: isDay ? "#45372a" : "#231b14",
			environmentIntensity: (isDay ? (isBasement ? 0.03 : 0.12) : 0.05) + localBounceEnergy * 0.15,
			bounceNodes,
		};
	},

	computeIndicatorGlowLevel(params: {
		activeRatio: number;
		ambientLightLevel: number;
		indirectMode: LightingPhysicsTypes.IndirectLightingMode;
	}): { emissiveIntensity: number; microPointIntensity: number } {
		if (params.activeRatio <= 0.02) {
			return { emissiveIntensity: 0, microPointIntensity: 0 };
		}
		// In darker spaces (low ambientLightLevel), indicators stand out more visibly and cast subtle faint light
		const darknessBoost = 1 + (1 - clamp01(params.ambientLightLevel)) * 0.85;
		const modeFactor = params.indirectMode === "complex" ? 1.2 : params.indirectMode === "simple" ? 1.0 : 0.75;
		return {
			emissiveIntensity: params.activeRatio * 1.9 * darknessBoost,
			microPointIntensity: Math.min(0.65, params.activeRatio * 0.24 * darknessBoost * modeFactor),
		};
	},
};
