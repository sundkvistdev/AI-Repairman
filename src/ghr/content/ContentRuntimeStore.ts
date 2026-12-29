import { ContentRuntimeStoreTypes } from "./ContentRuntimeStoreTypes";

function createEmptySnapshot(): ContentRuntimeStoreTypes.ContentRepositorySnapshot {
	return {
		hydrated: false,
		gameId: "samsoft.ghr.game",
		gameName: "Repairman",
		packageIds: [],
		defaultPackageId: "samsoft.ghr.content",
		defaultMapId: "house0",
		defaultMissionId: "mission0",
		textures: {},
		textureAliases: {},
		materials: {},
		materialAliases: {},
		meshes: {},
		meshAliases: {},
		sounds: {},
		soundAliases: {},
		parts: {},
		partAliases: {},
		partPathsOrder: [],
		maps: {},
		mapAliases: {},
		missions: {},
		missionAliases: {},
		routines: {},
		routineAliases: {},
		uis: {},
		uiAliases: {},
		checksumVerifiedCount: 0,
		checksumFailures: [],
		warnings: [],
	};
}

let currentSnapshot: ContentRuntimeStoreTypes.ContentRepositorySnapshot = createEmptySnapshot();

export const ContentRuntimeStore = {
	createEmptySnapshot,

	isHydrated(): boolean {
		return currentSnapshot.hydrated;
	},

	getSnapshot(): ContentRuntimeStoreTypes.ContentRepositorySnapshot {
		return currentSnapshot;
	},

	setSnapshot(snapshot: ContentRuntimeStoreTypes.ContentRepositorySnapshot): void {
		currentSnapshot = snapshot;
	},

	reset(): void {
		currentSnapshot = createEmptySnapshot();
	},
};
