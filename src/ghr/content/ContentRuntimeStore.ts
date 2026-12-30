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
		activeLocale: "en_us",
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
		languages: {},
		languageAliases: {},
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

	setActiveLocale(locale: string): void {
		if (!locale.trim()) return;
		currentSnapshot.activeLocale = locale.trim().toLowerCase();
	},

	resolveLanguageTemplate(raw: string, localeOverride?: string): string {
		if (typeof raw !== "string" || !raw.startsWith("$lang:")) {
			return raw;
		}
		const key = raw.slice("$lang:".length).trim();
		if (!key) return "";
		const targetLocale = (localeOverride ?? currentSnapshot.activeLocale ?? "en_us").toLowerCase();

		const findInLocale = (loc: string): string | undefined => {
			for (const lang of Object.values(currentSnapshot.languages)) {
				if ((lang.locale || "").toLowerCase() === loc && lang.entries && key in lang.entries) {
					return lang.entries[key];
				}
			}
			return undefined;
		};

		const exact = findInLocale(targetLocale);
		if (exact !== undefined) return exact;
		if (targetLocale !== "en_us") {
			const fallback = findInLocale("en_us");
			if (fallback !== undefined) return fallback;
		}
		for (const lang of Object.values(currentSnapshot.languages)) {
			if (lang.entries && key in lang.entries) {
				return lang.entries[key];
			}
		}
		return key;
	},

	reset(): void {
		currentSnapshot = createEmptySnapshot();
	},
};
