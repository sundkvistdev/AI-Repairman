export namespace BaseGameOverridesTypes {
	export interface BaseGameOverrideConfig {
		startingCash: number;
		mainsVoltageV: number;
		streetLightOnByDefault: boolean;
		defaultSkyboxDayTop: string;
		defaultSkyboxDayHorizon: string;
		defaultSkyboxNightTop: string;
		defaultSkyboxNightHorizon: string;
		defaultLampMaterialId: string;
		defaultWallMaterialKey: string;
		defaultFloorMaterialKey: string;
		defaultBasementFloorKey: string;
		defaultGlassMaterialKey: string;
		defaultSwitchClickSoundId: string;
		defaultBreakerTripSoundId: string;
		defaultDoorOpenSoundId: string;
		defaultAmbientHumVolume: number;
		customNotes?: string;
	}
}
