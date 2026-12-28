import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { DeveloperContentStore } from "./DeveloperContentStore";
import { MissionCatalogTypes } from "./MissionCatalogTypes";

export const MissionCatalog = {
	getAll(): MissionCatalogTypes.MissionDefinition[] {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		const map: Record<string, MissionCatalogTypes.MissionDefinition> = {};
		for (const [id, m] of Object.entries(snapshot.missions)) {
			map[id] = structuredClone(m);
		}
		const custom = DeveloperContentStore.loadBundle();
		for (const [id, m] of Object.entries(custom.missions)) {
			const localId = PackageIdResolver.getLocalId(snapshot.defaultPackageId, id);
			map[localId] = structuredClone(m);
		}
		return Object.values(map);
	},

	getById(id: MissionCatalogTypes.MissionId | string): MissionCatalogTypes.MissionDefinition {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		const all = MissionCatalog.getAll();
		const localTarget = PackageIdResolver.getLocalId(snapshot.defaultPackageId, id);
		const match = all.find((m) => m.missionId === id || m.missionId === localTarget);
		if (match) {
			return match;
		}
		return all[0];
	},
};
