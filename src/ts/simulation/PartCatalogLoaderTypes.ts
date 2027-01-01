import { ElectricalCatalogTypes } from "./ElectricalCatalogTypes";
import { EditorCoreTypes } from "../editor/EditorCoreTypes";
import { MeshModelerTypes } from "../modeling/MeshModelerTypes";

export namespace PartCatalogLoaderTypes {
	export type GeometryElementRole =
		| "base"
		| "cover"
		| "internal"
		| "screw"
		| "leftRocker"
		| "rightRocker"
		| "heatIndicator";

	export type ScrewHeadType = "phillips" | "slotted" | "hex";

	export interface PartScrewDef {
		id: string;
		label?: string;
		pos: [number, number, number];
		headType?: ScrewHeadType;
		turnsRequired?: number;
	}

	export type GeometryShapeKind =
		| "box"
		| "cylinder"
		| "cone"
		| "wedge"
		| "lathe"
		| "torus"
		| "dome"
		| "helix"
		| "chain"
		| "baked_obj";

	export type SubpartTemplateKind =
		| "empty"
		| "rocker_switch"
		| "indicator_bulb"
		| "light_source"
		| "housing_panel"
		| "mesh"
		| "terminal_block"
		| "collider"
		| "interactable";

	export type LightEmitterKind = "point" | "spot" | "directional";

	export interface PartInteractableConfig {
		enabled: boolean;
		label?: string;
		outlineColor?: string;
		routineId?: string;
	}

	export interface PartColliderComponentDef {
		id?: string;
		label?: string;
		enabled?: boolean;
		pos?: [number, number, number];
		size: [number, number, number];
		rotDeg?: [number, number, number];
	}

	export interface SubpartTemplateArgs {
		// Common visual & sizing args
		color?: string;
		bezelColor?: string;
		bezelMaterial?: string;
		bezelMaterialId?: string;
		paddleColor?: string;
		paddleMaterial?: string;
		paddleMaterialId?: string;
		material?: string;
		materialId?: string;
		textureId?: string;
		meshAssetId?: string;
		editableMesh?: MeshModelerTypes.EditableMeshData;
		uvScale?: [number, number];
		uvOffset?: [number, number];
		shape?: "box" | "cylinder" | "dome" | "sphere" | "cone" | "wedge" | "plane" | "crossed_planes";
		size?: [number, number, number];
		radius?: number;
		height?: number;
		segments?: number;
		roughness?: number;
		metalness?: number;
		// rocker_switch args
		rockerIndex?: 0 | 1;
		flipAxis?: "x" | "y" | "z";
		maxAngleRad?: number;
		// indicator_bulb args
		offColor?: string;
		onColor?: string;
		domeColor?: string;
		domeOpacity?: number;
		emissiveIntensity?: number;
		thresholdV?: number;
		// light_source args
		lightType?: LightEmitterKind;
		watts?: number;
		useInstalledBulb?: boolean;
		ratedVoltage?: number;
		dimThresholdV?: number;
		intensity?: number;
		distance?: number;
		decay?: number;
		angle?: number;
		penumbra?: number;
		targetOffset?: [number, number, number];
		castShadow?: boolean;
		flareEnabled?: boolean;
		flareSize?: number;
		flareColor?: string;
		// interactable / collider args
		interactLabel?: string;
		outlineColor?: string;
		routineId?: string;
		colliderEnabled?: boolean;
		[key: string]: unknown;
	}

	export interface PartSubpartNode {
		id?: string;
		label?: string;
		layerId?: string;
		type: "subpart";
		template: SubpartTemplateKind;
		role?: GeometryElementRole;
		pos?: [number, number, number];
		rot?: [number, number, number];
		rotDeg?: [number, number, number];
		scale?: [number, number, number];
		signalBindingOut?: string;
		signalBindingIn?: string;
		interactable?: PartInteractableConfig;
		editableMesh?: MeshModelerTypes.EditableMeshData;
		meshAssetId?: string;
		materialId?: string;
		templateArgs?: SubpartTemplateArgs;
		children?: PartSubpartNode[];
	}

	export interface PartGeometryElement {
		id?: string;
		label?: string;
		layerId?: string;
		role: GeometryElementRole;
		shape: GeometryShapeKind;
		material: string;
		materialId?: string;
		textureId?: string;
		meshAssetId?: string;
		editableMesh?: MeshModelerTypes.EditableMeshData;
		roughness?: number;
		metalness?: number;
		pos?: [number, number, number];
		rot?: [number, number, number];
		rotDeg?: [number, number, number];
		scale?: [number, number, number];
		size?: [number, number, number];
		radiusTop?: number;
		radiusBottom?: number;
		height?: number;
		segments?: number;
		points?: Array<[number, number]>;
		radius?: number;
		tube?: number;
		radialSegments?: number;
		tubularSegments?: number;
		widthSegments?: number;
		heightSegments?: number;
		thetaLength?: number;
		tubeRadius?: number;
		turns?: number;
		startZ?: number;
		lengthZ?: number;
		links?: number;
		stepZ?: number;
		renderOrder?: number;
		castShadow?: boolean;
		receiveShadow?: boolean;
		headType?: ScrewHeadType;
		turnsRequired?: number;
		onPosOffset?: [number, number, number];
		offPosOffset?: [number, number, number];
		onRotDegOffset?: [number, number, number];
		offRotDegOffset?: [number, number, number];
		/** Optional Wavefront OBJ text baked from mesh modeler / CSG */
		objData?: string;
		/** Optional procedural CSG boolean steps baked at startup */
		csgRecipe?: MeshModelerTypes.CsgRecipeStep[];
	}

	export interface FixtureGeometryDefinition {
		layers?: EditorCoreTypes.EditorLayerDef[];
		hitboxSize: [number, number, number];
		/** @deprecated Legacy field; internal terminals must be authored on the internal layer */
		terminalPostMode?: "busbar" | "ring" | "linear" | "none";
		socketZ?: number;
		bulbOffsetZ?: number;
		lightOffsetZ?: number;
		mount?: boolean;
		screws?: PartScrewDef[];
		colliders?: PartColliderComponentDef[];
		elements: PartGeometryElement[];
		subparts?: PartSubpartNode[];
	}

	export interface BulbGeometryDefinition {
		bulbShape: "globe" | "led_dome" | "spiral";
		collarRadius: number;
		globeRadius: number;
		globeOffsetZ: number;
	}

	export interface PropCatalogItem {
		id: string;
		name: string;
		codeName?: string;
		description: string;
		price: number;
		category?: "exterior" | "interior" | "utility" | "foliage";
		interactable?: PartInteractableConfig;
	}

	export interface PartMetadataFile {
		id: string;
		kind: "breaker" | "switch" | "lamp_base" | "bulb" | "outlet" | "appliance" | "prop";
		name: string;
		codeName?: string;
		description: string;
		price: number;
		lidName?: string;
		hasRightRocker?: boolean;
		hasRockerSwitch?: boolean;
		isConductiveChassis?: boolean;
		mountSurface?: "ceiling" | "wall_or_ceiling";
		terminals?: ElectricalCatalogTypes.TerminalDef[];
		category?: "fragile" | "durable" | "hazardous" | "exterior" | "interior" | "utility" | "foliage";
		watts?: number;
		ratedAmps?: number;
		colorHex?: string;
		warmupSeconds?: number;
		maxOvervoltageRatio?: number;
		interactable?: PartInteractableConfig;
		geometryFilePath?: string;
		/** @deprecated Use geometryFilePath */
		geometryFile?: string;
		isCustom?: boolean;
	}

	export interface LoadedPartRegistry {
		partPathsScanned: string[];
		partMetas?: Record<string, PartMetadataFile>;
		breakerMeta: PartMetadataFile | null;
		breakerGeometry: FixtureGeometryDefinition | null;
		switches: Record<string, ElectricalCatalogTypes.SwitchCatalogItem>;
		switchGeometries: Record<string, FixtureGeometryDefinition>;
		lampBases: Record<string, ElectricalCatalogTypes.LampBaseCatalogItem>;
		lampBaseGeometries: Record<string, FixtureGeometryDefinition>;
		outlets: Record<string, ElectricalCatalogTypes.OutletCatalogItem>;
		outletGeometries: Record<string, FixtureGeometryDefinition>;
		appliances: Record<string, ElectricalCatalogTypes.ApplianceCatalogItem>;
		applianceGeometries: Record<string, FixtureGeometryDefinition>;
		bulbs: Record<string, ElectricalCatalogTypes.BulbCatalogItem>;
		bulbGeometries: Record<string, BulbGeometryDefinition>;
		props: Record<string, PropCatalogItem>;
		propGeometries: Record<string, FixtureGeometryDefinition>;
	}
}
