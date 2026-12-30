import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { EditorGridHelper, HOUSE_GRID_PRESETS } from "../../editor/EditorGridHelper";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { EditorSettings } from "../../editor/EditorSettings";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { UnifiedSceneModel } from "../../editor/UnifiedSceneModel";
import { KeybindManager } from "../../input/KeybindManager";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { GrandmaPathfinder } from "../../simulation/GrandmaPathfinder";
import { HouseLayout } from "../../simulation/HouseLayout";
import { HouseLoader } from "../../simulation/HouseLoader";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { PartSubpartUtils } from "../../simulation/PartSubpartUtils";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import { TerrainCore } from "../../terrain/TerrainCore";
import { TerrainCoreTypes } from "../../terrain/TerrainCoreTypes";
import { HouseBuilder, HouseBuildResult } from "../../world/HouseBuilder";
import { HouseMaterials, HouseMaterialPalette } from "../../world/HouseMaterials";
import { TerrainRuntimeEntry, TerrainVegetationBuilder } from "../../world/TerrainVegetationBuilder";
import { ThreeResourceDisposer } from "../../world/ThreeResourceDisposer";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { ComponentInspectorView } from "./ComponentInspectorView";
import { EditorGridCameraBarView } from "./EditorGridCameraBarView";
import { EditorLayerPanelView } from "./EditorLayerPanelView";
import { HouseDetailsInspectorState, HouseDetailsInspectorView } from "./HouseDetailsInspectorView";
import { HouseGeometryHelpers, HouseGeometryHelpersTypes } from "./HouseGeometryHelpers";
import { MapSceneHierarchyView } from "./MapSceneHierarchyView";
import { StudioUiTypes } from "./StudioUiTypes";

export interface HouseGeometryWorkspaceOptions {
	mode: "house" | "navmesh";
	initialHouseId: string;
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onHouseSaved: (bundle: HouseLoaderTypes.LoadedHouseBundle) => void;
}

type ElementCategory = HouseGeometryHelpersTypes.ElementCategory;

const CATEGORY_CHOICES: Array<[ElementCategory, string]> = [
	["terrains", "Terrain"],
	["vegetations", "Vegetation"],
	["trees", "Tree"],
	["buildingMeshes", "Building Mesh"],
	["skybox", "Skybox"],
	["walls", "Wall"],
	["ceilingsAndFloors", "Floor/Slab"],
	["windows", "Window"],
	["upperRailing", "Railing"],
	["furnishings", "Furniture"],
	["props", "3D Prop"],
	["colliders", "Collider"],
	["recommendedSlots", "Slot"],
	["rooms", "Room"],
];

export class HouseGeometryWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "house";

	private mode: "house" | "navmesh";
	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onHouseSavedCb: (bundle: HouseLoaderTypes.LoadedHouseBundle) => void;

	private houseIds: string[];
	private selectedHouseId: string;
	private bundle: HouseLoaderTypes.LoadedHouseBundle;
	private category: ElementCategory = "walls";
	private selectedIndex = 0;
	private selectedKeys: string[] = ["walls:0"];
	private lastClickedKey: string | null = "walls:0";
	private selectionMode: EditorCoreTypes.EditorSelectionMode = "click";
	private activeLayerId = "structure";
	private limitSelectionToActiveLayer = false;

	private gizmoMode: "translate" | "rotate" | "scale" = "translate";
	private axisConstraint: EditorCoreTypes.EditorAxisConstraint = "free";
	private gridConfig: EditorCoreTypes.EditorGridConfig;
	private cameraState: EditorCoreTypes.EditorCameraState = {
		mode: "orbit_fixed",
		fixedOrigin: [0, 1.4, 0],
		showOriginGizmo: true,
		flySpeed: 6.5,
	};
	private sidePanelTab: "hierarchy" | "layers" = "hierarchy";
	private rightInspectorTab: "components" | "details" = "components";
	private showColliders = true;
	private statusMsg = "Click or Box-Select geometry. Drag gizmo handles smoothly; X/Y/Z locks axis.";
	private hoveredHudInfo = "Hover viewport object to inspect";
	private liveTransformReadout: EditorCoreTypes.EditorTransformReadout | null = null;
	private selectedAddPropId: string;

	private terrainToolMode: "object" | "node" | "sculpt" | "paint" = "object";
	private terrainSculptBrush: TerrainCoreTypes.TerrainBrushTool = "raise";
	private terrainBrushRadius = 3.0;
	private terrainBrushStrength = 0.18;
	private terrainBrushTargetHeight = 0.4;
	private terrainNodeCol = 0;
	private terrainNodeRow = 0;
	private terrainPaintTextureId = "tex_dirt";
	private terrainPaintOpacity = 0.85;

	private selectedNodeId: string | null = null;
	private connectSourceNodeId: string | null = null;
	private placeOnFloorClick = false;
	private testPathPoints: Array<{ x: number; y: number; z: number }> = [];

	private active = false;
	private disposed = false;
	private isTransforming = false;
	private terrainBrushDragging = false;
	private terrainWorking: { idx: number; terrain: TerrainCoreTypes.TerrainDef; dirtyPaint: boolean } | null = null;
	private dragSnapshot: {
		primaryKey: string;
		startPos: THREE.Vector3;
		siblingStarts: Map<string, THREE.Vector3>;
	} | null = null;
	private readonly flyKeys = new Set<string>();

	private threeCtx: {
		renderer: THREE.WebGLRenderer;
		scene: THREE.Scene;
		camera: THREE.PerspectiveCamera;
		orbit: OrbitControls;
		transform: TransformControls;
		palette: HouseMaterialPalette;
		houseGroup: THREE.Group;
		colliderGroup: THREE.Group;
		navGroup: THREE.Group;
		selectionGroup: THREE.Group;
		gridGroup: THREE.Group;
		pivotGizmo: THREE.Group;
		brushCursorRing: THREE.Mesh;
		nodeMarkerMesh: THREE.Mesh;
		builtHouseResult: HouseBuildResult | null;
		elementMeshes: Map<string, THREE.Object3D>;
		navNodeMeshes: Map<string, THREE.Mesh>;
		floorPickMeshes: THREE.Object3D[];
		terrainEntries: TerrainRuntimeEntry[];
		billboardObjects: THREE.Object3D[];
		onResize: () => void;
		resumeLoop: () => void;
		cleanup: () => void;
	} | null = null;

	// UI Elements
	private readonly houseSelect: HTMLSelectElement;
	private readonly mapIdInput: HTMLInputElement;
	private readonly mapNameInput: HTMLInputElement;
	private readonly gizmoStripEl: HTMLElement;
	private readonly gizmoBtns = new Map<"translate" | "rotate" | "scale", HTMLButtonElement>();
	private readonly showCollidersChk: HTMLInputElement;
	private readonly collidersLabelEl: HTMLSpanElement;
	private readonly autoColliderBtn: HTMLButtonElement;
	private readonly gridCameraBar: EditorGridCameraBarView;

	private readonly houseLeftBody: HTMLElement;
	private readonly navLeftBody: HTMLElement;
	private readonly sideHierarchyBtn: HTMLButtonElement;
	private readonly sideLayersBtn: HTMLButtonElement;
	private readonly addCategorySelect: HTMLSelectElement;
	private readonly addPropSelect: HTMLSelectElement;
	private readonly hierarchyView: MapSceneHierarchyView;
	private readonly layerView: EditorLayerPanelView;
	private readonly navStatsEl: HTMLSpanElement;
	private readonly navDropFloorChk: HTMLInputElement;
	private readonly navNodeListEl: HTMLElement;

	private readonly canvasHostEl: HTMLElement;
	private readonly marqueeBoxEl: HTMLElement;
	private readonly hudSelEl: HTMLSpanElement;
	private readonly hudLayerEl: HTMLSpanElement;
	private readonly hudTransformEl: HTMLElement;
	private readonly hudHoverEl: HTMLElement;
	private readonly hudStatusEl: HTMLElement;

	private readonly rightAsideEl: HTMLElement;
	private readonly houseRightPane: HTMLElement;
	private readonly navRightPane: HTMLElement;
	private readonly inspTabComponentsBtn: HTMLButtonElement;
	private readonly inspTabDetailsBtn: HTMLButtonElement;
	private readonly componentInspectorView: ComponentInspectorView;
	private readonly detailsInspectorHost: HTMLElement;
	private readonly detailsInspectorView: HouseDetailsInspectorView;

	private readonly jsonDialogEl: HTMLElement;
	private readonly jsonTitleEl: HTMLElement;
	private readonly jsonTextareaEl: HTMLTextAreaElement;

	private readonly unsubscribeSettings: () => void;
	private readonly unsubscribeKeybinds: () => void;
	private readonly onKeyDownHandler: (e: KeyboardEvent) => void;
	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: HouseGeometryWorkspaceOptions) {
		this.mode = opts.mode;
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onHouseSavedCb = opts.onHouseSaved;

		this.houseIds = HouseLoader.listHouseIds();
		this.selectedHouseId = opts.initialHouseId;
		const loaded = HouseLoader.loadHouse(opts.initialHouseId);
		this.bundle = {
			...loaded,
			geometry: {
				...loaded.geometry,
				layers: EditorLayerUtils.ensureHouseLayers(loaded.geometry.layers),
			},
		};
		this.selectedNodeId = this.bundle.meta.navMesh?.nodes[0]?.id ?? null;
		this.selectedAddPropId = Object.keys(ElectricalCatalog.PROPS)[0] ?? "pine_tree";

		const prefs = EditorSettings.get();
		this.gridConfig = {
			...EditorGridHelper.createDefaultHouseGridConfig(),
			enabled: prefs.gridVisible,
			snapEnabled: prefs.defaultSnapEnabled,
			rotationSnapDeg: prefs.defaultRotSnapDeg,
		};

		// Top Toolbar
		this.houseSelect = DomBuilder.el("select", {
			testId: "house-editor-select",
			className: "aqua-select py-0.5 text-[10px] font-semibold",
			onChange: () => this.switchHouse(this.houseSelect.value),
		});
		this.mapIdInput = DomBuilder.el("input", {
			type: "text",
			ariaLabel: "Map ID",
			value: this.bundle.meta.id,
			className: "aqua-input w-24 font-mono text-[10px]",
			onInput: () => {
				this.mutateBundle((draft) => {
					draft.meta.id = this.mapIdInput.value;
				}, "Rename Map ID", "map:id");
			},
		});
		this.mapNameInput = DomBuilder.el("input", {
			type: "text",
			ariaLabel: "Map Name",
			value: this.bundle.meta.name,
			className: "aqua-input w-44 text-[10px]",
			onInput: () => {
				this.mutateBundle((draft) => {
					draft.meta.name = this.mapNameInput.value;
				}, "Rename Map Name", "map:name");
			},
		});

		this.gizmoStripEl = DomBuilder.el("div", {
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
				testId: `btn-gizmo-${gm}`,
				onClick: () => {
					this.gizmoMode = gm;
					this.syncTransformControlsConfig();
					this.syncToolbarVisuals();
				},
			});
			this.gizmoBtns.set(gm, b);
			this.gizmoStripEl.appendChild(b);
		}

		this.showCollidersChk = DomBuilder.el("input", {
			type: "checkbox",
			testId: "toggle-show-colliders",
			checked: this.showColliders,
			className: "aqua-checkbox",
			onChange: () => {
				this.showColliders = this.showCollidersChk.checked;
				this.rebuildThreePreview();
				this.emitStatus();
			},
		});
		this.collidersLabelEl = DomBuilder.el("span", {
			text: `Colliders (${this.bundle.geometry.colliders.length})`,
		});
		this.autoColliderBtn = DomBuilder.createAquaButton({
			label: "Auto Colliders",
			icon: "shield",
			size: "xs",
			testId: "btn-autogen-colliders",
			onClick: () => this.handleAutoGenerateColliders(),
		});

		const topBar = DomBuilder.el(
			"div",
			{
				className:
					"flex flex-wrap items-center justify-between gap-1 border-b border-[#b4bcc9] bg-gradient-to-b from-[#f4f6f9] to-[#e4e8ef] px-1.5 py-0.5 text-[10px]",
			},
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-1" },
				this.houseSelect,
				this.mapIdInput,
				this.mapNameInput,
				this.gizmoStripEl,
			),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-1" },
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row rounded border border-[#c6cdd8] bg-white px-1.5 py-0.5" },
					this.showCollidersChk,
					AquaIcons.create("box", "h-3 w-3 text-[#15803d]"),
					this.collidersLabelEl,
				),
				this.autoColliderBtn,
				DomBuilder.createAquaButton({
					label: "Save Map",
					icon: "save",
					variant: "primary",
					size: "xs",
					testId: "btn-save-house",
					onClick: () => this.handleSaveHouse(),
				}),
				DomBuilder.createAquaButton({
					label: "JSON",
					icon: "download",
					size: "xs",
					onClick: () => this.openJsonModal(JSON.stringify(this.bundle, null, "\t")),
				}),
			),
		);

		this.gridCameraBar = new EditorGridCameraBarView(
			{
				gridConfig: this.gridConfig,
				gridPresets: HOUSE_GRID_PRESETS,
				cameraState: this.cameraState,
				selectionMode: this.selectionMode,
				axisConstraint: this.axisConstraint,
				activeKeybindGroup: KeybindManager.getActiveGroupId(),
				activeKeybindLayers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
			},
			{
				onChangeGridConfig: (next) => {
					this.gridConfig = next;
					this.rebuildGrid();
					this.syncTransformControlsConfig();
					this.syncGridCameraBar();
				},
				onChangeCameraState: (next) => {
					this.cameraState = next;
					this.syncCameraControlsState();
					this.syncGridCameraBar();
					KeybindManager.setRuntimeLayerEnabled("editor_fly_cam", next.mode === "fly_wasd");
				},
				onSnapCameraView: (preset) => this.handleSnapCameraView(preset),
				onSetPivotToSelection: () => {
					const c = HouseGeometryHelpers.getItemWorldCenter(
						this.bundle,
						this.category,
						this.selectedIndex,
					);
					this.cameraState = {
						...this.cameraState,
						fixedOrigin: [
							HouseGeometryHelpers.clampNum(c.x),
							HouseGeometryHelpers.clampNum(c.y),
							HouseGeometryHelpers.clampNum(c.z),
						],
					};
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				},
				onResetPivot: () => {
					this.cameraState = { ...this.cameraState, fixedOrigin: [0, 1.4, 0] };
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				},
				onChangeSelectionMode: (mode) => {
					this.selectionMode = mode;
					this.syncGridCameraBar();
				},
				onChangeAxisConstraint: (axis) => {
					this.axisConstraint = axis;
					this.syncTransformControlsConfig();
					this.syncGridCameraBar();
					this.syncHudText();
				},
			},
		);

		// Left Sidebar: Hierarchy & Layers / NavMesh Graph
		this.sideHierarchyBtn = DomBuilder.createAquaButton({
			label: "Hierarchy",
			icon: "list-tree",
			variant: "segmented",
			size: "xs",
			testId: "house-side-tab-hierarchy",
			onClick: () => {
				this.sidePanelTab = "hierarchy";
				this.refreshLeftSidebarMode();
			},
		});
		this.sideLayersBtn = DomBuilder.createAquaButton({
			label: "Layers",
			icon: "layers",
			variant: "segmented",
			size: "xs",
			testId: "house-side-tab-layers",
			onClick: () => {
				this.sidePanelTab = "layers";
				this.refreshLeftSidebarMode();
			},
		});

		this.addCategorySelect = DomBuilder.el(
			"select",
			{
				testId: "select-house-add-category",
				className: "aqua-select min-w-0 flex-1 text-[10px]",
				onChange: () => {
					this.category = this.addCategorySelect.value as ElementCategory;
					this.addPropSelect.hidden = this.category !== "props";
					this.refreshDetailsInspector();
					this.rebuildThreePreview();
					this.syncHudText();
					this.emitStatus();
				},
			},
			...CATEGORY_CHOICES.map(([val, lbl]) => DomBuilder.el("option", { value: val, text: lbl })),
		);

		const propList = Object.values(ElectricalCatalog.PROPS);
		this.addPropSelect = DomBuilder.el(
			"select",
			{
				testId: "select-add-prop-type",
				hidden: true,
				className: "aqua-select max-w-[82px] text-[10px]",
				onChange: () => {
					this.selectedAddPropId = this.addPropSelect.value;
				},
			},
			...propList.map((p) => DomBuilder.el("option", { value: p.id, text: p.name })),
		);

		this.hierarchyView = new MapSceneHierarchyView(
			{
				bundle: this.bundle,
				layers: this.getLayers(),
				activeLayerId: this.activeLayerId,
				limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
				items: [],
				selectedKeys: this.selectedKeys,
				primaryKey: this.getPrimaryKey(),
			},
			{
				onOpenInspector: () => {
					this.rightInspectorTab = "components";
					this.refreshRightInspectorMode();
				},
				onSelectItem: (key, mods) => this.handleHierarchySelectItem(key, mods),
				onSelectAll: () => this.selectAllEligible(),
				onInvertSelection: () => this.invertEligibleSelection(),
				onDeselectAll: () => this.setSelectedKeys([]),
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
				selectedCount: this.selectedKeys.length,
			},
			{
				onSelectActiveLayer: (id) => {
					this.activeLayerId = id;
					this.setStatus(`Active Layer set to "${id}".`);
					this.refreshLeftAndHud();
				},
				onToggleLimitToActiveLayer: (limit) => {
					this.limitSelectionToActiveLayer = limit;
					this.refreshLeftAndHud();
				},
				onToggleLayerVisible: (id) => {
					this.mutateBundle((draft) => {
						draft.geometry.layers = EditorLayerUtils.ensureHouseLayers(draft.geometry.layers).map((l) =>
							l.id === id ? { ...l, visible: !l.visible } : l,
						);
					}, "Toggle Layer Visibility");
				},
				onToggleLayerLocked: (id) => {
					this.mutateBundle((draft) => {
						draft.geometry.layers = EditorLayerUtils.ensureHouseLayers(draft.geometry.layers).map((l) =>
							l.id === id ? { ...l, locked: !l.locked } : l,
						);
					}, "Toggle Layer Lock");
				},
				onCreateLayer: (idInput, labelInput) => {
					const res = EditorLayerUtils.createLayer(this.getLayers(), idInput, labelInput);
					this.activeLayerId = res.created.id;
					this.mutateBundle((draft) => {
						draft.geometry.layers = res.nextLayers;
					}, "Create Layer");
					this.setStatus(`Created layer "${res.created.label}" (${res.created.id}).`);
				},
				onEditLayer: (targetId, patch) => {
					let errOut: string | undefined;
					let resolved = targetId;
					const curLayers = this.getLayers();
					const testRes = EditorLayerUtils.updateLayer(curLayers, targetId, patch, () => {});
					if (testRes.error) return { error: testRes.error };
					this.mutateBundle((draft) => {
						const dl = EditorLayerUtils.ensureHouseLayers(draft.geometry.layers);
						const res = EditorLayerUtils.updateLayer(dl, targetId, patch, (oldId, newId) =>
							HouseGeometryHelpers.migrateBundleLayerIds(draft, oldId, newId),
						);
						if (res.error) {
							errOut = res.error;
							return;
						}
						resolved = res.resolvedId;
						draft.geometry.layers = res.nextLayers;
					}, "Edit Layer");
					if (errOut) return { error: errOut };
					if (this.activeLayerId === targetId && resolved !== targetId) {
						this.activeLayerId = resolved;
					}
					this.setStatus(`Updated layer "${resolved}".`);
					return {};
				},
				onDeleteLayer: (deleteId) => {
					let fallback = this.activeLayerId;
					this.mutateBundle((draft) => {
						const curLayers = EditorLayerUtils.ensureHouseLayers(draft.geometry.layers);
						const res = EditorLayerUtils.deleteLayer(curLayers, deleteId, (oldId, fbId) =>
							HouseGeometryHelpers.migrateBundleLayerIds(draft, oldId, fbId),
						);
						if (res.error) return;
						fallback = res.fallbackId;
						draft.geometry.layers = res.nextLayers;
					}, "Delete Layer");
					if (this.activeLayerId === deleteId) {
						this.activeLayerId = fallback;
					}
					this.setStatus(`Deleted layer "${deleteId}"; reassigned items to "${fallback}".`);
				},
				onAssignSelectedToLayer: (layerId) => this.handleAssignKeysToLayer(this.selectedKeys, layerId),
				onSelectAllInLayer: (layerId) => {
					const items = this.getHierarchyItems();
					const inLayer = items.filter((it) => it.layerId === layerId).map((it) => it.key);
					if (inLayer.length > 0) {
						this.applyPrimarySelection(inLayer[0], inLayer);
						this.setStatus(`Selected ${inLayer.length} object(s) in layer "${layerId}".`);
					}
				},
			},
		);

		this.houseLeftBody = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col gap-1" },
			DomBuilder.el("div", { className: "flex items-center gap-0.5" }, this.sideHierarchyBtn, this.sideLayersBtn),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-0.5 border-b border-[#d0d5df] pb-1" },
				this.addCategorySelect,
				this.addPropSelect,
				DomBuilder.createAquaButton({
					label: "Add",
					icon: "plus",
					variant: "primary",
					size: "xs",
					testId: "btn-add-house-el",
					onClick: () => this.handleAddElement(),
				}),
			),
			this.hierarchyView.root,
			this.layerView.root,
		);

		this.navStatsEl = DomBuilder.el("span", {
			testId: "navmesh-stats",
			className: "font-mono text-[10px] font-bold text-[#1b50b5]",
			text: "0n · 0e",
		});
		this.navDropFloorChk = DomBuilder.el("input", {
			type: "checkbox",
			checked: this.placeOnFloorClick,
			className: "aqua-checkbox",
			onChange: () => {
				this.placeOnFloorClick = this.navDropFloorChk.checked;
			},
		});
		this.navNodeListEl = DomBuilder.el("div", {
			className:
				"min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded border border-[#b8c0cd] bg-white p-1",
		});
		this.navLeftBody = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col gap-1", hidden: true },
			DomBuilder.el(
				"div",
				{ className: "studio-card space-y-1 p-1.5" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "text-[10px] font-bold text-[#181c22]", text: "NavMesh Graph" }),
					this.navStatsEl,
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.createAquaButton({
						label: "Generate",
						variant: "primary",
						size: "xs",
						testId: "btn-generate-navmesh",
						onClick: () => this.handleGenerateNavMesh(),
					}),
					DomBuilder.createAquaButton({
						label: "Clear",
						variant: "danger",
						size: "xs",
						testId: "btn-clear-navmesh",
						onClick: () => this.handleClearNavMesh(),
					}),
					DomBuilder.createAquaButton({
						label: "+ Node",
						icon: "plus",
						size: "xs",
						onClick: () => this.handleAddNavNode(),
					}),
					DomBuilder.createAquaButton({
						label: "Test A*",
						icon: "route",
						size: "xs",
						testId: "btn-test-navpath",
						onClick: () => this.handleTestNavMeshPath(),
					}),
				),
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row text-[9.5px] text-[#333c4a]" },
					this.navDropFloorChk,
					DomBuilder.el("span", { text: "Drop node on floor click" }),
				),
			),
			this.navNodeListEl,
		);

		const leftAsideEl = DomBuilder.el(
			"aside",
			{
				testId: "house-left-hierarchy",
				className:
					"flex h-full min-h-0 w-60 shrink-0 flex-col gap-1 overflow-hidden rounded border border-[#b4bcc9] bg-[#eef1f6] p-1",
			},
			this.houseLeftBody,
			this.navLeftBody,
		);

		// Center 3D Viewport
		this.canvasHostEl = DomBuilder.el("div", {
			testId: "house-editor-canvas-host",
			className: "h-full w-full",
		});
		this.marqueeBoxEl = DomBuilder.el("div", {
			hidden: true,
			className: "pointer-events-none absolute border border-[#3b88f2] bg-[#3b88f2]/20",
		});
		this.hudSelEl = DomBuilder.el("span", { className: "font-bold text-[#ffd27a]" });
		this.hudLayerEl = DomBuilder.el("span", { className: "text-[#8dd0ff]" });
		this.hudTransformEl = DomBuilder.el("div", { className: "text-[9px] text-[#e2e8f0]" });
		this.hudHoverEl = DomBuilder.el("div", { className: "text-[9px] text-[#94a3b8]" });
		this.hudStatusEl = DomBuilder.el("div", {
			className:
				"pointer-events-none absolute bottom-1 left-1 rounded border border-[#475569] bg-[#0f172a]/85 px-1.5 py-0.5 text-[9px] text-[#e2e8f0]",
			text: this.statusMsg,
		});

		const centerViewportEl = DomBuilder.el(
			"div",
			{
				className:
					"relative min-h-[360px] min-w-0 flex-1 overflow-hidden rounded border border-[#9aa2af] bg-[#0b1017]",
			},
			this.canvasHostEl,
			this.marqueeBoxEl,
			DomBuilder.el(
				"div",
				{ className: "pointer-events-none absolute left-1 top-1 flex flex-col gap-0.5" },
				DomBuilder.el(
					"div",
					{
						testId: "house-editor-info-hud",
						className:
							"rounded border border-[#475569]/90 bg-[#0f172a]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#f1f5f9]",
					},
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1" },
						this.hudSelEl,
						DomBuilder.el("span", { text: "·" }),
						this.hudLayerEl,
					),
					this.hudTransformEl,
					this.hudHoverEl,
				),
			),
			this.hudStatusEl,
		);

		// Right Conditional Inspector
		this.inspTabComponentsBtn = DomBuilder.createAquaButton({
			label: "Components",
			icon: "sliders",
			variant: "segmented",
			size: "xs",
			testId: "house-insp-tab-components",
			onClick: () => {
				this.rightInspectorTab = "components";
				this.refreshRightInspectorMode();
			},
		});
		this.inspTabDetailsBtn = DomBuilder.createAquaButton({
			label: "Tools & Raw",
			icon: "box",
			variant: "segmented",
			size: "xs",
			testId: "house-insp-tab-details",
			onClick: () => {
				this.rightInspectorTab = "details";
				this.refreshRightInspectorMode();
			},
		});

		this.componentInspectorView = new ComponentInspectorView(
			{
				entities: UnifiedSceneModel.extractFromMap(this.bundle),
				selectedKeys: this.selectedKeys,
				targetKind: "map",
			},
			(nextEntities, actionLabel) => {
				const nextBundle = UnifiedSceneModel.applyToMap(this.bundle, nextEntities);
				this.applyNextBundle(nextBundle, actionLabel);
			},
		);
		this.componentInspectorView.root.className = "flex min-h-0 flex-1 flex-col overflow-y-auto";

		this.detailsInspectorView = new HouseDetailsInspectorView(this.buildDetailsState(), {
			onUpdateBundle: (mutator, label, mergeKey) => this.mutateBundle(mutator, label, mergeKey),
			onSelectKey: (key) => this.applyPrimarySelection(key),
			onStatusMsg: (msg) => this.setStatus(msg),
			onChangeTerrainToolMode: (m) => {
				this.terrainToolMode = m;
				this.refreshDetailsInspector();
				this.rebuildThreePreview();
			},
			onChangeTerrainSculptBrush: (b) => {
				this.terrainSculptBrush = b;
				this.refreshDetailsInspector();
			},
			onChangeTerrainBrushRadius: (r) => {
				this.terrainBrushRadius = r;
			},
			onChangeTerrainBrushStrength: (s) => {
				this.terrainBrushStrength = s;
			},
			onChangeTerrainBrushTargetHeight: (h) => {
				this.terrainBrushTargetHeight = h;
			},
			onChangeTerrainNodeCol: (col) => {
				this.terrainNodeCol = col;
				this.refreshDetailsInspector();
				this.rebuildThreePreview();
			},
			onChangeTerrainNodeRow: (row) => {
				this.terrainNodeRow = row;
				this.refreshDetailsInspector();
				this.rebuildThreePreview();
			},
			onChangeTerrainPaintTextureId: (texId) => {
				this.terrainPaintTextureId = texId;
			},
			onChangeTerrainPaintOpacity: (opacity) => {
				this.terrainPaintOpacity = opacity;
			},
			onDeleteSelectedNavNode: () => this.handleDeleteSelectedNavNode(),
			onToggleConnectSourceNode: (nodeId) => {
				this.connectSourceNodeId = this.connectSourceNodeId === nodeId ? null : nodeId;
				this.refreshDetailsInspector();
				this.rebuildThreePreview();
			},
		});
		this.detailsInspectorHost = DomBuilder.el(
			"div",
			{
				className:
					"min-h-0 flex-1 overflow-y-auto rounded border border-[#c6cdd8] bg-white p-1.5",
			},
			this.detailsInspectorView.root,
		);

		this.houseRightPane = DomBuilder.el(
			"div",
			{ className: "flex h-full min-h-0 flex-col gap-1" },
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between gap-1 border-b border-[#d0d5df] pb-1" },
				DomBuilder.el("div", { className: "flex gap-0.5" }, this.inspTabComponentsBtn, this.inspTabDetailsBtn),
				DomBuilder.createAquaButton({
					label: "Deselect",
					size: "xs",
					testId: "house-insp-deselect",
					onClick: () => this.setSelectedKeys([]),
				}),
			),
			this.componentInspectorView.root,
			this.detailsInspectorHost,
		);

		this.navRightPane = DomBuilder.el("div", {
			className:
				"min-h-0 flex-1 overflow-y-auto rounded border border-[#c6cdd8] bg-white p-1.5",
			hidden: true,
		});

		this.rightAsideEl = DomBuilder.el(
			"aside",
			{
				testId: "house-right-inspector",
				className:
					"flex h-full min-h-0 w-72 shrink-0 flex-col overflow-y-auto rounded border border-[#b4bcc9] bg-[#eef1f6] p-1",
			},
			this.houseRightPane,
			this.navRightPane,
		);

		// JSON Modal
		this.jsonTitleEl = DomBuilder.el("span", {
			className: "font-mono text-[10px] font-semibold text-[#333c4a]",
		});
		this.jsonTextareaEl = DomBuilder.el("textarea", {
			attrs: { readonly: "true" },
			className: "studio-code-area h-80 w-full",
		});
		this.jsonDialogEl = DomBuilder.el("div", { hidden: true, className: "aqua-overlay-backdrop" });
		const jsonWin = DomBuilder.createAquaWindow({
			title: "Exported House JSON",
			icon: "code",
			maxWidth: "680px",
			onClose: () => {
				this.jsonDialogEl.hidden = true;
			},
		});
		jsonWin.bodyEl.className = "aqua-window-body space-y-2 p-3";
		jsonWin.bodyEl.append(this.jsonTitleEl, this.jsonTextareaEl);
		this.jsonDialogEl.appendChild(jsonWin.root);

		const mainRow = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 gap-1 p-1" },
			leftAsideEl,
			centerViewportEl,
			this.rightAsideEl,
		);

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-shell relative flex h-full min-h-0 flex-col" },
			topBar,
			this.gridCameraBar.root,
			mainRow,
			this.jsonDialogEl,
		);

		// Subscriptions & Three.js init
		this.unsubscribeSettings = EditorSettings.subscribe(() => {
			const p = EditorSettings.get();
			this.gridConfig = {
				...this.gridConfig,
				enabled: p.gridVisible,
				snapEnabled: p.defaultSnapEnabled,
				rotationSnapDeg: p.defaultRotSnapDeg,
			};
			this.rebuildGrid();
			this.syncTransformControlsConfig();
			this.syncGridCameraBar();
		});
		this.unsubscribeKeybinds = KeybindManager.subscribe(() => this.syncGridCameraBar());

		this.onKeyDownHandler = (e: KeyboardEvent) => this.handleWindowKeyDown(e);
		window.addEventListener("keydown", this.onKeyDownHandler, true);

		this.initThreeViewport();
		this.rebuildGrid();
		this.syncTransformControlsConfig();
		this.syncCameraControlsState();
		this.refreshAllUi();
		this.rebuildThreePreview();

		this.handle = this.createWorkspaceHandle();
	}

	private getLayers(): EditorCoreTypes.EditorLayerDef[] {
		return EditorLayerUtils.ensureHouseLayers(this.bundle.geometry.layers);
	}

	private getPrimaryKey(): string {
		return HouseGeometryHelpers.makeItemKey(this.category, this.selectedIndex);
	}

	private getHierarchyItems(): StudioUiTypes.HierarchyItem[] {
		return HouseGeometryHelpers.buildHierarchyItems(this.bundle, this.getLayers());
	}

	private buildDetailsState(): HouseDetailsInspectorState {
		return {
			mode: this.mode,
			bundle: this.bundle,
			layers: this.getLayers(),
			category: this.category,
			selectedIndex: this.selectedIndex,
			terrainToolMode: this.terrainToolMode,
			terrainSculptBrush: this.terrainSculptBrush,
			terrainBrushRadius: this.terrainBrushRadius,
			terrainBrushStrength: this.terrainBrushStrength,
			terrainBrushTargetHeight: this.terrainBrushTargetHeight,
			terrainNodeCol: this.terrainNodeCol,
			terrainNodeRow: this.terrainNodeRow,
			terrainPaintTextureId: this.terrainPaintTextureId,
			terrainPaintOpacity: this.terrainPaintOpacity,
			selectedNodeId: this.selectedNodeId,
			connectSourceNodeId: this.connectSourceNodeId,
		};
	}

	private applyNextBundle(
		next: HouseLoaderTypes.LoadedHouseBundle,
		label = "Edit Map/NavMesh",
		mergeKey?: string,
	): void {
		const prev = this.bundle;
		if (next === prev) return;
		this.bundle = next;
		if (this.history && !this.history.isReplaying()) {
			const snapBefore = prev;
			const snapAfter = next;
			const tab: StudioBridgeTypes.StudioWorkspaceId = this.mode === "navmesh" ? "navmesh" : "house";
			this.history.push({
				tab,
				label: `${label} (${next.meta.id})`,
				mergeKey: mergeKey ?? `${tab}:bundle:${prev.meta.id}`,
				undo: () => {
					this.bundle = snapBefore;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
				redo: () => {
					this.bundle = snapAfter;
					this.refreshAllUi();
					this.rebuildThreePreview();
				},
			});
		}
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	private mutateBundle(
		mutator: (draft: HouseLoaderTypes.LoadedHouseBundle) => HouseLoaderTypes.LoadedHouseBundle | void,
		label = "Edit Map/NavMesh",
		mergeKey?: string,
	): void {
		const draft = structuredClone(this.bundle);
		const returned = mutator(draft);
		this.applyNextBundle(returned ?? draft, label, mergeKey);
	}

	private setStatus(msg: string): void {
		this.statusMsg = msg;
		DomBuilder.setText(this.hudStatusEl, msg);
		this.emitStatus();
	}

	private openJsonModal(text: string): void {
		DomBuilder.setText(this.jsonTitleEl, `Map: ${this.bundle.meta.id}`);
		this.jsonTextareaEl.value = text;
		this.jsonDialogEl.hidden = false;
	}

	public setMode(nextMode: "house" | "navmesh"): void {
		if (this.mode === nextMode) return;
		this.mode = nextMode;
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	public openHouseId(id: string): void {
		this.switchHouse(id);
	}

	public applyExternalTool(tool: string): void {
		if (tool === "select") {
			this.selectionMode = "click";
			this.syncGridCameraBar();
		} else if (tool === "move") {
			this.gizmoMode = "translate";
			this.syncTransformControlsConfig();
			this.syncToolbarVisuals();
		} else if (tool === "rotate") {
			this.gizmoMode = "rotate";
			this.syncTransformControlsConfig();
			this.syncToolbarVisuals();
		} else if (tool === "scale") {
			this.gizmoMode = "scale";
			this.syncTransformControlsConfig();
			this.syncToolbarVisuals();
		} else if (tool === "terrain") {
			this.category = "terrains";
			this.selectedIndex = 0;
			this.selectedKeys = ["terrains:0"];
			this.rightInspectorTab = "details";
			this.terrainToolMode = "sculpt";
			this.refreshAllUi();
			this.rebuildThreePreview();
		}
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (active) {
			KeybindManager.setActiveGroup("house_editor");
			KeybindManager.setRuntimeLayerEnabled("editor_fly_cam", this.cameraState.mode === "fly_wasd");
			if (this.threeCtx) {
				window.requestAnimationFrame(() => {
					this.threeCtx?.onResize();
					this.threeCtx?.resumeLoop();
				});
			}
			this.emitStatus();
		} else {
			this.flyKeys.clear();
			KeybindManager.clearRuntimeLayerOverride("editor_fly_cam");
		}
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	private switchHouse(id: string): void {
		const loaded = HouseLoader.loadHouse(id);
		this.bundle = {
			...loaded,
			geometry: {
				...loaded.geometry,
				layers: EditorLayerUtils.ensureHouseLayers(loaded.geometry.layers),
			},
		};
		this.houseIds = HouseLoader.listHouseIds();
		this.selectedHouseId = id;
		this.activeLayerId = this.getLayers()[0]?.id ?? "structure";
		this.category = "walls";
		this.selectedIndex = 0;
		this.selectedKeys = ["walls:0"];
		this.lastClickedKey = "walls:0";
		this.selectedNodeId = this.bundle.meta.navMesh?.nodes[0]?.id ?? null;
		this.connectSourceNodeId = null;
		this.testPathPoints = [];
		this.statusMsg = `Loaded house "${this.bundle.meta.name}" (${id}).`;
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	private applyPrimarySelection(key: string, nextMultiKeys?: string[]): void {
		const parsed = HouseGeometryHelpers.parseItemKey(key);
		if (!parsed) return;
		this.category = parsed.category;
		this.selectedIndex = parsed.idx;
		this.selectedKeys = nextMultiKeys ?? [key];
		this.lastClickedKey = key;
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	private setSelectedKeys(keys: string[]): void {
		this.selectedKeys = keys;
		this.refreshAllUi();
		this.rebuildThreePreview();
	}

	private handleHierarchySelectItem(key: string, mods: StudioUiTypes.LayerSelectModifiers): void {
		const items = this.getHierarchyItems();
		const layers = this.getLayers();
		const item = items.find((i) => i.key === key);
		if (
			item &&
			!EditorLayerUtils.isItemSelectable(
				item.layerId,
				layers,
				this.activeLayerId,
				this.limitSelectionToActiveLayer,
			)
		) {
			this.setStatus(
				`Blocked: item is in layer "${item.layerId}" (locked/hidden or filtered to active layer "${this.activeLayerId}").`,
			);
			return;
		}
		if (mods.shift && this.lastClickedKey) {
			const aIdx = items.findIndex((i) => i.key === this.lastClickedKey);
			const bIdx = items.findIndex((i) => i.key === key);
			if (aIdx !== -1 && bIdx !== -1) {
				const lo = Math.min(aIdx, bIdx);
				const hi = Math.max(aIdx, bIdx);
				const rangeKeys = items
					.slice(lo, hi + 1)
					.filter((i) =>
						EditorLayerUtils.isItemSelectable(
							i.layerId,
							layers,
							this.activeLayerId,
							this.limitSelectionToActiveLayer,
						),
					)
					.map((i) => i.key);
				this.applyPrimarySelection(key, Array.from(new Set([...this.selectedKeys, ...rangeKeys])));
				return;
			}
		}
		if (mods.ctrl) {
			const exists = this.selectedKeys.includes(key);
			const nextList = exists
				? this.selectedKeys.filter((k) => k !== key)
				: [...this.selectedKeys, key];
			this.applyPrimarySelection(key, nextList.length > 0 ? nextList : [key]);
			return;
		}
		this.applyPrimarySelection(key);
	}

	private selectAllEligible(): void {
		const layers = this.getLayers();
		const eligible = this.getHierarchyItems()
			.filter((it) =>
				EditorLayerUtils.isItemSelectable(
					it.layerId,
					layers,
					this.activeLayerId,
					this.limitSelectionToActiveLayer,
				),
			)
			.map((it) => it.key);
		if (eligible.length > 0) {
			this.applyPrimarySelection(eligible[0], eligible);
		}
	}

	private invertEligibleSelection(): void {
		const layers = this.getLayers();
		const sel = new Set(this.selectedKeys);
		const inverted = this.getHierarchyItems()
			.filter(
				(it) =>
					!sel.has(it.key) &&
					EditorLayerUtils.isItemSelectable(
						it.layerId,
						layers,
						this.activeLayerId,
						this.limitSelectionToActiveLayer,
					),
			)
			.map((it) => it.key);
		if (inverted.length > 0) {
			this.applyPrimarySelection(inverted[0], inverted);
		} else {
			this.setSelectedKeys([]);
		}
	}

	private handleSnapCameraView(preset: EditorCoreTypes.EditorCameraViewPreset): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		const pivot = this.cameraState.fixedOrigin;
		const origin = new THREE.Vector3(pivot[0], pivot[1], pivot[2]);
		if (preset === "top") {
			ctx.camera.position.set(origin.x, origin.y + 18, origin.z + 0.01);
		} else if (preset === "front") {
			ctx.camera.position.set(origin.x, origin.y + 1.2, origin.z + 17);
		} else if (preset === "side") {
			ctx.camera.position.set(origin.x + 17, origin.y + 1.2, origin.z);
		} else {
			ctx.camera.position.set(origin.x + 11, origin.y + 8.6, origin.z + 12);
		}
		ctx.orbit.target.copy(origin);
		ctx.camera.lookAt(origin);
		ctx.orbit.update();
	}

	private handleFocusSelection(): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		const center = HouseGeometryHelpers.getItemWorldCenter(this.bundle, this.category, this.selectedIndex);
		const dir = ctx.camera.position.clone().sub(ctx.orbit.target).normalize();
		if (dir.lengthSq() < 0.01) dir.set(1, 0.8, 1).normalize();
		ctx.camera.position.copy(center).addScaledVector(dir, 5.5);
		if (this.cameraState.mode === "orbit_fixed") {
			this.cameraState = {
				...this.cameraState,
				fixedOrigin: [
					HouseGeometryHelpers.clampNum(center.x),
					HouseGeometryHelpers.clampNum(center.y),
					HouseGeometryHelpers.clampNum(center.z),
				],
			};
			this.syncCameraControlsState();
			this.syncGridCameraBar();
		} else {
			ctx.orbit.target.copy(center);
			ctx.orbit.update();
		}
		this.setStatus(`Focused camera on (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}).`);
	}

	private handleDuplicateSelected(): void {
		const addedKeys: string[] = [];
		this.mutateBundle((next) => {
			for (const key of this.selectedKeys) {
				const parsed = HouseGeometryHelpers.parseItemKey(key);
				if (!parsed) continue;
				const { category: cat, idx } = parsed;
				if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
					const src = next.geometry[cat][idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `${src.id ?? cat}_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id ?? cat} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 0.5), src.pos[1], HouseGeometryHelpers.clampNum(src.pos[2] + 0.5)];
						next.geometry[cat].push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry[cat].length - 1));
					}
				} else if (cat === "props") {
					const src = next.geometry.props?.[idx];
					if (src) {
						next.geometry.props = next.geometry.props ?? [];
						const copy = structuredClone(src);
						copy.id = `${src.id}_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.partId} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 0.6), src.pos[1], HouseGeometryHelpers.clampNum(src.pos[2] + 0.6)];
						next.geometry.props.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey("props", next.geometry.props.length - 1));
					}
				} else if (cat === "terrains") {
					const src = next.geometry.terrains?.[idx];
					if (src) {
						next.geometry.terrains = next.geometry.terrains ?? [];
						const copy = structuredClone(src);
						copy.id = `terrain_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + src.width), src.pos[1], src.pos[2]];
						next.geometry.terrains.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey("terrains", next.geometry.terrains.length - 1));
					}
				} else if (cat === "vegetations") {
					const src = next.geometry.vegetations?.[idx];
					if (src) {
						next.geometry.vegetations = next.geometry.vegetations ?? [];
						const copy = structuredClone(src);
						copy.id = `veg_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 1.5), src.pos[1], HouseGeometryHelpers.clampNum(src.pos[2] + 1.5)];
						next.geometry.vegetations.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey("vegetations", next.geometry.vegetations.length - 1));
					}
				} else if (cat === "trees") {
					const src = next.geometry.trees?.[idx];
					if (src) {
						next.geometry.trees = next.geometry.trees ?? [];
						const copy = structuredClone(src);
						copy.id = `tree_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 2), src.pos[1], HouseGeometryHelpers.clampNum(src.pos[2] + 2)];
						next.geometry.trees.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey("trees", next.geometry.trees.length - 1));
					}
				} else if (cat === "buildingMeshes") {
					const src = next.geometry.buildingMeshes?.[idx];
					if (src) {
						next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
						const copy = structuredClone(src);
						copy.id = `bldg_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 2), src.pos[1], src.pos[2]];
						next.geometry.buildingMeshes.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey("buildingMeshes", next.geometry.buildingMeshes.length - 1));
					}
				} else if (cat === "colliders") {
					const src = next.geometry.colliders[idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `col_dup_${Date.now().toString(36).slice(-4)}`;
						copy.minX += 0.5;
						copy.maxX += 0.5;
						next.geometry.colliders.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.colliders.length - 1));
					}
				} else if (cat === "windows") {
					const src = next.geometry.windows[idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `win_dup_${Date.now().toString(36).slice(-4)}`;
						copy.pos = [HouseGeometryHelpers.clampNum(src.pos[0] + 0.5), src.pos[1], src.pos[2]];
						next.geometry.windows.push(copy);
						addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.windows.length - 1));
					}
				}
			}
		}, "Duplicate Selected");
		if (addedKeys.length > 0) {
			this.applyPrimarySelection(addedKeys[0], addedKeys);
			this.setStatus(`Duplicated ${addedKeys.length} item(s).`);
		}
	}

	private handleDeleteSelected(): void {
		if (this.selectedKeys.length === 0) return;
		const layers = this.getLayers();
		const byCat = new Map<ElementCategory, number[]>();
		for (const k of this.selectedKeys) {
			const parsed = HouseGeometryHelpers.parseItemKey(k);
			if (!parsed) continue;
			const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, parsed.category, parsed.idx, layers);
			if (layers.find((l) => l.id === lId)?.locked) continue;
			const arr = byCat.get(parsed.category) ?? [];
			arr.push(parsed.idx);
			byCat.set(parsed.category, arr);
		}
		if (byCat.size === 0) {
			this.setStatus("Cannot delete: selected layer is locked.");
			return;
		}
		this.mutateBundle((next) => {
			for (const [cat, idxs] of byCat) {
				const sortedDesc = [...idxs].sort((a, b) => b - a);
				for (const idx of sortedDesc) {
					if (cat === "rooms") next.meta.rooms.splice(idx, 1);
					else if (cat === "recommendedSlots") next.meta.recommendedSlots.splice(idx, 1);
					else if (cat === "props") next.geometry.props?.splice(idx, 1);
					else if (cat === "terrains") next.geometry.terrains?.splice(idx, 1);
					else if (cat === "vegetations") next.geometry.vegetations?.splice(idx, 1);
					else if (cat === "trees") next.geometry.trees?.splice(idx, 1);
					else if (cat === "buildingMeshes") next.geometry.buildingMeshes?.splice(idx, 1);
					else if (cat === "skybox") next.geometry.skybox = undefined;
					else next.geometry[cat].splice(idx, 1);
				}
			}
		}, "Delete Selected");
		this.selectedIndex = 0;
		this.selectedKeys = [];
		this.refreshAllUi();
		this.rebuildThreePreview();
		this.setStatus("Deleted selected unlocked element(s).");
	}

	private handleSaveHouse(): void {
		const trimmedId = this.bundle.meta.id.trim() || `custom_house_${Date.now().toString(36).slice(-4)}`;
		const toSave: HouseLoaderTypes.LoadedHouseBundle = {
			...this.bundle,
			meta: {
				...this.bundle.meta,
				id: trimmedId,
				isCustom: true,
			},
			geometry: {
				...this.bundle.geometry,
				layers: this.getLayers(),
			},
		};
		DeveloperContentStore.saveCustomHouse(toSave);
		this.bundle = toSave;
		this.houseIds = HouseLoader.listHouseIds();
		this.selectedHouseId = trimmedId;
		this.onHouseSavedCb(toSave);
		this.refreshAllUi();
		this.setStatus(`Saved house "${toSave.meta.name}" (${trimmedId}) with layers & colliders!`);
	}

	private handleAssignKeysToLayer(keys: string[], targetLayerId: string): void {
		this.mutateBundle((next) => {
			for (const k of keys) {
				const parsed = HouseGeometryHelpers.parseItemKey(k);
				if (!parsed) continue;
				const { category: cat, idx } = parsed;
				if (cat === "rooms" && next.meta.rooms[idx]) next.meta.rooms[idx].layerId = targetLayerId;
				else if (cat === "recommendedSlots" && next.meta.recommendedSlots[idx])
					next.meta.recommendedSlots[idx].layerId = targetLayerId;
				else if (cat === "colliders" && next.geometry.colliders[idx])
					next.geometry.colliders[idx].layerId = targetLayerId;
				else if (cat === "windows" && next.geometry.windows[idx])
					next.geometry.windows[idx].layerId = targetLayerId;
				else if (cat === "props" && next.geometry.props?.[idx])
					next.geometry.props[idx].layerId = targetLayerId;
				else if (cat === "terrains" && next.geometry.terrains?.[idx])
					next.geometry.terrains[idx].layerId = targetLayerId;
				else if (cat === "vegetations" && next.geometry.vegetations?.[idx])
					next.geometry.vegetations[idx].layerId = targetLayerId;
				else if (cat === "trees" && next.geometry.trees?.[idx])
					next.geometry.trees[idx].layerId = targetLayerId;
				else if (cat === "buildingMeshes" && next.geometry.buildingMeshes?.[idx])
					next.geometry.buildingMeshes[idx].layerId = targetLayerId;
				else if (
					(cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") &&
					next.geometry[cat][idx]
				) {
					next.geometry[cat][idx].layerId = targetLayerId;
				}
			}
		}, "Assign Layer");
		this.setStatus(`Moved ${keys.length} item(s) to layer "${targetLayerId}".`);
	}

	private handleAutoGenerateColliders(): void {
		const generated = HouseLayout.rebuildCollidersFromGeometry(this.bundle.geometry).map((c) => ({
			...c,
			layerId: "colliders",
		}));
		this.mutateBundle((next) => {
			next.geometry.colliders = generated;
		}, "Auto Generate Colliders");
		this.applyPrimarySelection("colliders:0");
		this.setStatus(`Generated ${generated.length} colliders.`);
	}

	private handleAddElement(): void {
		const targetLayer = this.activeLayerId;
		const cat = this.category;
		let nextLen = 0;
		this.mutateBundle((next) => {
			if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
				const newBox: HouseLoaderTypes.HouseBoxElement =
					cat === "walls"
						? {
								id: `wall_${Date.now().toString(36).slice(-4)}`,
								label: "Custom Wall",
								layerId: targetLayer,
								size: [2.4, 2.8, 0.22],
								pos: [0, 1.4, 0],
								rotDeg: [0, 0, 0],
								rotY: 0,
								material: "wallpaperWarm",
								mount: true,
							}
						: cat === "ceilingsAndFloors"
							? {
									id: `floor_${Date.now().toString(36).slice(-4)}`,
									label: "Custom Floor Slab",
									layerId: targetLayer,
									size: [4.0, 0.2, 4.0],
									pos: [0, -0.1, 0],
									rotDeg: [0, 0, 0],
									rotY: 0,
									material: "woodFloor",
									mount: true,
								}
							: {
									id: `obj_${Date.now().toString(36).slice(-4)}`,
									label: cat === "upperRailing" ? "Custom Railing" : "Custom Prop",
									layerId: targetLayer,
									size: [1.2, 0.85, 0.7],
									pos: [0, 0.43, 0],
									rotDeg: [0, 0, 0],
									rotY: 0,
									material: "trimWood",
								};
				next.geometry[cat].push(newBox);
				nextLen = next.geometry[cat].length;
			} else if (cat === "props") {
				const propMeta = ElectricalCatalog.PROPS[this.selectedAddPropId];
				next.geometry.props = next.geometry.props ?? [];
				next.geometry.props.push({
					id: `prop_${this.selectedAddPropId}_${Date.now().toString(36).slice(-4)}`,
					partId: this.selectedAddPropId,
					label: propMeta?.name ?? this.selectedAddPropId,
					layerId: targetLayer,
					pos: [0, 0, 8.2],
					rotDeg: [0, 0, 0],
					scale: [1, 1, 1],
					colliderEnabled: true,
					castShadow: true,
					interactable: propMeta?.interactable ? structuredClone(propMeta.interactable) : undefined,
				});
				nextLen = next.geometry.props.length;
			} else if (cat === "terrains") {
				next.geometry.terrains = next.geometry.terrains ?? [];
				const idx = next.geometry.terrains.length + 1;
				next.geometry.terrains.push(
					TerrainCore.createFlatTerrain({
						id: `terrain_${Date.now().toString(36).slice(-4)}`,
						label: `Terrain Grid #${idx}`,
						layerId: targetLayer,
						pos: [0, -0.06, 4],
						width: 44,
						depth: 44,
						resolutionX: 24,
						resolutionZ: 24,
					}),
				);
				nextLen = next.geometry.terrains.length;
			} else if (cat === "vegetations") {
				next.geometry.vegetations = next.geometry.vegetations ?? [];
				const idx = next.geometry.vegetations.length + 1;
				next.geometry.vegetations.push({
					id: `veg_${Date.now().toString(36).slice(-4)}`,
					label: `Vegetation Patch #${idx}`,
					layerId: targetLayer,
					mode: "crossed_planes",
					pos: [0, 0, 9.5],
					areaSize: [4.5, 4.5],
					count: 14,
					minHeight: 0.35,
					maxHeight: 0.72,
					textureId: "tex_foliage_leaf",
					colorTint: "#5a8e43",
					alphaTest: 0.42,
					seed: idx * 97 + 13,
				});
				nextLen = next.geometry.vegetations.length;
			} else if (cat === "trees") {
				next.geometry.trees = next.geometry.trees ?? [];
				const idx = next.geometry.trees.length + 1;
				next.geometry.trees.push({
					id: `tree_${Date.now().toString(36).slice(-4)}`,
					label: `Oak Tree #${idx}`,
					layerId: targetLayer,
					mode: "local_mesh",
					pos: [-5.5, 0, 10.5],
					rotDeg: [0, 0, 0],
					scale: [1, 1, 1],
					trunkHeight: 2.6,
					trunkRadius: 0.24,
					canopyRadius: 1.75,
					canopyColor: "#3c7036",
					trunkMaterialId: "mat_tree_bark",
					foliageTextureId: "tex_foliage_leaf",
					colliderEnabled: true,
				});
				nextLen = next.geometry.trees.length;
			} else if (cat === "buildingMeshes") {
				next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
				const idx = next.geometry.buildingMeshes.length + 1;
				next.geometry.buildingMeshes.push({
					id: `bldg_${Date.now().toString(36).slice(-4)}`,
					label: `Building Shell #${idx}`,
					layerId: targetLayer,
					meshAssetId: "mesh_shed_exterior",
					materialId: "mat_brick_exterior",
					meshClass: "exterior",
					gapPadding: 0.14,
					pos: [6.5, 0, 8.5],
					rotDeg: [0, 0, 0],
					scale: [1, 1, 1],
					colliderEnabled: true,
					mount: false,
				});
				nextLen = next.geometry.buildingMeshes.length;
			} else if (cat === "skybox") {
				next.geometry.skybox = next.geometry.skybox
					? { ...next.geometry.skybox, enabled: true }
					: TerrainCore.createDefaultSkybox();
				nextLen = 1;
			} else if (cat === "windows") {
				next.geometry.windows.push({
					id: `win_${Date.now().toString(36).slice(-4)}`,
					label: "Custom Window",
					layerId: targetLayer,
					pos: [0, 1.5, 5.2],
					rotDeg: [0, 0, 0],
					rotY: 0,
					width: 1.36,
					height: 1.36,
				});
				nextLen = next.geometry.windows.length;
			} else if (cat === "colliders") {
				next.geometry.colliders.push({
					id: `col_${Date.now().toString(36).slice(-4)}`,
					label: "Custom Collider",
					layerId: targetLayer,
					minX: -0.6,
					maxX: 0.6,
					minY: 0,
					maxY: 2.8,
					minZ: -0.2,
					maxZ: 0.2,
					rotDeg: [0, 0, 0],
					rotY: 0,
					enabled: true,
				});
				nextLen = next.geometry.colliders.length;
			} else if (cat === "recommendedSlots") {
				next.meta.recommendedSlots.push({
					id: `slot_${Date.now().toString(36).slice(-4)}`,
					room: next.meta.rooms[0]?.id ?? "vestibule",
					kind: "lamp",
					label: "Custom Mount Slot",
					layerId: targetLayer,
					hintSubType: "fixed_brass",
					position: { x: 0, y: 2.88, z: 0 },
					normal: { x: 0, y: -1, z: 0 },
				});
				nextLen = next.meta.recommendedSlots.length;
			} else if (cat === "rooms") {
				next.meta.rooms.push({
					id: `room_${next.meta.rooms.length + 1}`,
					label: "New Room",
					layerId: targetLayer,
					minX: -2,
					maxX: 2,
					minY: 0,
					maxY: 3,
					minZ: -2,
					maxZ: 2,
					rotDeg: [0, 0, 0],
				});
				nextLen = next.meta.rooms.length;
			}
		}, `Add ${cat}`);
		const newIdx = Math.max(0, nextLen - 1);
		this.applyPrimarySelection(HouseGeometryHelpers.makeItemKey(cat, newIdx));
		this.setStatus(`Added item to ${cat} (Layer: ${targetLayer}).`);
	}

	private handleGenerateNavMesh(): void {
		const nm = GrandmaPathfinder.generateNavMeshFromBundle(this.bundle);
		this.selectedNodeId = nm.nodes[0]?.id ?? null;
		this.testPathPoints = [];
		this.mutateBundle((draft) => {
			draft.meta.navMesh = nm;
		}, "Generate NavMesh");
		this.setStatus(`Generated NavMesh with ${nm.nodes.length} nodes and ${nm.edges.length} edges.`);
	}

	private handleClearNavMesh(): void {
		this.selectedNodeId = null;
		this.connectSourceNodeId = null;
		this.testPathPoints = [];
		this.mutateBundle((draft) => {
			draft.meta.navMesh = { nodes: [], edges: [] };
		}, "Clear NavMesh");
		this.setStatus("Cleared house NavMesh.");
	}

	private handleAddNavNode(): void {
		const id = `nm_${Date.now().toString(36).slice(-5)}`;
		this.selectedNodeId = id;
		this.mutateBundle((draft) => {
			const nm = draft.meta.navMesh ?? { nodes: [], edges: [] };
			nm.nodes.push({ id, x: 0, y: 0, z: 0, floorTag: "ground" });
			draft.meta.navMesh = nm;
		}, "Add NavMesh Node");
	}

	private handleDeleteSelectedNavNode(): void {
		const target = this.selectedNodeId;
		if (!target) return;
		this.selectedNodeId = null;
		this.connectSourceNodeId = null;
		this.mutateBundle((draft) => {
			const nm = draft.meta.navMesh;
			if (!nm) return;
			nm.nodes = nm.nodes.filter((n) => n.id !== target);
			nm.edges = nm.edges.filter((e) => e.a !== target && e.b !== target);
		}, "Delete NavMesh Node");
	}

	private handleTestNavMeshPath(): void {
		const prevActive = HouseLayout.getHouseBundle();
		HouseLayout.setActiveHouse(this.bundle.meta.id, this.bundle);
		GrandmaPathfinder.invalidateCache();
		const start = this.bundle.meta.grandmaDoorSpawn.doorEntryPoint;
		const end =
			this.bundle.meta.grandmaWaypoints[this.bundle.meta.grandmaWaypoints.length - 1]?.position ??
			this.bundle.meta.grandmaBedPose.position;
		const pts = GrandmaPathfinder.findPath(start, end);
		HouseLayout.setActiveHouse(prevActive.meta.id, prevActive);
		GrandmaPathfinder.invalidateCache();
		this.testPathPoints = pts;
		this.rebuildThreePreview();
		this.setStatus(`A* path solved with ${pts.length} waypoints from door to bedroom.`);
	}

	private getActiveDisplayTransform(): {
		pos: [number, number, number];
		rotDeg: [number, number, number];
		size: [number, number, number];
		activeAxis: string | null;
		dragging: boolean;
	} {
		if (this.liveTransformReadout?.dragging) {
			return this.liveTransformReadout;
		}
		const c = HouseGeometryHelpers.getItemWorldCenter(this.bundle, this.category, this.selectedIndex);
		let rotDeg: [number, number, number] = [0, 0, 0];
		let size: [number, number, number] = [1, 1, 1];
		if (
			this.category === "walls" ||
			this.category === "ceilingsAndFloors" ||
			this.category === "furnishings" ||
			this.category === "upperRailing"
		) {
			const it = this.bundle.geometry[this.category][this.selectedIndex];
			if (it) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(it.rotDeg, it.rot, it.rotY);
				size = it.size;
			}
		} else if (this.category === "props") {
			const pr = this.bundle.geometry.props?.[this.selectedIndex];
			if (pr) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(pr.rotDeg);
				size = pr.scale ?? [1, 1, 1];
			}
		} else if (this.category === "trees") {
			const tr = this.bundle.geometry.trees?.[this.selectedIndex];
			if (tr) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(tr.rotDeg);
				size = tr.scale ?? [1, 1, 1];
			}
		} else if (this.category === "buildingMeshes") {
			const bm = this.bundle.geometry.buildingMeshes?.[this.selectedIndex];
			if (bm) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(bm.rotDeg);
				size = bm.scale ?? [1, 1, 1];
			}
		} else if (this.category === "terrains") {
			const t = this.bundle.geometry.terrains?.[this.selectedIndex];
			if (t) size = [t.width, 1, t.depth];
		} else if (this.category === "skybox") {
			const sb = this.bundle.geometry.skybox;
			if (sb) size = sb.size;
		} else if (this.category === "windows") {
			const w = this.bundle.geometry.windows[this.selectedIndex];
			if (w) rotDeg = RotationDegreesUtils.resolveEulerDegrees(w.rotDeg, undefined, w.rotY);
		} else if (this.category === "colliders") {
			const col = this.bundle.geometry.colliders[this.selectedIndex];
			if (col) rotDeg = RotationDegreesUtils.resolveEulerDegrees(col.rotDeg, undefined, col.rotY);
		} else if (this.category === "rooms") {
			const rm = this.bundle.meta.rooms[this.selectedIndex];
			if (rm) rotDeg = RotationDegreesUtils.resolveEulerDegrees(rm.rotDeg);
		}
		return {
			pos: [
				HouseGeometryHelpers.clampNum(c.x),
				HouseGeometryHelpers.clampNum(c.y),
				HouseGeometryHelpers.clampNum(c.z),
			],
			rotDeg,
			size,
			activeAxis: this.axisConstraint === "free" ? null : this.axisConstraint,
			dragging: false,
		};
	}

	private buildStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		const dt = this.getActiveDisplayTransform();
		const navNode = this.bundle.meta.navMesh?.nodes.find((n) => n.id === this.selectedNodeId) ?? null;
		return {
			coords: dt.pos,
			angles: dt.rotDeg,
			selectionCount: this.mode === "navmesh" ? (this.selectedNodeId ? 1 : 0) : this.selectedKeys.length,
			targetKind:
				this.mode === "navmesh"
					? navNode
						? "NavNode"
						: "NavMesh"
					: this.selectedKeys.length > 1
						? "Multi"
						: this.category,
			categoryPath: `Maps/${this.bundle.meta.id}`,
			itemId: this.bundle.meta.id,
			progressText: this.statusMsg,
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.buildStatusInfo());
	}

	private refreshAllUi(): void {
		this.syncToolbarVisuals();
		this.syncGridCameraBar();
		this.refreshLeftSidebarMode();
		this.refreshLeftAndHud();
		this.refreshRightInspectorMode();
		this.refreshDetailsInspector();
		this.emitStatus();
	}

	private syncToolbarVisuals(): void {
		const curSig = this.houseIds.join(",");
		if (this.houseSelect.dataset.sig !== curSig) {
			this.houseSelect.dataset.sig = curSig;
			DomBuilder.replaceWithFragment(this.houseSelect, (f) => {
				for (const hid of this.houseIds) {
					f.appendChild(DomBuilder.el("option", { value: hid, text: `Map: ${hid}` }));
				}
			});
		}
		this.houseSelect.value = this.selectedHouseId;
		if (document.activeElement !== this.mapIdInput) this.mapIdInput.value = this.bundle.meta.id;
		if (document.activeElement !== this.mapNameInput) this.mapNameInput.value = this.bundle.meta.name;

		this.gizmoStripEl.hidden = this.mode !== "house";
		this.autoColliderBtn.hidden = this.mode !== "house";
		for (const [gm, btn] of this.gizmoBtns) {
			btn.classList.toggle("is-active", this.gizmoMode === gm);
		}
		this.showCollidersChk.checked = this.showColliders;
		DomBuilder.setText(this.collidersLabelEl, `Colliders (${this.bundle.geometry.colliders.length})`);
	}

	private syncGridCameraBar(): void {
		this.gridCameraBar.update({
			gridConfig: this.gridConfig,
			gridPresets: HOUSE_GRID_PRESETS,
			cameraState: this.cameraState,
			selectionMode: this.selectionMode,
			axisConstraint: this.axisConstraint,
			activeKeybindGroup: KeybindManager.getActiveGroupId(),
			activeKeybindLayers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
		});
	}

	private refreshLeftSidebarMode(): void {
		const isHouse = this.mode === "house";
		this.houseLeftBody.hidden = !isHouse;
		this.navLeftBody.hidden = isHouse;
		if (isHouse) {
			this.sideHierarchyBtn.classList.toggle("is-active", this.sidePanelTab !== "layers");
			this.sideLayersBtn.classList.toggle("is-active", this.sidePanelTab === "layers");
			this.hierarchyView.root.hidden = this.sidePanelTab === "layers";
			this.layerView.root.hidden = this.sidePanelTab !== "layers";
			if (this.addCategorySelect.value !== this.category) {
				this.addCategorySelect.value = this.category;
			}
			this.addPropSelect.hidden = this.category !== "props";
			if (this.addPropSelect.value !== this.selectedAddPropId) {
				this.addPropSelect.value = this.selectedAddPropId;
			}
		}
	}

	private refreshLeftAndHud(): void {
		const layers = this.getLayers();
		const items = this.getHierarchyItems();
		const counts: Record<string, number> = {};
		for (const l of layers) counts[l.id] = 0;
		for (const it of items) {
			counts[it.layerId] = (counts[it.layerId] ?? 0) + 1;
		}
		this.sideLayersBtn.textContent = "";
		this.sideLayersBtn.append(
			AquaIcons.create("layers", "h-3 w-3"),
			DomBuilder.el("span", { text: `Layers (${layers.length})` }),
		);

		this.hierarchyView.update({
			bundle: this.bundle,
			layers,
			activeLayerId: this.activeLayerId,
			limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
			items,
			selectedKeys: this.selectedKeys,
			primaryKey: this.getPrimaryKey(),
		});
		this.layerView.update({
			layers,
			activeLayerId: this.activeLayerId,
			limitSelectionToActiveLayer: this.limitSelectionToActiveLayer,
			itemCountsByLayer: counts,
			selectedCount: this.selectedKeys.length,
		});

		// NavMesh list
		const nm = this.bundle.meta.navMesh;
		DomBuilder.setText(this.navStatsEl, `${nm?.nodes.length ?? 0}n · ${nm?.edges.length ?? 0}e`);
		this.navDropFloorChk.checked = this.placeOnFloorClick;
		DomBuilder.replaceWithFragment(this.navNodeListEl, (f) => {
			for (const n of nm?.nodes ?? []) {
				const isSel = this.selectedNodeId === n.id;
				f.appendChild(
					DomBuilder.el(
						"button",
						{
							type: "button",
							className: isSel
								? "studio-row is-active w-full font-mono text-[9.5px]"
								: "studio-row w-full font-mono text-[9.5px]",
							onClick: () => {
								this.selectedNodeId = n.id;
								this.refreshAllUi();
								this.rebuildThreePreview();
							},
						},
						DomBuilder.el("span", { className: "truncate", text: n.id }),
						DomBuilder.el("span", { className: "studio-muted text-[8.5px]", text: n.floorTag }),
					),
				);
			}
		});

		this.syncHudText();
	}

	private syncHudText(): void {
		const primaryKey = this.getPrimaryKey();
		DomBuilder.setText(
			this.hudSelEl,
			`Sel (${this.selectedKeys.length}): ${this.selectedKeys.length > 0 ? primaryKey : "None"}`,
		);
		DomBuilder.setText(
			this.hudLayerEl,
			`Layer: ${this.activeLayerId}${this.limitSelectionToActiveLayer ? " [LOCKED]" : ""}`,
		);
		const dt = this.getActiveDisplayTransform();
		DomBuilder.setText(
			this.hudTransformEl,
			`Pos: [${dt.pos.join(", ")}] · Rot°: [${dt.rotDeg.join(", ")}] · Axis: ${dt.activeAxis ?? this.axisConstraint}${dt.dragging ? " · DRAGGING" : ""}`,
		);
		DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
		DomBuilder.setText(this.hudStatusEl, this.statusMsg);
	}

	private refreshRightInspectorMode(): void {
		const navNode = this.bundle.meta.navMesh?.nodes.find((n) => n.id === this.selectedNodeId) ?? null;
		const visible =
			(this.mode === "house" && this.selectedKeys.length > 0) ||
			(this.mode === "navmesh" && navNode !== null);
		this.rightAsideEl.hidden = !visible;
		if (!visible) return;

		this.houseRightPane.hidden = this.mode !== "house";
		this.navRightPane.hidden = this.mode !== "navmesh";

		if (this.mode === "house") {
			this.inspTabComponentsBtn.classList.toggle("is-active", this.rightInspectorTab === "components");
			this.inspTabDetailsBtn.classList.toggle("is-active", this.rightInspectorTab === "details");
			this.componentInspectorView.root.hidden = this.rightInspectorTab !== "components";
			this.detailsInspectorHost.hidden = this.rightInspectorTab !== "details";
			this.componentInspectorView.update({
				entities: UnifiedSceneModel.extractFromMap(this.bundle),
				selectedKeys: this.selectedKeys,
				targetKind: "map",
			});
		}
	}

	private refreshDetailsInspector(): void {
		const st = this.buildDetailsState();
		this.detailsInspectorView.update(st);
		if (this.mode === "navmesh" && this.detailsInspectorView.root.parentElement !== this.navRightPane) {
			this.navRightPane.appendChild(this.detailsInspectorView.root);
		} else if (this.mode === "house" && this.detailsInspectorView.root.parentElement !== this.detailsInspectorHost) {
			this.detailsInspectorHost.appendChild(this.detailsInspectorView.root);
		}
	}

	private syncTransformControlsConfig(): void {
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
		ctx.gridGroup.add(EditorGridHelper.buildGridObject(this.gridConfig, -0.055));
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
	}

	private commitTransformedObjectsToBundle(): void {
		const ctx = this.threeCtx;
		if (!ctx) return;
		const keysToCommit = new Set<string>(this.selectedKeys);
		const primary = ctx.transform.object;
		if (primary?.userData.editorCategory && primary.userData.editorIdx !== undefined) {
			keysToCommit.add(
				HouseGeometryHelpers.makeItemKey(
					primary.userData.editorCategory as ElementCategory,
					primary.userData.editorIdx as number,
				),
			);
		}

		if (this.mode === "navmesh" && primary?.userData.navNodeId) {
			const nodeId = primary.userData.navNodeId as string;
			const nx = HouseGeometryHelpers.clampNum(primary.position.x);
			const ny = HouseGeometryHelpers.clampNum(primary.position.y - 0.15);
			const nz = HouseGeometryHelpers.clampNum(primary.position.z);
			this.mutateBundle((draft) => {
				if (!draft.meta.navMesh) return;
				for (const n of draft.meta.navMesh.nodes) {
					if (n.id === nodeId) {
						n.x = nx;
						n.y = ny;
						n.z = nz;
					}
				}
			}, "Move NavMesh Node");
			return;
		}

		this.mutateBundle((next) => {
			for (const key of keysToCommit) {
				const mesh = ctx.elementMeshes.get(key);
				const parsed = HouseGeometryHelpers.parseItemKey(key);
				if (!mesh || !parsed) continue;
				const { category: cat, idx } = parsed;
				const px = HouseGeometryHelpers.clampNum(mesh.position.x);
				const py = HouseGeometryHelpers.clampNum(mesh.position.y);
				const pz = HouseGeometryHelpers.clampNum(mesh.position.z);
				const rotDeg = RotationDegreesUtils.radTupleToDegTuple([
					mesh.rotation.x,
					mesh.rotation.y,
					mesh.rotation.z,
				]);
				const ry = HouseGeometryHelpers.clampNum(mesh.rotation.y);
				const sx = Math.max(0.05, mesh.scale.x);
				const sy = Math.max(0.05, mesh.scale.y);
				const sz = Math.max(0.05, mesh.scale.z);

				if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
					const item = next.geometry[cat][idx];
					if (item) {
						item.pos = [px, py, pz];
						item.rotDeg = rotDeg;
						item.rotY = ry;
						delete item.rot;
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sy - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							item.size = [
								HouseGeometryHelpers.clampNum(item.size[0] * sx, 0.2),
								HouseGeometryHelpers.clampNum(item.size[1] * sy, 0.2),
								HouseGeometryHelpers.clampNum(item.size[2] * sz, 0.2),
							];
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "props") {
					const propItem = next.geometry.props?.[idx];
					if (propItem) {
						propItem.pos = [px, py, pz];
						propItem.rotDeg = rotDeg;
						propItem.scale = [
							HouseGeometryHelpers.clampNum(sx, 1),
							HouseGeometryHelpers.clampNum(sy, 1),
							HouseGeometryHelpers.clampNum(sz, 1),
						];
					}
				} else if (cat === "terrains") {
					const terr = next.geometry.terrains?.[idx];
					if (terr) {
						terr.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							terr.width = Math.max(2, HouseGeometryHelpers.clampNum(terr.width * sx, 2));
							terr.depth = Math.max(2, HouseGeometryHelpers.clampNum(terr.depth * sz, 2));
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "vegetations") {
					const veg = next.geometry.vegetations?.[idx];
					if (veg) {
						veg.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							veg.areaSize = [
								Math.max(1, HouseGeometryHelpers.clampNum(veg.areaSize[0] * sx, 1)),
								Math.max(1, HouseGeometryHelpers.clampNum(veg.areaSize[1] * sz, 1)),
							];
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "trees") {
					const tr = next.geometry.trees?.[idx];
					if (tr) {
						tr.pos = [px, py, pz];
						tr.rotDeg = rotDeg;
						tr.scale = [
							HouseGeometryHelpers.clampNum(sx, 1),
							HouseGeometryHelpers.clampNum(sy, 1),
							HouseGeometryHelpers.clampNum(sz, 1),
						];
					}
				} else if (cat === "buildingMeshes") {
					const bm = next.geometry.buildingMeshes?.[idx];
					if (bm) {
						bm.pos = [px, py, pz];
						bm.rotDeg = rotDeg;
						bm.scale = [
							HouseGeometryHelpers.clampNum(sx, 1),
							HouseGeometryHelpers.clampNum(sy, 1),
							HouseGeometryHelpers.clampNum(sz, 1),
						];
					}
				} else if (cat === "skybox") {
					const sb = next.geometry.skybox;
					if (sb) {
						sb.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sy - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							sb.size = [
								Math.max(20, HouseGeometryHelpers.clampNum(sb.size[0] * sx, 180)),
								Math.max(20, HouseGeometryHelpers.clampNum(sb.size[1] * sy, 96)),
								Math.max(20, HouseGeometryHelpers.clampNum(sb.size[2] * sz, 180)),
							];
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "windows") {
					const wItem = next.geometry.windows[idx];
					if (wItem) {
						wItem.pos = [px, py, pz];
						wItem.rotDeg = rotDeg;
						wItem.rotY = ry;
					}
				} else if (cat === "colliders") {
					const col = next.geometry.colliders[idx];
					if (col) {
						const halfX = ((col.maxX - col.minX) * 0.5) * sx;
						const halfY = ((col.maxY - col.minY) * 0.5) * sy;
						const halfZ = ((col.maxZ - col.minZ) * 0.5) * sz;
						col.minX = HouseGeometryHelpers.clampNum(px - halfX);
						col.maxX = HouseGeometryHelpers.clampNum(px + halfX);
						col.minY = HouseGeometryHelpers.clampNum(py - halfY);
						col.maxY = HouseGeometryHelpers.clampNum(py + halfY);
						col.minZ = HouseGeometryHelpers.clampNum(pz - halfZ);
						col.maxZ = HouseGeometryHelpers.clampNum(pz + halfZ);
						col.rotDeg = rotDeg;
						col.rotY = ry;
						mesh.scale.set(1, 1, 1);
					}
				} else if (cat === "recommendedSlots") {
					const slot = next.meta.recommendedSlots[idx];
					if (slot) {
						slot.position = { x: px, y: py, z: pz };
					}
				} else if (cat === "rooms") {
					const rm = next.meta.rooms[idx];
					if (rm) {
						const halfX = Math.max(0.2, ((rm.maxX - rm.minX) * 0.5) * sx);
						const halfY = Math.max(0.2, ((rm.maxY - rm.minY) * 0.5) * sy);
						const halfZ = Math.max(0.2, ((rm.maxZ - rm.minZ) * 0.5) * sz);
						rm.minX = HouseGeometryHelpers.clampNum(px - halfX);
						rm.maxX = HouseGeometryHelpers.clampNum(px + halfX);
						rm.minY = HouseGeometryHelpers.clampNum(py - halfY);
						rm.maxY = HouseGeometryHelpers.clampNum(py + halfY);
						rm.minZ = HouseGeometryHelpers.clampNum(pz - halfZ);
						rm.maxZ = HouseGeometryHelpers.clampNum(pz + halfZ);
						rm.rotDeg = rotDeg;
						mesh.scale.set(1, 1, 1);
					}
				}
			}
		}, "Transform Map Object");
	}

	private initThreeViewport(): void {
		const host = this.canvasHostEl;
		const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		const w = host.clientWidth || 720;
		const h = Math.max(320, host.clientHeight || 540);
		renderer.setSize(w, h);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		host.appendChild(renderer.domElement);

		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0x0b1017);

		const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 260);
		camera.position.set(11, 10, 12);

		const orbit = new OrbitControls(camera, renderer.domElement);
		orbit.enableDamping = true;
		orbit.enablePan = false;
		orbit.target.set(0, 1.4, 0);
		orbit.update();

		const transform = new TransformControls(camera, renderer.domElement);
		transform.setSize(0.8);
		scene.add(transform.getHelper());

		const hemi = new THREE.HemisphereLight(0xdce8ff, 0x3b352d, 1.35);
		scene.add(hemi);
		const dir = new THREE.DirectionalLight(0xfff5e0, 1.2);
		dir.position.set(10, 16, 10);
		scene.add(dir);

		const palette = HouseMaterials.create(renderer, false);
		const gridGroup = new THREE.Group();
		const pivotGizmo = EditorGridHelper.createPivotGizmo(0.42);
		pivotGizmo.position.set(0, 1.4, 0);
		const houseGroup = new THREE.Group();
		const colliderGroup = new THREE.Group();
		const navGroup = new THREE.Group();
		const selectionGroup = new THREE.Group();
		const brushCursorRing = new THREE.Mesh(
			new THREE.RingGeometry(0.92, 1.0, 32),
			new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
		);
		brushCursorRing.rotation.x = -Math.PI / 2;
		brushCursorRing.visible = false;
		const nodeMarkerMesh = new THREE.Mesh(
			new THREE.SphereGeometry(0.14, 12, 10),
			new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
		);
		nodeMarkerMesh.visible = false;
		scene.add(gridGroup, pivotGizmo, houseGroup, colliderGroup, navGroup, selectionGroup, brushCursorRing, nodeMarkerMesh);

		const state = {
			renderer,
			scene,
			camera,
			orbit,
			transform,
			palette,
			houseGroup,
			colliderGroup,
			navGroup,
			selectionGroup,
			gridGroup,
			pivotGizmo,
			brushCursorRing,
			nodeMarkerMesh,
			builtHouseResult: null as HouseBuildResult | null,
			elementMeshes: new Map<string, THREE.Object3D>(),
			navNodeMeshes: new Map<string, THREE.Mesh>(),
			floorPickMeshes: [] as THREE.Object3D[],
			terrainEntries: [] as TerrainRuntimeEntry[],
			billboardObjects: [] as THREE.Object3D[],
			onResize: () => {},
			resumeLoop: () => {},
			cleanup: () => {},
		};
		this.threeCtx = state;

		transform.addEventListener("dragging-changed", (ev) => {
			const dragging = Boolean(ev.value);
			this.isTransforming = dragging;
			if (dragging) {
				orbit.enabled = false;
				const attached = transform.object;
				if (attached) {
					const siblingStarts = new Map<string, THREE.Vector3>();
					for (const k of this.selectedKeys) {
						const sib = state.elementMeshes.get(k);
						if (sib && sib !== attached) {
							siblingStarts.set(k, sib.position.clone());
						}
					}
					const pKey = attached.userData.editorCategory
						? HouseGeometryHelpers.makeItemKey(
								attached.userData.editorCategory as ElementCategory,
								attached.userData.editorIdx as number,
							)
						: "nav";
					this.dragSnapshot = {
						primaryKey: pKey,
						startPos: attached.position.clone(),
						siblingStarts,
					};
				}
			} else {
				if (this.cameraState.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				this.commitTransformedObjectsToBundle();
				this.dragSnapshot = null;
				if (this.liveTransformReadout) {
					this.liveTransformReadout = { ...this.liveTransformReadout, dragging: false };
				}
				this.syncHudText();
			}
		});

		transform.addEventListener("objectChange", () => {
			const attached = transform.object;
			if (!attached) return;

			const snap = this.dragSnapshot;
			if (snap && transform.getMode() === "translate") {
				const delta = attached.position.clone().sub(snap.startPos);
				for (const [sibKey, origPos] of snap.siblingStarts) {
					const sibObj = state.elementMeshes.get(sibKey);
					if (sibObj) {
						sibObj.position.copy(origPos).add(delta);
					}
				}
			}

			const cat = attached.userData.editorCategory as ElementCategory | undefined;
			const idx = attached.userData.editorIdx as number | undefined;
			let baseSize: [number, number, number] = [1, 1, 1];
			if (cat && idx !== undefined) {
				const b = this.bundle;
				if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
					const it = b.geometry[cat][idx];
					if (it) baseSize = it.size;
				} else if (cat === "colliders") {
					const c = b.geometry.colliders[idx];
					if (c) baseSize = [c.maxX - c.minX, c.maxY - c.minY, c.maxZ - c.minZ];
				} else if (cat === "rooms") {
					const rm = b.meta.rooms[idx];
					if (rm) baseSize = [rm.maxX - rm.minX, rm.maxY - rm.minY, rm.maxZ - rm.minZ];
				} else if (cat === "windows") {
					const wDef = b.geometry.windows[idx];
					if (wDef) baseSize = [wDef.width ?? 1.36, wDef.height ?? 1.36, 0.24];
				}
			}

			this.liveTransformReadout = {
				pos: [
					HouseGeometryHelpers.clampNum(attached.position.x),
					HouseGeometryHelpers.clampNum(attached.position.y),
					HouseGeometryHelpers.clampNum(attached.position.z),
				],
				rotDeg: RotationDegreesUtils.radTupleToDegTuple([
					attached.rotation.x,
					attached.rotation.y,
					attached.rotation.z,
				]),
				size: [
					HouseGeometryHelpers.clampNum(baseSize[0] * attached.scale.x),
					HouseGeometryHelpers.clampNum(baseSize[1] * attached.scale.y),
					HouseGeometryHelpers.clampNum(baseSize[2] * attached.scale.z),
				],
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

		const resolvePickFromHit = (
			hits: THREE.Intersection[],
		): { key: string; label: string; layerId: string; posText: string } | null => {
			let roomFallback: { key: string; label: string; layerId: string; posText: string } | null = null;
			const layers = this.getLayers();
			for (const hit of hits) {
				let cur: THREE.Object3D | null = hit.object;
				while (
					cur &&
					!cur.userData.editorElementType &&
					cur.userData.colliderIndex === undefined &&
					cur.userData.slotIndex === undefined &&
					cur.userData.roomIndex === undefined
				) {
					cur = cur.parent;
				}
				if (!cur || !cur.visible) continue;
				let cat: ElementCategory | null = null;
				let idx = -1;
				if (cur.userData.colliderIndex !== undefined) {
					cat = "colliders";
					idx = cur.userData.colliderIndex as number;
				} else if (cur.userData.slotIndex !== undefined) {
					cat = "recommendedSlots";
					idx = cur.userData.slotIndex as number;
				} else if (cur.userData.roomIndex !== undefined) {
					cat = "rooms";
					idx = cur.userData.roomIndex as number;
				} else if (cur.userData.editorElementType && cur.userData.editorIndex !== undefined) {
					const elType = cur.userData.editorElementType as string;
					if (elType === "skybox") continue;
					cat =
						elType === "floor"
							? "ceilingsAndFloors"
							: elType === "wall"
								? "walls"
								: elType === "furnishing"
									? "furnishings"
									: elType === "prop"
										? "props"
										: elType === "railing"
											? "upperRailing"
											: elType === "terrain"
												? "terrains"
												: elType === "vegetation"
													? "vegetations"
													: elType === "tree"
														? "trees"
														: elType === "buildingMesh"
															? "buildingMeshes"
															: "windows";
					idx = cur.userData.editorIndex as number;
				}
				if (!cat || idx < 0) continue;
				const layerId = HouseGeometryHelpers.getItemLayerId(this.bundle, cat, idx, layers);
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
				const cPos = HouseGeometryHelpers.getItemWorldCenter(this.bundle, cat, idx);
				const resolved = {
					key: HouseGeometryHelpers.makeItemKey(cat, idx),
					label: `${cat} #${idx + 1}`,
					layerId,
					posText: `(${cPos.x.toFixed(2)}, ${cPos.y.toFixed(2)}, ${cPos.z.toFixed(2)})`,
				};
				if (cat === "rooms" && this.category !== "rooms") {
					if (!roomFallback) roomFallback = resolved;
					continue;
				}
				return resolved;
			}
			return roomFallback;
		};

		const applyTerrainStrokeAtPoint = (hitPoint: THREE.Vector3, entry: TerrainRuntimeEntry) => {
			if (!this.terrainWorking) return;
			if (this.terrainToolMode === "sculpt") {
				const updated = TerrainCore.applyHeightBrush(
					this.terrainWorking.terrain,
					hitPoint.x,
					hitPoint.z,
					this.terrainSculptBrush,
					this.terrainBrushRadius,
					this.terrainBrushStrength,
					this.terrainBrushTargetHeight,
				);
				this.terrainWorking.terrain = updated;
				const bufs = TerrainCore.buildTerrainGeometryBuffers(updated);
				const posAttr = entry.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
				const normAttr = entry.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
				if (posAttr && posAttr.count === bufs.positions.length / 3) {
					posAttr.set(bufs.positions);
					posAttr.needsUpdate = true;
				}
				if (normAttr && normAttr.count === bufs.normals.length / 3) {
					normAttr.set(bufs.normals);
					normAttr.needsUpdate = true;
				}
				entry.mesh.geometry.computeBoundingSphere();
			} else if (this.terrainToolMode === "paint") {
				TerrainVegetationBuilder.paintTerrainStrokeOnCanvas(
					entry,
					this.terrainWorking.terrain,
					hitPoint.x,
					hitPoint.z,
					this.terrainPaintTextureId,
					this.terrainBrushRadius,
					this.terrainPaintOpacity,
				);
				this.terrainWorking.dirtyPaint = true;
			}
		};

		const onPointerDown = (e: PointerEvent) => {
			downX = e.clientX;
			downY = e.clientY;

			if (
				this.mode === "house" &&
				this.category === "terrains" &&
				this.terrainToolMode !== "object" &&
				e.button === 0
			) {
				const entry = state.terrainEntries[this.selectedIndex];
				const terr = this.bundle.geometry.terrains?.[this.selectedIndex];
				if (entry && terr) {
					const rect = renderer.domElement.getBoundingClientRect();
					pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
					pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
					raycaster.setFromCamera(pointer, camera);
					const hits = raycaster.intersectObject(entry.mesh, false);
					if (hits.length > 0) {
						orbit.enabled = false;
						const pt = hits[0].point;
						if (this.terrainToolMode === "node") {
							const minX = terr.pos[0] - terr.width * 0.5;
							const minZ = terr.pos[2] - terr.depth * 0.5;
							this.terrainNodeCol = Math.max(
								0,
								Math.min(terr.resolutionX, Math.round(((pt.x - minX) / terr.width) * terr.resolutionX)),
							);
							this.terrainNodeRow = Math.max(
								0,
								Math.min(terr.resolutionZ, Math.round(((pt.z - minZ) / terr.depth) * terr.resolutionZ)),
							);
							this.refreshDetailsInspector();
							this.rebuildThreePreview();
							this.setStatus(`Picked terrain node (${this.terrainNodeCol}, ${this.terrainNodeRow}).`);
							return;
						}
						this.terrainBrushDragging = true;
						this.terrainWorking = {
							idx: this.selectedIndex,
							terrain: structuredClone(terr),
							dirtyPaint: false,
						};
						applyTerrainStrokeAtPoint(pt, entry);
						return;
					}
				}
			}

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

			if (this.mode === "house" && this.selectionMode === "marquee" && e.button === 0) {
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

			if (this.mode === "house" && this.category === "terrains" && this.terrainToolMode !== "object") {
				const entry = state.terrainEntries[this.selectedIndex];
				if (entry) {
					const rect = renderer.domElement.getBoundingClientRect();
					pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
					pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
					raycaster.setFromCamera(pointer, camera);
					const hits = raycaster.intersectObject(entry.mesh, false);
					if (hits.length > 0) {
						const pt = hits[0].point;
						state.brushCursorRing.visible = this.terrainToolMode !== "node";
						state.brushCursorRing.position.set(pt.x, pt.y + 0.06, pt.z);
						const rad = Math.max(0.2, this.terrainBrushRadius);
						state.brushCursorRing.scale.set(rad, rad, 1);
						if (this.terrainBrushDragging) {
							applyTerrainStrokeAtPoint(pt, entry);
						}
						this.hoveredHudInfo = `Terrain ${this.terrainToolMode}: (${pt.x.toFixed(1)}, ${pt.y.toFixed(2)}, ${pt.z.toFixed(1)})`;
						DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
						return;
					}
				}
				state.brushCursorRing.visible = false;
			} else {
				state.brushCursorRing.visible = false;
			}

			if (this.isTransforming) return;
			if (!this.active) return;

			if (transform.axis !== null) {
				this.hoveredHudInfo = `Gizmo Handle Locked/Hovered: Axis ${transform.axis}`;
				DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
				return;
			}

			const rect = renderer.domElement.getBoundingClientRect();
			if (
				e.clientX < rect.left ||
				e.clientX > rect.right ||
				e.clientY < rect.top ||
				e.clientY > rect.bottom
			) {
				return;
			}
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);

			if (this.mode === "house") {
				const pickables = [...state.colliderGroup.children, ...state.houseGroup.children];
				const hits = raycaster.intersectObjects(pickables, true);
				const picked = resolvePickFromHit(hits);
				this.hoveredHudInfo = picked
					? `Hover: ${picked.label} · Layer [${picked.layerId}] · ${picked.posText}`
					: "Hover: Empty Space";
				DomBuilder.setText(this.hudHoverEl, this.hoveredHudInfo);
			}
		};

		const onPointerUp = (e: PointerEvent) => {
			if (this.terrainBrushDragging) {
				this.terrainBrushDragging = false;
				if (this.cameraState.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				const work = this.terrainWorking;
				this.terrainWorking = null;
				if (work) {
					const entry = state.terrainEntries[work.idx];
					if (work.dirtyPaint && entry) {
						work.terrain.paintCanvasDataUrl = entry.paintCanvas.toDataURL("image/png");
					}
					this.mutateBundle((draft) => {
						if (draft.geometry.terrains?.[work.idx]) {
							draft.geometry.terrains[work.idx] = work.terrain;
						}
					}, work.dirtyPaint ? "Paint Terrain Texture" : "Sculpt Terrain Heights");
					this.setStatus(work.dirtyPaint ? "Painted terrain texture." : "Sculpted terrain heights.");
				}
				return;
			}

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
					const matchedKeys: string[] = [];
					for (const [k, obj] of state.elementMeshes) {
						if (!obj.visible) continue;
						const parsed = HouseGeometryHelpers.parseItemKey(k);
						if (!parsed) continue;
						const layerId = HouseGeometryHelpers.getItemLayerId(this.bundle, parsed.category, parsed.idx, layers);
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
						const worldPos = new THREE.Vector3();
						obj.getWorldPosition(worldPos);
						const scr = EditorGridHelper.projectToScreenRect(worldPos, camera, rect.width, rect.height);
						if (scr.visible && scr.x >= x1 && scr.x <= x2 && scr.y >= y1 && scr.y <= y2) {
							matchedKeys.push(k);
						}
					}
					if (matchedKeys.length > 0) {
						const finalKeys =
							e.ctrlKey || e.metaKey || e.shiftKey
								? Array.from(new Set([...this.selectedKeys, ...matchedKeys]))
								: matchedKeys;
						this.applyPrimarySelection(matchedKeys[0], finalKeys);
						this.setStatus(`Box-selected ${finalKeys.length} object(s).`);
					}
					return;
				}
			}

			if (this.isTransforming || transform.axis !== null) return;
			if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
			if (e.button !== 0) return;

			const rect = renderer.domElement.getBoundingClientRect();
			if (
				e.clientX < rect.left ||
				e.clientX > rect.right ||
				e.clientY < rect.top ||
				e.clientY > rect.bottom
			) {
				return;
			}
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);

			if (this.mode === "navmesh") {
				const nodeTargets = Array.from(state.navNodeMeshes.values());
				const nodeHits = raycaster.intersectObjects(nodeTargets, false);
				if (nodeHits.length > 0) {
					const hitId = nodeHits[0].object.userData.navNodeId as string;
					const src = this.connectSourceNodeId;
					if (src && src !== hitId) {
						this.connectSourceNodeId = null;
						this.mutateBundle((draft) => {
							const nm = draft.meta.navMesh;
							if (!nm) return;
							const exists = nm.edges.some(
								(edge) => (edge.a === src && edge.b === hitId) || (edge.a === hitId && edge.b === src),
							);
							nm.edges = exists
								? nm.edges.filter(
										(edge) =>
											!((edge.a === src && edge.b === hitId) || (edge.a === hitId && edge.b === src)),
									)
								: [...nm.edges, { a: src, b: hitId }];
						}, "Toggle NavMesh Edge");
						this.setStatus(`Toggled NavMesh edge ${src} <-> ${hitId}.`);
						return;
					}
					this.selectedNodeId = hitId;
					this.refreshAllUi();
					this.rebuildThreePreview();
					this.setStatus(`Selected NavMesh node ${hitId}.`);
					return;
				}

				if (this.placeOnFloorClick) {
					const floorHits = raycaster.intersectObjects(state.floorPickMeshes, true);
					if (floorHits.length > 0) {
						const pt = floorHits[0].point;
						const ySnap = pt.y > 2.2 ? 3.0 : pt.y < -1.0 ? -3.0 : 0;
						const newId = `nm_custom_${Date.now().toString(36).slice(-5)}`;
						this.selectedNodeId = newId;
						this.mutateBundle((draft) => {
							const nm = draft.meta.navMesh ?? { nodes: [], edges: [] };
							nm.nodes.push({
								id: newId,
								x: HouseGeometryHelpers.clampNum(pt.x),
								y: ySnap,
								z: HouseGeometryHelpers.clampNum(pt.z),
								floorTag: ySnap > 2 ? "upper" : ySnap < -1 ? "basement" : "ground",
							});
							draft.meta.navMesh = nm;
						}, "Drop NavMesh Node");
						this.setStatus(`Added NavMesh node ${newId}.`);
					}
				}
				return;
			}

			const pickables = [...state.colliderGroup.children, ...state.houseGroup.children];
			const hits = raycaster.intersectObjects(pickables, true);
			const picked = resolvePickFromHit(hits);
			if (picked) {
				if (e.ctrlKey || e.metaKey) {
					const exists = this.selectedKeys.includes(picked.key);
					const nextList = exists
						? this.selectedKeys.filter((k) => k !== picked.key)
						: [...this.selectedKeys, picked.key];
					this.applyPrimarySelection(picked.key, nextList.length > 0 ? nextList : [picked.key]);
				} else {
					this.applyPrimarySelection(picked.key);
				}
				this.setStatus(`Selected ${picked.label} (Layer: ${picked.layerId}).`);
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
		state.onResize = onResize;
		window.addEventListener("resize", onResize);
		const resizeObs = new ResizeObserver(onResize);
		resizeObs.observe(host);

		let rafId = 0;
		let loopRunning = false;
		let prevMs = performance.now();
		const tick = () => {
			if (this.disposed || !this.active) {
				loopRunning = false;
				return;
			}
			loopRunning = true;
			rafId = window.requestAnimationFrame(tick);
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
				orbit.target.copy(camera.position).addScaledVector(fwd, 4);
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

			if (state.billboardObjects.length > 0) {
				TerrainVegetationBuilder.updateBillboardOrientations(state.billboardObjects, camera);
			}

			renderer.render(scene, camera);
		};
		state.resumeLoop = () => {
			if (!this.disposed && this.active && !loopRunning) {
				prevMs = performance.now();
				tick();
			}
		};

		state.cleanup = () => {
			loopRunning = false;
			window.cancelAnimationFrame(rafId);
			resizeObs.disconnect();
			window.removeEventListener("resize", onResize);
			renderer.domElement.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("pointermove", onPointerMove);
			window.removeEventListener("pointerup", onPointerUp);
			renderer.domElement.removeEventListener("contextmenu", onContextMenu);
			window.removeEventListener("keyup", onKeyUpFly);
			transform.dispose();
			orbit.dispose();
			state.builtHouseResult?.dispose();
			state.builtHouseResult = null;
			ThreeResourceDisposer.clearGroupWithDispose(houseGroup);
			ThreeResourceDisposer.clearGroupWithDispose(colliderGroup);
			ThreeResourceDisposer.clearGroupWithDispose(navGroup);
			ThreeResourceDisposer.clearGroupWithDispose(selectionGroup);
			ThreeResourceDisposer.clearGroupWithDispose(gridGroup);
			ThreeResourceDisposer.disposeObject3D(brushCursorRing, true);
			ThreeResourceDisposer.disposeObject3D(nodeMarkerMesh, true);
			for (const d of palette.disposables) {
				d.dispose();
			}
			renderer.dispose();
			if (renderer.domElement.parentElement === host) {
				host.removeChild(renderer.domElement);
			}
		};
	}

	private rebuildThreePreview(): void {
		const ctx = this.threeCtx;
		if (!ctx || this.isTransforming || this.terrainBrushDragging) return;

		ctx.transform.detach();
		ctx.elementMeshes.clear();
		ctx.navNodeMeshes.clear();
		ctx.floorPickMeshes = [];

		ctx.builtHouseResult?.dispose();
		ctx.builtHouseResult = null;
		ThreeResourceDisposer.clearGroupWithDispose(ctx.houseGroup);
		ThreeResourceDisposer.clearGroupWithDispose(ctx.colliderGroup);
		ThreeResourceDisposer.clearGroupWithDispose(ctx.navGroup);
		ThreeResourceDisposer.clearGroupWithDispose(ctx.selectionGroup);

		const built = HouseBuilder.build(ctx.palette, this.bundle);
		ctx.builtHouseResult = built;
		ctx.houseGroup.add(built.root);
		ctx.floorPickMeshes = built.surfaceMeshes;
		ctx.terrainEntries = built.terrainEntries;
		ctx.billboardObjects = built.billboardObjects;

		const layers = this.getLayers();
		const selSet = new Set(this.selectedKeys);
		const primaryKey = this.getPrimaryKey();

		this.bundle.meta.recommendedSlots.forEach((slot, idx) => {
			const ring = built.slotRings.get(slot.id);
			if (ring) {
				const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, "recommendedSlots", idx, layers);
				ring.visible = EditorLayerUtils.isLayerVisible(lId, layers);
				ring.userData.slotIndex = idx;
				ring.userData.editorCategory = "recommendedSlots";
				ring.userData.editorIdx = idx;
				ctx.elementMeshes.set(HouseGeometryHelpers.makeItemKey("recommendedSlots", idx), ring);
			}
		});

		built.root.traverse((obj) => {
			const t = obj.userData.editorElementType as string | undefined;
			const rawIdx = obj.userData.editorIndex as number | undefined;
			if (!t) return;
			if (t === "skybox") {
				obj.userData.editorCategory = "skybox";
				obj.userData.editorIdx = 0;
				ctx.elementMeshes.set("skybox:0", obj);
				return;
			}
			if (rawIdx === undefined) return;
			const cat: ElementCategory =
				t === "floor"
					? "ceilingsAndFloors"
					: t === "wall"
						? "walls"
						: t === "furnishing"
							? "furnishings"
							: t === "prop"
								? "props"
								: t === "railing"
									? "upperRailing"
									: t === "terrain"
										? "terrains"
										: t === "vegetation"
											? "vegetations"
											: t === "tree"
												? "trees"
												: t === "buildingMesh"
													? "buildingMeshes"
													: "windows";
			const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, cat, rawIdx, layers);
			obj.visible = EditorLayerUtils.isLayerVisible(lId, layers);
			obj.userData.editorCategory = cat;
			obj.userData.editorIdx = rawIdx;
			ctx.elementMeshes.set(HouseGeometryHelpers.makeItemKey(cat, rawIdx), obj);
		});

		this.bundle.geometry.colliders.forEach((col, idx) => {
			const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, "colliders", idx, layers);
			const layerVis = EditorLayerUtils.isLayerVisible(lId, layers);
			const key = HouseGeometryHelpers.makeItemKey("colliders", idx);
			const isSel = this.mode === "house" && selSet.has(key);
			if (!layerVis || (!this.showColliders && !isSel)) return;
			const w = Math.max(0.05, col.maxX - col.minX);
			const h = Math.max(0.05, col.maxY - col.minY);
			const d = Math.max(0.05, col.maxZ - col.minZ);
			const isEnabled = col.enabled !== false;
			const colorHex = isSel ? 0xa3e635 : isEnabled ? 0x22c55e : 0x64748b;
			const wireMesh = new THREE.Mesh(
				new THREE.BoxGeometry(w, h, d),
				new THREE.MeshBasicMaterial({
					color: colorHex,
					wireframe: true,
					transparent: true,
					opacity: isSel ? 0.95 : 0.42,
				}),
			);
			wireMesh.position.set(
				(col.minX + col.maxX) * 0.5,
				(col.minY + col.maxY) * 0.5,
				(col.minZ + col.maxZ) * 0.5,
			);
			const [crx, cry, crz] = RotationDegreesUtils.resolveEulerRadians(col.rotDeg, undefined, col.rotY);
			wireMesh.rotation.set(crx, cry, crz);
			wireMesh.userData.colliderIndex = idx;
			wireMesh.userData.editorCategory = "colliders";
			wireMesh.userData.editorIdx = idx;
			ctx.colliderGroup.add(wireMesh);
			ctx.elementMeshes.set(key, wireMesh);
		});

		if (this.showColliders) {
			const boxCats = ["walls", "ceilingsAndFloors", "furnishings", "upperRailing"] as const;
			for (const bCat of boxCats) {
				this.bundle.geometry[bCat].forEach((el, idx) => {
					if (!el.collider?.enabled) return;
					const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, bCat, idx, layers);
					if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
					const compSize = el.collider.size ?? el.size;
					const compOff = el.collider.offset ?? [0, 0, 0];
					const [erx, ery, erz] = RotationDegreesUtils.resolveEulerRadians(el.rotDeg, el.rot, el.rotY);
					const [crx, cry, crz] = RotationDegreesUtils.resolveEulerRadians(el.collider.rotDeg);
					const offVec = new THREE.Vector3(compOff[0], compOff[1], compOff[2]).applyEuler(
						new THREE.Euler(erx, ery, erz, "XYZ"),
					);
					const compWire = new THREE.Mesh(
						new THREE.BoxGeometry(
							Math.max(0.04, compSize[0]),
							Math.max(0.04, compSize[1]),
							Math.max(0.04, compSize[2]),
						),
						new THREE.MeshBasicMaterial({
							color: 0x34d399,
							wireframe: true,
							transparent: true,
							opacity: 0.65,
						}),
					);
					compWire.position.set(el.pos[0] + offVec.x, el.pos[1] + offVec.y, el.pos[2] + offVec.z);
					compWire.rotation.set(erx + crx, ery + cry, erz + crz);
					ctx.colliderGroup.add(compWire);
				});
			}

			(this.bundle.geometry.props ?? []).forEach((prop, idx) => {
				if (prop.colliderEnabled === false) return;
				const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, "props", idx, layers);
				if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
				const geoDef = ElectricalCatalog.getGeometryForProp(prop.partId);
				const cols = PartSubpartUtils.collectPropColliders(geoDef, prop);
				for (const col of cols) {
					const compWire = new THREE.Mesh(
						new THREE.BoxGeometry(
							Math.max(0.04, col.maxX - col.minX),
							Math.max(0.04, col.maxY - col.minY),
							Math.max(0.04, col.maxZ - col.minZ),
						),
						new THREE.MeshBasicMaterial({
							color: 0x34d399,
							wireframe: true,
							transparent: true,
							opacity: 0.65,
						}),
					);
					compWire.position.set(
						(col.minX + col.maxX) * 0.5,
						(col.minY + col.maxY) * 0.5,
						(col.minZ + col.maxZ) * 0.5,
					);
					const [crx, cry, crz] = RotationDegreesUtils.resolveEulerRadians(col.rotDeg, undefined, col.rotY);
					compWire.rotation.set(crx, cry, crz);
					ctx.colliderGroup.add(compWire);
				}
			});

			(this.bundle.geometry.trees ?? []).forEach((tr, idx) => {
				if (tr.mode !== "local_mesh" || tr.colliderEnabled === false) return;
				const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, "trees", idx, layers);
				if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
				const sY = tr.scale?.[1] ?? 1;
				const trunkH = Math.max(0.6, tr.trunkHeight * sY);
				const trunkRad = Math.max(0.12, tr.trunkRadius * Math.max(tr.scale?.[0] ?? 1, tr.scale?.[2] ?? 1));
				const wire = new THREE.Mesh(
					new THREE.BoxGeometry(trunkRad * 2, trunkH, trunkRad * 2),
					new THREE.MeshBasicMaterial({
						color: 0x34d399,
						wireframe: true,
						transparent: true,
						opacity: 0.65,
					}),
				);
				wire.position.set(tr.pos[0], tr.pos[1] + trunkH * 0.5, tr.pos[2]);
				ctx.colliderGroup.add(wire);
			});
		}

		this.bundle.meta.rooms.forEach((rm, idx) => {
			const key = HouseGeometryHelpers.makeItemKey("rooms", idx);
			const lId = HouseGeometryHelpers.getItemLayerId(this.bundle, "rooms", idx, layers);
			if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
			const isSel = this.mode === "house" && selSet.has(key);
			const boxGeo = new THREE.BoxGeometry(
				Math.max(0.2, rm.maxX - rm.minX),
				Math.max(0.2, rm.maxY - rm.minY),
				Math.max(0.2, rm.maxZ - rm.minZ),
			);
			const roomMesh = new THREE.Mesh(
				boxGeo,
				new THREE.MeshBasicMaterial({
					color: isSel ? 0xfb7185 : 0x38bdf8,
					transparent: true,
					opacity: isSel ? 0.14 : 0.035,
					depthWrite: false,
				}),
			);
			const edges = new THREE.EdgesGeometry(boxGeo);
			roomMesh.add(
				new THREE.LineSegments(
					edges,
					new THREE.LineBasicMaterial({
						color: isSel ? 0xfb7185 : 0x38bdf8,
						transparent: true,
						opacity: isSel ? 0.95 : 0.34,
					}),
				),
			);
			roomMesh.position.set(
				(rm.minX + rm.maxX) * 0.5,
				(rm.minY + rm.maxY) * 0.5,
				(rm.minZ + rm.maxZ) * 0.5,
			);
			const [rrx, rry, rrz] = RotationDegreesUtils.resolveEulerRadians(rm.rotDeg);
			roomMesh.rotation.set(rrx, rry, rrz);
			roomMesh.userData.roomIndex = idx;
			roomMesh.userData.editorCategory = "rooms";
			roomMesh.userData.editorIdx = idx;
			ctx.houseGroup.add(roomMesh);
			ctx.elementMeshes.set(key, roomMesh);
		});

		ctx.nodeMarkerMesh.visible = false;
		if (this.mode === "house" && this.category === "terrains" && this.terrainToolMode === "node") {
			const terr = this.bundle.geometry.terrains?.[this.selectedIndex];
			if (terr) {
				const c = Math.max(0, Math.min(terr.resolutionX, this.terrainNodeCol));
				const r = Math.max(0, Math.min(terr.resolutionZ, this.terrainNodeRow));
				const wx = terr.pos[0] - terr.width * 0.5 + (c / terr.resolutionX) * terr.width;
				const wz = terr.pos[2] - terr.depth * 0.5 + (r / terr.resolutionZ) * terr.depth;
				const wy = terr.pos[1] + (terr.heights[r * (terr.resolutionX + 1) + c] ?? 0);
				ctx.nodeMarkerMesh.position.set(wx, wy + 0.08, wz);
				ctx.nodeMarkerMesh.visible = true;
			}
		}

		if (this.mode === "house") {
			for (const sKey of this.selectedKeys) {
				const obj = ctx.elementMeshes.get(sKey);
				if (obj && obj.visible && sKey !== "skybox:0") {
					ctx.selectionGroup.add(new THREE.BoxHelper(obj, sKey === primaryKey ? 0xf59e0b : 0x38bdf8));
				}
			}

			const target = ctx.elementMeshes.get(primaryKey);
			const terrainBusy = this.category === "terrains" && this.terrainToolMode !== "object";
			if (target && target.visible && !terrainBusy) {
				const targetLayer = HouseGeometryHelpers.getItemLayerId(
					this.bundle,
					this.category,
					this.selectedIndex,
					layers,
				);
				const lDef = layers.find((l) => l.id === targetLayer);
				if (!lDef?.locked) {
					ctx.transform.setMode(this.gizmoMode);
					ctx.transform.attach(target);
				}
			}
		}

		if (this.mode === "navmesh" && this.bundle.meta.navMesh) {
			const nm = this.bundle.meta.navMesh;
			const nodeById = new Map(nm.nodes.map((n) => [n.id, n]));
			const linePos: number[] = [];
			for (const edge of nm.edges) {
				const a = nodeById.get(edge.a);
				const b = nodeById.get(edge.b);
				if (!a || !b) continue;
				linePos.push(a.x, a.y + 0.14, a.z, b.x, b.y + 0.14, b.z);
			}
			if (linePos.length > 0) {
				const edgeGeo = new THREE.BufferGeometry();
				edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePos, 3));
				ctx.navGroup.add(
					new THREE.LineSegments(
						edgeGeo,
						new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 }),
					),
				);
			}

			const sphereGeo = new THREE.SphereGeometry(0.14, 12, 10);
			for (const n of nm.nodes) {
				const isSel = n.id === this.selectedNodeId;
				const isSrc = n.id === this.connectSourceNodeId;
				const col = isSel
					? 0x84cc16
					: isSrc
						? 0xf43f5e
						: n.floorTag === "upper"
							? 0x38bdf8
							: n.floorTag === "basement"
								? 0xa855f7
								: n.floorTag === "stair"
									? 0xf97316
									: 0xfacc15;
				const mesh = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: col }));
				mesh.position.set(n.x, n.y + 0.15, n.z);
				mesh.userData.navNodeId = n.id;
				ctx.navGroup.add(mesh);
				ctx.navNodeMeshes.set(n.id, mesh);
				if (isSel) {
					ctx.transform.setMode("translate");
					ctx.transform.attach(mesh);
				}
			}

			if (this.testPathPoints.length >= 2) {
				const pts = this.testPathPoints.map((p) => new THREE.Vector3(p.x, p.y + 0.25, p.z));
				ctx.navGroup.add(
					new THREE.Line(
						new THREE.BufferGeometry().setFromPoints(pts),
						new THREE.LineBasicMaterial({ color: 0x4ade80 }),
					),
				);
			}
		}
	}

	private handleWindowKeyDown(e: KeyboardEvent): void {
		if (!this.active) return;
		this.flyKeys.add(e.code);
		const match = KeybindManager.resolveEvent(e, { groupId: "house_editor" });
		if (!match) return;

		const act = match.binding.action;
		if (act === "axis_lock_x") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "X" ? "free" : "X";
			this.syncTransformControlsConfig();
			this.syncGridCameraBar();
			this.syncHudText();
		} else if (act === "axis_lock_y") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "Y" ? "free" : "Y";
			this.syncTransformControlsConfig();
			this.syncGridCameraBar();
			this.syncHudText();
		} else if (act === "axis_lock_z") {
			e.preventDefault();
			this.axisConstraint = this.axisConstraint === "Z" ? "free" : "Z";
			this.syncTransformControlsConfig();
			this.syncGridCameraBar();
			this.syncHudText();
		} else if (act === "cancel_transform") {
			if (this.axisConstraint !== "free" || this.selectionMode === "marquee") {
				e.preventDefault();
				e.stopImmediatePropagation();
				this.axisConstraint = "free";
				this.selectionMode = "click";
				this.syncTransformControlsConfig();
				this.syncGridCameraBar();
				this.syncHudText();
			}
		} else if (act === "mode_translate") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "translate";
			this.syncTransformControlsConfig();
			this.syncToolbarVisuals();
		} else if (act === "mode_rotate") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "rotate";
			this.syncTransformControlsConfig();
			this.syncToolbarVisuals();
		} else if (act === "mode_scale") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.gizmoMode = "scale";
			this.syncTransformControlsConfig();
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
			this.syncTransformControlsConfig();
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
			this.refreshLeftAndHud();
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
			this.handleSaveHouse();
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

	private createWorkspaceHandle(): StudioBridgeTypes.StudioWorkspaceHandle {
		return {
			createNew: () => {
				const newId = `custom_map_${Date.now().toString(36).slice(-4)}`;
				const base = structuredClone(HouseLoader.loadHouse(this.houseIds[0] ?? "suburban_ranch"));
				const nextBundle: HouseLoaderTypes.LoadedHouseBundle = {
					meta: {
						...base.meta,
						id: newId,
						name: `New Map (${newId})`,
						isCustom: true,
						rooms: [
							{
								id: "main_room",
								label: "Main Room",
								minX: -5,
								maxX: 5,
								minY: 0,
								maxY: 3,
								minZ: -5,
								maxZ: 5,
								layerId: "slots",
							},
						],
						recommendedSlots: [],
						navMesh: { nodes: [], edges: [] },
					},
					geometry: {
						layers: EditorLayerUtils.ensureHouseLayers(undefined),
						walls: [
							{
								id: "wall_n",
								label: "North Wall",
								pos: [0, 1.5, -5],
								size: [10, 3, 0.25],
								material: "drywall",
								layerId: "structure",
							},
						],
						ceilingsAndFloors: [
							{
								id: "floor_0",
								label: "Ground Slab",
								pos: [0, -0.05, 0],
								size: [12, 0.1, 12],
								material: "wood",
								layerId: "structure",
							},
						],
						windows: [],
						stairs: [],
						frontDoor: structuredClone(base.geometry.frontDoor),
						upperRailing: [],
						furnishings: [],
						colliders: [],
						props: [],
						terrains: [],
						vegetations: [],
						trees: [],
						buildingMeshes: [],
					},
				};
				this.bundle = nextBundle;
				this.selectedHouseId = newId;
				this.category = "walls";
				this.selectedIndex = 0;
				this.selectedKeys = ["walls:0"];
				this.refreshAllUi();
				this.rebuildThreePreview();
				this.setStatus(`Created blank map "${nextBundle.meta.name}" (${newId}).`);
			},
			openItem: (itemId) => this.switchHouse(itemId),
			save: () => {
				const trimmedId = this.bundle.meta.id.trim() || `custom_house_${Date.now().toString(36).slice(-4)}`;
				this.handleSaveHouse();
				return { ok: true, savedId: trimmedId, message: `Saved Maps/${trimmedId}` };
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Maps", categoryPath);
				if (!val.ok) {
					return { ok: false, error: val.error };
				}
				const leafRaw = val.normalizedPath.replace(/^Maps\//i, "").replace(/\.json$/i, "");
				const savedId = leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `custom_house_${Date.now().toString(36).slice(-4)}`;
				const toSave: HouseLoaderTypes.LoadedHouseBundle = {
					...this.bundle,
					meta: {
						...this.bundle.meta,
						id: savedId,
						name: name?.trim() || this.bundle.meta.name || savedId,
						isCustom: true,
					},
					geometry: {
						...this.bundle.geometry,
						layers: EditorLayerUtils.ensureHouseLayers(this.bundle.geometry.layers),
					},
				};
				DeveloperContentStore.saveCustomHouse(toSave);
				this.bundle = toSave;
				this.houseIds = HouseLoader.listHouseIds();
				this.selectedHouseId = savedId;
				this.onHouseSavedCb(toSave);
				this.refreshAllUi();
				this.setStatus(`Saved As ${val.normalizedPath} (${savedId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: `${this.bundle.meta.id || "map"}.json`,
				content: JSON.stringify(this.bundle, null, "\t"),
				mimeType: "application/json",
			}),
			hasSelection: () =>
				this.mode === "navmesh" ? this.selectedNodeId !== null : this.selectedKeys.length > 0,
			getSelectionLabel: () => {
				if (this.mode === "navmesh") return this.selectedNodeId ?? "Node";
				return `${this.selectedKeys.length} map item(s)`;
			},
			copySelection: () => {
				if (this.mode === "navmesh") return null;
				const items: Array<{ category: ElementCategory; data: unknown }> = [];
				for (const k of this.selectedKeys) {
					const parsed = HouseGeometryHelpers.parseItemKey(k);
					if (!parsed) continue;
					const { category: cat, idx } = parsed;
					let data: unknown = null;
					if (cat === "rooms") data = this.bundle.meta.rooms[idx];
					else if (cat === "recommendedSlots") data = this.bundle.meta.recommendedSlots[idx];
					else if (cat === "props") data = this.bundle.geometry.props?.[idx];
					else if (cat === "terrains") data = this.bundle.geometry.terrains?.[idx];
					else if (cat === "vegetations") data = this.bundle.geometry.vegetations?.[idx];
					else if (cat === "trees") data = this.bundle.geometry.trees?.[idx];
					else if (cat === "buildingMeshes") data = this.bundle.geometry.buildingMeshes?.[idx];
					else if (cat === "skybox") data = this.bundle.geometry.skybox;
					else data = this.bundle.geometry[cat][idx];
					if (data) items.push({ category: cat, data: structuredClone(data) });
				}
				if (items.length === 0) return null;
				return {
					kind: "house_items",
					payload: items,
					label: `${items.length} map element(s)`,
				};
			},
			cutSelection: () => {
				const clip = this.handle.copySelection();
				if (clip) this.handleDeleteSelected();
				return clip;
			},
			pasteClipboard: (clip) => {
				if (!clip || clip.kind !== "house_items" || !Array.isArray(clip.payload)) return false;
				const entries = clip.payload as Array<{ category: ElementCategory; data: Record<string, unknown> }>;
				if (entries.length === 0) return false;
				const addedKeys: string[] = [];
				this.mutateBundle((next) => {
					for (const entry of entries) {
						const clone = structuredClone(entry.data);
						if (Array.isArray(clone.pos)) {
							clone.pos = [
								HouseGeometryHelpers.clampNum(Number(clone.pos[0]) + 0.5),
								Number(clone.pos[1]),
								Number(clone.pos[2]),
							];
						}
						if (typeof clone.id === "string") {
							clone.id = `${clone.id}_copy_${Date.now().toString(36).slice(-3)}`;
						}
						const cat = entry.category;
						if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
							next.geometry[cat].push(clone as unknown as HouseLoaderTypes.HouseBoxElement);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry[cat].length - 1));
						} else if (cat === "windows") {
							next.geometry.windows.push(clone as unknown as HouseLoaderTypes.HouseWindowDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.windows.length - 1));
						} else if (cat === "colliders") {
							next.geometry.colliders.push(clone as unknown as HouseLoaderTypes.HouseColliderDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.colliders.length - 1));
						} else if (cat === "props") {
							next.geometry.props = next.geometry.props ?? [];
							next.geometry.props.push(clone as unknown as HouseLoaderTypes.HousePropPlacementDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.props.length - 1));
						} else if (cat === "terrains") {
							next.geometry.terrains = next.geometry.terrains ?? [];
							next.geometry.terrains.push(clone as unknown as TerrainCoreTypes.TerrainDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.terrains.length - 1));
						} else if (cat === "vegetations") {
							next.geometry.vegetations = next.geometry.vegetations ?? [];
							next.geometry.vegetations.push(clone as unknown as TerrainCoreTypes.VegetationDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.vegetations.length - 1));
						} else if (cat === "trees") {
							next.geometry.trees = next.geometry.trees ?? [];
							next.geometry.trees.push(clone as unknown as TerrainCoreTypes.TreeDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.trees.length - 1));
						} else if (cat === "buildingMeshes") {
							next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
							next.geometry.buildingMeshes.push(clone as unknown as TerrainCoreTypes.BuildingMeshDef);
							addedKeys.push(HouseGeometryHelpers.makeItemKey(cat, next.geometry.buildingMeshes.length - 1));
						}
					}
				}, "Paste Map Element(s)");
				if (addedKeys.length > 0) {
					this.applyPrimarySelection(addedKeys[0], addedKeys);
					this.setStatus(`Pasted ${addedKeys.length} map item(s).`);
					return true;
				}
				return false;
			},
			duplicateSelection: () => {
				if (this.mode === "house") this.handleDuplicateSelected();
			},
			deleteSelection: () => {
				if (this.mode === "navmesh") this.handleDeleteSelectedNavNode();
				else this.handleDeleteSelected();
			},
			getViewOptions: () => [
				{ id: "colliders", label: "Show Colliders Overlay", checked: this.showColliders },
				{ id: "grid", label: "Show Floor Grid", checked: this.gridConfig.enabled },
				{ id: "snap", label: "Grid & Rotation Snap", checked: this.gridConfig.snapEnabled },
				{ id: "origin", label: "Camera Origin Pivot Gizmo", checked: this.cameraState.showOriginGizmo },
				{ id: "cam_persp", label: "Camera: Perspective", action: true },
				{ id: "cam_top", label: "Camera: Top Ortho-Like", action: true },
			],
			toggleViewOption: (optId) => {
				if (optId === "colliders") {
					this.showColliders = !this.showColliders;
					this.syncToolbarVisuals();
					this.rebuildThreePreview();
				} else if (optId === "grid") {
					this.gridConfig = { ...this.gridConfig, enabled: !this.gridConfig.enabled };
					this.rebuildGrid();
					this.syncGridCameraBar();
				} else if (optId === "snap") {
					this.gridConfig = { ...this.gridConfig, snapEnabled: !this.gridConfig.snapEnabled };
					this.syncTransformControlsConfig();
					this.syncGridCameraBar();
				} else if (optId === "origin") {
					this.cameraState = {
						...this.cameraState,
						showOriginGizmo: !this.cameraState.showOriginGizmo,
					};
					this.syncCameraControlsState();
					this.syncGridCameraBar();
				} else if (optId === "cam_persp") {
					this.handleSnapCameraView("persp");
				} else if (optId === "cam_top") {
					this.handleSnapCameraView("top");
				}
			},
			getStatus: () => this.buildStatusInfo(),
		};
	}

	public dispose(): void {
		this.disposed = true;
		this.active = false;
		this.unsubscribeSettings();
		this.unsubscribeKeybinds();
		window.removeEventListener("keydown", this.onKeyDownHandler, true);
		KeybindManager.clearRuntimeLayerOverride("editor_fly_cam");
		this.detailsInspectorView.dispose();
		this.threeCtx?.cleanup();
		this.threeCtx = null;
	}
}
