import * as THREE from "three";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { DisposableResource } from "./ThreeResourceDisposer";

export namespace PartSubpartEngineTypes {
	export interface FixtureSignalBus {
		voltage: number;
		normalizedVoltage: number;
		current: number;
		isEnergized: boolean;
		heatingActive: boolean;
		leftRocker: boolean;
		rightRocker: boolean;
		isOn: boolean;
		coverClosed: boolean;
		bulbBrightness: number;
		bulbColor: string;
		bulbWatts: number;
		[key: string]: number | boolean | string;
	}

	export interface RockerSubpartHandle extends DisposableResource {
		kind: "rocker_switch";
		rootGroup?: THREE.Object3D;
		pivot: THREE.Object3D;
		rockerIndex: 0 | 1;
		flipAxis: "x" | "y" | "z";
		maxAngleRad: number;
		signalBindingOut: string;
		subpartIdPath?: string;
	}

	export interface IndicatorSubpartHandle extends DisposableResource {
		kind: "indicator_bulb";
		rootGroup?: THREE.Object3D;
		lensMat: THREE.MeshStandardMaterial;
		offColor: THREE.Color;
		onColor: THREE.Color;
		domeOpacity: number;
		emissiveIntensity: number;
		thresholdV: number;
		signalBindingIn: string;
		subpartIdPath?: string;
		microPointLight?: THREE.PointLight | null;
	}

	export interface LightSourceSubpartHandle extends DisposableResource {
		kind: "light_source";
		rootGroup?: THREE.Object3D;
		lightType: PartCatalogLoaderTypes.LightEmitterKind;
		light: THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight;
		flareSprite: THREE.Sprite | null;
		baseColor: THREE.Color;
		useInstalledBulb: boolean;
		ratedVoltage: number;
		dimThresholdV: number;
		baseIntensity: number;
		watts: number;
		castShadowRequested: boolean;
		flareEnabledRequested: boolean;
		flareSize: number;
		signalBindingIn: string;
		subpartIdPath?: string;
		worldPosition: THREE.Vector3;
	}

	export type SubpartRuntimeHandle =
		| RockerSubpartHandle
		| IndicatorSubpartHandle
		| LightSourceSubpartHandle;
}
