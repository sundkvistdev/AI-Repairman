import * as THREE from "three";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { DisposableResource } from "./ThreeResourceDisposer";

export namespace PartSubpartEngineTypes {
	export interface FixtureSignalBus {
		voltage: number;
		normalized_voltage: number;
		current: number;
		is_energized: boolean;
		heating_active: boolean;
		left_rocker: boolean;
		right_rocker: boolean;
		is_on: boolean;
		cover_closed: boolean;
		bulb_brightness: number;
		bulb_color: string;
		bulb_watts: number;
		[key: string]: number | boolean | string;
	}

	export interface RockerSubpartHandle extends DisposableResource {
		kind: "rocker_switch";
		pivot: THREE.Object3D;
		rockerIndex: 0 | 1;
		flipAxis: "x" | "y" | "z";
		maxAngleRad: number;
		signalBindingOut: string;
		subpartIdPath?: string;
	}

	export interface IndicatorSubpartHandle extends DisposableResource {
		kind: "indicator_bulb";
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
