import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { EditorGridHelper, PART_GRID_PRESETS } from "../../editor/EditorGridHelper";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { EditorSettings } from "../../editor/EditorSettings";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { UnifiedSceneModel } from "../../editor/UnifiedSceneModel";
import { UnifiedSceneModelTypes } from "../../editor/UnifiedSceneModelTypes";
import { KeybindManager } from "../../input/KeybindManager";
import { CsgBooleanEngine } from "../../modeling/CsgBooleanEngine";
import { MeshBakeCache } from "../../modeling/MeshBakeCache";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { GraphicsSettings } from "../../simulation/GraphicsSettings";
import { PartCatalogLoaderTypes } from "../../simulation/PartCatalogLoaderTypes";
import { PartSubpartUtils } from "../../simulation/PartSubpartUtils";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { FixtureMeshes, FixtureVisualHandle } from "../../world/FixtureMeshes";
import { HouseMaterials, HouseMaterialPalette } from "../../world/HouseMaterials";
import { PartSubpartEngine } from "../../world/PartSubpartEngine";
import { ThreeResourceDisposer } from "../../world/ThreeResourceDisposer";
import { AquaDialog } from "../core/AquaDialog";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { ComponentInspectorView } from "./ComponentInspectorView";
import { EditorGridCameraBarView } from "./EditorGridCameraBarView";
import { EditorHierarchyTreeView } from "./EditorHierarchyTreeView";
import { EditorLayerPanelView } from "./EditorLayerPanelView";
import { PartModelerView } from "./PartModelerView";
import { StudioUiTypes } from "./StudioUiTypes";
import { UvEditorView } from "./UvEditorView";

export interface PartAssetWorkspaceOptions {
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onPartSaved: (partId: string) => void;
}

interface PartEntryChoice {
	id: string;
	kind: "switch" | "lamp_base" | "outlet" | "appliance" | "prop";
	label: string;
}

const PART_MATERIALS = [
	"plasticCheap",
	"brassPolished",
	"goldExquisite",
	"ironRustic",
	"steelBrushed",
	"copperTerminal",
	"frostedDome",
	"trimWood",
	"exteriorSiding",
	"concreteWall",
	"concreteBasement",
	"nightLawn",
];

function listEditableParts(): PartEntryChoice[] {
	const out: PartEntryChoice[] = [];
	Object.values(ElectricalCatalog.SWITCHES).forEach((s) =>
		out.push({ id: s.id, kind: "switch", label: `[Switch] ${s.name}` }),
	);
	Object.values(ElectricalCatalog.LAMP_BASES).forEach((l) =>
		out.push({ id: l.id, kind: "lamp_base", label: `[Lamp] ${l.name}` }),
	);
	Object.values(ElectricalCatalog.OUTLETS).forEach((o) =>
		out.push({ id: o.id, kind: "outlet", label: `[Outlet] ${o.name}` }),
	);
	Object.values(ElectricalCatalog.APPLIANCES).forEach((a) =>
		out.push({ id: a.id, kind: "appliance", label: `[Appliance] ${a.name}` }),
	);
	Object.values(ElectricalCatalog.PROPS).forEach((p) =>
		out.push({ id: p.id, kind: "prop", label: `[Prop] ${p.name}` }),
	);
	return out;
}

function loadPartPair(
	kind: PartEntryChoice["kind"],
	id: string,
): {
	meta: PartCatalogLoaderTypes.PartMetadataFile;
	geo: PartCatalogLoaderTypes.FixtureGeometryDefinition;
} {
	const reg = ElectricalCatalog.PART_REGISTRY;
	const normalizeGeo = (g: PartCatalogLoaderTypes.FixtureGeometryDefinition) => ({
		...structuredClone(g),
		layers: EditorLayerUtils.ensurePartLayers(g.layers),
	});

	if (kind === "switch" && reg.switches[id]) {
		const s = reg.switches[id];
		return {
			meta: {
				id: s.id,
				kind: "switch",
				name: s.name,
				codeName: s.codeName,
				description: s.description,
				price: s.price,
				lidName: s.lidName,
				hasRightRocker: s.hasRightRocker,
				terminals: structuredClone(s.terminals),
				geometryFilePath: `${s.id}_geometry.json`,
			},
			geo: normalizeGeo(
				reg.switchGeometries[id] ?? {
					hitboxSize: [0.22, 0.22, 0.14],
					terminalPostMode: "none",
					elements: [],
					subparts: [],
				},
			),
		};
	}
	if (kind === "outlet" && reg.outlets[id]) {
		const o = reg.outlets[id];
		return {
			meta: {
				id: o.id,
				kind: "outlet",
				name: o.name,
				codeName: o.codeName,
				description: o.description,
				price: o.price,
				lidName: o.lidName,
				ratedAmps: o.ratedAmps,
				isConductiveChassis: o.isConductiveChassis,
				terminals: structuredClone(o.terminals),
				geometryFilePath: `${o.id}_geometry.json`,
			},
			geo: normalizeGeo(
				reg.outletGeometries[id] ?? {
					hitboxSize: [0.22, 0.22, 0.14],
					terminalPostMode: "none",
					elements: [],
					subparts: [],
				},
			),
		};
	}
	if (kind === "appliance" && reg.appliances[id]) {
		const a = reg.appliances[id];
		return {
			meta: {
				id: a.id,
				kind: "appliance",
				name: a.name,
				codeName: a.codeName,
				description: a.description,
				price: a.price,
				lidName: a.lidName,
				watts: a.watts,
				ratedAmps: a.ratedAmps,
				isConductiveChassis: a.isConductiveChassis,
				hasRockerSwitch: a.hasRockerSwitch,
				terminals: structuredClone(a.terminals),
				geometryFilePath: `${a.id}_geometry.json`,
			},
			geo: normalizeGeo(
				reg.applianceGeometries[id] ?? {
					hitboxSize: [0.6, 0.6, 0.26],
					terminalPostMode: "none",
					elements: [],
					subparts: [],
				},
			),
		};
	}

	if (kind === "prop" && reg.props[id]) {
		const p = reg.props[id];
		const fullMeta = reg.partMetas?.[id];
		return {
			meta: {
				id: p.id,
				kind: "prop",
				name: p.name,
				codeName: p.codeName,
				description: p.description,
				price: p.price,
				category: p.category ?? fullMeta?.category ?? "exterior",
				interactable: p.interactable ? structuredClone(p.interactable) : undefined,
				geometryFilePath: `${p.id}_geometry.json`,
				isCustom: fullMeta?.isCustom,
			},
			geo: normalizeGeo(
				reg.propGeometries[id] ?? {
					hitboxSize: [0.8, 1.8, 0.8],
					terminalPostMode: "none",
					elements: [],
					subparts: [],
				},
			),
		};
	}

	const l = reg.lampBases[id] ?? Object.values(reg.lampBases)[0];
	return {
		meta: {
			id: l.id,
			kind: "lamp_base",
			name: l.name,
			description: l.description,
			price: l.price,
			lidName: l.lidName,
			isConductiveChassis: l.isConductiveChassis,
			mountSurface: l.mountSurface,
			terminals: structuredClone(l.terminals),
			geometryFilePath: `${l.id}_geometry.json`,
		},
		geo: normalizeGeo(
			reg.lampBaseGeometries[l.id] ?? {
				hitboxSize: [0.26, 0.26, 0.28],
				terminalPostMode: "none",
				elements: [],
				subparts: [],
			},
		),
	};
}

function clampN(v: number, fallback = 0): number {
	return Number.isFinite(v) ? Number(v.toFixed(4)) : fallback;
}

function getSubpartByPath(
	subparts: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	pathStr: string,
): PartCatalogLoaderTypes.PartSubpartNode | null {
	if (!subparts || !pathStr) return null;
	const parts = pathStr.split(".").map((s) => Number(s));
	let curList: PartCatalogLoaderTypes.PartSubpartNode[] | undefined = subparts;
	let node: PartCatalogLoaderTypes.PartSubpartNode | undefined;
	for (const p of parts) {
		if (!curList || !Number.isInteger(p) || p < 0 || p >= curList.length) return null;
		node = curList[p];
		curList = node.children;
	}
	return node ?? null;
}

function mapAllSubparts(
	subparts: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	fn: (node: PartCatalogLoaderTypes.PartSubpartNode, pathStr: string) => void,
	prefix = "",
): void {
	if (!subparts) return;
	subparts.forEach((node, idx) => {
		const pathStr = prefix ? `${prefix}.${idx}` : `${idx}`;
		fn(node, pathStr);
		if (node.children) {
			mapAllSubparts(node.children, fn, pathStr);
		}
	});
}

function getParentSubpartPath(pathStr: string): string {
	const dot = pathStr.lastIndexOf(".");
	return dot === -1 ? "" : pathStr.slice(0, dot);
}

function isAncestorOrSameSubPath(candidateParentPath: string, nodePath: string): boolean {
	if (!candidateParentPath) return false;
	return candidateParentPath === nodePath || candidateParentPath.startsWith(`${nodePath}.`);
}

function removeSubpartAtPath(
	subparts: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	pathStr: string,
): PartCatalogLoaderTypes.PartSubpartNode | null {
	if (!subparts || !pathStr) return null;
	const parts = pathStr.split(".").map((s) => Number(s));
	const lastIdx = parts[parts.length - 1];
	if (parts.length === 1) {
		if (!Number.isInteger(lastIdx) || lastIdx < 0 || lastIdx >= subparts.length) return null;
		const [removed] = subparts.splice(lastIdx, 1);
		return removed ?? null;
	}
	const parentPath = parts.slice(0, -1).join(".");
	const parent = getSubpartByPath(subparts, parentPath);
	if (!parent?.children || !Number.isInteger(lastIdx) || lastIdx < 0 || lastIdx >= parent.children.length) {
		return null;
	}
	const [removed] = parent.children.splice(lastIdx, 1);
	return removed ?? null;
}

function insertSubpartAtParent(
	geo: PartCatalogLoaderTypes.FixtureGeometryDefinition,
	parentPath: string,
	node: PartCatalogLoaderTypes.PartSubpartNode,
): string {
	if (!parentPath) {
		geo.subparts = [...(geo.subparts ?? []), node];
		return `${geo.subparts.length - 1}`;
	}
	const parent = getSubpartByPath(geo.subparts, parentPath);
	if (!parent) {
		geo.subparts = [...(geo.subparts ?? []), node];
		return `${geo.subparts.length - 1}`;
	}
	parent.children = [...(parent.children ?? []), node];
	return `${parentPath}.${parent.children.length - 1}`;
}

function listSubpartParentOptions(
	subparts: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	excludeSubtreePath: string,
): Array<{ path: string; label: string }> {
	const opts: Array<{ path: string; label: string }> = [{ path: "", label: "Root (Part Origin)" }];
	mapAllSubparts(subparts, (node, p) => {
		if (isAncestorOrSameSubPath(p, excludeSubtreePath)) return;
		const depth = p.split(".").length - 1;
		const indent = "\u00A0\u00A0".repeat(depth);
		opts.push({
			path: p,
			label: `${indent}[${node.template}] ${node.label ?? node.id ?? p}`,
		});
	});
	return opts;
}

function createDefaultSubpartNode(
	template: PartCatalogLoaderTypes.SubpartTemplateKind,
	activeLayerId: string,
	isLampBase: boolean,
): PartCatalogLoaderTypes.PartSubpartNode {
	const uid = Date.now().toString(36).slice(-4);
	switch (template) {
		case "empty":
			return {
				id: `pivot_${uid}`,
				label: "Empty Pivot Group",
				layerId: activeLayerId,
				type: "subpart",
				template: "empty",
				pos: [0, 0, 0],
				rotDeg: [0, 0, 0],
				children: [],
			};
		case "collider":
			return {
				id: `col_${uid}`,
				label: "Collider Volume",
				layerId: "colliders",
				type: "subpart",
				template: "collider",
				pos: [0, 0, 0.04],
				rotDeg: [0, 0, 0],
				templateArgs: {
					size: [0.16, 0.16, 0.1],
					colliderEnabled: true,
				},
			};
		case "interactable":
			return {
				id: `act_${uid}`,
				label: "Interactable Trigger",
				layerId: activeLayerId,
				type: "subpart",
				template: "interactable",
				pos: [0, 0, 0.05],
				rotDeg: [0, 0, 0],
				interactable: {
					enabled: true,
					label: "Interact",
					outlineColor: "#ffffff",
					routineId: "",
				},
				templateArgs: {
					interactSize: [0.12, 0.12, 0.1],
					interactLabel: "Interact",
					outlineColor: "#ffffff",
					routineId: "",
				},
			};
		case "housing_panel":
			return {
				id: `panel_${uid}`,
				label: "Housing Panel",
				layerId: activeLayerId,
				type: "subpart",
				template: "housing_panel",
				role: "base",
				pos: [0, 0, 0.02],
				rotDeg: [0, 0, 0],
				templateArgs: {
					shape: "box",
					size: [0.14, 0.14, 0.025],
					material: "plasticCheap",
				},
			};
		case "mesh":
			return {
				id: `mesh_${uid}`,
				label: "Editable Mesh Subpart",
				layerId: activeLayerId,
				type: "subpart",
				template: "mesh",
				role: "base",
				pos: [0, 0, 0.04],
				rotDeg: [0, 0, 0],
				materialId: "mat_metal_brushed",
				editableMesh: MeshModelerCore.createPrimitive({ kind: "box", size: [0.16, 0.16, 0.08] }),
				templateArgs: {
					shape: "box",
					size: [0.16, 0.16, 0.08],
					materialId: "mat_metal_brushed",
				},
			};
		case "light_source":
			return {
				id: `light_${uid}`,
				label: "Light Source Emitter",
				layerId: activeLayerId,
				type: "subpart",
				template: "light_source",
				pos: [0, 0, 0.12],
				rotDeg: [0, 0, 0],
				signalBindingIn: "voltage",
				templateArgs: {
					lightType: "point",
					watts: 60,
					ratedVoltage: 230,
					dimThresholdV: 85,
					intensity: 14.5,
					distance: 14,
					color: "#ffcf86",
					useInstalledBulb: isLampBase,
					castShadow: true,
					flareEnabled: true,
					flareSize: 0.34,
				},
			};
		case "rocker_switch":
			return {
				id: `rocker_${uid}`,
				label: "Rocker Paddle",
				layerId: activeLayerId,
				type: "subpart",
				template: "rocker_switch",
				role: "cover",
				pos: [0, 0, 0.03],
				rotDeg: [0, 0, 0],
				signalBindingOut: "isOn",
				templateArgs: {
					color: "#f2eee6",
					bezelColor: "#262b34",
					size: [0.056, 0.068, 0.02],
					rockerIndex: 0,
				},
			};
		default:
			return {
				id: `ind_${uid}`,
				label: "Neon Indicator Bulb",
				layerId: activeLayerId,
				type: "subpart",
				template: "indicator_bulb",
				pos: [0, 0.04, 0.035],
				rotDeg: [0, 0, 0],
				signalBindingIn: "isOn",
				templateArgs: {
					offColor: "#402016",
					onColor: "#ff6622",
					radius: 0.014,
					thresholdV: 110,
				},
			};
	}
}

function getItemLayerId(
	geo: PartCatalogLoaderTypes.FixtureGeometryDefinition,
	key: string,
	layers: EditorCoreTypes.EditorLayerDef[],
): string {
	if (key.startsWith("el:")) {
		const idx = Number(key.slice(3));
		const el = geo.elements[idx];
		const fallback = EditorLayerUtils.defaultPartLayerForKind("element", el?.role);
		return EditorLayerUtils.resolveEffectiveLayerId(el?.layerId, fallback, layers);
	}
	if (key.startsWith("sub:")) {
		const sub = getSubpartByPath(geo.subparts, key.slice(4));
		const fallback = EditorLayerUtils.defaultPartLayerForKind("subpart", sub?.role);
		return EditorLayerUtils.resolveEffectiveLayerId(sub?.layerId, fallback, layers);
	}
	return layers[0]?.id ?? "housing";
}

interface ThreeRuntimeContext {
	renderer: THREE.WebGLRenderer;
	scene: THREE.Scene;
	camera: THREE.PerspectiveCamera;
	orbit: OrbitControls;
	transform: TransformControls;
	palette: HouseMaterialPalette;
	wallBack: THREE.Mesh;
	partRoot: THREE.Group;
	selectionGroup: THREE.Group;
	meshSubObjGroup: THREE.Group;
	gridGroup: THREE.Group;
	pivotGizmo: THREE.Group;
	objectMap: Map<string, THREE.Object3D>;
	handle: FixtureVisualHandle | null;
	onResize: () => void;
	resumeLoop: () => void;
	disposeThree: () => void;
}

export class PartAssetWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "parts";

	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onPartSavedCb: (partId: string) => void;

	private choices: PartEntryChoice[];
	private selectedChoiceKey: string;
	private meta: PartCatalogLoaderTypes.PartMetadataFile;
	private geo: PartCatalogLoaderTypes.FixtureGeometryDefinition;

	private activeLayerId = "housing";
	private limitSelectionToActiveLayer = false;
	private primaryKey: string | null = null;
	private selectedKeys: string[] = [];
	private lastClickedKey: string | null = null;
	private expandedSubPaths: Record<string, boolean> = {};
	private childTemplateChoice: PartCatalogLoaderTypes.SubpartTemplateKind = "indicator_bulb";
	private selectionMode: EditorCoreTypes.EditorSelectionMode = "click";

	private leftSideTab: "hierarchy" | "layers" = "hierarchy";
	private inspectorTab: "components" | "inspector" | "modeler" | "meta" = "components";
	private viewportMode: "3d" | "split" | "uv" = "3d";
	private meshEditMode: MeshModelerTypes.MeshEditSelectionMode = "object";
	private selectedVerts: number[] = [];
	private selectedEdges: number[] = [];
	private selectedFaces: number[] = [];
	private gizmoMode: "translate" | "rotate" | "scale" = "translate";
	private axisConstraint: EditorCoreTypes.EditorAxisConstraint = "free";
	private gridConfig: EditorCoreTypes.EditorGridConfig;
	private cameraState: EditorCoreTypes.EditorCameraState = {
		mode: "orbit_fixed",
		fixedOrigin: [0, 0, 0.06],
		showOriginGizmo: true,
		flySpeed: 1.4,
	};

	private testVoltageV = 230;
	private testSwitchOn = true;
	private testCoverOpen = false;
	private statusMsg = "Click or Box-Select any element or subpart. Gizmo axis lock & drag supported.";
	private hoveredHudInfo = "Hover part mesh or pick in Hierarchy";
	private liveTransformReadout: {
		pos: [number, number, number];
		rotDeg: [number, number, number];
		activeAxis: string | null;
		dragging: boolean;
	} | null = null;

	private active = false;
	private lastAppliedToolSeq = -1;
	private isTransforming = false;
	private dragSnapshot: {
		startPos: THREE.Vector3;
		siblingStarts: Map<string, THREE.Vector3>;
	} | null = null;
	private readonly flyKeys = new Set<string>();
	private keybindSummary: { group: string; layers: string[] };

	private threeCtx: ThreeRuntimeContext | null = null;

	// Sub-views
	private readonly gridCameraBar: EditorGridCameraBarView;
	private readonly hierarchyView: EditorHierarchyTreeView;
	private readonly layerView: EditorLayerPanelView;
	private readonly uvEditorView: UvEditorView;
	private readonly componentInspector: ComponentInspectorView;
	private readonly partModelerView: PartModelerView;

	// DOM References
	private readonly partSelect: HTMLSelectElement;
	private readonly gizmoBtns = new Map<"translate" | "rotate" | "scale", HTMLButtonElement>();
	private readonly leftTabBtns = new Map<"hierarchy" | "layers", HTMLButtonElement>();
	private readonly hierarchyHost: HTMLElement;
	private readonly layersHost: HTMLElement;
	private readonly vpModeBtns = new Map<"3d" | "split" | "uv", HTMLButtonElement>();
	private readonly meshStatsEl: HTMLElement;
	private readonly viewportGridEl: HTMLElement;
	private readonly canvasWrapperEl: HTMLElement;
	private readonly canvasHostEl: HTMLElement;
	private readonly marqueeBoxEl: HTMLElement;
	private readonly hudSelEl: HTMLElement;
	private readonly hudLayerEl: HTMLElement;
	private readonly hudLiveEl: HTMLElement;
	private readonly hudHoverEl: HTMLElement;
	private readonly hudStatusEl: HTMLElement;
	private readonly uvPaneEl: HTMLElement;
	private readonly voltageValEl: HTMLElement;
	private readonly voltageSlider: HTMLInputElement;
	private readonly switchCheck: HTMLInputElement;
	private readonly coverCheck: HTMLInputElement;
	private readonly rightAsideEl: HTMLElement;
	private readonly inspTabBtns = new Map<"components" | "inspector" | "modeler" | "meta", HTMLButtonElement>();
	private readonly inspComponentsPane: HTMLElement;
	private readonly inspDetailsPane: HTMLElement;
	private readonly inspModelerPane: HTMLElement;
	private readonly inspMetaPane: HTMLElement;
	private readonly jsonDialog: AquaDialog;
	private readonly jsonDialogTitle: HTMLElement;
	private readonly jsonTextarea: HTMLTextAreaElement;

	private readonly detailCombos: AquaComboAutocomplete[] = [];
	private readonly metaCombos: AquaComboAutocomplete[] = [];

	private unsubscribeSettings: () => void;
	private unsubscribeKeybinds: () => void;
	private readonly onKeyDownHandler: (e: KeyboardEvent) => void;
	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: PartAssetWorkspaceOptions) {
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onPartSavedCb = opts.onPartSaved;

		this.choices = listEditableParts();
		const initialChoice = this.choices[0] ?? { id: "fixed_brass", kind: "lamp_base" as const, label: "" };
		const initialPair = loadPartPair(initialChoice.kind, initialChoice.id);
		this.selectedChoiceKey = `${initialChoice.kind}:${initialChoice.id}`;
		this.meta = initialPair.meta;
		this.geo = initialPair.geo;

		const firstK =
			(initialPair.geo.subparts?.length ?? 0) > 0
				? "sub:0"
				: initialPair.geo.elements.length > 0
					? "el:0"
					: null;
		this.primaryKey = firstK;
		this.selectedKeys = firstK ? [firstK] : [];
		this.lastClickedKey = firstK;

		const prefs = EditorSettings.get();
		this.gridConfig = {
			...EditorGridHelper.createDefaultPartGridConfig(),
			enabled: prefs.gridVisible,
			snapEnabled: prefs.defaultSnapEnabled,
			rotationSnapDeg: prefs.defaultRotSnapDeg,
		};

		this.keybindSummary = {
			group: KeybindManager.getActiveGroupId(),
			layers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
		};

		// Top Toolbar
		this.partSelect = DomBuilder.el("select", {
			testId: "part-editor-select",
			className: "aqua-select py-0.5 text-[10px] font-semibold",
			onChange: () => this.selectPartFromKey(this.partSelect.value),
		});

		const gizmoGroup = DomBuilder.el("div", {
			className: "flex items-center gap-0.5 border-l border-[#b8c0cd] pl-1",
		});
		for (const [gm, icon, label] of [
			["translate", "move", "Move [G]"],
			["rotate", "rotate-cw", "Rotate [R]"],
			["scale", "scale", "Scale [S]"],
		] as const) {
			const b = DomBuilder.createAquaButton({
				label,
				icon,
				variant: "segmented",
				size: "xs",
				testId: `part-btn-gizmo-${gm}`,
				onClick: () => {
					this.gizmoMode = gm;
					this.syncGizmoTransformState();
					this.syncToolbarVisuals();
				},
			});
			this.gizmoBtns.set(gm, b);
			gizmoGroup.appendChild(b);
		}

		this.jsonDialogTitle = DomBuilder.el("span", {
			className: "font-mono text-[10px] font-semibold text-[#333c4a]",
		});
		this.jsonTextarea = DomBuilder.el("textarea", {
			attrs: { readonly: "true" },
			className: "studio-code-area h-80 w-full",
		});
		this.jsonDialog = new AquaDialog({
			title: "Exported Part JSON",
			icon: "code",
			layer: "studioSub",
			visible: false,
			maximizable: true,
			width: "min(680px, calc(100vw - 32px))",
			bodyClassName: "aqua-window-body space-y-2 p-3",
			bodyChildren: [this.jsonDialogTitle, this.jsonTextarea],
			onClose: () => {
				this.jsonDialog.setVisible(false);
			},
		});

		const topBar = DomBuilder.el(
			"div",
			{
				className:
					"flex flex-wrap items-center justify-between gap-1 border-b border-[#b4bcc9] bg-gradient-to-b from-[#f4f6f9] to-[#e4e8ef] px-1.5 py-0.5 text-[10px]",
			},
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-0.5" },
				this.partSelect,
				DomBuilder.createAquaButton({
					label: "New",
					icon: "plus",
					variant: "primary",
					size: "xs",
					testId: "btn-new-part",
					onClick: () => this.handleCreateNewPart(),
				}),
				DomBuilder.createAquaButton({
					label: "Clone",
					icon: "copy",
					size: "xs",
					testId: "btn-clone-part",
					onClick: () => this.handleCloneAsNew(),
				}),
				gizmoGroup,
			),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-0.5" },
				DomBuilder.createAquaButton({
					label: "Save Part",
					icon: "save",
					variant: "primary",
					size: "xs",
					testId: "btn-save-part",
					onClick: () => this.handleSavePart(),
				}),
				DomBuilder.createAquaButton({
					label: "JSON",
					icon: "download",
					size: "xs",
					onClick: () => this.openExportModal(JSON.stringify({ meta: this.meta, geometry: this.geo }, null, "\t")),
				}),
			),
		);

		this.gridCameraBar = new EditorGridCameraBarView(
			{
				gridConfig: this.gridConfig,
				gridPresets: PART_GRID_PRESETS,
				cameraState: this.cameraState,
				selectionMode: this.selectionMode,
				axisConstraint: this.axisConstraint,
				activeKeybindGroup: this.keybindSummary.group,
				activeKeybindLayers: this.keybindSummary.layers,
			},
			{
				onChangeGridConfig: (next) => {
					this.gridConfig = next;
					this.rebuildGrid();
					this.syncGizmoTransformState();
					this.syncGridCameraBar();
				},
				onChangeCameraState: (next) => {
					this.cameraState = next;
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				},
				onSnapCameraView: (preset) => this.handleSnapCameraView(preset),
				onSetPivotToSelection: () => {
					const obj = this.primaryKey ? this.threeCtx?.objectMap.get(this.primaryKey) : null;
					if (!obj) return;
					const wp = new THREE.Vector3();
					obj.getWorldPosition(wp);
					this.cameraState = {
						...this.cameraState,
						fixedOrigin: [clampN(wp.x), clampN(wp.y), clampN(wp.z)],
					};
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				},
				onResetPivot: () => {
					this.cameraState = { ...this.cameraState, fixedOrigin: [0, 0, 0.06] };
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				},
				onChangeSelectionMode: (mode) => {
					this.selectionMode = mode;
					this.syncGridCameraBar();
				},
				onChangeAxisConstraint: (axis) => {
					this.axisConstraint = axis;
					this.syncGizmoTransformState();
					this.syncGridCameraBar();
					this.syncHudText();
				},
			},
		);

		// Left Sidebar: Hierarchy & Layers
		this.hierarchyView = new EditorHierarchyTreeView(
			{
				layers: this.getLayers(),
				activeLayerId: this.activeLayerId,
				limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
				items: [],
				selectedKeys: [],
				primaryKey: null,
			},
			{
				onSelectItem: (key, mods) => this.handleSelectHierarchyItem(key, mods),
				onToggleExpandItem: (key) => {
					this.expandedSubPaths[key] = this.expandedSubPaths[key] === false;
					this.refreshHierarchyAndLayers();
				},
				onSelectAll: () => this.selectAllEligible(),
				onInvertSelection: () => this.invertEligibleSelection(),
				onDeselectAll: () => this.clearSelection(),
				onDuplicateSelected: () => this.handleDuplicateSelected(),
				onDeleteSelected: () => this.handleDeleteSelected(),
				onFocusSelected: () => this.handleFocusSelection(),
			},
		);

		this.layerView = new EditorLayerPanelView(
			{
				layers: this.getLayers(),
				activeLayerId: this.activeLayerId,
				limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
				itemCountsByLayer: {},
				selectedCount: 0,
			},
			{
				onSelectActiveLayer: (id) => {
					this.activeLayerId = id;
					this.refreshAllUi();
				},
				onToggleLimitToActiveLayer: (limit) => {
					this.limitSelectionToActiveLayer = limit;
					this.refreshAllUi();
				},
				onToggleLayerVisible: (id) => {
					this.setGeo(
						(prev) => ({
							...prev,
							layers: EditorLayerUtils.ensurePartLayers(prev.layers).map((l) =>
								l.id === id ? { ...l, visible: !l.visible } : l,
							),
						}),
						"Toggle part layer visibility",
					);
				},
				onToggleLayerLocked: (id) => {
					this.setGeo(
						(prev) => ({
							...prev,
							layers: EditorLayerUtils.ensurePartLayers(prev.layers).map((l) =>
								l.id === id ? { ...l, locked: !l.locked } : l,
							),
						}),
						"Toggle part layer lock",
					);
				},
				onCreateLayer: (idInput, labelInput) => {
					const res = EditorLayerUtils.createLayer(this.getLayers(), idInput, labelInput);
					this.activeLayerId = res.created.id;
					this.setGeo((prev) => ({ ...prev, layers: res.nextLayers }), "Create part layer");
				},
				onEditLayer: (targetId, patch) => {
					let errOut: string | undefined;
					let resolved = targetId;
					this.setGeo((prev) => {
						const next = structuredClone(prev);
						const curLayers = EditorLayerUtils.ensurePartLayers(next.layers);
						const res = EditorLayerUtils.updateLayer(curLayers, targetId, patch, (oldId, newId) =>
							this.migratePartLayerIds(next, oldId, newId),
						);
						if (res.error) {
							errOut = res.error;
							return prev;
						}
						resolved = res.resolvedId;
						next.layers = res.nextLayers;
						return next;
					}, "Edit part layer");
					if (errOut) return { error: errOut };
					if (this.activeLayerId === targetId && resolved !== targetId) {
						this.activeLayerId = resolved;
					}
					this.refreshHierarchyAndLayers();
					return {};
				},
				onDeleteLayer: (deleteId) => {
					let fallback = this.activeLayerId;
					this.setGeo((prev) => {
						const next = structuredClone(prev);
						const curLayers = EditorLayerUtils.ensurePartLayers(next.layers);
						const res = EditorLayerUtils.deleteLayer(curLayers, deleteId, (oldId, fbId) =>
							this.migratePartLayerIds(next, oldId, fbId),
						);
						if (res.error) return prev;
						fallback = res.fallbackId;
						next.layers = res.nextLayers;
						return next;
					}, "Delete part layer");
					if (this.activeLayerId === deleteId) {
						this.activeLayerId = fallback;
					}
					this.refreshHierarchyAndLayers();
				},
				onAssignSelectedToLayer: (layerId) => this.assignKeysToLayer(this.selectedKeys, layerId),
				onSelectAllInLayer: (layerId) => {
					const list = this.buildHierarchyItems()
						.filter((it) => it.layerId === layerId)
						.map((it) => it.key);
					if (list.length > 0) {
						this.setSelection(list[0], list);
					}
				},
			},
		);

		this.hierarchyHost = DomBuilder.el("div", { className: "flex min-h-0 flex-1 flex-col overflow-hidden" }, this.hierarchyView.root);
		this.layersHost = DomBuilder.el("div", { className: "flex min-h-0 flex-1 flex-col overflow-hidden", hidden: true }, this.layerView.root);

		const leftTabsRow = DomBuilder.el("div", { className: "flex items-center gap-0.5 border-b border-[#cfd5df] pb-1" });
		for (const [tKey, icon, tLabel] of [
			["hierarchy", "list-tree", "Hierarchy"],
			["layers", "layers", "Layers"],
		] as const) {
			const b = DomBuilder.createAquaButton({
				label: tLabel,
				icon,
				variant: "segmented",
				size: "xs",
				testId: `part-side-tab-${tKey}`,
				className: "flex-1 justify-center",
				onClick: () => {
					this.leftSideTab = tKey;
					this.syncLeftSideTab();
				},
			});
			this.leftTabBtns.set(tKey, b);
			leftTabsRow.appendChild(b);
		}

		const quickAddBox = DomBuilder.el(
			"div",
			{ className: "flex flex-wrap items-center gap-0.5 rounded border border-[#c5ccd6] bg-[#f4f6f9] p-1 text-[9px]" },
			DomBuilder.el("span", { className: "px-0.5 font-bold text-[#4b5563]", text: "+Sub:" }),
			...(
				[
					"empty",
					"mesh",
					"light_source",
					"rocker_switch",
					"indicator_bulb",
					"housing_panel",
					"collider",
					"interactable",
				] as const
			).map((tpl) =>
				DomBuilder.el("button", {
					type: "button",
					testId: `btn-add-subpart-${tpl}`,
					text: `+${tpl}`,
					className: "studio-chip cursor-pointer hover:border-[#3b88f2] hover:bg-[#dce6f7]",
					onClick: () => this.handleAddSubpart(tpl),
				}),
			),
			DomBuilder.el("span", { className: "ml-0.5 px-0.5 font-bold text-[#4b5563]", text: "+El:" }),
			...(["box", "cylinder", "dome"] as const).map((sh) =>
				DomBuilder.el("button", {
					type: "button",
					text: `+${sh}`,
					className: "studio-chip cursor-pointer hover:border-[#3b88f2] hover:bg-[#dce6f7]",
					onClick: () => this.handleAddElement(sh),
				}),
			),
		);

		const leftAside = DomBuilder.el(
			"aside",
			{
				testId: "part-left-hierarchy",
				className:
					"studio-card flex h-full min-h-0 w-60 shrink-0 flex-col gap-1 overflow-hidden",
			},
			leftTabsRow,
			quickAddBox,
			this.hierarchyHost,
			this.layersHost,
		);

		// Center Pane: 3D & UV Viewport
		const vpSwitcherLeft = DomBuilder.el(
			"div",
			{ className: "flex items-center gap-0.5" },
			DomBuilder.el("span", { className: "font-bold text-[#4b5563]", text: "Viewport:" }),
		);
		for (const [vm, icon, lbl] of [
			["3d", "box", "3D View"],
			["split", "grid", "Split 3D + UV"],
			["uv", "layers", "2D UV Editor"],
		] as const) {
			const b = DomBuilder.createAquaButton({
				label: lbl,
				icon,
				variant: "segmented",
				size: "xs",
				testId: `part-viewport-mode-${vm}`,
				onClick: () => {
					this.viewportMode = vm;
					this.syncViewportMode();
				},
			});
			this.vpModeBtns.set(vm, b);
			vpSwitcherLeft.appendChild(b);
		}
		this.meshStatsEl = DomBuilder.el("span", {
			className: "font-mono text-[9.5px] font-semibold text-[#166534]",
		});
		const vpModeStrip = DomBuilder.el(
			"div",
			{
				className:
					"studio-card flex flex-wrap items-center justify-between gap-1 px-1.5 py-0.5 text-[10px]",
			},
			vpSwitcherLeft,
			this.meshStatsEl,
		);

		this.canvasHostEl = DomBuilder.el("div", {
			testId: "part-editor-canvas-host",
			className: "h-full w-full",
		});
		this.marqueeBoxEl = DomBuilder.el("div", {
			hidden: true,
			className: "pointer-events-none absolute border border-[#3b88f2] bg-[#3b88f2]/20",
		});
		this.hudSelEl = DomBuilder.el("span", { className: "font-bold text-[#ffd27a]" });
		this.hudLayerEl = DomBuilder.el("span", { className: "text-[#8dd0ff]" });
		this.hudLiveEl = DomBuilder.el("div", { hidden: true, className: "text-[9px] text-[#7ef7b4]" });
		this.hudHoverEl = DomBuilder.el("div", { className: "text-[9px] text-[#cbd5e1]" });
		this.hudStatusEl = DomBuilder.el("div", {
			className:
				"pointer-events-none absolute bottom-1 left-1 rounded border border-[#475569] bg-[#0f172a]/85 px-1.5 py-0.5 text-[9.5px] text-[#f1f5f9]",
		});

		this.canvasWrapperEl = DomBuilder.el(
			"div",
			{
				className:
					"relative min-h-[260px] overflow-hidden rounded border border-[#9aa2af] bg-[#0c1118]",
			},
			this.canvasHostEl,
			this.marqueeBoxEl,
			DomBuilder.el(
				"div",
				{
					className:
						"pointer-events-none absolute left-1 top-1 rounded border border-[#475569]/90 bg-[#0f172a]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#f1f5f9]",
				},
				DomBuilder.el("div", { className: "flex items-center gap-1" }, this.hudSelEl, DomBuilder.el("span", { text: "·" }), this.hudLayerEl),
				this.hudLiveEl,
				this.hudHoverEl,
			),
			this.hudStatusEl,
		);

		this.uvEditorView = new UvEditorView({
			onChangeMeshFaces: (faces) => {
				this.selectedFaces = faces;
				this.rebuildThreePreview();
				this.refreshUvAndModelerViews();
			},
			onApplyUvEdit: (mutator, summary) => this.handleApplyMeshEdit(mutator, summary),
			onSaveUvWireframeAsset: (id, name, dataUrl) => {
				DeveloperContentStore.saveCustomTexture({
					id,
					name,
					category: "surface",
					channelKind: "albedo",
					dataUrl,
					mimeType: "image/png",
					wrapMode: "stretch",
					repeat: [1, 1],
					isCustom: true,
				});
				AssetMaterialFactory.clearCaches();
				this.setStatus(`Saved UV Wireframe Guide "${id}" to Asset Library -> Textures!`);
			},
		});
		this.uvPaneEl = DomBuilder.el(
			"div",
			{ className: "min-h-[260px] overflow-hidden", hidden: true },
			this.uvEditorView.root,
		);

		this.viewportGridEl = DomBuilder.el(
			"div",
			{ className: "grid min-h-0 flex-1 gap-1 grid-cols-1" },
			this.canvasWrapperEl,
			this.uvPaneEl,
		);

		// Signal Test Bench
		this.voltageValEl = DomBuilder.el("span", {
			className: "w-9 text-right font-mono font-bold text-[#1b50a8]",
			text: `${this.testVoltageV}V`,
		});
		this.voltageSlider = DomBuilder.el("input", {
			type: "range",
			testId: "part-voltage-slider",
			value: String(this.testVoltageV),
			attrs: { min: "0", max: "250", step: "5" },
			className: "flex-1 accent-[#2468df]",
			onInput: () => {
				this.testVoltageV = Number(this.voltageSlider.value);
				DomBuilder.setText(this.voltageValEl, `${this.testVoltageV}V`);
				this.syncThreeFixtureVisualsOnly();
			},
		});
		this.switchCheck = DomBuilder.el("input", {
			type: "checkbox",
			checked: this.testSwitchOn,
			className: "aqua-checkbox",
			onChange: () => {
				this.testSwitchOn = this.switchCheck.checked;
				this.rebuildThreePreview();
			},
		});
		this.coverCheck = DomBuilder.el("input", {
			type: "checkbox",
			checked: this.testCoverOpen,
			className: "aqua-checkbox",
			onChange: () => {
				this.testCoverOpen = this.coverCheck.checked;
				this.rebuildThreePreview();
			},
		});
		const testBenchBar = DomBuilder.el(
			"div",
			{
				className:
					"studio-card flex flex-wrap items-center justify-between gap-2 px-2 py-0.5 text-[10px]",
			},
			DomBuilder.el(
				"label",
				{ className: "flex min-w-[140px] flex-1 items-center gap-1 text-[#181c22]" },
				DomBuilder.el("span", { className: "whitespace-nowrap font-semibold", text: "Voltage:" }),
				this.voltageSlider,
				this.voltageValEl,
			),
			DomBuilder.el(
				"label",
				{ className: "aqua-checkbox-row" },
				this.switchCheck,
				DomBuilder.el("span", { text: "isOn [Space]" }),
			),
			DomBuilder.el(
				"label",
				{ className: "aqua-checkbox-row" },
				this.coverCheck,
				DomBuilder.el("span", { text: "Cover [C]" }),
			),
		);

		const centerCol = DomBuilder.el(
			"div",
			{ className: "flex h-full min-h-[360px] min-w-0 flex-1 flex-col gap-1" },
			vpModeStrip,
			this.viewportGridEl,
			testBenchBar,
		);

		// Right Inspector Pane
		const inspHeaderRow = DomBuilder.el("div", {
			className: "flex flex-wrap items-center justify-between gap-0.5 border-b border-[#cfd5df] pb-1",
		});
		const inspTabsLeft = DomBuilder.el("div", { className: "flex flex-wrap items-center gap-0.5" });
		for (const [tKey, icon, tLabel] of [
			["components", "sliders", "Components"],
			["inspector", "box", "Details"],
			["modeler", "grid", "Modeler"],
			["meta", "copy", "Meta"],
		] as const) {
			const b = DomBuilder.createAquaButton({
				label: tLabel,
				icon,
				variant: "segmented",
				size: "xs",
				testId: tKey === "components" ? "part-insp-tab-components" : `part-side-tab-${tKey}`,
				onClick: () => {
					this.inspectorTab = tKey;
					this.syncInspectorTab();
				},
			});
			this.inspTabBtns.set(tKey, b);
			inspTabsLeft.appendChild(b);
		}
		inspHeaderRow.append(
			inspTabsLeft,
			DomBuilder.createAquaButton({
				label: "Deselect",
				size: "xs",
				testId: "part-insp-deselect",
				onClick: () => this.clearSelection(),
			}),
		);

		this.componentInspector = new ComponentInspectorView(
			{ entities: [], selectedKeys: [], targetKind: "part" },
			(nextEntities, actionLabel) => {
				const applied = UnifiedSceneModel.applyToPart(this.meta, this.geo, nextEntities);
				this.meta = applied.meta;
				this.setGeo(applied.geometry, actionLabel);
			},
		);
		this.componentInspector.root.className = "flex min-h-0 flex-1 flex-col text-[10px] text-[#181c22]";

		this.inspComponentsPane = DomBuilder.el("div", {
			className: "min-h-0 flex-1 overflow-y-auto",
		});
		this.inspDetailsPane = DomBuilder.el("div", {
			hidden: true,
			className: "min-h-0 flex-1 space-y-1.5 overflow-y-auto text-[10px]",
		});
		this.partModelerView = new PartModelerView(
			{
				meta: this.meta,
				geo: this.geo,
				primaryKey: this.primaryKey,
				currentElement: null,
				currentSubpart: null,
				currentEditableMesh: null,
				currentEdges: [],
				meshEditMode: this.meshEditMode,
				selectedVerts: this.selectedVerts,
				selectedEdges: this.selectedEdges,
				selectedFaces: this.selectedFaces,
				materialsList: PART_MATERIALS,
			},
			{
				onChangeMeshEditMode: (mode) => {
					this.meshEditMode = mode;
					this.rebuildThreePreview();
					this.refreshUvAndModelerViews();
				},
				onChangeSelectedVerts: (v) => {
					this.selectedVerts = v;
					this.rebuildThreePreview();
					this.refreshUvAndModelerViews();
				},
				onChangeSelectedEdges: (e) => {
					this.selectedEdges = e;
					this.rebuildThreePreview();
					this.refreshUvAndModelerViews();
				},
				onChangeSelectedFaces: (f) => {
					this.selectedFaces = f;
					this.rebuildThreePreview();
					this.refreshUvAndModelerViews();
				},
				onApplyMeshEdit: (mutator, summary) => this.handleApplyMeshEdit(mutator, summary),
				onSpawnPrimitiveElement: (params, material, label) =>
					this.handleSpawnPrimitiveElement(params, material, label),
				onRunCsgOperation: (op, srcMode, primParams, tgtIdx, rmTgt) =>
					this.handleRunCsgOperation(op, srcMode, primParams, tgtIdx, rmTgt),
				onBakeElementObj: () => this.handleBakeElementObj(),
				onBakeWholePartObj: () => this.handleBakeWholePartObj(),
				onMeshAssetsSaved: (msg) => this.setStatus(msg),
			},
		);
		this.inspModelerPane = DomBuilder.el(
			"div",
			{ hidden: true, className: "min-h-0 flex-1 overflow-y-auto" },
			this.partModelerView.root,
		);
		this.inspMetaPane = DomBuilder.el("div", {
			hidden: true,
			className: "min-h-0 flex-1 space-y-1.5 overflow-y-auto text-[10px]",
		});

		this.rightAsideEl = DomBuilder.el(
			"aside",
			{
				testId: "part-right-inspector",
				className: "studio-card flex h-full min-h-0 w-72 shrink-0 flex-col gap-1 overflow-y-auto",
			},
			inspHeaderRow,
			this.inspComponentsPane,
			this.inspDetailsPane,
			this.inspModelerPane,
			this.inspMetaPane,
		);

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-shell flex h-full min-h-0 flex-col gap-0.5 text-[10px]" },
			topBar,
			this.gridCameraBar.root,
			DomBuilder.el(
				"div",
				{ className: "flex min-h-0 flex-1 gap-1 p-1" },
				leftAside,
				centerCol,
				this.rightAsideEl,
			),
			this.jsonDialog.root,
		);

		// Subscriptions & Global Keybind Handler
		this.unsubscribeSettings = EditorSettings.subscribe(() => {
			const nextPrefs = EditorSettings.get();
			this.gridConfig = {
				...this.gridConfig,
				enabled: nextPrefs.gridVisible,
				snapEnabled: nextPrefs.defaultSnapEnabled,
				rotationSnapDeg: nextPrefs.defaultRotSnapDeg,
			};
			this.rebuildGrid();
			this.syncGizmoTransformState();
			this.syncGridCameraBar();
		});

		this.unsubscribeKeybinds = KeybindManager.subscribe(() => {
			this.keybindSummary = {
				group: KeybindManager.getActiveGroupId(),
				layers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
			};
			this.syncGridCameraBar();
		});

		this.onKeyDownHandler = (e: KeyboardEvent) => this.handleKeyDown(e);
		window.addEventListener("keydown", this.onKeyDownHandler, true);

		// Bridge Handle
		this.handle = {
			createNew: () => this.handleCreateNewPart(),
			openItem: (itemId, subCategory) => {
				const list = listEditableParts();
				const hit =
					(subCategory ? list.find((p) => p.id === itemId && p.kind === subCategory) : undefined) ??
					list.find((p) => p.id === itemId);
				if (hit) {
					this.selectPartFromKey(`${hit.kind}:${hit.id}`);
				}
			},
			save: () => {
				this.handleSavePart();
				return {
					ok: true,
					savedId: this.meta.id,
					message: `Saved Parts/${this.meta.id}`,
				};
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Parts", categoryPath);
				if (!val.ok) {
					return { ok: false, error: val.error };
				}
				const leafRaw = val.normalizedPath.replace(/^Parts\//i, "").replace(/\.json$/i, "");
				const cleanId =
					leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `custom_part_${Date.now().toString(36).slice(-4)}`;
				const finalMeta: PartCatalogLoaderTypes.PartMetadataFile = {
					...this.meta,
					id: cleanId,
					name: name?.trim() || this.meta.name || cleanId,
					geometryFilePath: `${cleanId}_geometry.json`,
					isCustom: true,
				};
				const finalGeo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
					...this.geo,
					layers: this.getLayers(),
				};
				MeshBakeCache.clear();
				DeveloperContentStore.saveCustomPart(finalMeta, finalGeo);
				ElectricalCatalog.reloadRegistry();
				this.choices = listEditableParts();
				this.selectedChoiceKey = `${finalMeta.kind}:${finalMeta.id}`;
				this.meta = finalMeta;
				this.geo = finalGeo;
				this.onPartSavedCb(cleanId);
				this.setStatus(`Saved As ${val.normalizedPath} (${cleanId}).`);
				this.refreshAllUi();
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: `${this.meta.id || "part"}.json`,
				content: JSON.stringify({ meta: this.meta, geometry: this.geo }, null, "\t"),
				mimeType: "application/json",
			}),
			hasSelection: () => this.selectedKeys.length > 0,
			getSelectionLabel: () => `${this.selectedKeys.length} part node(s)`,
			copySelection: () => this.buildClipboardItem(),
			cutSelection: () => {
				const clip = this.buildClipboardItem();
				if (!clip) return null;
				this.handleDeleteSelected();
				return clip;
			},
			pasteClipboard: (clip) => {
				if (!clip || clip.kind !== "part_items" || !Array.isArray(clip.payload)) return false;
				const entries = clip.payload as Array<{ kind: "el" | "sub"; data: Record<string, unknown> }>;
				if (entries.length === 0) return false;
				const addedKeys: string[] = [];
				this.setGeo((prev) => {
					const next = structuredClone(prev);
					for (const entry of entries) {
						const clone = structuredClone(entry.data);
						if (Array.isArray(clone.pos)) {
							clone.pos = [
								clampN(Number(clone.pos[0]) + 0.03),
								Number(clone.pos[1]),
								Number(clone.pos[2]),
							];
						}
						if (typeof clone.id === "string") {
							clone.id = `${clone.id}_copy`;
						}
						if (entry.kind === "el") {
							next.elements.push(clone as unknown as PartCatalogLoaderTypes.PartGeometryElement);
							addedKeys.push(`el:${next.elements.length - 1}`);
						} else {
							next.subparts = next.subparts ?? [];
							next.subparts.push(clone as unknown as PartCatalogLoaderTypes.PartSubpartNode);
							addedKeys.push(`sub:${next.subparts.length - 1}`);
						}
					}
					return next;
				}, "Paste Part Node(s)");
				if (addedKeys.length > 0) {
					this.setSelection(addedKeys[0], addedKeys);
					this.setStatus(`Pasted ${addedKeys.length} part node(s).`);
					return true;
				}
				return false;
			},
			duplicateSelection: () => this.handleDuplicateSelected(),
			deleteSelection: () => this.handleDeleteSelected(),
			getViewOptions: () => [
				{ id: "grid", label: "Show Part Grid", checked: this.gridConfig.enabled },
				{ id: "snap", label: "Grid & Rotation Snap", checked: this.gridConfig.snapEnabled },
				{ id: "origin", label: "Camera Origin Pivot Gizmo", checked: this.cameraState.showOriginGizmo },
				{ id: "vp_3d", label: "Viewport: 3D Only", checked: this.viewportMode === "3d" },
				{ id: "vp_split", label: "Viewport: Split 3D + UV", checked: this.viewportMode === "split" },
				{ id: "vp_uv", label: "Viewport: 2D UV Only", checked: this.viewportMode === "uv" },
			],
			toggleViewOption: (optId) => {
				if (optId === "grid") {
					this.gridConfig = { ...this.gridConfig, enabled: !this.gridConfig.enabled };
					this.rebuildGrid();
					this.syncGridCameraBar();
				} else if (optId === "snap") {
					this.gridConfig = { ...this.gridConfig, snapEnabled: !this.gridConfig.snapEnabled };
					this.syncGizmoTransformState();
					this.syncGridCameraBar();
				} else if (optId === "origin") {
					this.cameraState = { ...this.cameraState, showOriginGizmo: !this.cameraState.showOriginGizmo };
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				} else if (optId === "vp_3d") {
					this.viewportMode = "3d";
					this.syncViewportMode();
				} else if (optId === "vp_split") {
					this.viewportMode = "split";
					this.syncViewportMode();
				} else if (optId === "vp_uv") {
					this.viewportMode = "uv";
					this.syncViewportMode();
				}
			},
			getStatus: () => this.buildStatusInfo(),
		};

		this.initThreeViewport();
		this.renderPartChoices();
		this.refreshAllUi();
		this.rebuildGrid();
		this.syncCameraControlsState();
		this.syncGizmoTransformState();
		this.rebuildThreePreview();
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (active) {
			KeybindManager.setActiveGroup("part_editor");
			KeybindManager.setRuntimeLayerEnabled("editor_fly_cam", this.cameraState.mode === "fly_wasd");
			this.threeCtx?.onResize();
			this.threeCtx?.resumeLoop();
			this.emitStatus();
		} else {
			KeybindManager.clearRuntimeLayerOverride("editor_fly_cam");
		}
	}

	public setExternalToolCmd(tool: string, seq: number): void {
		if (seq <= 0 || seq === this.lastAppliedToolSeq) return;
		this.lastAppliedToolSeq = seq;
		if (tool === "select") {
			this.selectionMode = "click";
			this.syncGridCameraBar();
		} else if (tool === "move") {
			this.gizmoMode = "translate";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (tool === "rotate") {
			this.gizmoMode = "rotate";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (tool === "scale") {
			this.gizmoMode = "scale";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (
			tool === "model" ||
			tool === "carve" ||
			tool === "loopcut" ||
			tool === "subdivide" ||
			tool === "decimate"
		) {
			this.inspectorTab = "modeler";
			if (this.meshEditMode === "object") {
				this.meshEditMode = "face";
				this.rebuildThreePreview();
				this.refreshUvAndModelerViews();
			}
			this.syncInspectorTab();
		}
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	public dispose(): void {
		this.disposeDetailCombos();
		this.disposeMetaCombos();
		this.uvEditorView.dispose();
		this.jsonDialog.dispose();
		this.unsubscribeSettings();
		this.unsubscribeKeybinds();
		window.removeEventListener("keydown", this.onKeyDownHandler, true);
		KeybindManager.clearRuntimeLayerOverride("editor_fly_cam");
		this.threeCtx?.disposeThree();
		this.threeCtx = null;
	}

	private getLayers(): EditorCoreTypes.EditorLayerDef[] {
		return EditorLayerUtils.ensurePartLayers(this.geo.layers);
	}

	private buildHierarchyItems(): StudioUiTypes.HierarchyItem[] {
		const layers = this.getLayers();
		const out: StudioUiTypes.HierarchyItem[] = [];
		this.geo.elements.forEach((el, idx) => {
			const key = `el:${idx}`;
			out.push({
				key,
				label: el.label ?? el.id ?? `${el.shape} (${el.role}) #${idx + 1}`,
				typeLabel: el.shape,
				layerId: getItemLayerId(this.geo, key, layers),
				depth: 0,
			});
		});

		const pushSub = (node: PartCatalogLoaderTypes.PartSubpartNode, pathStr: string, depth: number) => {
			const key = `sub:${pathStr}`;
			const hasChildren = Boolean(node.children && node.children.length > 0);
			const isExpanded = this.expandedSubPaths[key] !== false;
			out.push({
				key,
				label:
					node.label ??
					node.id ??
					`${node.template} (${node.signalBindingIn ?? node.signalBindingOut ?? "node"})`,
				typeLabel: node.template,
				layerId: getItemLayerId(this.geo, key, layers),
				depth,
				hasChildren,
				isExpanded,
			});
			if (hasChildren && isExpanded) {
				node.children!.forEach((ch, cIdx) => pushSub(ch, `${pathStr}.${cIdx}`, depth + 1));
			}
		};
		(this.geo.subparts ?? []).forEach((sp, idx) => pushSub(sp, `${idx}`, 0));
		return out;
	}

	private getCurrentElement(): PartCatalogLoaderTypes.PartGeometryElement | null {
		if (!this.primaryKey?.startsWith("el:")) return null;
		return this.geo.elements[Number(this.primaryKey.slice(3))] ?? null;
	}

	private getCurrentSubpart(): PartCatalogLoaderTypes.PartSubpartNode | null {
		if (!this.primaryKey?.startsWith("sub:")) return null;
		return getSubpartByPath(this.geo.subparts, this.primaryKey.slice(4));
	}

	private getCurrentEditableMesh(): MeshModelerTypes.EditableMeshData | null {
		const el = this.getCurrentElement();
		if (el) return MeshBakeCache.buildEditableFromElement(el, false);
		const sub = this.getCurrentSubpart();
		if (sub) {
			const meshEligible =
				sub.template === "mesh" ||
				sub.template === "housing_panel" ||
				sub.template === "rocker_switch" ||
				sub.template === "indicator_bulb" ||
				sub.template === "terminal_block" ||
				Boolean(
					sub.editableMesh ||
						sub.templateArgs?.editableMesh ||
						sub.meshAssetId ||
						sub.templateArgs?.meshAssetId,
				);
			if (!meshEligible) return null;
			const assets = DeveloperContentStore.getAssets();
			return MeshBakeCache.buildEditableFromSubpart(sub, (assetId) =>
				AssetLibrary.resolveMeshEditableData(AssetLibrary.getMeshById(assetId, assets)),
			);
		}
		return null;
	}

	private setGeo(
		updater:
			| PartCatalogLoaderTypes.FixtureGeometryDefinition
			| ((prev: PartCatalogLoaderTypes.FixtureGeometryDefinition) => PartCatalogLoaderTypes.FixtureGeometryDefinition),
		label = "Edit Part Geometry",
		mergeKey?: string,
		rebuildPreview = true,
	): void {
		const prev = this.geo;
		const next = typeof updater === "function" ? updater(prev) : updater;
		if (next === prev) return;
		this.geo = next;

		if (this.history && !this.history.isReplaying()) {
			const snapBefore = prev;
			const snapAfter = next;
			this.history.push({
				tab: "parts",
				label: `${label} (${this.meta.id})`,
				mergeKey: mergeKey ?? `parts:geo:${this.meta.id}`,
				undo: () => {
					this.geo = snapBefore;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
				redo: () => {
					this.geo = snapAfter;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
			});
		}

		this.refreshAllUi(Boolean(mergeKey));
		if (rebuildPreview) {
			this.rebuildThreePreview();
		}
	}

	private setMeta(
		updater:
			| PartCatalogLoaderTypes.PartMetadataFile
			| ((prev: PartCatalogLoaderTypes.PartMetadataFile) => PartCatalogLoaderTypes.PartMetadataFile),
		label = "Edit Part Metadata",
		mergeKey?: string,
	): void {
		const prev = this.meta;
		const next = typeof updater === "function" ? updater(prev) : updater;
		if (next === prev) return;
		this.meta = next;

		if (this.history && !this.history.isReplaying()) {
			const snapBefore = prev;
			const snapAfter = next;
			this.history.push({
				tab: "parts",
				label: `${label} (${next.id})`,
				mergeKey: mergeKey ?? `parts:meta:${prev.id}`,
				undo: () => {
					this.meta = snapBefore;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
				redo: () => {
					this.meta = snapAfter;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
			});
		}

		this.refreshAllUi(Boolean(mergeKey));
		this.rebuildThreePreview();
	}

	private setStatus(msg: string): void {
		this.statusMsg = msg;
		DomBuilder.setText(this.hudStatusEl, msg);
		this.emitStatus();
	}

	private buildStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		const el = this.getCurrentElement();
		const sub = this.getCurrentSubpart();
		const coords: [number, number, number] = this.liveTransformReadout?.dragging
			? this.liveTransformReadout.pos
			: el?.pos
				? [clampN(el.pos[0]), clampN(el.pos[1]), clampN(el.pos[2])]
				: sub?.pos
					? [clampN(sub.pos[0]), clampN(sub.pos[1]), clampN(sub.pos[2])]
					: [0, 0, 0];
		const angles: [number, number, number] = this.liveTransformReadout?.dragging
			? this.liveTransformReadout.rotDeg
			: el
				? RotationDegreesUtils.resolveEulerDegrees(el.rotDeg, el.rot)
				: sub
					? RotationDegreesUtils.resolveEulerDegrees(sub.rotDeg, sub.rot)
					: [0, 0, 0];

		return {
			coords,
			angles,
			selectionCount: this.selectedKeys.length,
			targetKind:
				this.selectedKeys.length > 1
					? "Multi"
					: el
						? `Element(${el.shape})`
						: sub
							? `Subpart(${sub.template})`
							: "Part",
			categoryPath: `Parts/${this.meta.kind}/${this.meta.id}`,
			itemId: this.meta.id,
			progressText: this.statusMsg,
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.buildStatusInfo());
	}

	private setSelection(primary: string | null, keys: string[]): void {
		const primaryChanged = this.primaryKey !== primary;
		this.primaryKey = primary;
		this.selectedKeys = keys;
		if (primaryChanged) {
			this.selectedVerts = [];
			this.selectedEdges = [];
			this.selectedFaces = [];
		}
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	private clearSelection(): void {
		this.setSelection(null, []);
	}

	private buildClipboardItem(): StudioBridgeTypes.StudioClipboardItem | null {
		const items: Array<{ kind: "el" | "sub"; data: unknown }> = [];
		for (const k of this.selectedKeys) {
			if (k.startsWith("el:")) {
				const el = this.geo.elements[Number(k.slice(3))];
				if (el) items.push({ kind: "el", data: structuredClone(el) });
			} else if (k.startsWith("sub:")) {
				const sp = getSubpartByPath(this.geo.subparts, k.slice(4));
				if (sp) items.push({ kind: "sub", data: structuredClone(sp) });
			}
		}
		if (items.length === 0) return null;
		return {
			kind: "part_items",
			payload: items,
			label: `${items.length} part node(s)`,
		};
	}

	private selectAllEligible(): void {
		const layers = this.getLayers();
		const list = this.buildHierarchyItems()
			.filter((i) =>
				EditorLayerUtils.isItemSelectable(
					i.layerId,
					layers,
					this.activeLayerId,
					this.limitSelectionToActiveLayer,
				),
			)
			.map((i) => i.key);
		if (list.length > 0) {
			this.setSelection(list[0], list);
		}
	}

	private invertEligibleSelection(): void {
		const layers = this.getLayers();
		const s = new Set(this.selectedKeys);
		const inv = this.buildHierarchyItems()
			.filter(
				(i) =>
					!s.has(i.key) &&
					EditorLayerUtils.isItemSelectable(
						i.layerId,
						layers,
						this.activeLayerId,
						this.limitSelectionToActiveLayer,
					),
			)
			.map((i) => i.key);
		this.setSelection(inv[0] ?? null, inv);
	}

	private handleSelectHierarchyItem(key: string, mods: StudioUiTypes.LayerSelectModifiers): void {
		const layers = this.getLayers();
		const items = this.buildHierarchyItems();
		const it = items.find((i) => i.key === key);
		if (
			it &&
			!EditorLayerUtils.isItemSelectable(
				it.layerId,
				layers,
				this.activeLayerId,
				this.limitSelectionToActiveLayer,
			)
		) {
			this.setStatus(`Blocked by layer lock/visibility/filter ("${it.layerId}").`);
			return;
		}
		if (mods.shift && this.lastClickedKey) {
			const a = items.findIndex((i) => i.key === this.lastClickedKey);
			const b = items.findIndex((i) => i.key === key);
			if (a !== -1 && b !== -1) {
				const lo = Math.min(a, b);
				const hi = Math.max(a, b);
				const range = items
					.slice(lo, hi + 1)
					.filter((x) =>
						EditorLayerUtils.isItemSelectable(
							x.layerId,
							layers,
							this.activeLayerId,
							this.limitSelectionToActiveLayer,
						),
					)
					.map((x) => x.key);
				this.setSelection(key, Array.from(new Set([...this.selectedKeys, ...range])));
				return;
			}
		}
		if (mods.ctrl) {
			const exists = this.selectedKeys.includes(key);
			const next = exists ? this.selectedKeys.filter((x) => x !== key) : [...this.selectedKeys, key];
			this.setSelection(key, next.length > 0 ? next : [key]);
			return;
		}
		this.lastClickedKey = key;
		this.setSelection(key, [key]);
	}

	private selectPartFromKey(key: string): void {
		const [kindStr, ...rest] = key.split(":");
		const kind = kindStr as PartEntryChoice["kind"];
		const id = rest.join(":");
		const pair = loadPartPair(kind, id);
		this.selectedChoiceKey = key;
		this.meta = pair.meta;
		this.geo = pair.geo;
		this.meshEditMode = "object";
		const firstK =
			pair.geo.elements.length > 0
				? "el:0"
				: (pair.geo.subparts?.length ?? 0) > 0
					? "sub:0"
					: null;
		this.primaryKey = firstK;
		this.selectedKeys = firstK ? [firstK] : [];
		this.lastClickedKey = firstK;
		this.selectedVerts = [];
		this.selectedEdges = [];
		this.selectedFaces = [];

		if (this.threeCtx) {
			if (pair.meta.kind === "prop") {
				const tall = (pair.geo.hitboxSize?.[1] ?? 1.8) > 2.4;
				const pivotY = tall ? 1.7 : 0.75;
				this.threeCtx.camera.position.set(
					tall ? 2.6 : 1.6,
					pivotY + (tall ? 1.2 : 0.7),
					tall ? 4.2 : 2.5,
				);
				this.cameraState = { ...this.cameraState, fixedOrigin: [0, pivotY, 0] };
			} else {
				this.threeCtx.camera.position.set(0.45, 0.35, 0.72);
				this.cameraState = { ...this.cameraState, fixedOrigin: [0, 0, 0.06] };
			}
			this.syncCameraControlsState();
		}

		this.renderPartChoices();
		this.refreshAllUi();
		this.rebuildThreePreview();
		this.setStatus(`Loaded ${pair.meta.kind} "${pair.meta.name}" (${pair.meta.id}).`);
	}

	private renderPartChoices(): void {
		DomBuilder.replaceWithFragment(this.partSelect, (f) => {
			for (const c of this.choices) {
				f.appendChild(
					DomBuilder.el("option", {
						value: `${c.kind}:${c.id}`,
						text: c.label,
					}),
				);
			}
		});
		this.partSelect.value = this.selectedChoiceKey;
	}

	private openExportModal(text: string): void {
		DomBuilder.setText(this.jsonDialogTitle, `Exported Part JSON (${this.meta.id})`);
		this.jsonTextarea.value = text;
		this.jsonDialog.setVisible(true);
	}

	private migratePartLayerIds(
		draft: PartCatalogLoaderTypes.FixtureGeometryDefinition,
		oldId: string,
		newId: string,
	): void {
		for (const el of draft.elements) {
			if ((el.layerId ?? EditorLayerUtils.defaultPartLayerForKind("element", el.role)) === oldId) {
				el.layerId = newId;
			}
		}
		mapAllSubparts(draft.subparts, (sp) => {
			if ((sp.layerId ?? EditorLayerUtils.defaultPartLayerForKind("subpart", sp.role)) === oldId) {
				sp.layerId = newId;
			}
		});
	}

	private assignKeysToLayer(keys: string[], layerId: string): void {
		this.setGeo((prev) => {
			const next = structuredClone(prev);
			for (const k of keys) {
				if (k.startsWith("el:")) {
					const idx = Number(k.slice(3));
					if (next.elements[idx]) next.elements[idx].layerId = layerId;
				} else if (k.startsWith("sub:")) {
					const sp = getSubpartByPath(next.subparts, k.slice(4));
					if (sp) sp.layerId = layerId;
				}
			}
			return next;
		}, "Assign layer");
	}

	private syncToolbarVisuals(): void {
		for (const [gm, btn] of this.gizmoBtns) {
			btn.classList.toggle("is-active", this.gizmoMode === gm);
		}
		this.partSelect.value = this.selectedChoiceKey;
	}

	private syncLeftSideTab(): void {
		for (const [k, btn] of this.leftTabBtns) {
			btn.classList.toggle("is-active", this.leftSideTab === k);
		}
		const layBtn = this.leftTabBtns.get("layers");
		if (layBtn) {
			const sp = layBtn.querySelector("span");
			if (sp) DomBuilder.setText(sp, `Layers(${this.getLayers().length})`);
		}
		this.hierarchyHost.hidden = this.leftSideTab !== "hierarchy";
		this.layersHost.hidden = this.leftSideTab !== "layers";
	}

	private syncViewportMode(): void {
		for (const [vm, btn] of this.vpModeBtns) {
			btn.classList.toggle("is-active", this.viewportMode === vm);
		}
		this.canvasWrapperEl.hidden = this.viewportMode === "uv";
		this.uvPaneEl.hidden = this.viewportMode === "3d";
		this.viewportGridEl.className =
			this.viewportMode === "split"
				? "grid min-h-0 flex-1 gap-1 grid-cols-1 xl:grid-cols-2"
				: "grid min-h-0 flex-1 gap-1 grid-cols-1";
		this.threeCtx?.onResize();
		this.refreshUvAndModelerViews();
	}

	private syncInspectorTab(): void {
		for (const [k, btn] of this.inspTabBtns) {
			btn.classList.toggle("is-active", this.inspectorTab === k);
		}
		this.inspComponentsPane.hidden = this.inspectorTab !== "components";
		this.inspDetailsPane.hidden = this.inspectorTab !== "inspector";
		this.inspModelerPane.hidden = this.inspectorTab !== "modeler";
		this.inspMetaPane.hidden = this.inspectorTab !== "meta";
	}

	private syncGridCameraBar(): void {
		this.gridCameraBar.update({
			gridConfig: this.gridConfig,
			gridPresets: PART_GRID_PRESETS,
			cameraState: this.cameraState,
			selectionMode: this.selectionMode,
			axisConstraint: this.axisConstraint,
			activeKeybindGroup: this.keybindSummary.group,
			activeKeybindLayers: this.keybindSummary.layers,
		});
	}

	private syncHudText(): void {
		DomBuilder.setText(this.hudSelEl, `Sel (${this.selectedKeys.length}): ${this.primaryKey ?? "none"}`);
		DomBuilder.setText(
			this.hudLayerEl,
			`Layer: ${this.activeLayerId}${this.limitSelectionToActiveLayer ? " [LOCK]" : ""}`,
		);
		if (this.liveTransformReadout) {
			this.hudLiveEl.hidden = false;
			DomBuilder.setText(
				this.hudLiveEl,
				`Pos:[${this.liveTransformReadout.pos.join(",")}] Rot°:[${this.liveTransformReadout.rotDeg.join(",")}] Axis:${this.liveTransformReadout.activeAxis ?? this.axisConstraint}${this.liveTransformReadout.dragging ? " (DRAG)" : ""}`,
			);
		} else {
			this.hudLiveEl.hidden = true;
		}
		DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
		DomBuilder.setText(this.hudStatusEl, this.statusMsg);
		this.emitStatus();
	}

	private refreshHierarchyAndLayers(): void {
		const layers = this.getLayers();
		const items = this.buildHierarchyItems();
		const counts: Record<string, number> = {};
		for (const l of layers) counts[l.id] = 0;
		for (const it of items) {
			counts[it.layerId] = (counts[it.layerId] ?? 0) + 1;
		}
		this.hierarchyView.update({
			layers,
			activeLayerId: this.activeLayerId,
			limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
			items,
			selectedKeys: this.selectedKeys,
			primaryKey: this.primaryKey,
		});
		this.layerView.update({
			layers,
			activeLayerId: this.activeLayerId,
			limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
			itemCountsByLayer: counts,
			selectedCount: this.selectedKeys.length,
		});
		this.syncLeftSideTab();
	}

	private refreshUvAndModelerViews(): void {
		const mesh = this.getCurrentEditableMesh();
		const el = this.getCurrentElement();
		const sub = this.getCurrentSubpart();
		const edges = mesh ? MeshModelerCore.listUniqueEdges(mesh) : [];

		DomBuilder.setText(
			this.meshStatsEl,
			mesh ? `Active Mesh: ${mesh.vertices.length}v · ${mesh.faces.length}f` : "",
		);

		this.partModelerView.update({
			meta: this.meta,
			geo: this.geo,
			primaryKey: this.primaryKey,
			currentElement: el,
			currentSubpart: sub,
			currentEditableMesh: mesh,
			currentEdges: edges,
			meshEditMode: this.meshEditMode,
			selectedVerts: this.selectedVerts,
			selectedEdges: this.selectedEdges,
			selectedFaces: this.selectedFaces,
			materialsList: PART_MATERIALS,
		});

		if (this.viewportMode !== "3d") {
			this.uvEditorView.update({
				mesh,
				selectedMeshFaces: this.selectedFaces,
				activeMaterialId:
					el?.material ??
					sub?.materialId ??
					sub?.templateArgs?.materialId ??
					sub?.templateArgs?.material,
			});
		}
	}

	private refreshAllUi(preserveFocusedInputs = false): void {
		this.syncToolbarVisuals();
		this.syncGridCameraBar();
		this.syncViewportMode();
		this.refreshHierarchyAndLayers();
		this.syncHudText();

		this.rightAsideEl.hidden = this.selectedKeys.length === 0;
		this.syncInspectorTab();

		// Components pane
		const unifiedEntities = UnifiedSceneModel.extractFromPart(this.meta, this.geo);
		const mappedKeys: string[] = [];
		for (const k of this.selectedKeys) {
			if (k.startsWith("el:")) {
				mappedKeys.push(`elements:${k.slice(3)}`);
			} else if (k.startsWith("sub:") && !k.slice(4).includes(".")) {
				mappedKeys.push(`subparts:${k.slice(4)}`);
			}
		}
		if (mappedKeys.length > 0) {
			this.componentInspector.update({
				entities: unifiedEntities,
				selectedKeys: mappedKeys,
				targetKind: "part",
			});
			if (this.inspComponentsPane.firstElementChild !== this.componentInspector.root) {
				this.inspComponentsPane.replaceChildren(this.componentInspector.root);
			}
		} else {
			const nestedNote = DomBuilder.el(
				"div",
				{ className: "studio-card p-2 text-[10px] text-[#4b5563]" },
				DomBuilder.el("span", { text: `Nested subpart selected (${this.primaryKey ?? ""}). Switch to ` }),
				DomBuilder.el("button", {
					type: "button",
					text: "Details",
					className: "font-bold text-[#1b50b5] underline",
					onClick: () => {
						this.inspectorTab = "inspector";
						this.syncInspectorTab();
					},
				}),
				DomBuilder.el("span", { text: " to edit nested subpart parameters." }),
			);
			this.inspComponentsPane.replaceChildren(nestedNote);
		}

		this.refreshUvAndModelerViews();

		if (!preserveFocusedInputs || !this.inspDetailsPane.contains(document.activeElement)) {
			this.renderDetailsInspector();
		}
		if (!preserveFocusedInputs || !this.inspMetaPane.contains(document.activeElement)) {
			this.renderMetaInspector();
		}
	}

	private disposeDetailCombos(): void {
		for (const c of this.detailCombos) c.dispose();
		this.detailCombos.length = 0;
	}

	private disposeMetaCombos(): void {
		for (const c of this.metaCombos) c.dispose();
		this.metaCombos.length = 0;
	}

	private renderDetailsInspector(): void {
		this.disposeDetailCombos();
		const el = this.getCurrentElement();
		const sub = this.getCurrentSubpart();
		const key = this.primaryKey;
		const layers = this.getLayers();
		const matOpts = EditorCatalogOptions.getMaterialOptions(true);
		const meshAssetOpts = EditorCatalogOptions.getMeshAssetOptions();
		const routineOpts = EditorCatalogOptions.getRoutineOptions();
		const signalOpts = EditorCatalogOptions.getSignalOptions(this.meta.id);

		DomBuilder.replaceWithFragment(this.inspDetailsPane, (f) => {
			if (!key) return;

			if (el && key.startsWith("el:")) {
				const idx = Number(key.slice(3));
				const idIn = DomBuilder.el("input", {
					type: "text",
					value: el.id ?? "",
					className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
					onInput: () => {
						const val = idIn.value;
						this.setGeo(
							(prev) => {
								const next = structuredClone(prev);
								if (next.elements[idx]) next.elements[idx].id = val;
								return next;
							},
							"Edit element ID",
							`el:${idx}:id`,
						);
					},
				});
				const lblIn = DomBuilder.el("input", {
					type: "text",
					value: el.label ?? "",
					className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
					onInput: () => {
						const val = lblIn.value;
						this.setGeo(
							(prev) => {
								const next = structuredClone(prev);
								if (next.elements[idx]) next.elements[idx].label = val;
								return next;
							},
							"Edit element label",
							`el:${idx}:label`,
						);
					},
				});
				const layerSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.assignKeysToLayer([key], layerSel.value),
					},
					...layers.map((l) => DomBuilder.el("option", { value: l.id, text: l.id })),
				);
				layerSel.value = getItemLayerId(this.geo, key, layers);

				const roleSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
						onChange: () => {
							const role = roleSel.value as PartCatalogLoaderTypes.GeometryElementRole;
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								if (next.elements[idx]) next.elements[idx].role = role;
								return next;
							}, "Change element role");
						},
					},
					...(["base", "cover", "internal", "screw", "leftRocker", "rightRocker", "heatIndicator"] as const).map((r) =>
						DomBuilder.el("option", { value: r, text: r }),
					),
				);
				roleSel.value = el.role;

				const matCombo = new AquaComboAutocomplete({
					value: el.material,
					options: matOpts,
					placeholder: "Material ID...",
					onChange: (mat) => {
						this.setGeo((prev) => {
							const next = structuredClone(prev);
							if (next.elements[idx]) next.elements[idx].material = mat;
							return next;
						}, "Change element material");
					},
				});
				this.detailCombos.push(matCombo);

				const elRotDeg = RotationDegreesUtils.resolveEulerDegrees(el.rotDeg, el.rot);
				f.appendChild(
					DomBuilder.el(
						"div",
						{ className: "studio-card space-y-1.5" },
						DomBuilder.el("div", {
							className: "font-bold text-[#1b50a8]",
							text: `Mesh Element: ${el.label ?? el.id ?? key}`,
						}),
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-2 gap-1.5" },
							DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: "ID (Routine Target)" }),
								idIn,
							),
							DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: "Label" }),
								lblIn,
							),
						),
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-3 gap-1.5" },
							DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: "Layer" }),
								layerSel,
							),
							DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: "Role" }),
								roleSel,
							),
							DomBuilder.el(
								"div",
								{ className: "text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { className: "block", text: "Material / PBR" }),
								DomBuilder.el("div", { className: "mt-0.5" }, matCombo.root),
							),
						),
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-3 gap-1.5" },
							...(["X", "Y", "Z"] as const).map((axis, i) => {
								const pIn = DomBuilder.el("input", {
									type: "number",
									value: String((el.pos ?? [0, 0, 0])[i]),
									attrs: { step: "0.005" },
									className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
									onInput: () => {
										const v = clampN(Number(pIn.value));
										this.setGeo(
											(prev) => {
												const next = structuredClone(prev);
												if (next.elements[idx]) {
													const cur = next.elements[idx].pos ?? [0, 0, 0];
													cur[i] = v;
													next.elements[idx].pos = [...cur] as [number, number, number];
												}
												return next;
											},
											"Move element",
											`el:${idx}:pos:${i}`,
										);
									},
								});
								return DomBuilder.el(
									"label",
									{ className: "block text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { text: `Pos ${axis}` }),
									pIn,
								);
							}),
						),
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-3 gap-1.5" },
							...(["X°", "Y°", "Z°"] as const).map((lbl, i) => {
								const rIn = DomBuilder.el("input", {
									type: "number",
									testId: `part-el-rot-${i}`,
									value: String(elRotDeg[i]),
									attrs: { step: "5" },
									className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
									onInput: () => {
										const nextDeg: [number, number, number] = [...elRotDeg] as [number, number, number];
										nextDeg[i] = RotationDegreesUtils.roundDeg(Number(rIn.value) || 0);
										this.setGeo(
											(prev) => {
												const next = structuredClone(prev);
												if (next.elements[idx]) {
													next.elements[idx].rotDeg = nextDeg;
													delete next.elements[idx].rot;
												}
												return next;
											},
											"Rotate element",
											`el:${idx}:rot:${i}`,
										);
									},
								});
								return DomBuilder.el(
									"label",
									{ className: "block text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { text: `Rot ${lbl}` }),
									rIn,
								);
							}),
						),
					),
				);
				return;
			}

			if (sub && key.startsWith("sub:")) {
				const path = key.slice(4);
				const tplSel = DomBuilder.el(
					"select",
					{
						testId: "part-child-template-select",
						className: "aqua-select py-0.5 text-[10px]",
						onChange: () => {
							this.childTemplateChoice = tplSel.value as PartCatalogLoaderTypes.SubpartTemplateKind;
						},
					},
					...(
						[
							["empty", "empty (pivot)"],
							["mesh", "mesh (editable)"],
							["rocker_switch", "rocker_switch"],
							["indicator_bulb", "indicator_bulb"],
							["light_source", "light_source"],
							["housing_panel", "housing_panel"],
							["collider", "collider"],
							["interactable", "interactable"],
						] as const
					).map(([val, text]) => DomBuilder.el("option", { value: val, text })),
				);
				tplSel.value = this.childTemplateChoice;

				const addChildBtn = DomBuilder.createAquaButton({
					label: "+ Child Node",
					size: "xs",
					testId: "btn-add-child-node",
					onClick: () => {
						const childNode = createDefaultSubpartNode(
							this.childTemplateChoice,
							this.activeLayerId,
							this.meta.kind === "lamp_base",
						);
						let newChildKey = "";
						this.setGeo((prev) => {
							const next = structuredClone(prev);
							const childPath = insertSubpartAtParent(next, path, childNode);
							newChildKey = `sub:${childPath}`;
							return next;
						}, "Add child subpart");
						this.expandedSubPaths[key] = true;
						if (newChildKey) {
							this.setSelection(newChildKey, [newChildKey]);
						}
					},
				});

				const idIn = DomBuilder.el("input", {
					type: "text",
					value: sub.id ?? "",
					className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
					onInput: () => {
						const val = idIn.value;
						this.setGeo(
							(prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.id = val || undefined;
								return next;
							},
							"Edit subpart ID",
							`sub:${path}:id`,
						);
					},
				});

				const lblIn = DomBuilder.el("input", {
					type: "text",
					value: sub.label ?? "",
					className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
					onInput: () => {
						const val = lblIn.value;
						this.setGeo(
							(prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.label = val || undefined;
								return next;
							},
							"Edit subpart label",
							`sub:${path}:label`,
						);
					},
				});

				const parentSel = DomBuilder.el(
					"select",
					{
						testId: "part-subpart-parent-select",
						className: "aqua-select mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onChange: () => {
							const newParentPath = parentSel.value;
							let resolvedNewKey = key;
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const moved = removeSubpartAtPath(next.subparts, path);
								if (!moved) return prev;
								const np = insertSubpartAtParent(next, newParentPath, moved);
								resolvedNewKey = `sub:${np}`;
								return next;
							}, "Reparent subpart");
							this.setSelection(resolvedNewKey, [resolvedNewKey]);
							this.setStatus(`Reparented node to ${newParentPath || "Root"}.`);
						},
					},
					...listSubpartParentOptions(this.geo.subparts, path).map((opt) =>
						DomBuilder.el("option", { value: opt.path, text: opt.label }),
					),
				);
				parentSel.value = getParentSubpartPath(path);

				const layerSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.assignKeysToLayer([key], layerSel.value),
					},
					...layers.map((l) => DomBuilder.el("option", { value: l.id, text: l.id })),
				);
				layerSel.value = getItemLayerId(this.geo, key, layers);

				const sigOutCombo = new AquaComboAutocomplete({
					value: sub.signalBindingOut ?? "",
					options: signalOpts,
					placeholder: "isOn",
					onChange: (val) => {
						this.setGeo((prev) => {
							const next = structuredClone(prev);
							const sp = getSubpartByPath(next.subparts, path);
							if (sp) sp.signalBindingOut = val || undefined;
							return next;
						}, "Set signalBindingOut");
					},
				});
				const sigInCombo = new AquaComboAutocomplete({
					value: sub.signalBindingIn ?? "",
					options: signalOpts,
					placeholder: "voltage",
					onChange: (val) => {
						this.setGeo((prev) => {
							const next = structuredClone(prev);
							const sp = getSubpartByPath(next.subparts, path);
							if (sp) sp.signalBindingIn = val || undefined;
							return next;
						}, "Set signalBindingIn");
					},
				});
				this.detailCombos.push(sigOutCombo, sigInCombo);

				const subRotDeg = RotationDegreesUtils.resolveEulerDegrees(sub.rotDeg, sub.rot);
				const card = DomBuilder.el(
					"div",
					{ className: "studio-card space-y-1.5" },
					DomBuilder.el(
						"div",
						{ className: "flex flex-wrap items-center justify-between gap-1" },
						DomBuilder.el("span", {
							className: "font-bold text-[#166534]",
							text: `Subpart (${sub.template}): ${key}`,
						}),
						DomBuilder.el("div", { className: "flex items-center gap-1" }, tplSel, addChildBtn),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el(
							"label",
							{ className: "block text-[9.5px] text-[#4b5563]" },
							DomBuilder.el("span", { text: "ID (Routine Target)" }),
							idIn,
						),
						DomBuilder.el(
							"label",
							{ className: "block text-[9.5px] text-[#4b5563]" },
							DomBuilder.el("span", { text: "Label" }),
							lblIn,
						),
					),
					DomBuilder.el(
						"label",
						{ className: "block text-[9.5px] text-[#4b5563]" },
						DomBuilder.el("span", { text: "Parent Node (Reparent under Empty Pivot or Root)" }),
						parentSel,
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1.5" },
						DomBuilder.el(
							"label",
							{ className: "block text-[9.5px] text-[#4b5563]" },
							DomBuilder.el("span", { text: "Layer" }),
							layerSel,
						),
						DomBuilder.el(
							"div",
							{ className: "text-[9.5px] text-[#4b5563]" },
							DomBuilder.el("span", { className: "block", text: "Signal Out" }),
							DomBuilder.el("div", { className: "mt-0.5" }, sigOutCombo.root),
						),
						DomBuilder.el(
							"div",
							{ className: "text-[9.5px] text-[#4b5563]" },
							DomBuilder.el("span", { className: "block", text: "Signal In" }),
							DomBuilder.el("div", { className: "mt-0.5" }, sigInCombo.root),
						),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1.5" },
						...(["X", "Y", "Z"] as const).map((axis, i) => {
							const pIn = DomBuilder.el("input", {
								type: "number",
								value: String((sub.pos ?? [0, 0, 0])[i]),
								attrs: { step: "0.005" },
								className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
								onInput: () => {
									const v = clampN(Number(pIn.value));
									this.setGeo(
										(prev) => {
											const next = structuredClone(prev);
											const sp = getSubpartByPath(next.subparts, path);
											if (sp) {
												const p = sp.pos ?? [0, 0, 0];
												p[i] = v;
												sp.pos = [...p] as [number, number, number];
											}
											return next;
										},
										"Move subpart",
										`sub:${path}:pos:${i}`,
									);
								},
							});
							return DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: `Pos ${axis}` }),
								pIn,
							);
						}),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1.5" },
						...(["X°", "Y°", "Z°"] as const).map((lbl, i) => {
							const rIn = DomBuilder.el("input", {
								type: "number",
								testId: `part-sub-rot-${i}`,
								value: String(subRotDeg[i]),
								attrs: { step: "5" },
								className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
								onInput: () => {
									const nextDeg: [number, number, number] = [...subRotDeg] as [number, number, number];
									nextDeg[i] = RotationDegreesUtils.roundDeg(Number(rIn.value) || 0);
									this.setGeo(
										(prev) => {
											const next = structuredClone(prev);
											const sp = getSubpartByPath(next.subparts, path);
											if (sp) {
												sp.rotDeg = nextDeg;
												delete sp.rot;
											}
											return next;
										},
										"Rotate subpart",
										`sub:${path}:rot:${i}`,
									);
								},
							});
							return DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: `Rot ${lbl}` }),
								rIn,
							);
						}),
					),
				);

				if (sub.template === "empty") {
					card.appendChild(
						DomBuilder.el("div", {
							className: "rounded border border-[#8fb7ee] bg-[#eaf3fe] p-1.5 text-[10px] text-[#184486]",
							text: "Empty pivot transform group. Place child subparts under this node (via Parent Node or + Child Node) to offset their rotation origin.",
						}),
					);
				}

				if (sub.template === "collider") {
					const colChk = DomBuilder.el("input", {
						type: "checkbox",
						checked: sub.templateArgs?.colliderEnabled !== false,
						className: "aqua-checkbox",
						onChange: () => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, colliderEnabled: colChk.checked };
								return next;
							}, "Toggle collider");
						},
					});
					card.appendChild(
						DomBuilder.el(
							"div",
							{ className: "space-y-1.5 border-t border-[#cfd5df] pt-1.5" },
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-3 gap-1.5" },
								...(["Size W", "Size H", "Size D"] as const).map((lbl, i) => {
									const sIn = DomBuilder.el("input", {
										type: "number",
										value: String((sub.templateArgs?.size ?? [0.16, 0.16, 0.1])[i]),
										attrs: { step: "0.01", min: "0.02" },
										className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
										onInput: () => {
											const val = Math.max(0.02, clampN(Number(sIn.value), 0.1));
											this.setGeo(
												(prev) => {
													const next = structuredClone(prev);
													const sp = getSubpartByPath(next.subparts, path);
													if (sp) {
														const sz: [number, number, number] = [
															...(sp.templateArgs?.size ?? [0.16, 0.16, 0.1]),
														] as [number, number, number];
														sz[i] = val;
														sp.templateArgs = { ...sp.templateArgs, size: sz };
													}
													return next;
												},
												"Resize collider",
												`sub:${path}:colsize:${i}`,
											);
										},
									});
									return DomBuilder.el(
										"label",
										{ className: "block text-[9.5px] text-[#4b5563]" },
										DomBuilder.el("span", { text: lbl }),
										sIn,
									);
								}),
							),
							DomBuilder.el(
								"label",
								{ className: "aqua-checkbox-row text-[10.5px]" },
								colChk,
								DomBuilder.el("span", { text: "Collider Active in Gameplay" }),
							),
						),
					);
				}

				if (sub.template === "housing_panel" || sub.template === "mesh") {
					const shapeSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
							onChange: () => {
								const sh = shapeSel.value as NonNullable<
									PartCatalogLoaderTypes.PartSubpartNode["templateArgs"]
								>["shape"];
								this.setGeo((prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, shape: sh };
									return next;
								}, "Change subpart shape");
							},
						},
						...(
							["box", "sphere", "cylinder", "cone", "wedge", "dome", "plane", "crossed_planes"] as const
						).map((sh) => DomBuilder.el("option", { value: sh, text: sh })),
					);
					shapeSel.value = sub.templateArgs?.shape ?? "box";

					const subMatCombo = new AquaComboAutocomplete({
						value:
							sub.materialId ??
							sub.templateArgs?.materialId ??
							sub.templateArgs?.material ??
							"plasticCheap",
						options: matOpts,
						placeholder: "Material ID...",
						onChange: (mat) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) {
									sp.materialId = mat;
									sp.templateArgs = { ...sp.templateArgs, material: mat, materialId: mat };
								}
								return next;
							}, "Change subpart material");
						},
					});
					const subMeshCombo = new AquaComboAutocomplete({
						value: sub.meshAssetId ?? sub.templateArgs?.meshAssetId ?? "",
						options: meshAssetOpts,
						placeholder: "Optional Mesh Asset ID...",
						onChange: (assetId) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) {
									sp.meshAssetId = assetId || undefined;
									sp.templateArgs = { ...sp.templateArgs, meshAssetId: assetId || undefined };
								}
								return next;
							}, "Set mesh asset override");
						},
					});
					this.detailCombos.push(subMatCombo, subMeshCombo);

					card.appendChild(
						DomBuilder.el(
							"div",
							{ className: "space-y-1 border-t border-[#cfd5df] pt-1.5" },
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-2 gap-1" },
								DomBuilder.el(
									"label",
									{ className: "block text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { text: "Base Shape" }),
									shapeSel,
								),
								DomBuilder.el(
									"div",
									{ className: "text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { className: "block", text: "Material / Asset" }),
									DomBuilder.el("div", { className: "mt-0.5" }, subMatCombo.root),
								),
							),
							DomBuilder.el(
								"div",
								{ className: "text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { className: "block", text: "Mesh Asset Override (from Asset Library)" }),
								DomBuilder.el("div", { className: "mt-0.5" }, subMeshCombo.root),
							),
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-3 gap-1" },
								...(["W", "H", "D"] as const).map((lbl, i) => {
									const szIn = DomBuilder.el("input", {
										type: "number",
										value: String((sub.templateArgs?.size ?? [0.14, 0.14, 0.025])[i]),
										attrs: { step: "0.01", min: "0.01" },
										className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
										onInput: () => {
											const val = Math.max(0.01, clampN(Number(szIn.value), 0.05));
											this.setGeo(
												(prev) => {
													const next = structuredClone(prev);
													const sp = getSubpartByPath(next.subparts, path);
													if (sp) {
														const sz: [number, number, number] = [
															...(sp.templateArgs?.size ?? [0.14, 0.14, 0.025]),
														] as [number, number, number];
														sz[i] = val;
														sp.templateArgs = { ...sp.templateArgs, size: sz };
													}
													return next;
												},
												"Resize subpart",
												`sub:${path}:size:${i}`,
											);
										},
									});
									return DomBuilder.el(
										"label",
										{ className: "block text-[9.5px] text-[#4b5563]" },
										DomBuilder.el("span", { text: `Size ${lbl}` }),
										szIn,
									);
								}),
							),
							DomBuilder.el(
								"div",
								{ className: "flex items-center gap-1" },
								DomBuilder.createAquaButton({
									label: "Edit Vertices / Edges / Faces in Modeler",
									variant: "primary",
									size: "xs",
									className: "flex-1 justify-center",
									onClick: () => {
										this.inspectorTab = "modeler";
										this.syncInspectorTab();
									},
								}),
								sub.editableMesh
									? DomBuilder.createAquaButton({
											label: "Reset Mesh",
											size: "xs",
											title: "Revert to parametric shape",
											onClick: () => {
												this.setGeo((prev) => {
													const next = structuredClone(prev);
													const sp = getSubpartByPath(next.subparts, path);
													if (sp) {
														delete sp.editableMesh;
														if (sp.templateArgs) delete sp.templateArgs.editableMesh;
													}
													return next;
												}, "Reset subpart mesh");
											},
										})
									: null,
							),
						),
					);
				}

				if (sub.template === "light_source") {
					const ltSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
							onChange: () => {
								const lt = ltSel.value as PartCatalogLoaderTypes.LightEmitterKind;
								this.setGeo((prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, lightType: lt };
									return next;
								}, "Change lightType");
							},
						},
						DomBuilder.el("option", { value: "point", text: "point" }),
						DomBuilder.el("option", { value: "spot", text: "spot" }),
						DomBuilder.el("option", { value: "directional", text: "directional" }),
					);
					ltSel.value = sub.templateArgs?.lightType ?? "point";
					const wIn = DomBuilder.el("input", {
						type: "number",
						value: String(sub.templateArgs?.watts ?? 60),
						attrs: { min: "1" },
						className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onInput: () => {
							const w = Number(wIn.value) || 0;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, watts: w };
									return next;
								},
								"Edit emitter watts",
								`sub:${path}:watts`,
							);
						},
					});
					const dvIn = DomBuilder.el("input", {
						type: "number",
						value: String(sub.templateArgs?.dimThresholdV ?? 85),
						attrs: { min: "0", max: "230" },
						className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onInput: () => {
							const dv = Number(dvIn.value) || 0;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, dimThresholdV: dv };
									return next;
								},
								"Edit dimThresholdV",
								`sub:${path}:dimv`,
							);
						},
					});
					const colIn = DomBuilder.el("input", {
						type: "color",
						value: sub.templateArgs?.color ?? "#ffcf86",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = colIn.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, color: col };
									return next;
								},
								"Edit light color",
								`sub:${path}:lcol`,
							);
						},
					});
					const bulbChk = DomBuilder.el("input", {
						type: "checkbox",
						checked: Boolean(sub.templateArgs?.useInstalledBulb),
						className: "aqua-checkbox",
						onChange: () => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, useInstalledBulb: bulbChk.checked };
								return next;
							}, "Toggle useInstalledBulb");
						},
					});
					const flareChk = DomBuilder.el("input", {
						type: "checkbox",
						checked: sub.templateArgs?.flareEnabled !== false,
						className: "aqua-checkbox",
						onChange: () => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, flareEnabled: flareChk.checked };
								return next;
							}, "Toggle lens flare");
						},
					});

					card.appendChild(
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-2 gap-1.5 border-t border-[#cfd5df] pt-1.5" },
							DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Light Type" }), ltSel),
							DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Emitter Watts" }), wIn),
							DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Dim Threshold (V)" }), dvIn),
							DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Color Hex" }), colIn),
							DomBuilder.el("label", { className: "aqua-checkbox-row text-[10px]" }, bulbChk, DomBuilder.el("span", { text: "Use Installed Bulb" })),
							DomBuilder.el("label", { className: "aqua-checkbox-row text-[10px]" }, flareChk, DomBuilder.el("span", { text: "Lens Flare Halo" })),
						),
					);
				}

				if (sub.template === "indicator_bulb") {
					const bezelMatCombo = new AquaComboAutocomplete({
						value: sub.templateArgs?.bezelMaterial ?? sub.templateArgs?.bezelMaterialId ?? "steelBrushed",
						options: matOpts,
						placeholder: "Bezel Material...",
						onChange: (mat) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, bezelMaterial: mat, bezelMaterialId: mat };
								return next;
							}, "Change bezel material");
						},
					});
					this.detailCombos.push(bezelMatCombo);
					const bezelCol = DomBuilder.el("input", {
						type: "color",
						testId: "subpart-bezel-color",
						value: sub.templateArgs?.bezelColor?.startsWith("#") ? sub.templateArgs.bezelColor : "#9ca3af",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = bezelCol.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, bezelColor: col };
									return next;
								},
								"Edit bezel color",
								`sub:${path}:bezelCol`,
							);
						},
					});
					const domeCol = DomBuilder.el("input", {
						type: "color",
						testId: "subpart-dome-color",
						value: sub.templateArgs?.domeColor ?? sub.templateArgs?.onColor ?? "#ff5924",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = domeCol.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, domeColor: col, onColor: col };
									return next;
								},
								"Edit dome color",
								`sub:${path}:domeCol`,
							);
						},
					});
					const opLabel = DomBuilder.el("span", {
						text: `Dome Opacity (${Math.round((sub.templateArgs?.domeOpacity ?? 0.92) * 100)}%)`,
					});
					const domeOp = DomBuilder.el("input", {
						type: "range",
						testId: "subpart-dome-opacity",
						value: String(sub.templateArgs?.domeOpacity ?? 0.92),
						attrs: { min: "0.05", max: "1", step: "0.05" },
						className: "mt-1.5 w-full accent-[#2468df]",
						onInput: () => {
							const op = Math.max(0.05, Math.min(1, Number(domeOp.value) || 0.92));
							DomBuilder.setText(opLabel, `Dome Opacity (${Math.round(op * 100)}%)`);
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, domeOpacity: op };
									return next;
								},
								"Edit dome opacity",
								`sub:${path}:domeOp`,
							);
						},
					});
					const offCol = DomBuilder.el("input", {
						type: "color",
						value: sub.templateArgs?.offColor ?? "#402016",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = offCol.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, offColor: col };
									return next;
								},
								"Edit indicator offColor",
								`sub:${path}:offCol`,
							);
						},
					});
					const radIn = DomBuilder.el("input", {
						type: "number",
						value: String(sub.templateArgs?.radius ?? 0.014),
						attrs: { step: "0.002", min: "0.005", max: "0.25" },
						className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onInput: () => {
							const r = Math.max(0.005, clampN(Number(radIn.value), 0.014));
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, radius: r };
									return next;
								},
								"Edit indicator radius",
								`sub:${path}:rad`,
							);
						},
					});

					card.appendChild(
						DomBuilder.el(
							"div",
							{ className: "space-y-1 border-t border-[#cfd5df] pt-1.5" },
							DomBuilder.el("div", {
								className: "font-bold text-[#1b50a8]",
								text: "Indicator Bezel & Dome Appearance",
							}),
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-2 gap-1" },
								DomBuilder.el(
									"div",
									{ testId: "subpart-bezel-material", className: "text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { className: "block", text: "Bezel Material" }),
									DomBuilder.el("div", { className: "mt-0.5" }, bezelMatCombo.root),
								),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Bezel Color" }), bezelCol),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Dome Color" }), domeCol),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, opLabel, domeOp),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Off Color" }), offCol),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Dome Radius" }), radIn),
							),
						),
					);
				}

				if (sub.template === "rocker_switch") {
					const padMatCombo = new AquaComboAutocomplete({
						value: sub.templateArgs?.paddleMaterial ?? sub.templateArgs?.paddleMaterialId ?? "plasticCheap",
						options: matOpts,
						placeholder: "Paddle Material...",
						onChange: (mat) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, paddleMaterial: mat, paddleMaterialId: mat };
								return next;
							}, "Change paddle material");
						},
					});
					const bezMatCombo = new AquaComboAutocomplete({
						value: sub.templateArgs?.bezelMaterial ?? sub.templateArgs?.bezelMaterialId ?? "steelBrushed",
						options: matOpts,
						placeholder: "Bezel Material...",
						onChange: (mat) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) sp.templateArgs = { ...sp.templateArgs, bezelMaterial: mat, bezelMaterialId: mat };
								return next;
							}, "Change rocker bezel material");
						},
					});
					this.detailCombos.push(padMatCombo, bezMatCombo);

					const padCol = DomBuilder.el("input", {
						type: "color",
						testId: "subpart-rocker-color",
						value: sub.templateArgs?.paddleColor ?? sub.templateArgs?.color ?? "#ebe6dc",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = padCol.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, paddleColor: col, color: col };
									return next;
								},
								"Edit paddle color",
								`sub:${path}:padCol`,
							);
						},
					});
					const bezCol = DomBuilder.el("input", {
						type: "color",
						testId: "subpart-bezel-color",
						value: sub.templateArgs?.bezelColor?.startsWith("#") ? sub.templateArgs.bezelColor : "#252932",
						className: "mt-0.5 h-6 w-full rounded border border-[#b8c0cd] bg-white",
						onInput: () => {
							const col = bezCol.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) sp.templateArgs = { ...sp.templateArgs, bezelColor: col };
									return next;
								},
								"Edit rocker bezel color",
								`sub:${path}:rBezCol`,
							);
						},
					});

					card.appendChild(
						DomBuilder.el(
							"div",
							{ className: "space-y-1 border-t border-[#cfd5df] pt-1.5" },
							DomBuilder.el("div", {
								className: "font-bold text-[#1b50a8]",
								text: "Rocker Paddle & Bezel Customization",
							}),
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-2 gap-1" },
								DomBuilder.el(
									"div",
									{ testId: "subpart-rocker-material", className: "text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { className: "block", text: "Paddle Material" }),
									DomBuilder.el("div", { className: "mt-0.5" }, padMatCombo.root),
								),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Paddle Color" }), padCol),
								DomBuilder.el(
									"div",
									{ testId: "subpart-bezel-material", className: "text-[9.5px] text-[#4b5563]" },
									DomBuilder.el("span", { className: "block", text: "Bezel Material" }),
									DomBuilder.el("div", { className: "mt-0.5" }, bezMatCombo.root),
								),
								DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Bezel Color" }), bezCol),
							),
						),
					);
				}

				// Interactable Tag & Routine Binding
				const interactOn = sub.template === "interactable" || Boolean(sub.interactable?.enabled);
				const interChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: interactOn,
					className: "aqua-checkbox",
					onChange: () => {
						const chk = interChk.checked;
						this.setGeo((prev) => {
							const next = structuredClone(prev);
							const sp = getSubpartByPath(next.subparts, path);
							if (sp) {
								sp.interactable = chk
									? {
											enabled: true,
											label:
												sp.interactable?.label ?? sp.templateArgs?.interactLabel ?? sp.label ?? "Interact",
											outlineColor:
												sp.interactable?.outlineColor ?? sp.templateArgs?.outlineColor ?? "#ffffff",
											routineId: sp.interactable?.routineId ?? sp.templateArgs?.routineId ?? "",
										}
									: { ...(sp.interactable ?? {}), enabled: false };
							}
							return next;
						}, "Toggle subpart interactable");
					},
				});

				const interSection = DomBuilder.el(
					"div",
					{ className: "space-y-1.5 border-t border-[#cfd5df] pt-1.5" },
					DomBuilder.el(
						"label",
						{ className: "flex items-center justify-between text-[10.5px] font-semibold text-[#181c22]" },
						DomBuilder.el("span", { text: "Interactable Tag / Routine" }),
						interChk,
					),
				);
				if (interactOn) {
					const crossLblIn = DomBuilder.el("input", {
						type: "text",
						value: sub.interactable?.label ?? sub.templateArgs?.interactLabel ?? "",
						className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
						onInput: () => {
							const val = crossLblIn.value;
							this.setGeo(
								(prev) => {
									const next = structuredClone(prev);
									const sp = getSubpartByPath(next.subparts, path);
									if (sp) {
										sp.interactable = { enabled: true, ...sp.interactable, label: val };
										if (sp.template === "interactable") {
											sp.templateArgs = { ...sp.templateArgs, interactLabel: val };
										}
									}
									return next;
								},
								"Edit subpart crosshair label",
								`sub:${path}:interLbl`,
							);
						},
					});
					const interRoutCombo = new AquaComboAutocomplete({
						value: sub.interactable?.routineId ?? sub.templateArgs?.routineId ?? "",
						options: routineOpts,
						placeholder: "Select routine...",
						onChange: (val) => {
							this.setGeo((prev) => {
								const next = structuredClone(prev);
								const sp = getSubpartByPath(next.subparts, path);
								if (sp) {
									sp.interactable = { enabled: true, ...sp.interactable, routineId: val };
									if (sp.template === "interactable") {
										sp.templateArgs = { ...sp.templateArgs, routineId: val };
									}
								}
								return next;
							}, "Bind subpart routine");
						},
					});
					this.detailCombos.push(interRoutCombo);
					interSection.appendChild(
						DomBuilder.el(
							"div",
							{ className: "grid grid-cols-2 gap-1.5" },
							DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Crosshair Label" }), crossLblIn),
							DomBuilder.el(
								"div",
								{ className: "text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { className: "block", text: "Routine ID" }),
								DomBuilder.el("div", { className: "mt-0.5" }, interRoutCombo.root),
							),
						),
					);
				}
				card.appendChild(interSection);
				f.appendChild(card);
			}
		});
	}

	private renderMetaInspector(): void {
		this.disposeMetaCombos();
		const routineOpts = EditorCatalogOptions.getRoutineOptions();

		const idIn = DomBuilder.el("input", {
			type: "text",
			testId: "part-meta-id",
			value: this.meta.id,
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				const v = idIn.value;
				this.setMeta((p) => ({ ...p, id: v }), "Edit part ID", "meta:id");
			},
		});
		const kindSel = DomBuilder.el(
			"select",
			{
				className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => {
					const k = kindSel.value as PartCatalogLoaderTypes.PartMetadataFile["kind"];
					this.setMeta((p) => ({ ...p, kind: k }), "Change part kind");
				},
			},
			...(["switch", "lamp_base", "outlet", "appliance", "prop"] as const).map((k) =>
				DomBuilder.el("option", { value: k, text: k }),
			),
		);
		kindSel.value = this.meta.kind;

		const nameIn = DomBuilder.el("input", {
			type: "text",
			testId: "part-meta-name",
			value: this.meta.name,
			className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
			onInput: () => {
				const v = nameIn.value;
				this.setMeta((p) => ({ ...p, name: v }), "Edit part name", "meta:name");
			},
		});
		const descTa = DomBuilder.el("textarea", {
			value: this.meta.description,
			attrs: { rows: "2" },
			className: "aqua-input mt-0.5 w-full py-1 text-[10px]",
			onInput: () => {
				const v = descTa.value;
				this.setMeta((p) => ({ ...p, description: v }), "Edit part description", "meta:desc");
			},
		});
		const priceIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.meta.price),
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				const v = Number(priceIn.value) || 0;
				this.setMeta((p) => ({ ...p, price: v }), "Edit price", "meta:price");
			},
		});
		const wattsIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.meta.watts ?? 60),
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				const v = Number(wattsIn.value) || 0;
				this.setMeta((p) => ({ ...p, watts: v }), "Edit watts", "meta:watts");
			},
		});
		const lidIn = DomBuilder.el("input", {
			type: "text",
			value: this.meta.lidName ?? "",
			className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
			onInput: () => {
				const v = lidIn.value;
				this.setMeta((p) => ({ ...p, lidName: v }), "Edit lidName", "meta:lid");
			},
		});
		const condChk = DomBuilder.el("input", {
			type: "checkbox",
			checked: Boolean(this.meta.isConductiveChassis),
			className: "aqua-checkbox",
			onChange: () => {
				this.setMeta(
					(p) => ({ ...p, isConductiveChassis: condChk.checked }),
					"Toggle conductive chassis",
				);
			},
		});
		const interEnabledChk = DomBuilder.el("input", {
			type: "checkbox",
			checked: Boolean(this.meta.interactable?.enabled),
			className: "aqua-checkbox",
			onChange: () => {
				const chk = interEnabledChk.checked;
				this.setMeta(
					(p) => ({
						...p,
						interactable: chk
							? {
									enabled: true,
									label: p.interactable?.label ?? p.name,
									outlineColor: p.interactable?.outlineColor ?? "#ffffff",
									routineId: p.interactable?.routineId ?? "",
								}
							: { ...(p.interactable ?? {}), enabled: false },
					}),
					"Toggle part interactable",
				);
			},
		});

		const interBox = DomBuilder.el(
			"div",
			{ className: "studio-card space-y-1.5" },
			DomBuilder.el(
				"label",
				{ className: "flex items-center justify-between text-[10.5px] font-semibold text-[#181c22]" },
				DomBuilder.el("span", { text: "Part Interactable Component" }),
				interEnabledChk,
			),
		);
		if (this.meta.interactable?.enabled) {
			const hLbl = DomBuilder.el("input", {
				type: "text",
				value: this.meta.interactable.label ?? "",
				className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
				onInput: () => {
					const v = hLbl.value;
					this.setMeta(
						(p) => ({ ...p, interactable: { ...p.interactable!, label: v } }),
						"Edit part interactable label",
						"meta:interLbl",
					);
				},
			});
			const rCombo = new AquaComboAutocomplete({
				value: this.meta.interactable.routineId ?? "",
				options: routineOpts,
				placeholder: "Select routine...",
				onChange: (v) => {
					this.setMeta(
						(p) => ({ ...p, interactable: { ...p.interactable!, routineId: v } }),
						"Bind part routine",
					);
				},
			});
			this.metaCombos.push(rCombo);
			interBox.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Hover Label" }), hLbl),
					DomBuilder.el(
						"div",
						{ className: "text-[9.5px] text-[#4b5563]" },
						DomBuilder.el("span", { className: "block", text: "Routine ID" }),
						DomBuilder.el("div", { className: "mt-0.5" }, rCombo.root),
					),
				),
			);
		}

		const collidersBox = DomBuilder.el(
			"div",
			{ className: "space-y-1 rounded border border-[#8ab89d] bg-[#e9f8ef] p-1.5" },
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between" },
				DomBuilder.el("span", {
					className: "text-[10.5px] font-bold text-[#166534]",
					text: `Part Colliders (${(this.geo.colliders ?? []).length})`,
				}),
				DomBuilder.createAquaButton({
					label: "+ Collider",
					size: "xs",
					onClick: () => {
						this.setGeo((prev) => ({
							...prev,
							colliders: [
								...(prev.colliders ?? []),
								{
									id: `part_col_${Date.now().toString(36).slice(-4)}`,
									pos: [0, 0, 0.05],
									size: [0.24, 0.24, 0.16],
									rotDeg: [0, 0, 0],
									enabled: true,
								},
							],
						}), "Add part collider");
					},
				}),
			),
			...(this.geo.colliders ?? []).map((col, cIdx) =>
				DomBuilder.el(
					"div",
					{ className: "space-y-1 rounded border border-[#b8c0cd] bg-white p-1.5" },
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between gap-2" },
						DomBuilder.el("span", {
							className: "font-mono text-[10px] font-semibold text-[#166534]",
							text: col.id ?? `col_${cIdx}`,
						}),
						DomBuilder.createAquaButton({
							label: "Remove",
							variant: "danger",
							size: "xs",
							onClick: () => {
								this.setGeo((prev) => ({
									...prev,
									colliders: (prev.colliders ?? []).filter((_, idx) => idx !== cIdx),
								}), "Remove part collider");
							},
						}),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1" },
						...(["W", "H", "D"] as const).map((lbl, i) => {
							const cIn = DomBuilder.el("input", {
								type: "number",
								value: String(col.size[i]),
								attrs: { step: "0.02", min: "0.02" },
								className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
								onInput: () => {
									const sz: [number, number, number] = [...col.size] as [number, number, number];
									sz[i] = Math.max(0.02, clampN(Number(cIn.value), 0.1));
									this.setGeo(
										(prev) => ({
											...prev,
											colliders: (prev.colliders ?? []).map((c, idx) =>
												idx === cIdx ? { ...c, size: sz } : c,
											),
										}),
										"Resize collider",
										`meta:col:${cIdx}:${i}`,
									);
								},
							});
							return DomBuilder.el(
								"label",
								{ className: "block text-[9.5px] text-[#4b5563]" },
								DomBuilder.el("span", { text: lbl }),
								cIn,
							);
						}),
					),
				),
			),
		);

		DomBuilder.replaceWithFragment(this.inspMetaPane, (f) => {
			f.appendChild(
				DomBuilder.el(
					"div",
					{ className: "studio-card space-y-1.5" },
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Part ID" }), idIn),
						DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Kind" }), kindSel),
					),
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Display Name" }), nameIn),
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Description" }), descTa),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1.5" },
						DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Price ($)" }), priceIn),
						DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Rated Watts" }), wattsIn),
						DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { text: "Lid Name" }), lidIn),
					),
					DomBuilder.el(
						"label",
						{ className: "aqua-checkbox-row text-[10.5px]" },
						condChk,
						DomBuilder.el("span", { text: "Conductive Metal Chassis (Requires PE Earth)" }),
					),
				),
			);
			f.appendChild(interBox);
			f.appendChild(collidersBox);
		});
	}

	private initThreeViewport(): void {
		const host = this.canvasHostEl;
		const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		const glCtx = renderer.getContext();
		const dbgExt = glCtx.getExtension("WEBGL_debug_renderer_info");
		const rendererStr = dbgExt ? String(glCtx.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) ?? "") : "";
		const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

		const w = host.clientWidth || 640;
		const h = Math.max(320, host.clientHeight || 480);
		renderer.setSize(w, h);
		renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		host.appendChild(renderer.domElement);

		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0x0c1118);

		const camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 40);
		camera.position.set(0.45, 0.35, 0.72);

		const orbit = new OrbitControls(camera, renderer.domElement);
		orbit.enableDamping = true;
		orbit.enablePan = false;
		orbit.target.set(0, 0, 0.06);
		orbit.update();

		const transform = new TransformControls(camera, renderer.domElement);
		transform.setSize(0.75);
		scene.add(transform.getHelper());

		const hemi = new THREE.HemisphereLight(0xcbe0ff, 0x26211c, 0.85);
		scene.add(hemi);
		const keyLight = new THREE.DirectionalLight(0xfff4df, 1.15);
		keyLight.position.set(2.5, 3.5, 3.0);
		scene.add(keyLight);

		const wallBack = new THREE.Mesh(
			new THREE.BoxGeometry(1.1, 1.1, 0.04),
			new THREE.MeshStandardMaterial({ color: 0x202630, roughness: 0.85 }),
		);
		wallBack.position.set(0, 0, -0.025);
		wallBack.receiveShadow = true;
		scene.add(wallBack);

		const gridGroup = new THREE.Group();
		const pivotGizmo = EditorGridHelper.createPivotGizmo(0.08);
		pivotGizmo.position.set(0, 0, 0.06);
		const partRoot = new THREE.Group();
		const selectionGroup = new THREE.Group();
		const meshSubObjGroup = new THREE.Group();
		scene.add(gridGroup, pivotGizmo, partRoot, selectionGroup, meshSubObjGroup);

		const palette = HouseMaterials.create(renderer, false);
		const objectMap = new Map<string, THREE.Object3D>();

		transform.addEventListener("dragging-changed", (ev) => {
			const dragging = Boolean(ev.value);
			this.isTransforming = dragging;
			if (dragging) {
				orbit.enabled = false;
				const attached = transform.object;
				if (attached) {
					const siblingStarts = new Map<string, THREE.Vector3>();
					for (const k of this.selectedKeys) {
						const sib = objectMap.get(k);
						if (sib && sib !== attached) {
							siblingStarts.set(k, sib.position.clone());
						}
					}
					this.dragSnapshot = {
						startPos: attached.position.clone(),
						siblingStarts,
					};
				}
			} else {
				if (this.cameraState.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				this.commitTransformedPartObjects();
				this.dragSnapshot = null;
				if (this.liveTransformReadout) {
					this.liveTransformReadout = { ...this.liveTransformReadout, dragging: false };
					this.syncHudText();
				}
			}
		});

		transform.addEventListener("objectChange", () => {
			const attached = transform.object;
			if (!attached) return;
			const snap = this.dragSnapshot;
			if (snap && transform.getMode() === "translate") {
				const delta = attached.position.clone().sub(snap.startPos);
				for (const [sibK, origPos] of snap.siblingStarts) {
					const sibObj = objectMap.get(sibK);
					if (sibObj) {
						sibObj.position.copy(origPos).add(delta);
					}
				}
			}
			this.liveTransformReadout = {
				pos: [clampN(attached.position.x), clampN(attached.position.y), clampN(attached.position.z)],
				rotDeg: RotationDegreesUtils.radTupleToDegTuple([
					attached.rotation.x,
					attached.rotation.y,
					attached.rotation.z,
				]),
				activeAxis: transform.axis,
				dragging: true,
			};
			this.syncHudText();
		});

		const raycaster = new THREE.Raycaster();
		const pointer = new THREE.Vector2();
		let downX = 0;
		let downY = 0;
		let marqueeDragging = false;
		let flyRmbLooking = false;
		let lastFlyX = 0;
		let lastFlyY = 0;

		const resolvePartPick = (hits: THREE.Intersection[]): { key: string; layerId: string } | null => {
			const layers = this.getLayers();
			for (const h of hits) {
				let cur: THREE.Object3D | null = h.object;
				while (cur && cur.userData.partSubPath === undefined && cur.userData.partElIndex === undefined) {
					cur = cur.parent;
				}
				if (!cur || !cur.visible) continue;
				const key =
					cur.userData.partSubPath !== undefined
						? `sub:${cur.userData.partSubPath as string}`
						: `el:${cur.userData.partElIndex as number}`;
				const layerId = getItemLayerId(this.geo, key, layers);
				if (
					!EditorLayerUtils.isItemSelectable(
						layerId,
						layers,
						this.activeLayerId,
						this.limitSelectionToActiveLayer,
					)
				) {
					continue;
				}
				return { key, layerId };
			}
			return null;
		};

		const onPointerDown = (e: PointerEvent) => {
			downX = e.clientX;
			downY = e.clientY;
			if (transform.axis !== null || this.isTransforming) {
				orbit.enabled = false;
				try {
					renderer.domElement.setPointerCapture(e.pointerId);
				} catch {
					// Ignore
				}
				return;
			}
			if (this.cameraState.mode === "fly_wasd" && e.button === 2) {
				flyRmbLooking = true;
				lastFlyX = e.clientX;
				lastFlyY = e.clientY;
				return;
			}
			if (this.selectionMode === "marquee" && e.button === 0) {
				marqueeDragging = true;
				orbit.enabled = false;
				const rect = renderer.domElement.getBoundingClientRect();
				this.marqueeBoxEl.hidden = false;
				this.marqueeBoxEl.style.left = `${Math.max(0, downX - rect.left)}px`;
				this.marqueeBoxEl.style.top = `${Math.max(0, downY - rect.top)}px`;
				this.marqueeBoxEl.style.width = "0px";
				this.marqueeBoxEl.style.height = "0px";
			}
		};

		const onPointerMove = (e: PointerEvent) => {
			if (flyRmbLooking) {
				const dx = e.clientX - lastFlyX;
				const dy = e.clientY - lastFlyY;
				lastFlyX = e.clientX;
				lastFlyY = e.clientY;
				const euler = new THREE.Euler(0, 0, 0, "YXZ").setFromQuaternion(camera.quaternion);
				euler.y -= dx * 0.0045;
				euler.x = THREE.MathUtils.clamp(euler.x - dy * 0.0045, -1.45, 1.45);
				camera.quaternion.setFromEuler(euler);
				return;
			}
			if (marqueeDragging) {
				const rect = renderer.domElement.getBoundingClientRect();
				const x1 = Math.max(0, Math.min(rect.width, downX - rect.left));
				const y1 = Math.max(0, Math.min(rect.height, downY - rect.top));
				const x2 = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
				const y2 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
				this.marqueeBoxEl.style.left = `${Math.min(x1, x2)}px`;
				this.marqueeBoxEl.style.top = `${Math.min(y1, y2)}px`;
				this.marqueeBoxEl.style.width = `${Math.abs(x2 - x1)}px`;
				this.marqueeBoxEl.style.height = `${Math.abs(y2 - y1)}px`;
				return;
			}
			if (this.isTransforming) return;
			if (transform.axis !== null) {
				this.hoveredHudInfo = `Gizmo Axis Locked: ${transform.axis}`;
				DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
				return;
			}
			const rect = renderer.domElement.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return;
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);
			const hits = raycaster.intersectObjects(partRoot.children, true);
			const picked = resolvePartPick(hits);
			this.hoveredHudInfo = picked
				? `Hover: ${picked.key} · Layer [${picked.layerId}]`
				: "Hover: Studio Backdrop";
			DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
		};

		const onPointerUp = (e: PointerEvent) => {
			if (renderer.domElement.hasPointerCapture?.(e.pointerId)) {
				try {
					renderer.domElement.releasePointerCapture(e.pointerId);
				} catch {
					// Ignore
				}
			}
			if (flyRmbLooking && e.button === 2) {
				flyRmbLooking = false;
				return;
			}
			if (marqueeDragging) {
				marqueeDragging = false;
				if (this.cameraState.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				const rect = renderer.domElement.getBoundingClientRect();
				const x1 = Math.min(downX - rect.left, e.clientX - rect.left);
				const x2 = Math.max(downX - rect.left, e.clientX - rect.left);
				const y1 = Math.min(downY - rect.top, e.clientY - rect.top);
				const y2 = Math.max(downY - rect.top, e.clientY - rect.top);
				this.marqueeBoxEl.hidden = true;

				if (Math.hypot(x2 - x1, y2 - y1) > 6) {
					const layers = this.getLayers();
					const matched: string[] = [];
					for (const [k, obj] of objectMap) {
						if (!obj.visible) continue;
						const layerId = getItemLayerId(this.geo, k, layers);
						if (
							!EditorLayerUtils.isItemSelectable(
								layerId,
								layers,
								this.activeLayerId,
								this.limitSelectionToActiveLayer,
							)
						) {
							continue;
						}
						const wp = new THREE.Vector3();
						obj.getWorldPosition(wp);
						const scr = EditorGridHelper.projectToScreenRect(wp, camera, rect.width, rect.height);
						if (scr.visible && scr.x >= x1 && scr.x <= x2 && scr.y >= y1 && scr.y <= y2) {
							matched.push(k);
						}
					}
					if (matched.length > 0) {
						const finalKeys =
							e.ctrlKey || e.metaKey || e.shiftKey
								? Array.from(new Set([...this.selectedKeys, ...matched]))
								: matched;
						this.setSelection(finalKeys[0], finalKeys);
						this.setStatus(`Box-selected ${finalKeys.length} part node(s).`);
					}
					return;
				}
			}
			if (this.isTransforming || transform.axis !== null) return;
			if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
			if (e.button !== 0) return;

			const rect = renderer.domElement.getBoundingClientRect();
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);

			if (this.meshEditMode !== "object" && meshSubObjGroup.children.length > 0) {
				const subHits = raycaster.intersectObjects(meshSubObjGroup.children, true);
				const firstSub = subHits.find((h) => h.object.userData.subObjIndex !== undefined);
				if (firstSub) {
					const idx = firstSub.object.userData.subObjIndex as number;
					const sType = firstSub.object.userData.subObjType as string;
					const toggle = (prev: number[]) =>
						e.shiftKey || e.ctrlKey || e.metaKey
							? prev.includes(idx)
								? prev.filter((x) => x !== idx)
								: [...prev, idx]
							: [idx];
					if (sType === "vertex") this.selectedVerts = toggle(this.selectedVerts);
					else if (sType === "edge") this.selectedEdges = toggle(this.selectedEdges);
					else if (sType === "face") this.selectedFaces = toggle(this.selectedFaces);
					this.rebuildThreePreview();
					this.refreshUvAndModelerViews();
					this.setStatus(`Picked ${sType} #${idx} in 3D viewport.`);
					return;
				}
			}

			const hits = raycaster.intersectObjects(partRoot.children, true);
			const picked = resolvePartPick(hits);
			if (picked) {
				if (e.ctrlKey || e.metaKey) {
					const exists = this.selectedKeys.includes(picked.key);
					const nextList = exists
						? this.selectedKeys.filter((x) => x !== picked.key)
						: [...this.selectedKeys, picked.key];
					this.setSelection(picked.key, nextList.length > 0 ? nextList : [picked.key]);
				} else {
					this.lastClickedKey = picked.key;
					this.setSelection(picked.key, [picked.key]);
				}
				this.setStatus(`Selected ${picked.key} (Layer: ${picked.layerId}).`);
			}
		};

		const onContextMenu = (e: MouseEvent) => e.preventDefault();
		const onKeyUpFly = (e: KeyboardEvent) => this.flyKeys.delete(e.code);

		renderer.domElement.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("pointermove", onPointerMove);
		window.addEventListener("pointerup", onPointerUp);
		renderer.domElement.addEventListener("contextmenu", onContextMenu);
		window.addEventListener("keyup", onKeyUpFly);

		const onResize = () => {
			const rw = host.clientWidth || 0;
			const rh = host.clientHeight || 0;
			if (rw < 32 || rh < 32) return;
			camera.aspect = rw / rh;
			camera.updateProjectionMatrix();
			renderer.setSize(rw, rh);
		};
		window.addEventListener("resize", onResize);
		const resizeObs = new ResizeObserver(onResize);
		resizeObs.observe(host);

		let rafId = 0;
		let timeoutId = 0;
		let disposed = false;
		let loopRunning = false;
		let prevMs = performance.now();

		const scheduleNextTick = () => {
			if (disposed || !this.active) {
				loopRunning = false;
				return;
			}
			if (isSoftwareGl) {
				timeoutId = window.setTimeout(() => {
					if (!disposed && this.active) rafId = window.requestAnimationFrame(tick);
					else loopRunning = false;
				}, 24);
			} else {
				rafId = window.requestAnimationFrame(tick);
			}
		};

		const tick = () => {
			if (disposed || !this.active) {
				loopRunning = false;
				return;
			}
			loopRunning = true;
			const nowMs = performance.now();
			const dt = Math.min(0.05, (nowMs - prevMs) / 1000);
			prevMs = nowMs;

			if (this.cameraState.mode === "fly_wasd" && !this.isTransforming) {
				orbit.enabled = false;
				const spd = this.cameraState.flySpeed * dt;
				const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
				const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
				const up = new THREE.Vector3(0, 1, 0);
				if (KeybindManager.isActionHeld("fly_forward", this.flyKeys)) camera.position.addScaledVector(fwd, spd);
				if (KeybindManager.isActionHeld("fly_back", this.flyKeys)) camera.position.addScaledVector(fwd, -spd);
				if (KeybindManager.isActionHeld("fly_right", this.flyKeys)) camera.position.addScaledVector(right, spd);
				if (KeybindManager.isActionHeld("fly_left", this.flyKeys)) camera.position.addScaledVector(right, -spd);
				if (KeybindManager.isActionHeld("fly_up", this.flyKeys)) camera.position.addScaledVector(up, spd);
				if (KeybindManager.isActionHeld("fly_down", this.flyKeys)) camera.position.addScaledVector(up, -spd);
				orbit.target.copy(camera.position).addScaledVector(fwd, 0.7);
			} else if (!this.isTransforming) {
				orbit.enabled = true;
				if (this.cameraState.mode === "orbit_fixed") {
					orbit.target.set(
						this.cameraState.fixedOrigin[0],
						this.cameraState.fixedOrigin[1],
						this.cameraState.fixedOrigin[2],
					);
				}
				orbit.update();
			}
			renderer.render(scene, camera);
			scheduleNextTick();
		};

		const resumeLoop = () => {
			if (!disposed && this.active && !loopRunning) {
				prevMs = performance.now();
				tick();
			}
		};

		this.threeCtx = {
			renderer,
			scene,
			camera,
			orbit,
			transform,
			palette,
			wallBack,
			partRoot,
			selectionGroup,
			meshSubObjGroup,
			gridGroup,
			pivotGizmo,
			objectMap,
			handle: null,
			onResize,
			resumeLoop,
			disposeThree: () => {
				disposed = true;
				loopRunning = false;
				window.cancelAnimationFrame(rafId);
				window.clearTimeout(timeoutId);
				resizeObs.disconnect();
				window.removeEventListener("resize", onResize);
				renderer.domElement.removeEventListener("pointerdown", onPointerDown);
				window.removeEventListener("pointermove", onPointerMove);
				window.removeEventListener("pointerup", onPointerUp);
				renderer.domElement.removeEventListener("contextmenu", onContextMenu);
				window.removeEventListener("keyup", onKeyUpFly);
				transform.dispose();
				orbit.dispose();
				if (this.threeCtx?.handle) {
					this.threeCtx.handle.dispose();
					this.threeCtx.handle = null;
				}
				ThreeResourceDisposer.clearGroupWithDispose(partRoot);
				ThreeResourceDisposer.clearGroupWithDispose(selectionGroup);
				ThreeResourceDisposer.clearGroupWithDispose(meshSubObjGroup);
				ThreeResourceDisposer.clearGroupWithDispose(gridGroup);
				ThreeResourceDisposer.disposeObject3D(pivotGizmo, true);
				ThreeResourceDisposer.disposeObject3D(wallBack, true);
				for (const d of palette.disposables) {
					d.dispose();
				}
				renderer.dispose();
				if (renderer.domElement.parentElement === host) {
					host.removeChild(renderer.domElement);
				}
			},
		};
	}

	private syncGizmoTransformState(): void {
		const t = this.threeCtx?.transform;
		if (!t) return;
		t.setMode(this.gizmoMode);
		t.showX = this.axisConstraint === "free" || this.axisConstraint === "X";
		t.showY = this.axisConstraint === "free" || this.axisConstraint === "Y";
		t.showZ = this.axisConstraint === "free" || this.axisConstraint === "Z";
		if (this.gridConfig.snapEnabled) {
			t.setTranslationSnap(this.gridConfig.spacing);
			t.setRotationSnap(THREE.MathUtils.degToRad(this.gridConfig.rotationSnapDeg));
			t.setScaleSnap(this.gridConfig.scaleSnap);
		} else {
			t.setTranslationSnap(null);
			t.setRotationSnap(null);
			t.setScaleSnap(null);
		}
	}

	private rebuildGrid(): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		ThreeResourceDisposer.clearGroupWithDispose(ctx.gridGroup);
		ctx.gridGroup.add(EditorGridHelper.buildGridObject(this.gridConfig, -0.35));
	}

	private syncCameraControlsState(): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		ctx.pivotGizmo.visible = this.cameraState.showOriginGizmo;
		ctx.pivotGizmo.position.set(
			this.cameraState.fixedOrigin[0],
			this.cameraState.fixedOrigin[1],
			this.cameraState.fixedOrigin[2],
		);
		if (this.cameraState.mode === "orbit_fixed") {
			ctx.orbit.enablePan = false;
			ctx.orbit.target.set(
				this.cameraState.fixedOrigin[0],
				this.cameraState.fixedOrigin[1],
				this.cameraState.fixedOrigin[2],
			);
			ctx.orbit.update();
		} else if (this.cameraState.mode === "orbit_target") {
			ctx.orbit.enablePan = true;
			ctx.orbit.update();
		}
		if (this.active) {
			KeybindManager.setRuntimeLayerEnabled("editor_fly_cam", this.cameraState.mode === "fly_wasd");
		}
	}

	private commitTransformedPartObjects(): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		const keysToCommit = new Set<string>(this.selectedKeys);
		if (this.primaryKey) keysToCommit.add(this.primaryKey);

		this.setGeo((prev) => {
			const next = structuredClone(prev);
			for (const k of keysToCommit) {
				const obj = ctx.objectMap.get(k);
				if (!obj) continue;
				const p: [number, number, number] = [
					clampN(obj.position.x),
					clampN(obj.position.y),
					clampN(obj.position.z),
				];
				const rotDeg = RotationDegreesUtils.radTupleToDegTuple([
					obj.rotation.x,
					obj.rotation.y,
					obj.rotation.z,
				]);
				if (k.startsWith("el:")) {
					const idx = Number(k.slice(3));
					const el = next.elements[idx];
					if (el) {
						el.pos = p;
						el.rotDeg = rotDeg;
						delete el.rot;
						if (
							el.size &&
							(Math.abs(obj.scale.x - 1) > 1e-3 ||
								Math.abs(obj.scale.y - 1) > 1e-3 ||
								Math.abs(obj.scale.z - 1) > 1e-3)
						) {
							el.size = [
								clampN(Math.max(0.004, el.size[0] * obj.scale.x)),
								clampN(Math.max(0.004, el.size[1] * obj.scale.y)),
								clampN(Math.max(0.004, el.size[2] * obj.scale.z)),
							];
							obj.scale.set(1, 1, 1);
						}
					}
				} else if (k.startsWith("sub:")) {
					const sub = getSubpartByPath(next.subparts, k.slice(4));
					if (sub) {
						sub.pos = p;
						sub.rotDeg = rotDeg;
						delete sub.rot;
						if (
							Math.abs(obj.scale.x - 1) > 1e-3 ||
							Math.abs(obj.scale.y - 1) > 1e-3 ||
							Math.abs(obj.scale.z - 1) > 1e-3
						) {
							sub.scale = [clampN(obj.scale.x, 1), clampN(obj.scale.y, 1), clampN(obj.scale.z, 1)];
						}
					}
				}
			}
			return next;
		}, "Transform part object");
	}

	private buildPreviewFixtureSpec(): ElectricalCatalogTypes.PlacedFixture {
		const mappedKind: ElectricalCatalogTypes.PlacedFixture["kind"] =
			this.meta.kind === "lamp_base"
				? "lamp"
				: this.meta.kind === "breaker" ||
						this.meta.kind === "switch" ||
						this.meta.kind === "outlet" ||
						this.meta.kind === "appliance"
					? this.meta.kind
					: "outlet";
		return {
			id: "preview_fixture",
			kind: mappedKind,
			subType: this.meta.id,
			room: "vestibule",
			position: { x: 0, y: 0, z: 0 },
			normal: { x: 0, y: 0, z: 1 },
			coverRemoved: this.testCoverOpen,
			leftRockerOn: this.testSwitchOn,
			rightRockerOn: false,
			installedBulb:
				mappedKind === "lamp"
					? { bulbType: "incandescent_60", wear: 0, burnedOut: false, warmupProgress: 1 }
					: null,
			exploded: false,
			charred: false,
		};
	}

	private syncThreeFixtureVisualsOnly(): void {
		const ctx = this.threeCtx;
		if (!ctx?.handle) return;
		const previewFixture = this.buildPreviewFixtureSpec();
		const dimFactor = PartSubpartUtils.computeSignalDimFactor(this.testVoltageV, 230, 85);
		const activeBrightness = this.testSwitchOn ? dimFactor : 0;

		if (this.meta.kind === "prop") {
			PartSubpartEngine.syncSubparts(
				ctx.handle.subpartHandles,
				{
					voltage: this.testSwitchOn ? this.testVoltageV : 0,
					normalizedVoltage: this.testSwitchOn ? Math.min(1.5, this.testVoltageV / 230) : 0,
					current: 0,
					isEnergized: this.testSwitchOn && this.testVoltageV >= 100,
					heatingActive: false,
					leftRocker: this.testSwitchOn,
					rightRocker: false,
					isOn: this.testSwitchOn,
					coverClosed: true,
					bulbBrightness: activeBrightness,
					bulbColor: "#ffd182",
					bulbWatts: 120,
					streetLightOn: this.testSwitchOn,
					mainsOn: this.testSwitchOn && this.testVoltageV >= 100,
					doorOpen: this.testSwitchOn,
				},
				{
					allowShadowCast: false,
					allowLightEmission: true,
					shadowMapSize: 512,
					flaresEnabled: true,
					flareIntensity: 1,
					exploded: false,
				},
			);
		} else {
			FixtureMeshes.syncFixtureVisuals(
				ctx.handle,
				previewFixture,
				{
					voltageV: this.testSwitchOn ? this.testVoltageV : 0,
					currentA: this.testSwitchOn ? (this.meta.watts ?? 60) / 230 : 0,
					brightness: activeBrightness,
					heatingActive: this.testSwitchOn && this.testVoltageV >= 150,
				},
				false,
				GraphicsSettings.fromPreset("high"),
				false,
				true,
			);
		}
	}

	private rebuildThreePreview(): void {
		const ctx = this.threeCtx;
		if (!ctx || this.isTransforming) return;

		const layers = this.getLayers();
		ctx.transform.detach();
		ctx.objectMap.clear();
		ctx.wallBack.visible = this.meta.kind !== "prop";
		ctx.handle?.dispose();
		ctx.handle = null;
		ThreeResourceDisposer.clearGroupWithDispose(ctx.partRoot);
		ThreeResourceDisposer.clearGroupWithDispose(ctx.selectionGroup);
		ThreeResourceDisposer.clearGroupWithDispose(ctx.meshSubObjGroup);

		const previewFixture = this.buildPreviewFixtureSpec();
		const handle = FixtureMeshes.buildFixture(previewFixture, ctx.palette, true, this.geo);
		ctx.handle = handle;
		ctx.partRoot.add(handle.group);
		this.syncThreeFixtureVisualsOnly();

		handle.group.traverse((obj) => {
			if (obj.userData.isEditorOnlyProxy) {
				obj.visible = true;
			}
			if (obj.userData.partElIndex !== undefined) {
				const k = `el:${obj.userData.partElIndex as number}`;
				const lId = getItemLayerId(this.geo, k, layers);
				obj.visible = EditorLayerUtils.isLayerVisible(lId, layers);
				ctx.objectMap.set(k, obj);
			} else if (obj.type === "Group" && obj.userData.partSubPath !== undefined) {
				const k = `sub:${obj.userData.partSubPath as string}`;
				const lId = getItemLayerId(this.geo, k, layers);
				obj.visible = EditorLayerUtils.isLayerVisible(lId, layers);
				ctx.objectMap.set(k, obj);
			}
		});

		for (const sKey of this.selectedKeys) {
			const obj = ctx.objectMap.get(sKey);
			if (obj && obj.visible) {
				ctx.selectionGroup.add(new THREE.BoxHelper(obj, sKey === this.primaryKey ? 0xf59e0b : 0x38bdf8));
			}
		}

		if (this.primaryKey && this.meshEditMode === "object") {
			const target = ctx.objectMap.get(this.primaryKey);
			if (target && target.visible) {
				const lId = getItemLayerId(this.geo, this.primaryKey, layers);
				const lDef = layers.find((l) => l.id === lId);
				if (!lDef?.locked) {
					ctx.transform.attach(target);
					ctx.transform.setMode(this.gizmoMode);
				}
			}
		}

		const currentEditableMesh = this.getCurrentEditableMesh();
		if (
			this.meshEditMode !== "object" &&
			(this.primaryKey?.startsWith("el:") || this.primaryKey?.startsWith("sub:")) &&
			currentEditableMesh
		) {
			const elObj = ctx.objectMap.get(this.primaryKey);
			if (elObj) {
				ctx.partRoot.updateMatrixWorld(true);
				const subGroup = new THREE.Group();
				subGroup.matrixAutoUpdate = false;
				subGroup.matrix.copy(elObj.matrixWorld);
				subGroup.matrixWorldNeedsUpdate = true;

				const verts = currentEditableMesh.vertices;
				const scaleHint = this.meta.kind === "prop" ? 0.032 : 0.014;

				if (this.meshEditMode === "vertex") {
					const geoBox = new THREE.BoxGeometry(scaleHint, scaleHint, scaleHint);
					const matDefault = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
					const matSelected = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false });
					const selSet = new Set(this.selectedVerts);
					verts.slice(0, 200).forEach((v, vi) => {
						const dot = new THREE.Mesh(geoBox, selSet.has(vi) ? matSelected : matDefault);
						dot.position.set(v[0], v[1], v[2]);
						dot.renderOrder = 10;
						dot.userData.subObjType = "vertex";
						dot.userData.subObjIndex = vi;
						subGroup.add(dot);
					});
				} else if (this.meshEditMode === "edge") {
					const currentEdges = MeshModelerCore.listUniqueEdges(currentEditableMesh);
					const selSet = new Set(this.selectedEdges);
					const matDefault = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
					const matSelected = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false });
					const cylGeo = new THREE.CylinderGeometry(scaleHint * 0.25, scaleHint * 0.25, 1, 6);
					const upVec = new THREE.Vector3(0, 1, 0);
					currentEdges.slice(0, 240).forEach(([a, b], ei) => {
						const va = verts[a];
						const vb = verts[b];
						if (!va || !vb) return;
						const pA = new THREE.Vector3(va[0], va[1], va[2]);
						const pB = new THREE.Vector3(vb[0], vb[1], vb[2]);
						const dir = pB.clone().sub(pA);
						const len = dir.length();
						if (len < 1e-5) return;
						const edgeMesh = new THREE.Mesh(cylGeo, selSet.has(ei) ? matSelected : matDefault);
						edgeMesh.position.copy(pA).addScaledVector(dir, 0.5);
						edgeMesh.scale.set(1, len, 1);
						edgeMesh.quaternion.setFromUnitVectors(upVec, dir.normalize());
						edgeMesh.renderOrder = 10;
						edgeMesh.userData.subObjType = "edge";
						edgeMesh.userData.subObjIndex = ei;
						subGroup.add(edgeMesh);
					});
				} else if (this.meshEditMode === "face") {
					const selSet = new Set(this.selectedFaces);
					const matDefault = new THREE.MeshBasicMaterial({ color: 0x34d399, depthTest: false });
					const matSelected = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false });
					const matFaceHighlight = new THREE.MeshBasicMaterial({
						color: 0xf59e0b,
						transparent: true,
						opacity: 0.36,
						side: THREE.DoubleSide,
						depthTest: false,
					});
					const octGeo = new THREE.OctahedronGeometry(scaleHint * 0.65, 0);
					const triHighlightVerts: number[] = [];

					currentEditableMesh.faces.slice(0, 240).forEach((f, fi) => {
						if (f.indices.length < 3) return;
						let cx = 0;
						let cy = 0;
						let cz = 0;
						for (const vi of f.indices) {
							const v = verts[vi];
							if (!v) continue;
							cx += v[0];
							cy += v[1];
							cz += v[2];
						}
						const n = f.indices.length;
						const isSel = selSet.has(fi);
						if (isSel) {
							const v0 = verts[f.indices[0]];
							for (let ti = 1; ti < n - 1; ti++) {
								const v1 = verts[f.indices[ti]];
								const v2 = verts[f.indices[ti + 1]];
								if (v0 && v1 && v2) {
									triHighlightVerts.push(v0[0], v0[1], v0[2], v1[0], v1[1], v1[2], v2[0], v2[1], v2[2]);
								}
							}
						}
						const handleDot = new THREE.Mesh(octGeo, isSel ? matSelected : matDefault);
						handleDot.position.set(cx / n, cy / n, cz / n);
						handleDot.renderOrder = 10;
						handleDot.userData.subObjType = "face";
						handleDot.userData.subObjIndex = fi;
						subGroup.add(handleDot);
					});

					if (triHighlightVerts.length > 0) {
						const hiGeo = new THREE.BufferGeometry();
						hiGeo.setAttribute("position", new THREE.Float32BufferAttribute(triHighlightVerts, 3));
						const hiMesh = new THREE.Mesh(hiGeo, matFaceHighlight);
						hiMesh.renderOrder = 9;
						subGroup.add(hiMesh);
					}
				}

				ctx.meshSubObjGroup.add(subGroup);
			}
		}
	}

	private handleSnapCameraView(preset: EditorCoreTypes.EditorCameraViewPreset): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		const pivot = this.cameraState.fixedOrigin;
		const origin = new THREE.Vector3(pivot[0], pivot[1], pivot[2]);
		const dist = this.meta.kind === "prop" ? 3.2 : 0.85;
		if (preset === "top") ctx.camera.position.set(origin.x, origin.y + dist, origin.z + 0.005);
		else if (preset === "front") ctx.camera.position.set(origin.x, origin.y, origin.z + dist);
		else if (preset === "side") ctx.camera.position.set(origin.x + dist, origin.y, origin.z);
		else ctx.camera.position.set(origin.x + dist * 0.55, origin.y + dist * 0.42, origin.z + dist * 0.85);
		ctx.orbit.target.copy(origin);
		ctx.camera.lookAt(origin);
		ctx.orbit.update();
	}

	private handleFocusSelection(): void {
		const ctx = this.threeCtx;
		if (!ctx || !this.primaryKey) return;
		const obj = ctx.objectMap.get(this.primaryKey);
		if (!obj) return;
		const center = new THREE.Vector3();
		obj.getWorldPosition(center);
		const dir = ctx.camera.position.clone().sub(ctx.orbit.target).normalize();
		if (dir.lengthSq() < 0.01) dir.set(0.5, 0.3, 0.8).normalize();
		ctx.camera.position.copy(center).addScaledVector(dir, 0.55);
		if (this.cameraState.mode === "orbit_fixed") {
			this.cameraState = {
				...this.cameraState,
				fixedOrigin: [clampN(center.x), clampN(center.y), clampN(center.z)],
			};
			this.syncCameraControlsState();
			this.syncGridCameraBar();
		} else {
			ctx.orbit.target.copy(center);
			ctx.orbit.update();
		}
	}

	private handleDuplicateSelected(): void {
		const addedKeys: string[] = [];
		this.setGeo((prev) => {
			const next = structuredClone(prev);
			for (const k of this.selectedKeys) {
				if (k.startsWith("el:")) {
					const idx = Number(k.slice(3));
					const src = next.elements[idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `${src.id ?? "el"}_dup`;
						copy.pos = [clampN((copy.pos?.[0] ?? 0) + 0.03), copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
						next.elements.push(copy);
						addedKeys.push(`el:${next.elements.length - 1}`);
					}
				} else if (k.startsWith("sub:")) {
					const path = k.slice(4);
					const src = getSubpartByPath(next.subparts, path);
					if (src) {
						const copy = structuredClone(src);
						copy.id = `${src.id ?? "sub"}_dup`;
						copy.pos = [clampN((copy.pos?.[0] ?? 0) + 0.03), copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
						const parentPath = getParentSubpartPath(path);
						const newPath = insertSubpartAtParent(next, parentPath, copy);
						addedKeys.push(`sub:${newPath}`);
					}
				}
			}
			return next;
		}, "Duplicate node(s)");
		if (addedKeys.length > 0) {
			this.setSelection(addedKeys[0], addedKeys);
			this.setStatus(`Duplicated ${addedKeys.length} node(s).`);
		}
	}

	private handleDeleteSelected(): void {
		if (this.selectedKeys.length === 0) return;
		const layers = this.getLayers();
		const elIdxs: number[] = [];
		const subPaths: string[] = [];
		for (const k of this.selectedKeys) {
			const lId = getItemLayerId(this.geo, k, layers);
			if (layers.find((l) => l.id === lId)?.locked) continue;
			if (k.startsWith("el:")) elIdxs.push(Number(k.slice(3)));
			else if (k.startsWith("sub:")) subPaths.push(k.slice(4));
		}
		if (elIdxs.length === 0 && subPaths.length === 0) return;
		subPaths.sort((a, b) => {
			const pa = a.split(".").map(Number);
			const pb = b.split(".").map(Number);
			if (pb.length !== pa.length) return pb.length - pa.length;
			for (let i = 0; i < pa.length; i++) {
				if (pb[i] !== pa[i]) return pb[i] - pa[i];
			}
			return 0;
		});
		this.primaryKey = null;
		this.selectedKeys = [];
		this.setGeo((prev) => {
			const next = structuredClone(prev);
			for (const i of elIdxs.sort((a, b) => b - a)) {
				next.elements.splice(i, 1);
			}
			for (const sp of subPaths) {
				removeSubpartAtPath(next.subparts, sp);
			}
			return next;
		}, "Delete node(s)");
		this.setStatus("Deleted selected unlocked element/subpart(s).");
	}

	private handleSavePart(): void {
		const cleanId = this.meta.id.trim().replace(/\s+/g, "_") || `custom_part_${Date.now().toString(36).slice(-4)}`;
		const finalMeta: PartCatalogLoaderTypes.PartMetadataFile = {
			...this.meta,
			id: cleanId,
			geometryFilePath: `${cleanId}_geometry.json`,
			isCustom: true,
		};
		const finalGeo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
			...this.geo,
			layers: this.getLayers(),
		};
		MeshBakeCache.clear();
		DeveloperContentStore.saveCustomPart(finalMeta, finalGeo);
		finalGeo.elements.forEach((el, idx) => {
			const baked = MeshBakeCache.bakeElement(cleanId, idx, el);
			if (baked) {
				DeveloperContentStore.saveBakedObj(`${cleanId}__el_${idx}.obj`, baked.objData);
			}
		});
		ElectricalCatalog.reloadRegistry();
		this.choices = listEditableParts();
		this.selectedChoiceKey = `${finalMeta.kind}:${finalMeta.id}`;
		this.meta = finalMeta;
		this.geo = finalGeo;
		this.renderPartChoices();
		this.refreshAllUi();
		this.onPartSavedCb(cleanId);
		this.setStatus(`Saved part "${finalMeta.name}" (${finalMeta.id}) to IndexedDB & baked OBJ cache!`);
	}

	private handleCloneAsNew(): void {
		const slug = `${this.meta.id}_custom_${Date.now().toString(36).slice(-4)}`;
		this.setMeta((prev) => ({
			...prev,
			id: slug,
			name: `${prev.name} Custom`,
			geometryFilePath: `${slug}_geometry.json`,
			isCustom: true,
		}), "Clone part");
		this.setStatus(`Cloned as new part ID "${slug}".`);
	}

	private handleCreateNewPart(): void {
		const slug = `custom_prop_${Date.now().toString(36).slice(-4)}`;
		this.meta = {
			id: slug,
			kind: "prop",
			name: "Custom Workshop Prop",
			codeName: "CUSTOM-PROP",
			description: "Procedural 3D modeled / CSG-carved prop part.",
			price: 45,
			category: "exterior",
			geometryFilePath: `${slug}_geometry.json`,
			isCustom: true,
		};
		this.geo = {
			layers: EditorLayerUtils.ensurePartLayers(undefined),
			hitboxSize: [0.8, 1.0, 0.8],
			terminalPostMode: "none",
			colliders: [
				{
					id: `${slug}_col`,
					label: "Prop Collider",
					enabled: true,
					pos: [0, 0.5, 0],
					size: [0.6, 1.0, 0.6],
				},
			],
			elements: [
				{
					id: "base_block",
					label: "Starter Block",
					layerId: "housing",
					role: "base",
					shape: "box",
					material: "steelBrushed",
					pos: [0, 0.5, 0],
					size: [0.6, 0.6, 0.6],
					castShadow: true,
				},
			],
			subparts: [],
		};
		this.primaryKey = "el:0";
		this.selectedKeys = ["el:0"];
		this.meshEditMode = "object";
		this.inspectorTab = "modeler";
		if (this.threeCtx) {
			this.threeCtx.camera.position.set(1.6, 1.4, 2.5);
			this.cameraState = { ...this.cameraState, fixedOrigin: [0, 0.5, 0] };
			this.syncCameraControlsState();
		}
		this.refreshAllUi();
		this.rebuildThreePreview();
		this.setStatus(`Created blank prop "${slug}". Sculpt with primitives, CSG & OBJ bake, then Save!`);
	}

	private handleApplyMeshEdit(
		mutator: (mesh: MeshModelerTypes.EditableMeshData) => MeshModelerTypes.EditableMeshData,
		summary: string,
	): void {
		if (this.primaryKey?.startsWith("el:")) {
			const idx = Number(this.primaryKey.slice(3));
			const el = this.geo.elements[idx];
			if (!el) return;
			const baseMesh = MeshBakeCache.buildEditableFromElement(el, false);
			const edited = mutator(baseMesh);
			const bakedObj = ObjCodec.serializeToObj(edited, el.label ?? el.id ?? `${this.meta.id}_el_${idx}`);
			this.setGeo((prev) => {
				const next = structuredClone(prev);
				const target = next.elements[idx];
				if (target) {
					target.shape = "baked_obj";
					target.editableMesh = edited;
					target.objData = bakedObj;
					delete target.csgRecipe;
				}
				return next;
			}, summary);
			this.setStatus(`${summary} (${edited.vertices.length} verts, ${edited.faces.length} faces).`);
			return;
		}
		if (this.primaryKey?.startsWith("sub:")) {
			const path = this.primaryKey.slice(4);
			const sp = getSubpartByPath(this.geo.subparts, path);
			if (!sp) return;
			const assets = DeveloperContentStore.getAssets();
			const baseMesh = MeshBakeCache.buildEditableFromSubpart(sp, (assetId) =>
				AssetLibrary.resolveMeshEditableData(AssetLibrary.getMeshById(assetId, assets)),
			);
			const edited = mutator(baseMesh);
			this.setGeo((prev) => {
				const next = structuredClone(prev);
				const tgt = getSubpartByPath(next.subparts, path);
				if (tgt) {
					tgt.editableMesh = edited;
					tgt.templateArgs = { ...tgt.templateArgs, editableMesh: edited };
				}
				return next;
			}, summary);
			this.setStatus(`${summary} on subpart (${edited.vertices.length}v, ${edited.faces.length}f).`);
		}
	}

	private handleSpawnPrimitiveElement(
		params: MeshModelerTypes.PrimitiveBuildParams,
		material: string,
		label: string,
	): void {
		const uid = Date.now().toString(36).slice(-4);
		let newEl: PartCatalogLoaderTypes.PartGeometryElement;
		if (
			params.kind === "triangle" ||
			params.kind === "plane" ||
			params.kind === "crossed_planes" ||
			(params.scale && params.scale.some((s) => Math.abs(s - 1) > 1e-4))
		) {
			const primMesh = MeshModelerCore.createPrimitive({ ...params, pos: [0, 0, 0] });
			const objData = ObjCodec.serializeToObj(primMesh, `${params.kind}_${uid}`);
			newEl = {
				id: `prim_${uid}`,
				label,
				layerId: this.activeLayerId,
				role: "base",
				shape: "baked_obj",
				material,
				pos: params.pos ?? [0, 0.25, 0],
				objData,
				castShadow: true,
			};
		} else {
			newEl = {
				id: `prim_${uid}`,
				label,
				layerId: this.activeLayerId,
				role: "base",
				shape: params.kind === "sphere" ? "dome" : params.kind,
				material,
				pos: params.pos ?? [0, 0.25, 0],
				size: params.size,
				radiusTop: params.radiusTop,
				radiusBottom: params.radiusBottom,
				height: params.height,
				radius: params.radiusTop,
				thetaLength: params.kind === "sphere" ? Math.PI : undefined,
				segments: params.segments ?? 12,
				castShadow: true,
			};
		}
		const nextIdx = this.geo.elements.length;
		const k = `el:${nextIdx}`;
		this.primaryKey = k;
		this.selectedKeys = [k];
		this.setGeo((prev) => ({ ...prev, elements: [...prev.elements, newEl] }), `Spawn ${label}`);
		this.setStatus(`Spawned ${label} (${k}).`);
	}

	private handleRunCsgOperation(
		op: MeshModelerTypes.CsgBooleanOp,
		sourceMode: "primitive" | "element",
		primParams: MeshModelerTypes.PrimitiveBuildParams,
		targetElIndex: number,
		removeTargetElement: boolean,
	): void {
		if (!this.primaryKey?.startsWith("el:")) return;
		const idxA = Number(this.primaryKey.slice(3));
		const elA = this.geo.elements[idxA];
		if (!elA) return;

		const meshA = MeshBakeCache.buildEditableFromElement(elA, false);
		let meshB: MeshModelerTypes.EditableMeshData;

		if (sourceMode === "element") {
			const elB = this.geo.elements[targetElIndex];
			if (!elB || targetElIndex === idxA) {
				this.setStatus("Pick a different second element as CSG Operand B.");
				return;
			}
			const rawB = MeshBakeCache.buildEditableFromElement(elB, false);
			const makeMatrix = (el: PartCatalogLoaderTypes.PartGeometryElement): THREE.Matrix4 => {
				const p = el.pos ?? [0, 0, 0];
				const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(el.rotDeg, el.rot);
				const s = el.scale ?? [1, 1, 1];
				return new THREE.Matrix4().compose(
					new THREE.Vector3(p[0], p[1], p[2]),
					new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
					new THREE.Vector3(s[0], s[1], s[2]),
				);
			};
			const invMatA = makeMatrix(elA).invert();
			const relMat = invMatA.multiply(makeMatrix(elB));
			const vTmp = new THREE.Vector3();
			meshB = {
				name: rawB.name,
				vertices: rawB.vertices.map((v) => {
					vTmp.set(v[0], v[1], v[2]).applyMatrix4(relMat);
					return [vTmp.x, vTmp.y, vTmp.z];
				}),
				faces: rawB.faces.map((f) => ({ indices: [...f.indices] })),
			};
		} else {
			meshB = MeshModelerCore.createPrimitive(primParams);
		}

		const result = CsgBooleanEngine.performBoolean(meshA, meshB, op, `${elA.id ?? "el"}_${op}`);
		const objData = ObjCodec.serializeToObj(result, result.name);

		if (sourceMode === "element" && removeTargetElement && this.geo.elements[targetElIndex]) {
			const newIdxA = targetElIndex < idxA ? idxA - 1 : idxA;
			this.primaryKey = `el:${newIdxA}`;
			this.selectedKeys = [`el:${newIdxA}`];
		}

		this.setGeo((prev) => {
			const next = structuredClone(prev);
			const tgt = next.elements[idxA];
			if (tgt) {
				tgt.shape = "baked_obj";
				tgt.objData = objData;
				delete tgt.csgRecipe;
			}
			if (sourceMode === "element" && removeTargetElement && next.elements[targetElIndex]) {
				next.elements.splice(targetElIndex, 1);
			}
			return next;
		}, `CSG ${op}`);
		this.setStatus(`CSG ${op.toUpperCase()} baked (${result.vertices.length} verts, ${result.faces.length} faces).`);
	}

	private handleBakeElementObj(): void {
		if (!this.primaryKey?.startsWith("el:")) return;
		const idx = Number(this.primaryKey.slice(3));
		const el = this.geo.elements[idx];
		if (!el) return;
		const mesh = MeshBakeCache.buildEditableFromElement(el, false);
		const objData = ObjCodec.serializeToObj(mesh, el.label ?? el.id ?? `${this.meta.id}_el_${idx}`);
		DeveloperContentStore.saveBakedObj(`${this.meta.id}__el_${idx}.obj`, objData);
		this.setGeo((prev) => {
			const next = structuredClone(prev);
			const tgt = next.elements[idx];
			if (tgt) {
				tgt.shape = "baked_obj";
				tgt.objData = objData;
				delete tgt.csgRecipe;
			}
			return next;
		}, "Bake element OBJ");
		this.setStatus(`Baked element el:${idx} to Wavefront .OBJ and saved to IndexedDB cache!`);
	}

	private handleBakeWholePartObj(): void {
		const meshes = this.geo.elements.map((el) => MeshBakeCache.buildEditableFromElement(el, true));
		const merged = MeshModelerCore.mergeMeshes(meshes, this.meta.id);
		const objData = ObjCodec.serializeToObj(merged, this.meta.id);
		DeveloperContentStore.saveBakedObj(`${this.meta.id}__merged.obj`, objData);
		this.openExportModal(objData);
		this.setStatus(
			`Baked whole part "${this.meta.id}" (${merged.vertices.length} verts, ${merged.faces.length} tris) to .OBJ!`,
		);
	}

	private handleAddElement(shape: PartCatalogLoaderTypes.GeometryShapeKind): void {
		const newEl: PartCatalogLoaderTypes.PartGeometryElement = {
			id: `el_${Date.now().toString(36).slice(-4)}`,
			label: `Custom ${shape}`,
			layerId: this.activeLayerId,
			role: "base",
			shape,
			material: "brassPolished",
			pos: [0, 0, 0.04],
			size: shape === "box" ? [0.1, 0.1, 0.03] : undefined,
			radiusTop: shape === "cylinder" ? 0.04 : undefined,
			radiusBottom: shape === "cylinder" ? 0.04 : undefined,
			height: shape === "cylinder" ? 0.04 : undefined,
			radius: shape === "dome" || shape === "torus" ? 0.08 : undefined,
		};
		const nextIdx = this.geo.elements.length;
		const k = `el:${nextIdx}`;
		this.primaryKey = k;
		this.selectedKeys = [k];
		this.inspectorTab = "inspector";
		this.setGeo((prev) => ({ ...prev, elements: [...prev.elements, newEl] }), `Add ${shape} element`);
	}

	private handleAddSubpart(template: PartCatalogLoaderTypes.SubpartTemplateKind): void {
		const node = createDefaultSubpartNode(template, this.activeLayerId, this.meta.kind === "lamp_base");
		const nextIdx = (this.geo.subparts ?? []).length;
		const k = `sub:${nextIdx}`;
		this.primaryKey = k;
		this.selectedKeys = [k];
		this.inspectorTab = "inspector";
		this.setGeo((prev) => ({ ...prev, subparts: [...(prev.subparts ?? []), node] }), `Add ${template} subpart`);
	}

	private handleKeyDown(e: KeyboardEvent): void {
		if (!this.active) return;
		this.flyKeys.add(e.code);
		const match = KeybindManager.resolveEvent(e, { groupId: "part_editor" });
		if (!match) return;
		const act = match.binding.action;
		if (act === "axis_lock_x") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "X" ? "free" : "X";
			this.syncGizmoTransformState();
			this.syncGridCameraBar();
		} else if (act === "axis_lock_y") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "Y" ? "free" : "Y";
			this.syncGizmoTransformState();
			this.syncGridCameraBar();
		} else if (act === "axis_lock_z") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "Z" ? "free" : "Z";
			this.syncGizmoTransformState();
			this.syncGridCameraBar();
		} else if (act === "cancel_transform") {
			if (this.axisConstraint !== "free" || this.selectionMode === "marquee") {
				e.preventDefault();
				e.stopImmediatePropagation();
				this.axisConstraint = "free";
				this.selectionMode = "click";
				this.syncGizmoTransformState();
				this.syncGridCameraBar();
			}
		} else if (act === "mode_translate") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "translate";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (act === "mode_rotate") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "rotate";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (act === "mode_scale") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "scale";
			this.syncGizmoTransformState();
			this.syncToolbarVisuals();
		} else if (act === "toggle_marquee") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.selectionMode = this.selectionMode === "click" ? "marquee" : "click";
			this.syncGridCameraBar();
		} else if (act === "focus_selection") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleFocusSelection();
		} else if (act === "toggle_snap") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gridConfig = { ...this.gridConfig, snapEnabled: !this.gridConfig.snapEnabled };
			this.syncGizmoTransformState();
			this.syncGridCameraBar();
		} else if (act === "toggle_grid") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gridConfig = { ...this.gridConfig, enabled: !this.gridConfig.enabled };
			this.rebuildGrid();
			this.syncGridCameraBar();
		} else if (act === "toggle_limit_layer") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.limitSelectionToActiveLayer = !this.limitSelectionToActiveLayer;
			this.refreshAllUi();
		} else if (act === "duplicate_selected") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleDuplicateSelected();
		} else if (act === "select_all") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.selectAllEligible();
		} else if (act === "delete_selected") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleDeleteSelected();
		} else if (act === "editor_save") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleSavePart();
		} else if (act === "part_toggle_power") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.testSwitchOn = !this.testSwitchOn;
			this.switchCheck.checked = this.testSwitchOn;
			this.rebuildThreePreview();
		} else if (act === "part_toggle_cover") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.testCoverOpen = !this.testCoverOpen;
			this.coverCheck.checked = this.testCoverOpen;
			this.rebuildThreePreview();
		} else if (act === "cam_persp") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleSnapCameraView("persp");
		} else if (act === "cam_top") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleSnapCameraView("top");
		} else if (act === "cam_front") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleSnapCameraView("front");
		} else if (act === "cam_side") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.handleSnapCameraView("side");
		}
	}
}
