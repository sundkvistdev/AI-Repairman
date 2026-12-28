import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { DeveloperContentStore } from "./DeveloperContentStore";
import { HouseLoaderTypes } from "./HouseLoaderTypes";

export const HouseLoader = {
	getDefaultHouseId(): string {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		return snapshot.defaultMapId || "house0";
	},

	listHouseIds(): string[] {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		const ids = new Set<string>(Object.keys(snapshot.maps));
		const custom = DeveloperContentStore.loadBundle();
		for (const id of Object.keys(custom.houses)) {
			ids.add(PackageIdResolver.getLocalId(snapshot.defaultPackageId, id));
		}
		return Array.from(ids);
	},

	loadHouse(houseId?: string): HouseLoaderTypes.LoadedHouseBundle {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		const targetId = houseId ?? HouseLoader.getDefaultHouseId();
		const custom = DeveloperContentStore.loadBundle();
		const customMatch = PackageIdResolver.lookup(custom.houses, targetId, snapshot.defaultPackageId);
		if (customMatch) {
			return structuredClone(customMatch);
		}

		const repoMatch = PackageIdResolver.lookup(
			snapshot.maps,
			targetId,
			snapshot.defaultPackageId,
			snapshot.mapAliases,
		);
		if (repoMatch) {
			return structuredClone(repoMatch);
		}

		throw new Error(`Map/House "${targetId}" not found in loaded content repository or custom maps`);
	},
};
