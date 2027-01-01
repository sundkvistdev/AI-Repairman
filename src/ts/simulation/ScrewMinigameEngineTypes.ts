import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";

export namespace ScrewMinigameEngineTypes {
	export type ScrewOperationMode = "loosen" | "tighten";

	export interface ScrewRuntimeItem {
		id: string;
		label: string;
		pos: [number, number, number];
		normX: number;
		normY: number;
		headType: PartCatalogLoaderTypes.ScrewHeadType;
		turnsRequired: number;
		turnsDone: number;
		rotationDeg: number;
		completed: boolean;
	}

	export interface ScrewMinigameState {
		fixtureId: string;
		fixtureLabel: string;
		lidLabel: string;
		mode: ScrewOperationMode;
		screws: ScrewRuntimeItem[];
		activeScrewId: string;
		totalTurnsDone: number;
		totalTurnsRequired: number;
		completed: boolean;
	}

	export interface ScrewTurnStepResult {
		nextState: ScrewMinigameState;
		turned: boolean;
		screwJustFinished: boolean;
		allCompleted: boolean;
		isFinalSound: boolean;
	}
}
