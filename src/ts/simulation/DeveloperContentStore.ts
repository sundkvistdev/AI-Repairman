import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { DeveloperContentStoreTypes } from "./DeveloperContentStoreTypes";
import { HouseLoaderTypes } from "./HouseLoaderTypes";
import { MissionCatalogTypes } from "./MissionCatalogTypes";
import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";
import { RoutineSystemTypes } from "./RoutineSystemTypes";
import { UiDefinitionTypes } from "../../ghr/ui/UiDefinitionTypes";
import { IndexedDbContentStore } from "../storage/IndexedDbContentStore";

import { BaseGameOverrides } from "./BaseGameOverrides";
import { BaseGameOverridesTypes } from "./BaseGameOverridesTypes";

const CUSTOM_CONTENT_KEY = "samsoft.ghr.custom_content.v2";
const LEGACY_CUSTOM_CONTENT_KEY = "ghr_developer_custom_content_v1";

function createEmptyBundle(): DeveloperContentStoreTypes.StoredCustomBundle {
	return {
		version: 1,
		parts: {},
		houses: {},
		missions: {},
		routines: {},
		uis: {},
		bakedObjs: {},
		assets: AssetLibrary.createEmptyAssetSection(),
		otherFiles: {},
	};
}

function normalizeBundle(
	raw: Partial<DeveloperContentStoreTypes.StoredCustomBundle> | null | undefined,
): DeveloperContentStoreTypes.StoredCustomBundle {
	return {
		version: 1,
		parts: raw?.parts ?? {},
		houses: raw?.houses ?? {},
		missions: raw?.missions ?? {},
		routines: raw?.routines ?? {},
		uis: raw?.uis ?? {},
		bakedObjs: raw?.bakedObjs ?? {},
		assets: AssetLibrary.normalizeAssetSection(raw?.assets),
		otherFiles: raw?.otherFiles ?? {},
		virtualFs: raw?.virtualFs,
		packageMeta: raw?.packageMeta,
		baseGameOverrides: raw?.baseGameOverrides
			? BaseGameOverrides.normalize(raw.baseGameOverrides)
			: undefined,
	};
}

let inMemoryOverride: DeveloperContentStoreTypes.StoredCustomBundle | null = null;

function readLegacyLocalStorage(): DeveloperContentStoreTypes.StoredCustomBundle | null {
	try {
		if (typeof window !== "undefined" && window.localStorage) {
			const raw =
				window.localStorage.getItem(CUSTOM_CONTENT_KEY) ??
				window.localStorage.getItem(LEGACY_CUSTOM_CONTENT_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as Partial<DeveloperContentStoreTypes.StoredCustomBundle>;
				return normalizeBundle(parsed);
			}
		}
	} catch {
		// Fall back safely
	}
	return null;
}

export const DeveloperContentStore = {
	loadBundle(): DeveloperContentStoreTypes.StoredCustomBundle {
		if (inMemoryOverride) {
			return inMemoryOverride;
		}
		const legacy = readLegacyLocalStorage();
		if (legacy) {
			inMemoryOverride = legacy;
			return legacy;
		}
		return createEmptyBundle();
	},

	saveBundle(bundle: DeveloperContentStoreTypes.StoredCustomBundle): void {
		const normalized = normalizeBundle(bundle);
		inMemoryOverride = normalized;
		AssetLibrary.setReplaceBaseAssets(Boolean(normalized.packageMeta?.replaceBaseAssets));
		// Primary persistent backing: IndexedDB (handles large baked OBJs, textures, and sounds without 5MB localStorage caps)
		void IndexedDbContentStore.writeBundle(normalized);
		// Lightweight sync mirror to localStorage when size fits comfortably (< 3.5MB)
		try {
			if (typeof window !== "undefined" && window.localStorage) {
				const serialized = JSON.stringify(normalized);
				if (serialized.length < 3_500_000) {
					window.localStorage.setItem(CUSTOM_CONTENT_KEY, serialized);
				}
			}
		} catch {
			// IndexedDB handles large bundles cleanly
		}
	},

	async hydrateFromIndexedDb(): Promise<{ hydrated: boolean; hasContent: boolean }> {
		const idbBundle = await IndexedDbContentStore.readBundle();
		if (idbBundle) {
			inMemoryOverride = normalizeBundle(idbBundle);
			AssetLibrary.setReplaceBaseAssets(Boolean(inMemoryOverride.packageMeta?.replaceBaseAssets));
			const s = DeveloperContentStore.getSummary();
			const hasContent =
				s.partCount +
					s.houseCount +
					s.missionCount +
					s.routineCount +
					(s.textureAssetCount ?? 0) +
					(s.materialAssetCount ?? 0) +
					(s.meshAssetCount ?? 0) +
					(s.soundAssetCount ?? 0) >
				0;
			return { hydrated: true, hasContent };
		}
		const legacy = readLegacyLocalStorage();
		if (legacy) {
			inMemoryOverride = legacy;
			AssetLibrary.setReplaceBaseAssets(Boolean(inMemoryOverride.packageMeta?.replaceBaseAssets));
			await IndexedDbContentStore.writeBundle(legacy);
			const s = DeveloperContentStore.getSummary();
			const hasContent =
				s.partCount +
					s.houseCount +
					s.missionCount +
					s.routineCount +
					(s.textureAssetCount ?? 0) +
					(s.materialAssetCount ?? 0) +
					(s.meshAssetCount ?? 0) +
					(s.soundAssetCount ?? 0) >
				0;
			return { hydrated: true, hasContent };
		}
		return { hydrated: true, hasContent: false };
	},

	setInMemoryBundle(bundle: DeveloperContentStoreTypes.StoredCustomBundle | null): void {
		inMemoryOverride = bundle ? normalizeBundle(bundle) : null;
		AssetLibrary.setReplaceBaseAssets(Boolean(inMemoryOverride?.packageMeta?.replaceBaseAssets));
	},

	getEffectiveBaseGameOverrides(): BaseGameOverridesTypes.BaseGameOverrideConfig {
		const b = DeveloperContentStore.loadBundle();
		return b.baseGameOverrides ? BaseGameOverrides.normalize(b.baseGameOverrides) : BaseGameOverrides.load();
	},

	saveBaseGameOverrides(cfg: BaseGameOverridesTypes.BaseGameOverrideConfig): void {
		const normalized = BaseGameOverrides.normalize(cfg);
		BaseGameOverrides.save(normalized);
		const bundle = DeveloperContentStore.loadBundle();
		bundle.baseGameOverrides = normalized;
		DeveloperContentStore.saveBundle(bundle);
	},

	saveCustomPart(
		meta: PartCatalogLoaderTypes.PartMetadataFile,
		geometry:
			| PartCatalogLoaderTypes.FixtureGeometryDefinition
			| PartCatalogLoaderTypes.BulbGeometryDefinition,
	): void {
		const bundle = DeveloperContentStore.loadBundle();
		bundle.parts[meta.id] = {
			meta: { ...meta, isCustom: true },
			geometry: structuredClone(geometry),
		};
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomPart(partId: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		delete bundle.parts[partId];
		DeveloperContentStore.saveBundle(bundle);
	},

	saveCustomHouse(houseBundle: HouseLoaderTypes.LoadedHouseBundle): void {
		const bundle = DeveloperContentStore.loadBundle();
		bundle.houses[houseBundle.meta.id] = {
			meta: structuredClone({ ...houseBundle.meta, isCustom: true }),
			geometry: structuredClone(houseBundle.geometry),
		};
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomHouse(houseId: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		delete bundle.houses[houseId];
		DeveloperContentStore.saveBundle(bundle);
	},

	saveCustomMission(mission: MissionCatalogTypes.MissionDefinition): void {
		const bundle = DeveloperContentStore.loadBundle();
		bundle.missions[mission.missionId] = structuredClone({ ...mission, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomMission(missionId: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		delete bundle.missions[missionId];
		DeveloperContentStore.saveBundle(bundle);
	},

	saveCustomRoutine(routine: RoutineSystemTypes.SubroutineDefinition): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.routines) {
			bundle.routines = {};
		}
		bundle.routines[routine.id] = structuredClone({ ...routine, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomRoutine(routineId: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.routines) {
			delete bundle.routines[routineId];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveCustomUi(uiDef: UiDefinitionTypes.UiDefinition): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.uis) {
			bundle.uis = {};
		}
		bundle.uis[uiDef.id] = structuredClone({ ...uiDef, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomUi(uiId: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.uis?.[uiId]) {
			delete bundle.uis[uiId];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveBakedObj(key: string, objData: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.bakedObjs) {
			bundle.bakedObjs = {};
		}
		bundle.bakedObjs[key] = objData;
		DeveloperContentStore.saveBundle(bundle);
	},

	getAssets(): AssetLibraryTypes.AssetBundleSection {
		return AssetLibrary.normalizeAssetSection(DeveloperContentStore.loadBundle().assets);
	},

	saveCustomTexture(tex: AssetLibraryTypes.TextureAssetDef): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.assets) bundle.assets = AssetLibrary.createEmptyAssetSection();
		bundle.assets.textures[tex.id] = structuredClone({ ...tex, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomTexture(id: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.assets?.textures[id]) {
			delete bundle.assets.textures[id];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveCustomMaterial(mat: AssetLibraryTypes.MaterialAssetDef): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.assets) bundle.assets = AssetLibrary.createEmptyAssetSection();
		bundle.assets.materials[mat.id] = structuredClone({ ...mat, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomMaterial(id: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.assets?.materials[id]) {
			delete bundle.assets.materials[id];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveCustomMeshAsset(meshAsset: AssetLibraryTypes.MeshAssetDef): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.assets) bundle.assets = AssetLibrary.createEmptyAssetSection();
		bundle.assets.meshes[meshAsset.id] = structuredClone({ ...meshAsset, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomMeshAsset(id: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.assets?.meshes[id]) {
			delete bundle.assets.meshes[id];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveCustomSound(sound: AssetLibraryTypes.SoundAssetDef): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.assets) bundle.assets = AssetLibrary.createEmptyAssetSection();
		bundle.assets.sounds[sound.id] = structuredClone({ ...sound, isCustom: true });
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteCustomSound(id: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.assets?.sounds[id]) {
			delete bundle.assets.sounds[id];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	saveOtherFile(file: {
		path: string;
		name: string;
		mimeType: string;
		dataB64: string;
		sizeBytes: number;
	}): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (!bundle.otherFiles) bundle.otherFiles = {};
		const cleanPath = file.path.startsWith("Other/") ? file.path : `Other/${file.path.replace(/^\/+/, "")}`;
		bundle.otherFiles[cleanPath] = { ...file, path: cleanPath };
		DeveloperContentStore.saveBundle(bundle);
	},

	deleteOtherFile(path: string): void {
		const bundle = DeveloperContentStore.loadBundle();
		if (bundle.otherFiles?.[path]) {
			delete bundle.otherFiles[path];
			DeveloperContentStore.saveBundle(bundle);
		}
	},

	getSummary(): DeveloperContentStoreTypes.ExportSummary {
		const b = DeveloperContentStore.loadBundle();
		const assets = b.assets ?? AssetLibrary.createEmptyAssetSection();
		return {
			partCount: Object.keys(b.parts).length,
			houseCount: Object.keys(b.houses).length,
			missionCount: Object.keys(b.missions).length,
			routineCount: Object.keys(b.routines ?? {}).length,
			uiCount: Object.keys(b.uis ?? {}).length,
			bakedObjCount: Object.keys(b.bakedObjs ?? {}).length,
			textureAssetCount: Object.keys(assets.textures ?? {}).length,
			materialAssetCount: Object.keys(assets.materials ?? {}).length,
			meshAssetCount: Object.keys(assets.meshes ?? {}).length,
			soundAssetCount: Object.keys(assets.sounds ?? {}).length,
			otherFileCount: Object.keys(b.otherFiles ?? {}).length,
		};
	},

	clearAllCustomContent(): void {
		inMemoryOverride = createEmptyBundle();
		void IndexedDbContentStore.clearBundle();
		try {
			if (typeof window !== "undefined" && window.localStorage) {
				window.localStorage.removeItem(CUSTOM_CONTENT_KEY);
			}
		} catch {
			// Ignore
		}
	},
};
