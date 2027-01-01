import { PartCatalogLoaderTypes } from "../../simulation/PartCatalogLoaderTypes";
import { ScrewMinigameEngineTypes } from "../../simulation/ScrewMinigameEngineTypes";

export namespace ScrewMinigamePanelTypes {
	export interface ScrewMinigamePanelOptions {
		fixtureId: string;
		fixtureLabel: string;
		lidLabel: string;
		mode: ScrewMinigameEngineTypes.ScrewOperationMode;
		geoDef: PartCatalogLoaderTypes.FixtureGeometryDefinition | null | undefined;
		onRatchetTurn: (mode: ScrewMinigameEngineTypes.ScrewOperationMode, isFinalSound: boolean) => void;
		onComplete: (mode: ScrewMinigameEngineTypes.ScrewOperationMode) => void;
		onClose: () => void;
	}
}
