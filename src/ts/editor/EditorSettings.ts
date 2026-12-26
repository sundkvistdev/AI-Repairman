import { EditorSettingsTypes } from "./EditorSettingsTypes";

const STORAGE_KEY = "ghr_editor_settings_v1";

const DEFAULT_SETTINGS: EditorSettingsTypes.EditorSettingsData = {
	showDropdownPreviews: false,
	defaultSnapEnabled: true,
	defaultSnapStep: 0.05,
	defaultRotSnapDeg: 15,
	gridVisible: true,
	preferredObjUpAxis: "y",
	preferredObjScale: 1,
	autoBakeOnSave: true,
};

let cachedSettings: EditorSettingsTypes.EditorSettingsData | null = null;
const listeners = new Set<() => void>();

function loadFromStorage(): EditorSettingsTypes.EditorSettingsData {
	if (typeof localStorage === "undefined") {
		return { ...DEFAULT_SETTINGS };
	}
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { ...DEFAULT_SETTINGS };
		const parsed = JSON.parse(raw) as Partial<EditorSettingsTypes.EditorSettingsData>;
		return {
			...DEFAULT_SETTINGS,
			...parsed,
			defaultSnapStep: Math.max(0.001, Number(parsed.defaultSnapStep ?? DEFAULT_SETTINGS.defaultSnapStep) || 0.05),
			defaultRotSnapDeg: Math.max(1, Number(parsed.defaultRotSnapDeg ?? DEFAULT_SETTINGS.defaultRotSnapDeg) || 15),
			preferredObjScale: Math.max(0.001, Number(parsed.preferredObjScale ?? DEFAULT_SETTINGS.preferredObjScale) || 1),
		};
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

function saveToStorage(settings: EditorSettingsTypes.EditorSettingsData): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
	} catch {
		// Ignore quota errors
	}
}

export const EditorSettings = {
	get(): EditorSettingsTypes.EditorSettingsData {
		if (!cachedSettings) {
			cachedSettings = loadFromStorage();
		}
		return cachedSettings;
	},

	update(patch: Partial<EditorSettingsTypes.EditorSettingsData>): EditorSettingsTypes.EditorSettingsData {
		const cur = EditorSettings.get();
		const next: EditorSettingsTypes.EditorSettingsData = {
			...cur,
			...patch,
		};
		cachedSettings = next;
		saveToStorage(next);
		for (const fn of listeners) {
			fn();
		}
		return next;
	},

	reset(): EditorSettingsTypes.EditorSettingsData {
		cachedSettings = { ...DEFAULT_SETTINGS };
		saveToStorage(cachedSettings);
		for (const fn of listeners) {
			fn();
		}
		return cachedSettings;
	},

	subscribe(fn: () => void): () => void {
		listeners.add(fn);
		return () => {
			listeners.delete(fn);
		};
	},
};
