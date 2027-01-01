import { EditorLayerUtils } from "../editor/EditorLayerUtils";
import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";
import { ScrewMinigameEngineTypes } from "./ScrewMinigameEngineTypes";

const DEFAULT_TURNS_REQUIRED = 3;

function normalizeScrewCoordinates(
	rawScrews: PartCatalogLoaderTypes.PartScrewDef[],
	geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition | null | undefined,
): Array<{ def: PartCatalogLoaderTypes.PartScrewDef; normX: number; normY: number }> {
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;

	const coverElements = (geoDef?.elements ?? []).filter(
		(el) => EditorLayerUtils.isCoverLayerId(el.layerId) || el.role === "cover" || el.role === "screw",
	);
	for (const el of coverElements) {
		const px = el.pos?.[0] ?? 0;
		const py = el.pos?.[1] ?? 0;
		const hx = (el.size?.[0] ?? (el.radius ?? el.radiusTop ?? 0.05) * 2) * 0.5;
		const hy = (el.size?.[1] ?? (el.radius ?? el.radiusTop ?? 0.05) * 2) * 0.5;
		minX = Math.min(minX, px - hx);
		maxX = Math.max(maxX, px + hx);
		minY = Math.min(minY, py - hy);
		maxY = Math.max(maxY, py + hy);
	}
	for (const sc of rawScrews) {
		minX = Math.min(minX, sc.pos[0] - 0.02);
		maxX = Math.max(maxX, sc.pos[0] + 0.02);
		minY = Math.min(minY, sc.pos[1] - 0.02);
		maxY = Math.max(maxY, sc.pos[1] + 0.02);
	}

	if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX - minX < 0.04) {
		minX = -0.09;
		maxX = 0.09;
	}
	if (!Number.isFinite(minY) || !Number.isFinite(maxY) || maxY - minY < 0.04) {
		minY = -0.09;
		maxY = 0.09;
	}

	const span = Math.max(maxX - minX, maxY - minY, 0.08);
	const midX = (minX + maxX) * 0.5;
	const midY = (minY + maxY) * 0.5;

	return rawScrews.map((def) => {
		const nx = 0.5 + ((def.pos[0] - midX) / span) * 0.72;
		const ny = 0.5 - ((def.pos[1] - midY) / span) * 0.72;
		return {
			def,
			normX: Math.max(0.14, Math.min(0.86, Number(nx.toFixed(3)))),
			normY: Math.max(0.14, Math.min(0.86, Number(ny.toFixed(3)))),
		};
	});
}

export const ScrewMinigameEngine = {
	hasRemovableCover(geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition | null | undefined): boolean {
		if (!geoDef) return false;
		if (geoDef.screws && geoDef.screws.length > 0) return true;
		for (const el of geoDef.elements ?? []) {
			if (EditorLayerUtils.isCoverLayerId(el.layerId) || el.role === "cover" || el.role === "screw") {
				return true;
			}
		}
		for (const sub of geoDef.subparts ?? []) {
			if (EditorLayerUtils.isCoverLayerId(sub.layerId) || sub.role === "cover" || sub.role === "screw") {
				return true;
			}
		}
		return false;
	},

	resolveScrewsForPart(
		geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition | null | undefined,
	): PartCatalogLoaderTypes.PartScrewDef[] {
		if (!geoDef) {
			return [
				{ id: "screw_l", label: "Left Screw", pos: [-0.045, 0, 0.048], headType: "phillips", turnsRequired: DEFAULT_TURNS_REQUIRED },
				{ id: "screw_r", label: "Right Screw", pos: [0.045, 0, 0.048], headType: "phillips", turnsRequired: DEFAULT_TURNS_REQUIRED },
			];
		}

		if (geoDef.screws && geoDef.screws.length > 0) {
			return geoDef.screws.map((s, idx) => ({
				id: s.id || `screw_${idx + 1}`,
				label: s.label ?? `Screw ${idx + 1}`,
				pos: [s.pos[0], s.pos[1], s.pos[2]],
				headType: s.headType ?? "phillips",
				turnsRequired: Math.max(1, Math.round(s.turnsRequired ?? DEFAULT_TURNS_REQUIRED)),
			}));
		}

		const fromElements: PartCatalogLoaderTypes.PartScrewDef[] = [];
		for (const el of geoDef.elements ?? []) {
			const isScrew = el.role === "screw" || (el.id ?? "").toLowerCase().includes("screw");
			if (!isScrew) continue;
			fromElements.push({
				id: el.id ?? `screw_${fromElements.length + 1}`,
				label: el.label ?? `Screw ${fromElements.length + 1}`,
				pos: [el.pos?.[0] ?? 0, el.pos?.[1] ?? 0, el.pos?.[2] ?? 0.05],
				headType: el.headType ?? "phillips",
				turnsRequired: Math.max(1, Math.round(el.turnsRequired ?? DEFAULT_TURNS_REQUIRED)),
			});
		}
		if (fromElements.length > 0) {
			return fromElements;
		}

		return [
			{ id: "screw_left", label: "Left Mounting Screw", pos: [-0.042, 0, 0.048], headType: "phillips", turnsRequired: DEFAULT_TURNS_REQUIRED },
			{ id: "screw_right", label: "Right Mounting Screw", pos: [0.042, 0, 0.048], headType: "phillips", turnsRequired: DEFAULT_TURNS_REQUIRED },
		];
	},

	createSession(params: {
		fixtureId: string;
		fixtureLabel: string;
		lidLabel: string;
		mode: ScrewMinigameEngineTypes.ScrewOperationMode;
		geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition | null | undefined;
	}): ScrewMinigameEngineTypes.ScrewMinigameState {
		const rawScrews = ScrewMinigameEngine.resolveScrewsForPart(params.geoDef);
		const normalized = normalizeScrewCoordinates(rawScrews, params.geoDef);
		const screws: ScrewMinigameEngineTypes.ScrewRuntimeItem[] = normalized.map(({ def, normX, normY }) => {
			const turnsReq = Math.max(1, Math.round(def.turnsRequired ?? DEFAULT_TURNS_REQUIRED));
			return {
				id: def.id,
				label: def.label ?? def.id,
				pos: def.pos,
				normX,
				normY,
				headType: def.headType ?? "phillips",
				turnsRequired: turnsReq,
				turnsDone: 0,
				rotationDeg: params.mode === "loosen" ? 0 : -turnsReq * 110,
				completed: false,
			};
		});
		const totalTurnsRequired = screws.reduce((sum, s) => sum + s.turnsRequired, 0);
		return {
			fixtureId: params.fixtureId,
			fixtureLabel: params.fixtureLabel,
			lidLabel: params.lidLabel,
			mode: params.mode,
			screws,
			activeScrewId: screws[0]?.id ?? "",
			totalTurnsDone: 0,
			totalTurnsRequired,
			completed: screws.length === 0,
		};
	},

	selectScrew(
		state: ScrewMinigameEngineTypes.ScrewMinigameState,
		screwId: string,
	): ScrewMinigameEngineTypes.ScrewMinigameState {
		if (!state.screws.some((s) => s.id === screwId)) return state;
		return {
			...state,
			activeScrewId: screwId,
		};
	},

	applyScrewTurn(
		state: ScrewMinigameEngineTypes.ScrewMinigameState,
		screwId?: string,
		stepCount = 1,
	): ScrewMinigameEngineTypes.ScrewTurnStepResult {
		const targetId = screwId ?? state.activeScrewId;
		const target = state.screws.find((s) => s.id === targetId);
		if (!target || target.completed || state.completed) {
			return {
				nextState: state,
				turned: false,
				screwJustFinished: false,
				allCompleted: state.completed,
				isFinalSound: false,
			};
		}

		const steps = Math.max(1, Math.round(stepCount));
		const nextTurns = Math.min(target.turnsRequired, target.turnsDone + steps);
		const delta = nextTurns - target.turnsDone;
		if (delta <= 0) {
			return {
				nextState: state,
				turned: false,
				screwJustFinished: false,
				allCompleted: state.completed,
				isFinalSound: false,
			};
		}

		const screwJustFinished = nextTurns >= target.turnsRequired;
		const dirSign = state.mode === "loosen" ? -1 : 1;
		const nextScrews = state.screws.map((s) => {
			if (s.id !== targetId) return s;
			return {
				...s,
				turnsDone: nextTurns,
				rotationDeg: s.rotationDeg + dirSign * delta * 110,
				completed: screwJustFinished,
			};
		});

		const totalTurnsDone = nextScrews.reduce((sum, s) => sum + s.turnsDone, 0);
		const allCompleted = nextScrews.every((s) => s.completed);
		const nextUnfinished = nextScrews.find((s) => !s.completed);

		const nextState: ScrewMinigameEngineTypes.ScrewMinigameState = {
			...state,
			screws: nextScrews,
			activeScrewId: screwJustFinished && nextUnfinished ? nextUnfinished.id : targetId,
			totalTurnsDone,
			completed: allCompleted,
		};

		return {
			nextState,
			turned: true,
			screwJustFinished,
			allCompleted,
			isFinalSound: screwJustFinished,
		};
	},
};
