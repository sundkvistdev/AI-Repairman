import { BaseGameOverridesTypes } from "./BaseGameOverridesTypes";

const STORAGE_KEY = "ghr_base_game_overrides_v1";

export const BaseGameOverrides = {
	getDefaults(): BaseGameOverridesTypes.BaseGameOverrideConfig {
		return {
			startingCash: 420,
			mainsVoltageV: 230,
			streetLightOnByDefault: true,
			defaultSkyboxDayTop: "#1f4e8c",
			defaultSkyboxDayHorizon: "#9fc5e8",
			defaultSkyboxNightTop: "#040712",
			defaultSkyboxNightHorizon: "#101b33",
			defaultLampMaterialId: "goldExquisite",
			defaultWallMaterialKey: "wallpaperWarm",
			defaultFloorMaterialKey: "woodFloor",
			defaultBasementFloorKey: "concreteBasement",
			defaultGlassMaterialKey: "windowGlass",
			defaultSwitchClickSoundId: "switch_on",
			defaultBreakerTripSoundId: "breaker_pop",
			defaultDoorOpenSoundId: "door_open",
			defaultAmbientHumVolume: 0.45,
			customNotes: "",
		};
	},

	normalize(
		raw: Partial<BaseGameOverridesTypes.BaseGameOverrideConfig> | null | undefined,
	): BaseGameOverridesTypes.BaseGameOverrideConfig {
		const d = BaseGameOverrides.getDefaults();
		if (!raw) return d;
		return {
			startingCash: typeof raw.startingCash === "number" ? raw.startingCash : d.startingCash,
			mainsVoltageV: typeof raw.mainsVoltageV === "number" ? raw.mainsVoltageV : d.mainsVoltageV,
			streetLightOnByDefault:
				typeof raw.streetLightOnByDefault === "boolean" ? raw.streetLightOnByDefault : d.streetLightOnByDefault,
			defaultSkyboxDayTop: raw.defaultSkyboxDayTop || d.defaultSkyboxDayTop,
			defaultSkyboxDayHorizon: raw.defaultSkyboxDayHorizon || d.defaultSkyboxDayHorizon,
			defaultSkyboxNightTop: raw.defaultSkyboxNightTop || d.defaultSkyboxNightTop,
			defaultSkyboxNightHorizon: raw.defaultSkyboxNightHorizon || d.defaultSkyboxNightHorizon,
			defaultLampMaterialId: raw.defaultLampMaterialId || d.defaultLampMaterialId,
			defaultWallMaterialKey: raw.defaultWallMaterialKey || d.defaultWallMaterialKey,
			defaultFloorMaterialKey: raw.defaultFloorMaterialKey || d.defaultFloorMaterialKey,
			defaultBasementFloorKey: raw.defaultBasementFloorKey || d.defaultBasementFloorKey,
			defaultGlassMaterialKey: raw.defaultGlassMaterialKey || d.defaultGlassMaterialKey,
			defaultSwitchClickSoundId: raw.defaultSwitchClickSoundId || d.defaultSwitchClickSoundId,
			defaultBreakerTripSoundId: raw.defaultBreakerTripSoundId || d.defaultBreakerTripSoundId,
			defaultDoorOpenSoundId: raw.defaultDoorOpenSoundId || d.defaultDoorOpenSoundId,
			defaultAmbientHumVolume:
				typeof raw.defaultAmbientHumVolume === "number"
					? Math.max(0, Math.min(1, raw.defaultAmbientHumVolume))
					: d.defaultAmbientHumVolume,
			customNotes: typeof raw.customNotes === "string" ? raw.customNotes : d.customNotes,
		};
	},

	load(): BaseGameOverridesTypes.BaseGameOverrideConfig {
		try {
			if (typeof window !== "undefined" && window.localStorage) {
				const raw = window.localStorage.getItem(STORAGE_KEY);
				if (raw) {
					return BaseGameOverrides.normalize(JSON.parse(raw));
				}
			}
		} catch {
			// Fallback to defaults
		}
		return BaseGameOverrides.getDefaults();
	},

	save(cfg: BaseGameOverridesTypes.BaseGameOverrideConfig): void {
		try {
			if (typeof window !== "undefined" && window.localStorage) {
				window.localStorage.setItem(STORAGE_KEY, JSON.stringify(BaseGameOverrides.normalize(cfg)));
			}
		} catch {
			// Ignore quota errors
		}
	},

	reset(): BaseGameOverridesTypes.BaseGameOverrideConfig {
		const defaults = BaseGameOverrides.getDefaults();
		try {
			if (typeof window !== "undefined" && window.localStorage) {
				window.localStorage.removeItem(STORAGE_KEY);
			}
		} catch {
			// Ignore
		}
		return defaults;
	},
};
