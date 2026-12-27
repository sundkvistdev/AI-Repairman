import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { HouseLoader } from "../../simulation/HouseLoader";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { HouseLayout } from "../../simulation/HouseLayout";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { PartSubpartUtils } from "../../simulation/PartSubpartUtils";
import { GrandmaPathfinder } from "../../simulation/GrandmaPathfinder";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { HouseMaterials, HouseMaterialPalette } from "../../world/HouseMaterials";
import { HouseBuilder, HouseBuildResult } from "../../world/HouseBuilder";
import { ThreeResourceDisposer } from "../../world/ThreeResourceDisposer";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { EditorGridHelper, HOUSE_GRID_PRESETS } from "../../editor/EditorGridHelper";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { KeybindManager } from "../../input/KeybindManager";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { EditorSettings } from "../../editor/EditorSettings";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { TerrainCore } from "../../terrain/TerrainCore";
import { TerrainCoreTypes } from "../../terrain/TerrainCoreTypes";
import { TerrainRuntimeEntry, TerrainVegetationBuilder } from "../../world/TerrainVegetationBuilder";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { UnifiedSceneModel } from "../../editor/UnifiedSceneModel";
import { UnifiedSceneModelTypes } from "../../editor/UnifiedSceneModelTypes";
import { ComponentInspectorPanel } from "./ComponentInspectorPanel";
import { EditorLayerPanel } from "./EditorLayerPanel";
import { EditorHierarchyItem } from "./EditorHierarchyPanel";
import { MapSceneHierarchyPanel } from "./MapSceneHierarchyPanel";
import { EditorGridCameraBar } from "./EditorGridCameraBar";
import { ComboAutocomplete, CompactSection, CompactVec3Row } from "./EditorUiPrimitives";
import { ResizableSplitPane } from "./ResizableSplitPane";
import {
	Box,
	Download,
	Layers,
	ListTree,
	Move,
	Plus,
	RotateCw,
	Route,
	Save,
	Scale,
	ShieldCheck,
	Sliders,
	Trash2,
} from "lucide-react";

export interface HouseGeometryEditorProps {
	mode: "house" | "navmesh";
	initialHouseId: string;
	externalToolCmd?: { tool: string; seq: number };
	isActive?: boolean;
	history?: EditorHistoryManager;
	bridgeRef?: React.MutableRefObject<StudioBridgeTypes.StudioWorkspaceHandle | null>;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onHouseSaved: (bundle: HouseLoaderTypes.LoadedHouseBundle) => void;
}

type ElementCategory =
	| "walls"
	| "ceilingsAndFloors"
	| "furnishings"
	| "props"
	| "windows"
	| "upperRailing"
	| "colliders"
	| "recommendedSlots"
	| "rooms"
	| "terrains"
	| "vegetations"
	| "trees"
	| "buildingMeshes"
	| "skybox";

function clampNum(v: number, fallback = 0): number {
	return Number.isFinite(v) ? Number(v.toFixed(3)) : fallback;
}

function makeHouseItemKey(cat: ElementCategory, idx: number): string {
	return `${cat}:${idx}`;
}

function parseHouseItemKey(key: string): { category: ElementCategory; idx: number } | null {
	const parts = key.split(":");
	if (parts.length !== 2) return null;
	const idx = Number(parts[1]);
	if (!Number.isInteger(idx) || idx < 0) return null;
	return { category: parts[0] as ElementCategory, idx };
}

function getHouseItemLayerId(
	bundle: HouseLoaderTypes.LoadedHouseBundle,
	cat: ElementCategory,
	idx: number,
	layers: EditorCoreTypes.EditorLayerDef[],
): string {
	const fallback =
		cat === "terrains" || cat === "buildingMeshes" || cat === "skybox"
			? "structure"
			: cat === "vegetations" || cat === "trees"
				? "furnishings"
				: EditorLayerUtils.defaultHouseLayerForCategory(cat);
	let rawLayer: string | undefined;
	if (cat === "rooms") rawLayer = bundle.meta.rooms[idx]?.layerId;
	else if (cat === "recommendedSlots") rawLayer = bundle.meta.recommendedSlots[idx]?.layerId;
	else if (cat === "colliders") rawLayer = bundle.geometry.colliders[idx]?.layerId;
	else if (cat === "windows") rawLayer = bundle.geometry.windows[idx]?.layerId;
	else if (cat === "props") rawLayer = bundle.geometry.props?.[idx]?.layerId;
	else if (cat === "terrains") rawLayer = bundle.geometry.terrains?.[idx]?.layerId;
	else if (cat === "vegetations") rawLayer = bundle.geometry.vegetations?.[idx]?.layerId;
	else if (cat === "trees") rawLayer = bundle.geometry.trees?.[idx]?.layerId;
	else if (cat === "buildingMeshes") rawLayer = bundle.geometry.buildingMeshes?.[idx]?.layerId;
	else if (cat === "skybox") rawLayer = "structure";
	else rawLayer = bundle.geometry[cat][idx]?.layerId;
	return EditorLayerUtils.resolveEffectiveLayerId(rawLayer, fallback, layers);
}

function getHouseItemWorldCenter(
	bundle: HouseLoaderTypes.LoadedHouseBundle,
	cat: ElementCategory,
	idx: number,
): THREE.Vector3 {
	if (cat === "colliders") {
		const c = bundle.geometry.colliders[idx];
		if (!c) return new THREE.Vector3();
		return new THREE.Vector3((c.minX + c.maxX) * 0.5, (c.minY + c.maxY) * 0.5, (c.minZ + c.maxZ) * 0.5);
	}
	if (cat === "recommendedSlots") {
		const s = bundle.meta.recommendedSlots[idx];
		return s ? new THREE.Vector3(s.position.x, s.position.y, s.position.z) : new THREE.Vector3();
	}
	if (cat === "rooms") {
		const r = bundle.meta.rooms[idx];
		if (!r) return new THREE.Vector3();
		return new THREE.Vector3((r.minX + r.maxX) * 0.5, (r.minY + r.maxY) * 0.5, (r.minZ + r.maxZ) * 0.5);
	}
	if (cat === "windows") {
		const w = bundle.geometry.windows[idx];
		return w ? new THREE.Vector3(w.pos[0], w.pos[1], w.pos[2]) : new THREE.Vector3();
	}
	if (cat === "props") {
		const p = bundle.geometry.props?.[idx];
		return p ? new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]) : new THREE.Vector3();
	}
	if (cat === "terrains") {
		const t = bundle.geometry.terrains?.[idx];
		return t ? new THREE.Vector3(t.pos[0], t.pos[1], t.pos[2]) : new THREE.Vector3();
	}
	if (cat === "vegetations") {
		const v = bundle.geometry.vegetations?.[idx];
		return v ? new THREE.Vector3(v.pos[0], v.pos[1], v.pos[2]) : new THREE.Vector3();
	}
	if (cat === "trees") {
		const tr = bundle.geometry.trees?.[idx];
		return tr ? new THREE.Vector3(tr.pos[0], tr.pos[1], tr.pos[2]) : new THREE.Vector3();
	}
	if (cat === "buildingMeshes") {
		const bm = bundle.geometry.buildingMeshes?.[idx];
		return bm ? new THREE.Vector3(bm.pos[0], bm.pos[1], bm.pos[2]) : new THREE.Vector3();
	}
	if (cat === "skybox") {
		const sb = bundle.geometry.skybox;
		return sb?.pos ? new THREE.Vector3(sb.pos[0], sb.pos[1], sb.pos[2]) : new THREE.Vector3(0, 14, 0);
	}
	const item = bundle.geometry[cat][idx];
	return item ? new THREE.Vector3(item.pos[0], item.pos[1], item.pos[2]) : new THREE.Vector3();
}

export const HouseGeometryEditor: React.FC<HouseGeometryEditorProps> = ({
	mode,
	initialHouseId,
	externalToolCmd,
	isActive = true,
	history,
	bridgeRef,
	onStatusChange,
	onHouseSaved,
}) => {
	const [houseIds, setHouseIds] = useState<string[]>(() => HouseLoader.listHouseIds());
	const [selectedHouseId, setSelectedHouseId] = useState<string>(initialHouseId);
	const [bundle, setBundleRaw] = useState<HouseLoaderTypes.LoadedHouseBundle>(() => {
		const loaded = HouseLoader.loadHouse(initialHouseId);
		return {
			...loaded,
			geometry: {
				...loaded.geometry,
				layers: EditorLayerUtils.ensureHouseLayers(loaded.geometry.layers),
			},
		};
	});

	// Selection & Hierarchy State
	const [category, setCategory] = useState<ElementCategory>("walls");
	const [selectedIndex, setSelectedIndex] = useState<number>(0);
	const [selectedKeys, setSelectedKeys] = useState<string[]>(["walls:0"]);
	const [lastClickedKey, setLastClickedKey] = useState<string | null>("walls:0");
	const [selectionMode, setSelectionMode] = useState<EditorCoreTypes.EditorSelectionMode>("click");
	const [marqueeRect, setMarqueeRect] = useState<{
		left: number;
		top: number;
		width: number;
		height: number;
	} | null>(null);

	// Layer State
	const layers = useMemo(
		() => EditorLayerUtils.ensureHouseLayers(bundle.geometry.layers),
		[bundle.geometry.layers],
	);
	const [activeLayerId, setActiveLayerId] = useState<string>("structure");
	const [limitSelectionToActiveLayer, setLimitSelectionToActiveLayer] = useState<boolean>(false);

	// Transform, Grid, Camera & Sidebar Tabs
	const [gizmoMode, setGizmoMode] = useState<"translate" | "rotate" | "scale">("translate");
	const gizmoModeRef = useRef(gizmoMode);
	gizmoModeRef.current = gizmoMode;
	const [axisConstraint, setAxisConstraint] = useState<EditorCoreTypes.EditorAxisConstraint>("free");
	const [gridConfig, setGridConfig] = useState<EditorCoreTypes.EditorGridConfig>(() => {
		const base = EditorGridHelper.createDefaultHouseGridConfig();
		const prefs = EditorSettings.get();
		return {
			...base,
			visible: prefs.gridVisible,
			snapEnabled: prefs.defaultSnapEnabled,
			rotationSnapDeg: prefs.defaultRotSnapDeg,
		};
	});
	const [cameraState, setCameraState] = useState<EditorCoreTypes.EditorCameraState>({
		mode: "orbit_fixed",
		fixedOrigin: [0, 1.4, 0],
		showOriginGizmo: true,
		flySpeed: 6.5,
	});
	const [sidePanelTab, setSidePanelTab] = useState<"hierarchy" | "layers" | "inspector">("hierarchy");
	const [rightInspectorTab, setRightInspectorTab] = useState<"components" | "details">("components");
	const [showColliders, setShowColliders] = useState<boolean>(true);
	const [statusMsg, setStatusMsg] = useState<string>(
		"Click or Box-Select geometry. Drag gizmo handles smoothly; X/Y/Z locks axis.",
	);
	const [hoveredHudInfo, setHoveredHudInfo] = useState<string>("Hover viewport object to inspect");
	const [liveTransformReadout, setLiveTransformReadout] = useState<{
		pos: [number, number, number];
		rotDeg: [number, number, number];
		size: [number, number, number];
		activeAxis: string | null;
		dragging: boolean;
	} | null>(null);
	const [exportJson, setExportJson] = useState<string | null>(null);
	const propCatalogList = useMemo(() => Object.values(ElectricalCatalog.PROPS), []);
	const [selectedAddPropId, setSelectedAddPropId] = useState<string>(
		() => Object.keys(ElectricalCatalog.PROPS)[0] ?? "pine_tree",
	);

	// Keybind Group/Layers Live Readout
	const [keybindSummary, setKeybindSummary] = useState<{ group: string; layers: string[] }>(() => ({
		group: KeybindManager.getActiveGroupId(),
		layers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
	}));

	// Interactive Terrain Tools State
	const [terrainToolMode, setTerrainToolMode] = useState<"object" | "node" | "sculpt" | "paint">("object");
	const [terrainSculptBrush, setTerrainSculptBrush] = useState<TerrainCoreTypes.TerrainBrushTool>("raise");
	const [terrainBrushRadius, setTerrainBrushRadius] = useState<number>(3.0);
	const [terrainBrushStrength, setTerrainBrushStrength] = useState<number>(0.18);
	const [terrainBrushTargetHeight, setTerrainBrushTargetHeight] = useState<number>(0.4);
	const [terrainNodeCol, setTerrainNodeCol] = useState<number>(0);
	const [terrainNodeRow, setTerrainNodeRow] = useState<number>(0);
	const [terrainPaintTextureId, setTerrainPaintTextureId] = useState<string>("tex_dirt");
	const [terrainPaintOpacity, setTerrainPaintOpacity] = useState<number>(0.85);

	// Catalog Autocomplete Options
	const routineOptions = useMemo(() => EditorCatalogOptions.getRoutineOptions(), []);
	const materialOptions = useMemo(() => EditorCatalogOptions.getMaterialOptions(true), []);
	const textureOptions = useMemo(() => EditorCatalogOptions.getTextureOptions(), []);
	const meshAssetOptions = useMemo(() => EditorCatalogOptions.getMeshAssetOptions(), []);

	// NavMesh state
	const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
	const [connectSourceNodeId, setConnectSourceNodeId] = useState<string | null>(null);
	const [placeOnFloorClick, setPlaceOnFloorClick] = useState<boolean>(false);
	const [testPathPoints, setTestPathPoints] = useState<Array<{ x: number; y: number; z: number }>>([]);

	const canvasHostRef = useRef<HTMLDivElement | null>(null);
	const threeRef = useRef<{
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
		builtHouseResult?: HouseBuildResult | null;
		elementMeshes: Map<string, THREE.Object3D>;
		navNodeMeshes: Map<string, THREE.Mesh>;
		floorPickMeshes: THREE.Object3D[];
		terrainEntries: TerrainRuntimeEntry[];
		billboardObjects: THREE.Object3D[];
		onResize: () => void;
		resumeLoop: () => void;
	} | null>(null);

	// Refs synced for Three.js event handlers without tearing down scene
	const isActiveRef = useRef<boolean>(isActive);
	isActiveRef.current = isActive;
	const historyRef = useRef<EditorHistoryManager | undefined>(history);
	historyRef.current = history;
	const isTransformingRef = useRef<boolean>(false);
	const terrainBrushDraggingRef = useRef<boolean>(false);
	const terrainWorkingRef = useRef<{ idx: number; terrain: TerrainCoreTypes.TerrainDef; dirtyPaint: boolean } | null>(
		null,
	);
	const terrainToolModeRef = useRef(terrainToolMode);
	terrainToolModeRef.current = terrainToolMode;
	const terrainSculptBrushRef = useRef(terrainSculptBrush);
	terrainSculptBrushRef.current = terrainSculptBrush;
	const terrainBrushRadiusRef = useRef(terrainBrushRadius);
	terrainBrushRadiusRef.current = terrainBrushRadius;
	const terrainBrushStrengthRef = useRef(terrainBrushStrength);
	terrainBrushStrengthRef.current = terrainBrushStrength;
	const terrainBrushTargetHeightRef = useRef(terrainBrushTargetHeight);
	terrainBrushTargetHeightRef.current = terrainBrushTargetHeight;
	const terrainPaintTextureIdRef = useRef(terrainPaintTextureId);
	terrainPaintTextureIdRef.current = terrainPaintTextureId;
	const terrainPaintOpacityRef = useRef(terrainPaintOpacity);
	terrainPaintOpacityRef.current = terrainPaintOpacity;
	const dragSnapshotRef = useRef<{
		primaryKey: string;
		startPos: THREE.Vector3;
		siblingStarts: Map<string, THREE.Vector3>;
	} | null>(null);
	const bundleRef = useRef(bundle);
	bundleRef.current = bundle;

	const setBundle = useCallback(
		(updater: React.SetStateAction<HouseLoaderTypes.LoadedHouseBundle>, label = "Edit Map/NavMesh", mergeKey?: string) => {
			const prev = bundleRef.current;
			const next = typeof updater === "function" ? updater(prev) : updater;
			if (next === prev) return;
			bundleRef.current = next;
			setBundleRaw(next);
			const h = historyRef.current;
			if (h && !h.isReplaying()) {
				const snapBefore = prev;
				const snapAfter = next;
				const tab = modeRef.current === "navmesh" ? "navmesh" : "house";
				h.push({
					tab,
					label: `${label} (${next.meta.id})`,
					mergeKey: mergeKey ?? `${tab}:bundle:${prev.meta.id}`,
					undo: () => {
						bundleRef.current = snapBefore;
						setBundleRaw(snapBefore);
					},
					redo: () => {
						bundleRef.current = snapAfter;
						setBundleRaw(snapAfter);
					},
				});
			}
		},
		[],
	);
	const layersRef = useRef(layers);
	layersRef.current = layers;
	const activeLayerIdRef = useRef(activeLayerId);
	activeLayerIdRef.current = activeLayerId;
	const limitLayerRef = useRef(limitSelectionToActiveLayer);
	limitLayerRef.current = limitSelectionToActiveLayer;
	const modeRef = useRef(mode);
	modeRef.current = mode;
	const selectedKeysRef = useRef(selectedKeys);
	selectedKeysRef.current = selectedKeys;
	const categoryRef = useRef(category);
	categoryRef.current = category;
	const selectedIndexRef = useRef(selectedIndex);
	selectedIndexRef.current = selectedIndex;
	const selectionModeRef = useRef(selectionMode);
	selectionModeRef.current = selectionMode;
	const cameraStateRef = useRef(cameraState);
	cameraStateRef.current = cameraState;
	const selectedNodeIdRef = useRef(selectedNodeId);
	selectedNodeIdRef.current = selectedNodeId;
	const connectSourceRef = useRef(connectSourceNodeId);
	connectSourceRef.current = connectSourceNodeId;
	const placeOnClickRef = useRef(placeOnFloorClick);
	placeOnClickRef.current = placeOnFloorClick;
	const flyKeysRef = useRef<Set<string>>(new Set());

	const primaryKey = makeHouseItemKey(category, selectedIndex);

	// Sync KeybindManager group & fly layer
	useEffect(() => {
		KeybindManager.setActiveGroup("house_editor");
		const refresh = () => {
			setKeybindSummary({
				group: KeybindManager.getActiveGroupId(),
				layers: KeybindManager.getActiveLayersSorted().map((l) => `${l.id}(${l.priority})`),
			});
		};
		refresh();
		return KeybindManager.subscribe(refresh);
	}, []);

	useEffect(() => {
		KeybindManager.setRuntimeLayerEnabled("editor_fly_cam", cameraState.mode === "fly_wasd");
		return () => {
			KeybindManager.clearRuntimeLayerOverride("editor_fly_cam");
		};
	}, [cameraState.mode]);

	useEffect(() => {
		return EditorSettings.subscribe(() => {
			const prefs = EditorSettings.get();
			setGridConfig((prev) => ({
				...prev,
				visible: prefs.gridVisible,
				snapEnabled: prefs.defaultSnapEnabled,
				rotationSnapDeg: prefs.defaultRotSnapDeg,
			}));
		});
	}, []);

	const lastAppliedToolSeqRef = useRef<number>(-1);
	useEffect(() => {
		if (!externalToolCmd || externalToolCmd.seq <= 0) return;
		if (externalToolCmd.seq === lastAppliedToolSeqRef.current) return;
		lastAppliedToolSeqRef.current = externalToolCmd.seq;
		if (externalToolCmd.tool === "select") setSelectionMode("click");
		else if (externalToolCmd.tool === "move") setGizmoMode("translate");
		else if (externalToolCmd.tool === "rotate") setGizmoMode("rotate");
		else if (externalToolCmd.tool === "scale") setGizmoMode("scale");
		else if (externalToolCmd.tool === "terrain") {
			setCategory("terrains");
			setSelectedIndex(0);
			setSelectedKeys(["terrains:0"]);
			setSidePanelTab("inspector");
			setTerrainToolMode("sculpt");
		}
	}, [externalToolCmd]);

	// Hierarchy Tree Flat List
	const hierarchyItems = useMemo<EditorHierarchyItem[]>(() => {
		const out: EditorHierarchyItem[] = [];
		const cats: Array<[ElementCategory, string]> = [
			["terrains", "Terrain"],
			["vegetations", "Vegetation"],
			["trees", "Tree"],
			["buildingMeshes", "Building"],
			["walls", "Wall"],
			["ceilingsAndFloors", "Floor/Slab"],
			["windows", "Window"],
			["upperRailing", "Railing"],
			["furnishings", "Furniture"],
			["props", "3D Prop"],
			["colliders", "Collider"],
			["recommendedSlots", "Slot"],
			["rooms", "Room"],
			["skybox", "Skybox"],
		];
		for (const [cat, tLbl] of cats) {
			const count =
				cat === "rooms"
					? bundle.meta.rooms.length
					: cat === "recommendedSlots"
						? bundle.meta.recommendedSlots.length
						: cat === "props"
							? (bundle.geometry.props ?? []).length
							: cat === "terrains"
								? (bundle.geometry.terrains ?? []).length
								: cat === "vegetations"
									? (bundle.geometry.vegetations ?? []).length
									: cat === "trees"
										? (bundle.geometry.trees ?? []).length
										: cat === "buildingMeshes"
											? (bundle.geometry.buildingMeshes ?? []).length
											: cat === "skybox"
												? (bundle.geometry.skybox ? 1 : 0)
												: bundle.geometry[cat].length;
			for (let i = 0; i < count; i++) {
				const key = makeHouseItemKey(cat, i);
				const layerId = getHouseItemLayerId(bundle, cat, i, layers);
				const propList = bundle.geometry.props ?? [];
				const label =
					cat === "rooms"
						? bundle.meta.rooms[i].label ?? bundle.meta.rooms[i].id
						: cat === "recommendedSlots"
							? bundle.meta.recommendedSlots[i].label
							: cat === "windows"
								? bundle.geometry.windows[i].label ??
									bundle.geometry.windows[i].id ??
									`Window #${i + 1}`
								: cat === "props"
									? propList[i]?.label ??
										propList[i]?.id ??
										`${propList[i]?.partId ?? "Prop"} #${i + 1}`
									: cat === "terrains"
										? bundle.geometry.terrains?.[i]?.label ??
											bundle.geometry.terrains?.[i]?.id ??
											`Terrain #${i + 1}`
										: cat === "vegetations"
											? `${bundle.geometry.vegetations?.[i]?.label ?? `Veg #${i + 1}`} [${
													bundle.geometry.vegetations?.[i]?.mode
												}]`
											: cat === "trees"
												? `${bundle.geometry.trees?.[i]?.label ?? `Tree #${i + 1}`} [${
														bundle.geometry.trees?.[i]?.mode
													}]`
												: cat === "buildingMeshes"
													? `${bundle.geometry.buildingMeshes?.[i]?.label ?? `Bldg #${i + 1}`} [${
															bundle.geometry.buildingMeshes?.[i]?.meshClass
														}]`
													: cat === "skybox"
														? `Skybox (${bundle.geometry.skybox?.enabled ? "ON" : "OFF"})`
														: cat === "colliders"
															? `${bundle.geometry.colliders[i].label ?? `Collider #${i + 1}`}${
																	bundle.geometry.colliders[i].enabled === false ? " (OFF)" : ""
																}`
															: bundle.geometry[cat][i].label ??
																bundle.geometry[cat][i].id ??
																`${tLbl} #${i + 1}`;
				out.push({ key, label, typeLabel: tLbl, layerId });
			}
		}
		return out;
	}, [bundle, layers]);

	const itemCountsByLayer = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const l of layers) counts[l.id] = 0;
		for (const it of hierarchyItems) {
			counts[it.layerId] = (counts[it.layerId] ?? 0) + 1;
		}
		return counts;
	}, [layers, hierarchyItems]);

	const applyPrimarySelection = useCallback((key: string, nextMultiKeys?: string[]) => {
		const parsed = parseHouseItemKey(key);
		if (!parsed) return;
		setCategory(parsed.category);
		setSelectedIndex(parsed.idx);
		setSelectedKeys(nextMultiKeys ?? [key]);
		setLastClickedKey(key);
	}, []);

	const switchHouse = useCallback((id: string) => {
		const loaded = HouseLoader.loadHouse(id);
		const normalized: HouseLoaderTypes.LoadedHouseBundle = {
			...loaded,
			geometry: {
				...loaded.geometry,
				layers: EditorLayerUtils.ensureHouseLayers(loaded.geometry.layers),
			},
		};
		setSelectedHouseId(id);
		bundleRef.current = normalized;
		setBundleRaw(normalized);
		setActiveLayerId(normalized.geometry.layers![0]?.id ?? "structure");
		setCategory("walls");
		setSelectedIndex(0);
		setSelectedKeys(["walls:0"]);
		setSelectedNodeId(normalized.meta.navMesh?.nodes[0]?.id ?? null);
		setConnectSourceNodeId(null);
		setTestPathPoints([]);
		setStatusMsg(`Loaded house "${normalized.meta.name}" (${id}).`);
	}, []);

	// Sync gizmo mode & axis constraints & snapping on TransformControls
	useEffect(() => {
		const t = threeRef.current?.transform;
		if (!t) return;
		t.setMode(gizmoMode);
		t.showX = axisConstraint === "free" || axisConstraint === "X";
		t.showY = axisConstraint === "free" || axisConstraint === "Y";
		t.showZ = axisConstraint === "free" || axisConstraint === "Z";
		if (gridConfig.snapEnabled) {
			t.setTranslationSnap(gridConfig.spacing);
			t.setRotationSnap(THREE.MathUtils.degToRad(gridConfig.rotationSnapDeg));
			t.setScaleSnap(gridConfig.scaleSnap);
		} else {
			t.setTranslationSnap(null);
			t.setRotationSnap(null);
			t.setScaleSnap(null);
		}
	}, [gizmoMode, axisConstraint, gridConfig]);

	// Rebuild viewport GridHelper & Pivot Gizmo
	useEffect(() => {
		const ctx = threeRef.current;
		if (!ctx) return;
		while (ctx.gridGroup.children.length > 0) {
			ctx.gridGroup.remove(ctx.gridGroup.children[0]);
		}
		ctx.gridGroup.add(EditorGridHelper.buildGridObject(gridConfig, -0.055));
	}, [gridConfig]);

	useEffect(() => {
		const ctx = threeRef.current;
		if (!ctx) return;
		ctx.pivotGizmo.visible = cameraState.showOriginGizmo;
		ctx.pivotGizmo.position.set(
			cameraState.fixedOrigin[0],
			cameraState.fixedOrigin[1],
			cameraState.fixedOrigin[2],
		);
		if (cameraState.mode === "orbit_fixed") {
			ctx.orbit.enablePan = false;
			ctx.orbit.target.set(
				cameraState.fixedOrigin[0],
				cameraState.fixedOrigin[1],
				cameraState.fixedOrigin[2],
			);
			ctx.orbit.update();
		} else if (cameraState.mode === "orbit_target") {
			ctx.orbit.enablePan = true;
			ctx.orbit.update();
		}
	}, [cameraState]);

	// Helper: commit Three.js transforms on pointer release back to React bundle state cleanly
	const commitTransformedObjectsToBundle = useCallback(() => {
		const ctx = threeRef.current;
		if (!ctx) return;
		const keysToCommit = new Set<string>(selectedKeysRef.current);
		const primary = ctx.transform.object;
		if (primary?.userData.editorCategory && primary.userData.editorIdx !== undefined) {
			keysToCommit.add(
				makeHouseItemKey(primary.userData.editorCategory as ElementCategory, primary.userData.editorIdx as number),
			);
		}

		if (modeRef.current === "navmesh" && primary?.userData.navNodeId) {
			const nodeId = primary.userData.navNodeId as string;
			const nx = clampNum(primary.position.x);
			const ny = clampNum(primary.position.y - 0.15);
			const nz = clampNum(primary.position.z);
			setBundle((prev) => {
				if (!prev.meta.navMesh) return prev;
				return {
					...prev,
					meta: {
						...prev.meta,
						navMesh: {
							...prev.meta.navMesh,
							nodes: prev.meta.navMesh.nodes.map((n) =>
								n.id === nodeId ? { ...n, x: nx, y: ny, z: nz } : n,
							),
						},
					},
				};
			});
			return;
		}

		setBundle((prev) => {
			const next = structuredClone(prev);
			for (const key of keysToCommit) {
				const mesh = ctx.elementMeshes.get(key);
				const parsed = parseHouseItemKey(key);
				if (!mesh || !parsed) continue;
				const { category: cat, idx } = parsed;
				const px = clampNum(mesh.position.x);
				const py = clampNum(mesh.position.y);
				const pz = clampNum(mesh.position.z);
				const rotDeg = RotationDegreesUtils.radTupleToDegTuple([
					mesh.rotation.x,
					mesh.rotation.y,
					mesh.rotation.z,
				]);
				const ry = clampNum(mesh.rotation.y);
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
								clampNum(item.size[0] * sx, 0.2),
								clampNum(item.size[1] * sy, 0.2),
								clampNum(item.size[2] * sz, 0.2),
							];
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "props") {
					const propItem = next.geometry.props?.[idx];
					if (propItem) {
						propItem.pos = [px, py, pz];
						propItem.rotDeg = rotDeg;
						propItem.scale = [clampNum(sx, 1), clampNum(sy, 1), clampNum(sz, 1)];
					}
				} else if (cat === "terrains") {
					const terr = next.geometry.terrains?.[idx];
					if (terr) {
						terr.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							terr.width = Math.max(2, clampNum(terr.width * sx, 2));
							terr.depth = Math.max(2, clampNum(terr.depth * sz, 2));
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "vegetations") {
					const veg = next.geometry.vegetations?.[idx];
					if (veg) {
						veg.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							veg.areaSize = [
								Math.max(1, clampNum(veg.areaSize[0] * sx, 1)),
								Math.max(1, clampNum(veg.areaSize[1] * sz, 1)),
							];
							mesh.scale.set(1, 1, 1);
						}
					}
				} else if (cat === "trees") {
					const tr = next.geometry.trees?.[idx];
					if (tr) {
						tr.pos = [px, py, pz];
						tr.rotDeg = rotDeg;
						tr.scale = [clampNum(sx, 1), clampNum(sy, 1), clampNum(sz, 1)];
					}
				} else if (cat === "buildingMeshes") {
					const bm = next.geometry.buildingMeshes?.[idx];
					if (bm) {
						bm.pos = [px, py, pz];
						bm.rotDeg = rotDeg;
						bm.scale = [clampNum(sx, 1), clampNum(sy, 1), clampNum(sz, 1)];
					}
				} else if (cat === "skybox") {
					const sb = next.geometry.skybox;
					if (sb) {
						sb.pos = [px, py, pz];
						if (Math.abs(sx - 1) > 1e-3 || Math.abs(sy - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
							sb.size = [
								Math.max(20, clampNum(sb.size[0] * sx, 180)),
								Math.max(20, clampNum(sb.size[1] * sy, 96)),
								Math.max(20, clampNum(sb.size[2] * sz, 180)),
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
						col.minX = clampNum(px - halfX);
						col.maxX = clampNum(px + halfX);
						col.minY = clampNum(py - halfY);
						col.maxY = clampNum(py + halfY);
						col.minZ = clampNum(pz - halfZ);
						col.maxZ = clampNum(pz + halfZ);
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
						rm.minX = clampNum(px - halfX);
						rm.maxX = clampNum(px + halfX);
						rm.minY = clampNum(py - halfY);
						rm.maxY = clampNum(py + halfY);
						rm.minZ = clampNum(pz - halfZ);
						rm.maxZ = clampNum(pz + halfZ);
						rm.rotDeg = rotDeg;
						mesh.scale.set(1, 1, 1);
					}
				}
			}
			return next;
		});
	}, []);

	// Initialize isolated Three.js editor viewport ONCE
	useEffect(() => {
		const host = canvasHostRef.current;
		if (!host) return;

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
		};
		threeRef.current = state;

		// Lock axis/transform cleanly: NEVER rebuild scene mid-drag!
		transform.addEventListener("dragging-changed", (ev) => {
			const dragging = Boolean(ev.value);
			isTransformingRef.current = dragging;
			if (dragging) {
				orbit.enabled = false;
				const attached = transform.object;
				if (attached) {
					const siblingStarts = new Map<string, THREE.Vector3>();
					for (const k of selectedKeysRef.current) {
						const sib = state.elementMeshes.get(k);
						if (sib && sib !== attached) {
							siblingStarts.set(k, sib.position.clone());
						}
					}
					const pKey = attached.userData.editorCategory
						? makeHouseItemKey(
								attached.userData.editorCategory as ElementCategory,
								attached.userData.editorIdx as number,
							)
						: "nav";
					dragSnapshotRef.current = {
						primaryKey: pKey,
						startPos: attached.position.clone(),
						siblingStarts,
					};
				}
			} else {
				if (cameraStateRef.current.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				commitTransformedObjectsToBundle();
				dragSnapshotRef.current = null;
				setLiveTransformReadout((prev) => (prev ? { ...prev, dragging: false } : null));
			}
		});

		transform.addEventListener("objectChange", () => {
			const attached = transform.object;
			if (!attached) return;

			// Move any extra multi-selected objects by identical delta without tearing down scene
			const snap = dragSnapshotRef.current;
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
				const b = bundleRef.current;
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
					const w = b.geometry.windows[idx];
					if (w) baseSize = [w.width ?? 1.36, w.height ?? 1.36, 0.24];
				}
			}

			setLiveTransformReadout({
				pos: [clampNum(attached.position.x), clampNum(attached.position.y), clampNum(attached.position.z)],
				rotDeg: RotationDegreesUtils.radTupleToDegTuple([
					attached.rotation.x,
					attached.rotation.y,
					attached.rotation.z,
				]),
				size: [
					clampNum(baseSize[0] * attached.scale.x),
					clampNum(baseSize[1] * attached.scale.y),
					clampNum(baseSize[2] * attached.scale.z),
				],
				activeAxis: transform.axis,
				dragging: true,
			});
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
			for (const h of hits) {
				let cur: THREE.Object3D | null = h.object;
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
				const layerId = getHouseItemLayerId(bundleRef.current, cat, idx, layersRef.current);
				if (
					!EditorLayerUtils.isItemSelectable(
						layerId,
						layersRef.current,
						activeLayerIdRef.current,
						limitLayerRef.current,
					)
				) {
					continue;
				}
				const cPos = getHouseItemWorldCenter(bundleRef.current, cat, idx);
				const resolved = {
					key: makeHouseItemKey(cat, idx),
					label: `${cat} #${idx + 1}`,
					layerId,
					posText: `(${cPos.x.toFixed(2)}, ${cPos.y.toFixed(2)}, ${cPos.z.toFixed(2)})`,
				};
				if (cat === "rooms" && categoryRef.current !== "rooms") {
					if (!roomFallback) roomFallback = resolved;
					continue;
				}
				return resolved;
			}
			return roomFallback;
		};

		const applyTerrainStrokeAtPoint = (hitPoint: THREE.Vector3, entry: TerrainRuntimeEntry) => {
			if (!terrainWorkingRef.current) return;
			const toolMode = terrainToolModeRef.current;
			if (toolMode === "sculpt") {
				const updated = TerrainCore.applyHeightBrush(
					terrainWorkingRef.current.terrain,
					hitPoint.x,
					hitPoint.z,
					terrainSculptBrushRef.current,
					terrainBrushRadiusRef.current,
					terrainBrushStrengthRef.current,
					terrainBrushTargetHeightRef.current,
				);
				terrainWorkingRef.current.terrain = updated;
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
			} else if (toolMode === "paint") {
				TerrainVegetationBuilder.paintTerrainStrokeOnCanvas(
					entry,
					terrainWorkingRef.current.terrain,
					hitPoint.x,
					hitPoint.z,
					terrainPaintTextureIdRef.current,
					terrainBrushRadiusRef.current,
					terrainPaintOpacityRef.current,
				);
				terrainWorkingRef.current.dirtyPaint = true;
			}
		};

		const onPointerDown = (e: PointerEvent) => {
			downX = e.clientX;
			downY = e.clientY;

			// Terrain Sculpt / Paint / Node interactive brush handling
			if (
				modeRef.current === "house" &&
				categoryRef.current === "terrains" &&
				terrainToolModeRef.current !== "object" &&
				e.button === 0
			) {
				const entry = state.terrainEntries[selectedIndexRef.current];
				const terr = bundleRef.current.geometry.terrains?.[selectedIndexRef.current];
				if (entry && terr) {
					const rect = renderer.domElement.getBoundingClientRect();
					pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
					pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
					raycaster.setFromCamera(pointer, camera);
					const hits = raycaster.intersectObject(entry.mesh, false);
					if (hits.length > 0) {
						orbit.enabled = false;
						const pt = hits[0].point;
						if (terrainToolModeRef.current === "node") {
							const minX = terr.pos[0] - terr.width * 0.5;
							const minZ = terr.pos[2] - terr.depth * 0.5;
							const col = Math.max(0, Math.min(terr.resolutionX, Math.round(((pt.x - minX) / terr.width) * terr.resolutionX)));
							const row = Math.max(0, Math.min(terr.resolutionZ, Math.round(((pt.z - minZ) / terr.depth) * terr.resolutionZ)));
							setTerrainNodeCol(col);
							setTerrainNodeRow(row);
							setStatusMsg(`Picked terrain node (${col}, ${row}).`);
							return;
						}
						terrainBrushDraggingRef.current = true;
						terrainWorkingRef.current = {
							idx: selectedIndexRef.current,
							terrain: structuredClone(terr),
							dirtyPaint: false,
						};
						applyTerrainStrokeAtPoint(pt, entry);
						return;
					}
				}
			}

			// If pointer is over a gizmo handle, yield completely to TransformControls & capture pointer!
			if (transform.axis !== null || isTransformingRef.current) {
				orbit.enabled = false;
				try {
					renderer.domElement.setPointerCapture(e.pointerId);
				} catch {
					// Ignore capture failures
				}
				return;
			}

			if (cameraStateRef.current.mode === "fly_wasd" && e.button === 2) {
				flyRmbLooking = true;
				lastFlyX = e.clientX;
				lastFlyY = e.clientY;
				return;
			}

			if (
				modeRef.current === "house" &&
				selectionModeRef.current === "marquee" &&
				e.button === 0
			) {
				marqueeDragging = true;
				orbit.enabled = false;
				const rect = renderer.domElement.getBoundingClientRect();
				setMarqueeRect({
					left: Math.max(0, downX - rect.left),
					top: Math.max(0, downY - rect.top),
					width: 0,
					height: 0,
				});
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
				setMarqueeRect({
					left: Math.min(x1, x2),
					top: Math.min(y1, y2),
					width: Math.abs(x2 - x1),
					height: Math.abs(y2 - y1),
				});
				return;
			}

			// Terrain sculpt/paint live hover cursor & stroke
			if (
				modeRef.current === "house" &&
				categoryRef.current === "terrains" &&
				terrainToolModeRef.current !== "object"
			) {
				const entry = state.terrainEntries[selectedIndexRef.current];
				if (entry) {
					const rect = renderer.domElement.getBoundingClientRect();
					pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
					pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
					raycaster.setFromCamera(pointer, camera);
					const hits = raycaster.intersectObject(entry.mesh, false);
					if (hits.length > 0) {
						const pt = hits[0].point;
						state.brushCursorRing.visible = terrainToolModeRef.current !== "node";
						state.brushCursorRing.position.set(pt.x, pt.y + 0.06, pt.z);
						const r = Math.max(0.2, terrainBrushRadiusRef.current);
						state.brushCursorRing.scale.set(r, r, 1);
						if (terrainBrushDraggingRef.current) {
							applyTerrainStrokeAtPoint(pt, entry);
						}
						setHoveredHudInfo(
							`Terrain ${terrainToolModeRef.current}: (${pt.x.toFixed(1)}, ${pt.y.toFixed(2)}, ${pt.z.toFixed(1)})`,
						);
						return;
					}
				}
				state.brushCursorRing.visible = false;
			} else {
				state.brushCursorRing.visible = false;
			}

			if (isTransformingRef.current) return;

			// Hover HUD telemetry
			if (transform.axis !== null) {
				setHoveredHudInfo(`Gizmo Handle Locked/Hovered: Axis ${transform.axis}`);
				return;
			}

			const rect = renderer.domElement.getBoundingClientRect();
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);

			if (modeRef.current === "house") {
				const pickables = [...state.colliderGroup.children, ...state.houseGroup.children];
				const hits = raycaster.intersectObjects(pickables, true);
				const picked = resolvePickFromHit(hits);
				setHoveredHudInfo(
					picked
						? `Hover: ${picked.label} · Layer [${picked.layerId}] · ${picked.posText}`
						: "Hover: Empty Space",
				);
			}
		};

		const onPointerUp = (e: PointerEvent) => {
			if (terrainBrushDraggingRef.current) {
				terrainBrushDraggingRef.current = false;
				if (cameraStateRef.current.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				const work = terrainWorkingRef.current;
				terrainWorkingRef.current = null;
				if (work) {
					const entry = state.terrainEntries[work.idx];
					if (work.dirtyPaint && entry) {
						work.terrain.paintCanvasDataUrl = entry.paintCanvas.toDataURL("image/png");
					}
					setBundle((prev) => {
						const next = structuredClone(prev);
						if (next.geometry.terrains?.[work.idx]) {
							next.geometry.terrains[work.idx] = work.terrain;
						}
						return next;
					});
					setStatusMsg(work.dirtyPaint ? "Painted terrain texture." : "Sculpted terrain heights.");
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
				if (cameraStateRef.current.mode !== "fly_wasd") {
					orbit.enabled = true;
				}
				const rect = renderer.domElement.getBoundingClientRect();
				const x1 = Math.min(downX - rect.left, e.clientX - rect.left);
				const x2 = Math.max(downX - rect.left, e.clientX - rect.left);
				const y1 = Math.min(downY - rect.top, e.clientY - rect.top);
				const y2 = Math.max(downY - rect.top, e.clientY - rect.top);
				setMarqueeRect(null);

				if (Math.hypot(x2 - x1, y2 - y1) > 6) {
					const matchedKeys: string[] = [];
					for (const [k, obj] of state.elementMeshes) {
						if (!obj.visible) continue;
						const parsed = parseHouseItemKey(k);
						if (!parsed) continue;
						const layerId = getHouseItemLayerId(
							bundleRef.current,
							parsed.category,
							parsed.idx,
							layersRef.current,
						);
						if (
							!EditorLayerUtils.isItemSelectable(
								layerId,
								layersRef.current,
								activeLayerIdRef.current,
								limitLayerRef.current,
							)
						) {
							continue;
						}
						const worldPos = new THREE.Vector3();
						obj.getWorldPosition(worldPos);
						const scr = EditorGridHelper.projectToScreenRect(
							worldPos,
							camera,
							rect.width,
							rect.height,
						);
						if (scr.visible && scr.x >= x1 && scr.x <= x2 && scr.y >= y1 && scr.y <= y2) {
							matchedKeys.push(k);
						}
					}
					if (matchedKeys.length > 0) {
						const finalKeys =
							e.ctrlKey || e.metaKey || e.shiftKey
								? Array.from(new Set([...selectedKeysRef.current, ...matchedKeys]))
								: matchedKeys;
						const parsedFirst = parseHouseItemKey(matchedKeys[0]);
						if (parsedFirst) {
							setCategory(parsedFirst.category);
							setSelectedIndex(parsedFirst.idx);
							setSelectedKeys(finalKeys);
							setStatusMsg(`Box-selected ${finalKeys.length} object(s).`);
						}
					}
					return;
				}
			}

			// Never trigger click selection if gizmo was active or pointer dragged
			if (isTransformingRef.current || transform.axis !== null) return;
			if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
			if (e.button !== 0) return;

			const rect = renderer.domElement.getBoundingClientRect();
			pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			raycaster.setFromCamera(pointer, camera);

			if (modeRef.current === "navmesh") {
				const nodeTargets = Array.from(state.navNodeMeshes.values());
				const nodeHits = raycaster.intersectObjects(nodeTargets, false);
				if (nodeHits.length > 0) {
					const hitId = nodeHits[0].object.userData.navNodeId as string;
					const src = connectSourceRef.current;
					if (src && src !== hitId) {
						setBundle((prev) => {
							const nm = prev.meta.navMesh;
							if (!nm) return prev;
							const exists = nm.edges.some(
								(edge) =>
									(edge.a === src && edge.b === hitId) ||
									(edge.a === hitId && edge.b === src),
							);
							const nextEdges = exists
								? nm.edges.filter(
										(edge) =>
											!(
												(edge.a === src && edge.b === hitId) ||
												(edge.a === hitId && edge.b === src)
											),
									)
								: [...nm.edges, { a: src, b: hitId }];
							return {
								...prev,
								meta: { ...prev.meta, navMesh: { ...nm, edges: nextEdges } },
							};
						});
						setConnectSourceNodeId(null);
						setStatusMsg(`Toggled NavMesh edge ${src} ↔ ${hitId}.`);
						return;
					}
					setSelectedNodeId(hitId);
					setStatusMsg(`Selected NavMesh node ${hitId}.`);
					return;
				}

				if (placeOnClickRef.current) {
					const floorHits = raycaster.intersectObjects(state.floorPickMeshes, true);
					if (floorHits.length > 0) {
						const pt = floorHits[0].point;
						const ySnap = pt.y > 2.2 ? 3.0 : pt.y < -1.0 ? -3.0 : 0;
						const newId = `nm_custom_${Date.now().toString(36).slice(-5)}`;
						setBundle((prev) => {
							const nm = prev.meta.navMesh ?? { nodes: [], edges: [] };
							const newNode: HouseLoaderTypes.HouseNavNodeDef = {
								id: newId,
								x: clampNum(pt.x),
								y: ySnap,
								z: clampNum(pt.z),
								floorTag: ySnap > 2 ? "upper" : ySnap < -1 ? "basement" : "ground",
							};
							return {
								...prev,
								meta: {
									...prev.meta,
									navMesh: { nodes: [...nm.nodes, newNode], edges: nm.edges },
								},
							};
						});
						setSelectedNodeId(newId);
						setStatusMsg(`Added NavMesh node ${newId}.`);
					}
				}
				return;
			}

			// House & Colliders click selection (with Ctrl/Shift multi-select & layer filter)
			const pickables = [...state.colliderGroup.children, ...state.houseGroup.children];
			const hits = raycaster.intersectObjects(pickables, true);
			const picked = resolvePickFromHit(hits);
			if (picked) {
				const parsed = parseHouseItemKey(picked.key);
				if (!parsed) return;
				if (e.ctrlKey || e.metaKey) {
					const exists = selectedKeysRef.current.includes(picked.key);
					const nextList = exists
						? selectedKeysRef.current.filter((k) => k !== picked.key)
						: [...selectedKeysRef.current, picked.key];
					setCategory(parsed.category);
					setSelectedIndex(parsed.idx);
					setSelectedKeys(nextList.length > 0 ? nextList : [picked.key]);
				} else {
					setCategory(parsed.category);
					setSelectedIndex(parsed.idx);
					setSelectedKeys([picked.key]);
				}
				setLastClickedKey(picked.key);
				setStatusMsg(`Selected ${picked.label} (Layer: ${picked.layerId}).`);
			}
		};

		const onContextMenu = (e: MouseEvent) => e.preventDefault();
		const onKeyUpFly = (e: KeyboardEvent) => flyKeysRef.current.delete(e.code);

		renderer.domElement.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("pointermove", onPointerMove);
		window.addEventListener("pointerup", onPointerUp);
		renderer.domElement.addEventListener("contextmenu", onContextMenu);
		window.addEventListener("keyup", onKeyUpFly);

		const onResize = () => {
			if (!host) return;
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
		let disposed = false;
		let loopRunning = false;
		let prevMs = performance.now();
		const tick = () => {
			if (disposed || !isActiveRef.current) {
				loopRunning = false;
				return;
			}
			loopRunning = true;
			rafId = window.requestAnimationFrame(tick);
			const nowMs = performance.now();
			const dt = Math.min(0.05, (nowMs - prevMs) / 1000);
			prevMs = nowMs;

			if (cameraStateRef.current.mode === "fly_wasd" && !isTransformingRef.current) {
				orbit.enabled = false;
				const spd = cameraStateRef.current.flySpeed * dt;
				const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
				const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
				const up = new THREE.Vector3(0, 1, 0);
				if (KeybindManager.isActionHeld("fly_forward", flyKeysRef.current)) camera.position.addScaledVector(fwd, spd);
				if (KeybindManager.isActionHeld("fly_back", flyKeysRef.current)) camera.position.addScaledVector(fwd, -spd);
				if (KeybindManager.isActionHeld("fly_right", flyKeysRef.current)) camera.position.addScaledVector(right, spd);
				if (KeybindManager.isActionHeld("fly_left", flyKeysRef.current)) camera.position.addScaledVector(right, -spd);
				if (KeybindManager.isActionHeld("fly_up", flyKeysRef.current)) camera.position.addScaledVector(up, spd);
				if (KeybindManager.isActionHeld("fly_down", flyKeysRef.current)) camera.position.addScaledVector(up, -spd);
				orbit.target.copy(camera.position).addScaledVector(fwd, 4);
			} else if (!isTransformingRef.current) {
				orbit.enabled = true;
				if (cameraStateRef.current.mode === "orbit_fixed") {
					orbit.target.set(
						cameraStateRef.current.fixedOrigin[0],
						cameraStateRef.current.fixedOrigin[1],
						cameraStateRef.current.fixedOrigin[2],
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
			if (!disposed && isActiveRef.current && !loopRunning) {
				prevMs = performance.now();
				tick();
			}
		};
		if (isActiveRef.current) {
			tick();
		}

		return () => {
			disposed = true;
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
			threeRef.current = null;
		};
	}, [commitTransformedObjectsToBundle]);

	useEffect(() => {
		if (isActive && threeRef.current) {
			threeRef.current.onResize();
			threeRef.current.resumeLoop();
		}
	}, [isActive]);

	// Rebuild Three.js scene preview ONLY when NOT mid-drag!
	useEffect(() => {
		const ctx = threeRef.current;
		if (!ctx || isTransformingRef.current || terrainBrushDraggingRef.current) return;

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

		const built = HouseBuilder.build(ctx.palette, bundle);
		ctx.builtHouseResult = built;
		ctx.houseGroup.add(built.root);
		ctx.floorPickMeshes = built.surfaceMeshes;
		ctx.terrainEntries = built.terrainEntries;
		ctx.billboardObjects = built.billboardObjects;

		const selSet = new Set(selectedKeys);

		// Tag recommended slot rings with layer visibility & selection
		bundle.meta.recommendedSlots.forEach((slot, idx) => {
			const ring = built.slotRings.get(slot.id);
			if (ring) {
				const lId = getHouseItemLayerId(bundle, "recommendedSlots", idx, layers);
				ring.visible = EditorLayerUtils.isLayerVisible(lId, layers);
				ring.userData.slotIndex = idx;
				ring.userData.editorCategory = "recommendedSlots";
				ring.userData.editorIdx = idx;
				ctx.elementMeshes.set(makeHouseItemKey("recommendedSlots", idx), ring);
			}
		});

		// Index built meshes and enforce layer visibility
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
			const lId = getHouseItemLayerId(bundle, cat, rawIdx, layers);
			obj.visible = EditorLayerUtils.isLayerVisible(lId, layers);
			obj.userData.editorCategory = cat;
			obj.userData.editorIdx = rawIdx;
			ctx.elementMeshes.set(makeHouseItemKey(cat, rawIdx), obj);
		});

		// Collider Wireframes
		bundle.geometry.colliders.forEach((col, idx) => {
			const lId = getHouseItemLayerId(bundle, "colliders", idx, layers);
			const layerVis = EditorLayerUtils.isLayerVisible(lId, layers);
			const key = makeHouseItemKey("colliders", idx);
			const isSel = mode === "house" && selSet.has(key);
			if (!layerVis || (!showColliders && !isSel)) {
				return;
			}
			const w = Math.max(0.05, col.maxX - col.minX);
			const h = Math.max(0.05, col.maxY - col.minY);
			const d = Math.max(0.05, col.maxZ - col.minZ);
			const cx = (col.minX + col.maxX) * 0.5;
			const cy = (col.minY + col.maxY) * 0.5;
			const cz = (col.minZ + col.maxZ) * 0.5;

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
			wireMesh.position.set(cx, cy, cz);
			const [crx, cry, crz] = RotationDegreesUtils.resolveEulerRadians(
				col.rotDeg,
				undefined,
				col.rotY,
			);
			wireMesh.rotation.set(crx, cry, crz);
			wireMesh.userData.colliderIndex = idx;
			wireMesh.userData.editorCategory = "colliders";
			wireMesh.userData.editorIdx = idx;
			ctx.colliderGroup.add(wireMesh);
			ctx.elementMeshes.set(key, wireMesh);
		});

		// Element-attached Collider Component wireframes
		if (showColliders) {
			const boxCats = ["walls", "ceilingsAndFloors", "furnishings", "upperRailing"] as const;
			for (const bCat of boxCats) {
				bundle.geometry[bCat].forEach((el, idx) => {
					if (!el.collider?.enabled) return;
					const lId = getHouseItemLayerId(bundle, bCat, idx, layers);
					if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
					const compSize = el.collider.size ?? el.size;
					const compOff = el.collider.offset ?? [0, 0, 0];
					const [erx, ery, erz] = RotationDegreesUtils.resolveEulerRadians(
						el.rotDeg,
						el.rot,
						el.rotY,
					);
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

			// 3D Prop Colliders wireframe preview
			(bundle.geometry.props ?? []).forEach((prop, idx) => {
				if (prop.colliderEnabled === false) return;
				const lId = getHouseItemLayerId(bundle, "props", idx, layers);
				if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
				const geoDef = ElectricalCatalog.getGeometryForProp(prop.partId);
				const cols = PartSubpartUtils.collectPropColliders(geoDef, prop);
				for (const col of cols) {
					const cw = Math.max(0.04, col.maxX - col.minX);
					const ch = Math.max(0.04, col.maxY - col.minY);
					const cd = Math.max(0.04, col.maxZ - col.minZ);
					const compWire = new THREE.Mesh(
						new THREE.BoxGeometry(cw, ch, cd),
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

			// Local-mesh Tree trunk collider wireframe preview
			(bundle.geometry.trees ?? []).forEach((tr, idx) => {
				if (tr.mode !== "local_mesh" || tr.colliderEnabled === false) return;
				const lId = getHouseItemLayerId(bundle, "trees", idx, layers);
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

		// Rooms as unified pickable, resizable, rotatable 3D volumes
		bundle.meta.rooms.forEach((rm, idx) => {
			const key = makeHouseItemKey("rooms", idx);
			const lId = getHouseItemLayerId(bundle, "rooms", idx, layers);
			if (!EditorLayerUtils.isLayerVisible(lId, layers)) return;
			const isSel = mode === "house" && selSet.has(key);
			const w = Math.max(0.2, rm.maxX - rm.minX);
			const h = Math.max(0.2, rm.maxY - rm.minY);
			const d = Math.max(0.2, rm.maxZ - rm.minZ);
			const boxGeo = new THREE.BoxGeometry(w, h, d);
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
			const edgeLines = new THREE.LineSegments(
				edges,
				new THREE.LineBasicMaterial({
					color: isSel ? 0xfb7185 : 0x38bdf8,
					transparent: true,
					opacity: isSel ? 0.95 : 0.34,
				}),
			);
			roomMesh.add(edgeLines);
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

		// Selected Terrain Grid Node highlight sphere
		ctx.nodeMarkerMesh.visible = false;
		if (mode === "house" && category === "terrains" && terrainToolMode === "node") {
			const terr = bundle.geometry.terrains?.[selectedIndex];
			if (terr) {
				const c = Math.max(0, Math.min(terr.resolutionX, terrainNodeCol));
				const r = Math.max(0, Math.min(terr.resolutionZ, terrainNodeRow));
				const wx = terr.pos[0] - terr.width * 0.5 + (c / terr.resolutionX) * terr.width;
				const wz = terr.pos[2] - terr.depth * 0.5 + (r / terr.resolutionZ) * terr.depth;
				const wy = terr.pos[1] + (terr.heights[r * (terr.resolutionX + 1) + c] ?? 0);
				ctx.nodeMarkerMesh.position.set(wx, wy + 0.08, wz);
				ctx.nodeMarkerMesh.visible = true;
			}
		}

		// Outline BoxHelpers for all multi-selected items
		if (mode === "house") {
			for (const sKey of selectedKeys) {
				const obj = ctx.elementMeshes.get(sKey);
				if (obj && obj.visible && sKey !== "skybox:0") {
					const helper = new THREE.BoxHelper(obj, sKey === primaryKey ? 0xf59e0b : 0x38bdf8);
					ctx.selectionGroup.add(helper);
				}
			}

			const target = ctx.elementMeshes.get(primaryKey);
			const terrainBusy = category === "terrains" && terrainToolMode !== "object";
			if (target && target.visible && !terrainBusy) {
				const targetLayer = getHouseItemLayerId(bundle, category, selectedIndex, layers);
				const lDef = layers.find((l) => l.id === targetLayer);
				if (!lDef?.locked) {
					ctx.transform.setMode(gizmoModeRef.current);
					ctx.transform.attach(target);
				}
			}
		}

		// NavMesh spheres + edges
		if (mode === "navmesh" && bundle.meta.navMesh) {
			const nm = bundle.meta.navMesh;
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
				const isSel = n.id === selectedNodeId;
				const isSrc = n.id === connectSourceNodeId;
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

			if (testPathPoints.length >= 2) {
				const pts = testPathPoints.map((p) => new THREE.Vector3(p.x, p.y + 0.25, p.z));
				ctx.navGroup.add(
					new THREE.Line(
						new THREE.BufferGeometry().setFromPoints(pts),
						new THREE.LineBasicMaterial({ color: 0x4ade80 }),
					),
				);
			}
		}
	}, [
		bundle,
		layers,
		mode,
		category,
		selectedIndex,
		primaryKey,
		selectedKeys,
		showColliders,
		selectedNodeId,
		connectSourceNodeId,
		testPathPoints,
		terrainToolMode,
		terrainNodeCol,
		terrainNodeRow,
	]);

	const handleSnapCameraView = useCallback((preset: EditorCoreTypes.EditorCameraViewPreset) => {
		const ctx = threeRef.current;
		if (!ctx) return;
		const pivot = cameraStateRef.current.fixedOrigin;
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
	}, []);

	const handleFocusSelection = useCallback(() => {
		const ctx = threeRef.current;
		if (!ctx) return;
		const center = getHouseItemWorldCenter(bundleRef.current, categoryRef.current, selectedIndexRef.current);
		const dir = ctx.camera.position.clone().sub(ctx.orbit.target).normalize();
		if (dir.lengthSq() < 0.01) dir.set(1, 0.8, 1).normalize();
		const nextCamPos = center.clone().addScaledVector(dir, 5.5);
		ctx.camera.position.copy(nextCamPos);
		if (cameraStateRef.current.mode === "orbit_fixed") {
			setCameraState((prev) => ({
				...prev,
				fixedOrigin: [clampNum(center.x), clampNum(center.y), clampNum(center.z)],
			}));
		} else {
			ctx.orbit.target.copy(center);
			ctx.orbit.update();
		}
		setStatusMsg(`Focused camera on (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}).`);
	}, []);

	const handleDuplicateSelected = useCallback(() => {
		const addedKeys: string[] = [];
		setBundle((prev) => {
			const next = structuredClone(prev);
			for (const key of selectedKeysRef.current) {
				const parsed = parseHouseItemKey(key);
				if (!parsed) continue;
				const { category: cat, idx } = parsed;
				if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
					const src = next.geometry[cat][idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `${src.id ?? cat}_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id ?? cat} Copy`;
						copy.pos = [clampNum(src.pos[0] + 0.5), src.pos[1], clampNum(src.pos[2] + 0.5)];
						next.geometry[cat].push(copy);
						addedKeys.push(makeHouseItemKey(cat, next.geometry[cat].length - 1));
					}
				} else if (cat === "props") {
					const src = next.geometry.props?.[idx];
					if (src) {
						next.geometry.props = next.geometry.props ?? [];
						const copy = structuredClone(src);
						copy.id = `${src.id}_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.partId} Copy`;
						copy.pos = [clampNum(src.pos[0] + 0.6), src.pos[1], clampNum(src.pos[2] + 0.6)];
						next.geometry.props.push(copy);
						addedKeys.push(makeHouseItemKey("props", next.geometry.props.length - 1));
					}
				} else if (cat === "terrains") {
					const src = next.geometry.terrains?.[idx];
					if (src) {
						next.geometry.terrains = next.geometry.terrains ?? [];
						const copy = structuredClone(src);
						copy.id = `terrain_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [clampNum(src.pos[0] + src.width), src.pos[1], src.pos[2]];
						next.geometry.terrains.push(copy);
						addedKeys.push(makeHouseItemKey("terrains", next.geometry.terrains.length - 1));
					}
				} else if (cat === "vegetations") {
					const src = next.geometry.vegetations?.[idx];
					if (src) {
						next.geometry.vegetations = next.geometry.vegetations ?? [];
						const copy = structuredClone(src);
						copy.id = `veg_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [clampNum(src.pos[0] + 1.5), src.pos[1], clampNum(src.pos[2] + 1.5)];
						next.geometry.vegetations.push(copy);
						addedKeys.push(makeHouseItemKey("vegetations", next.geometry.vegetations.length - 1));
					}
				} else if (cat === "trees") {
					const src = next.geometry.trees?.[idx];
					if (src) {
						next.geometry.trees = next.geometry.trees ?? [];
						const copy = structuredClone(src);
						copy.id = `tree_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [clampNum(src.pos[0] + 2), src.pos[1], clampNum(src.pos[2] + 2)];
						next.geometry.trees.push(copy);
						addedKeys.push(makeHouseItemKey("trees", next.geometry.trees.length - 1));
					}
				} else if (cat === "buildingMeshes") {
					const src = next.geometry.buildingMeshes?.[idx];
					if (src) {
						next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
						const copy = structuredClone(src);
						copy.id = `bldg_dup_${Date.now().toString(36).slice(-4)}`;
						copy.label = `${src.label ?? src.id} Copy`;
						copy.pos = [clampNum(src.pos[0] + 2), src.pos[1], src.pos[2]];
						next.geometry.buildingMeshes.push(copy);
						addedKeys.push(makeHouseItemKey("buildingMeshes", next.geometry.buildingMeshes.length - 1));
					}
				} else if (cat === "colliders") {
					const src = next.geometry.colliders[idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `col_dup_${Date.now().toString(36).slice(-4)}`;
						copy.minX += 0.5;
						copy.maxX += 0.5;
						next.geometry.colliders.push(copy);
						addedKeys.push(makeHouseItemKey(cat, next.geometry.colliders.length - 1));
					}
				} else if (cat === "windows") {
					const src = next.geometry.windows[idx];
					if (src) {
						const copy = structuredClone(src);
						copy.id = `win_dup_${Date.now().toString(36).slice(-4)}`;
						copy.pos = [clampNum(src.pos[0] + 0.5), src.pos[1], src.pos[2]];
						next.geometry.windows.push(copy);
						addedKeys.push(makeHouseItemKey(cat, next.geometry.windows.length - 1));
					}
				}
			}
			return next;
		});
		if (addedKeys.length > 0) {
			const first = parseHouseItemKey(addedKeys[0]);
			if (first) {
				setCategory(first.category);
				setSelectedIndex(first.idx);
			}
			setSelectedKeys(addedKeys);
			setStatusMsg(`Duplicated ${addedKeys.length} item(s).`);
		}
	}, []);

	const handleDeleteSelected = useCallback(() => {
		if (selectedKeysRef.current.length === 0) return;
		const byCat = new Map<ElementCategory, number[]>();
		for (const k of selectedKeysRef.current) {
			const parsed = parseHouseItemKey(k);
			if (!parsed) continue;
			const lId = getHouseItemLayerId(bundleRef.current, parsed.category, parsed.idx, layersRef.current);
			if (layersRef.current.find((l) => l.id === lId)?.locked) continue;
			const arr = byCat.get(parsed.category) ?? [];
			arr.push(parsed.idx);
			byCat.set(parsed.category, arr);
		}
		if (byCat.size === 0) {
			setStatusMsg("Cannot delete: selected layer is locked.");
			return;
		}
		setBundle((prev) => {
			const next = structuredClone(prev);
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
			return next;
		});
		setSelectedIndex(0);
		setSelectedKeys([]);
		setStatusMsg("Deleted selected unlocked element(s).");
	}, []);

	const handleSaveHouse = useCallback(() => {
		const trimmedId = bundle.meta.id.trim() || `custom_house_${Date.now().toString(36).slice(-4)}`;
		const toSave: HouseLoaderTypes.LoadedHouseBundle = {
			...bundle,
			meta: {
				...bundle.meta,
				id: trimmedId,
				isCustom: true,
			},
			geometry: {
				...bundle.geometry,
				layers,
			},
		};
		DeveloperContentStore.saveCustomHouse(toSave);
		setBundle(toSave);
		setHouseIds(HouseLoader.listHouseIds());
		setSelectedHouseId(trimmedId);
		onHouseSaved(toSave);
		setStatusMsg(`Saved house "${toSave.meta.name}" (${trimmedId}) with layers & colliders!`);
	}, [bundle, layers, onHouseSaved]);

	// Keyboard handler via layered KeybindManager!
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (!isActiveRef.current) return;
			flyKeysRef.current.add(e.code);
			const match = KeybindManager.resolveEvent(e, { groupId: "house_editor" });
			if (!match) return;

			const act = match.binding.action;
			if (act === "axis_lock_x") {
				e.preventDefault();
				setAxisConstraint((p) => (p === "X" ? "free" : "X"));
			} else if (act === "axis_lock_y") {
				e.preventDefault();
				setAxisConstraint((p) => (p === "Y" ? "free" : "Y"));
			} else if (act === "axis_lock_z") {
				e.preventDefault();
				setAxisConstraint((p) => (p === "Z" ? "free" : "Z"));
			} else if (act === "cancel_transform") {
				if (axisConstraint !== "free" || selectionMode === "marquee") {
					e.preventDefault();
					e.stopImmediatePropagation();
					setAxisConstraint("free");
					setSelectionMode("click");
				}
			} else if (act === "mode_translate") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setGizmoMode("translate");
			} else if (act === "mode_rotate") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setGizmoMode("rotate");
			} else if (act === "mode_scale") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setGizmoMode("scale");
			} else if (act === "toggle_marquee") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setSelectionMode((m) => (m === "click" ? "marquee" : "click"));
			} else if (act === "focus_selection") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleFocusSelection();
			} else if (act === "toggle_snap") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setGridConfig((g) => ({ ...g, snapEnabled: !g.snapEnabled }));
			} else if (act === "toggle_grid") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setGridConfig((g) => ({ ...g, enabled: !g.enabled }));
			} else if (act === "toggle_limit_layer") {
				e.preventDefault();
				e.stopImmediatePropagation();
				setLimitSelectionToActiveLayer((l) => !l);
			} else if (act === "duplicate_selected") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleDuplicateSelected();
			} else if (act === "select_all") {
				e.preventDefault();
				e.stopImmediatePropagation();
				const eligible = hierarchyItems
					.filter((it) =>
						EditorLayerUtils.isItemSelectable(it.layerId, layers, activeLayerId, limitSelectionToActiveLayer),
					)
					.map((it) => it.key);
				setSelectedKeys(eligible);
				if (eligible[0]) {
					const parsed = parseHouseItemKey(eligible[0]);
					if (parsed) {
						setCategory(parsed.category);
						setSelectedIndex(parsed.idx);
					}
				}
			} else if (act === "delete_selected") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleDeleteSelected();
			} else if (act === "editor_save") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSaveHouse();
			} else if (act === "cam_persp") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSnapCameraView("persp");
			} else if (act === "cam_top") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSnapCameraView("top");
			} else if (act === "cam_front") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSnapCameraView("front");
			} else if (act === "cam_side") {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSnapCameraView("side");
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [
		axisConstraint,
		hierarchyItems,
		layers,
		activeLayerId,
		limitSelectionToActiveLayer,
		handleFocusSelection,
		handleDuplicateSelected,
		handleDeleteSelected,
		handleSaveHouse,
		handleSnapCameraView,
	]);

	// Layer CRUD handlers
	const handleAssignKeysToLayer = useCallback((keys: string[], targetLayerId: string) => {
		setBundle((prev) => {
			const next = structuredClone(prev);
			for (const k of keys) {
				const parsed = parseHouseItemKey(k);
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
			return next;
		});
		setStatusMsg(`Moved ${keys.length} item(s) to layer "${targetLayerId}".`);
	}, []);

	const migrateBundleLayerIds = (
		draft: HouseLoaderTypes.LoadedHouseBundle,
		oldId: string,
		newId: string,
	) => {
		const cats: Array<"walls" | "ceilingsAndFloors" | "furnishings" | "upperRailing"> = [
			"walls",
			"ceilingsAndFloors",
			"furnishings",
			"upperRailing",
		];
		for (const c of cats) {
			for (const el of draft.geometry[c]) {
				if ((el.layerId ?? EditorLayerUtils.defaultHouseLayerForCategory(c)) === oldId) {
					el.layerId = newId;
				}
			}
		}
		for (const p of draft.geometry.props ?? []) {
			if ((p.layerId ?? "furnishings") === oldId) p.layerId = newId;
		}
		for (const t of draft.geometry.terrains ?? []) {
			if ((t.layerId ?? "structure") === oldId) t.layerId = newId;
		}
		for (const v of draft.geometry.vegetations ?? []) {
			if ((v.layerId ?? "furnishings") === oldId) v.layerId = newId;
		}
		for (const tr of draft.geometry.trees ?? []) {
			if ((tr.layerId ?? "furnishings") === oldId) tr.layerId = newId;
		}
		for (const bm of draft.geometry.buildingMeshes ?? []) {
			if ((bm.layerId ?? "structure") === oldId) bm.layerId = newId;
		}
		for (const w of draft.geometry.windows) {
			if ((w.layerId ?? "openings") === oldId) w.layerId = newId;
		}
		for (const col of draft.geometry.colliders) {
			if ((col.layerId ?? "colliders") === oldId) col.layerId = newId;
		}
		for (const slot of draft.meta.recommendedSlots) {
			if ((slot.layerId ?? "slots") === oldId) slot.layerId = newId;
		}
		for (const rm of draft.meta.rooms) {
			if ((rm.layerId ?? "slots") === oldId) rm.layerId = newId;
		}
	};

	const handleAutoGenerateColliders = () => {
		const generated = HouseLayout.rebuildCollidersFromGeometry(bundle.geometry).map((c) => ({
			...c,
			layerId: "colliders",
		}));
		setBundle((prev) => ({
			...prev,
			geometry: { ...prev.geometry, colliders: generated },
		}));
		applyPrimarySelection("colliders:0");
		setStatusMsg(`Generated ${generated.length} colliders.`);
	};

	const handleAddElement = () => {
		const targetLayer = activeLayerId;
		let nextLen = 0;
		setBundle((prev) => {
			const next = structuredClone(prev);
			if (category === "walls" || category === "ceilingsAndFloors" || category === "furnishings" || category === "upperRailing") {
				const newBox: HouseLoaderTypes.HouseBoxElement =
					category === "walls"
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
						: category === "ceilingsAndFloors"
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
									label: category === "upperRailing" ? "Custom Railing" : "Custom Prop",
									layerId: targetLayer,
									size: [1.2, 0.85, 0.7],
									pos: [0, 0.43, 0],
									rotDeg: [0, 0, 0],
									rotY: 0,
									material: "trimWood",
								};
				next.geometry[category].push(newBox);
				nextLen = next.geometry[category].length;
			} else if (category === "props") {
				const propMeta = ElectricalCatalog.PROPS[selectedAddPropId];
				next.geometry.props = next.geometry.props ?? [];
				next.geometry.props.push({
					id: `prop_${selectedAddPropId}_${Date.now().toString(36).slice(-4)}`,
					partId: selectedAddPropId,
					label: propMeta?.name ?? selectedAddPropId,
					layerId: targetLayer,
					pos: [0, 0, 8.2],
					rotDeg: [0, 0, 0],
					scale: [1, 1, 1],
					colliderEnabled: true,
					castShadow: true,
					interactable: propMeta?.interactable ? structuredClone(propMeta.interactable) : undefined,
				});
				nextLen = next.geometry.props.length;
			} else if (category === "terrains") {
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
			} else if (category === "vegetations") {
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
			} else if (category === "trees") {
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
			} else if (category === "buildingMeshes") {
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
			} else if (category === "skybox") {
				next.geometry.skybox = next.geometry.skybox
					? { ...next.geometry.skybox, enabled: true }
					: TerrainCore.createDefaultSkybox();
				nextLen = 1;
			} else if (category === "windows") {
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
			} else if (category === "colliders") {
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
			} else if (category === "recommendedSlots") {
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
			} else if (category === "rooms") {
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
			return next;
		});
		const newIdx = Math.max(0, nextLen - 1);
		applyPrimarySelection(makeHouseItemKey(category, newIdx));
		setStatusMsg(`Added item to ${category} (Layer: ${targetLayer}).`);
	};

	// NavMesh handlers
	const handleGenerateNavMesh = () => {
		const nm = GrandmaPathfinder.generateNavMeshFromBundle(bundle);
		setBundle((prev) => ({ ...prev, meta: { ...prev.meta, navMesh: nm } }));
		setSelectedNodeId(nm.nodes[0]?.id ?? null);
		setTestPathPoints([]);
		setStatusMsg(`Generated NavMesh with ${nm.nodes.length} nodes and ${nm.edges.length} edges.`);
	};

	const handleClearNavMesh = () => {
		setBundle((prev) => ({ ...prev, meta: { ...prev.meta, navMesh: { nodes: [], edges: [] } } }));
		setSelectedNodeId(null);
		setConnectSourceNodeId(null);
		setTestPathPoints([]);
		setStatusMsg("Cleared house NavMesh.");
	};

	const handleAddNavNode = () => {
		const id = `nm_${Date.now().toString(36).slice(-5)}`;
		setBundle((prev) => {
			const nm = prev.meta.navMesh ?? { nodes: [], edges: [] };
			return {
				...prev,
				meta: {
					...prev.meta,
					navMesh: {
						nodes: [...nm.nodes, { id, x: 0, y: 0, z: 0, floorTag: "ground" }],
						edges: nm.edges,
					},
				},
			};
		});
		setSelectedNodeId(id);
	};

	const handleDeleteSelectedNavNode = () => {
		if (!selectedNodeId) return;
		setBundle((prev) => {
			const nm = prev.meta.navMesh;
			if (!nm) return prev;
			return {
				...prev,
				meta: {
					...prev.meta,
					navMesh: {
						nodes: nm.nodes.filter((n) => n.id !== selectedNodeId),
						edges: nm.edges.filter((e) => e.a !== selectedNodeId && e.b !== selectedNodeId),
					},
				},
			};
		});
		setSelectedNodeId(null);
		setConnectSourceNodeId(null);
	};

	const handleTestNavMeshPath = () => {
		const prevActive = HouseLayout.getHouseBundle();
		HouseLayout.setActiveHouse(bundle.meta.id, bundle);
		GrandmaPathfinder.invalidateCache();
		const start = bundle.meta.grandmaDoorSpawn.doorEntryPoint;
		const end =
			bundle.meta.grandmaWaypoints[bundle.meta.grandmaWaypoints.length - 1]?.position ??
			bundle.meta.grandmaBedPose.position;
		const pts = GrandmaPathfinder.findPath(start, end);
		HouseLayout.setActiveHouse(prevActive.meta.id, prevActive);
		GrandmaPathfinder.invalidateCache();
		setTestPathPoints(pts);
		setStatusMsg(`A* path solved with ${pts.length} waypoints from door to bedroom.`);
	};

	const selectedNavNode = bundle.meta.navMesh?.nodes.find((n) => n.id === selectedNodeId) ?? null;

	const renderSelectedInspector = () => {
		const currentLayer = getHouseItemLayerId(bundle, category, selectedIndex, layers);
		const layerSelector = (onChangeLayer: (nextId: string) => void) => (
			<label className="block text-[10px] text-stone-400">
				Assigned Layer
				<select
					data-testid="inspector-item-layer-select"
					value={currentLayer}
					onChange={(e) => onChangeLayer(e.target.value)}
					className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
				>
					{layers.map((l) => (
						<option key={l.id} value={l.id}>
							{l.label} ({l.id})
						</option>
					))}
				</select>
			</label>
		);

		if (category === "walls" || category === "ceilingsAndFloors" || category === "furnishings" || category === "upperRailing") {
			const item = bundle.geometry[category][selectedIndex];
			if (!item) return <div className="text-[10px] text-stone-400">No item selected.</div>;
			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(item.rotDeg, item.rot, item.rotY);
			const updateBox = (patch: Partial<HouseLoaderTypes.HouseBoxElement>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					Object.assign(next.geometry[category][selectedIndex], patch);
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between gap-1">
						<span className="truncate font-bold text-stone-100">
							{item.label ?? item.id ?? `Item #${selectedIndex + 1}`}
						</span>
						<span className="font-mono text-[9px] text-stone-400">{item.id ?? "none"}</span>
					</div>
					{layerSelector((layerId) => updateBox({ layerId }))}
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							ID (Routine Target)
							<input
								type="text"
								value={item.id ?? ""}
								onChange={(e) => updateBox({ id: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={item.label ?? ""}
								onChange={(e) => updateBox({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<CompactVec3Row
						label="Position (m)"
						value={item.pos}
						step={0.1}
						onChange={(nextPos) => updateBox({ pos: [clampNum(nextPos[0]), clampNum(nextPos[1]), clampNum(nextPos[2])] })}
					/>
					<CompactVec3Row
						label="Size (W / H / D)"
						axes={["W", "H", "D"]}
						value={item.size}
						step={0.05}
						min={0.05}
						onChange={(nextSize) =>
							updateBox({
								size: [
									Math.max(0.05, clampNum(nextSize[0], 0.1)),
									Math.max(0.05, clampNum(nextSize[1], 0.1)),
									Math.max(0.05, clampNum(nextSize[2], 0.1)),
								],
							})
						}
					/>
					<div className="grid grid-cols-3 gap-0.5">
						{(["X°", "Y°", "Z°"] as const).map((lbl, i) => (
							<label key={lbl} className="text-[10px] text-stone-400">
								Rot {lbl}
								<input
									type="number"
									step={5}
									data-testid={`house-box-rot-${i}`}
									value={curRotDeg[i]}
									onChange={(e) => {
										const nextDeg: [number, number, number] = [...curRotDeg] as [number, number, number];
										nextDeg[i] = RotationDegreesUtils.roundDeg(Number(e.target.value) || 0);
										updateBox({
											rotDeg: nextDeg,
											rotY: clampNum(RotationDegreesUtils.degToRad(nextDeg[1])),
											rot: undefined,
										});
									}}
									className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
					</div>
					<div>
						<div className="mb-0.5 text-[9px] font-bold uppercase text-stone-400">Material</div>
						<ComboAutocomplete
							value={item.material}
							options={materialOptions}
							onChange={(m) => updateBox({ material: m })}
							placeholder="Select material..."
						/>
					</div>
					<label className="flex items-center gap-1.5 text-[10px] text-stone-300">
						<input
							type="checkbox"
							checked={Boolean(item.mount)}
							onChange={(e) => updateBox({ mount: e.target.checked })}
							className="h-3 w-3 accent-amber-500"
						/>
						<span>Fixture &amp; Cable Mountable Surface</span>
					</label>

					<CompactSection title="Collider Component" accentClass="text-emerald-300" defaultOpen={Boolean(item.collider?.enabled)}>
						<label className="flex items-center justify-between text-[10px] font-semibold text-emerald-300">
							<span>Collider Enabled</span>
							<input
								type="checkbox"
								data-testid="house-el-collider-toggle"
								checked={Boolean(item.collider?.enabled)}
								onChange={(e) =>
									updateBox({
										collider: e.target.checked
											? {
													enabled: true,
													offset: item.collider?.offset ?? [0, 0, 0],
													size: item.collider?.size ?? [...item.size],
													rotDeg: item.collider?.rotDeg ?? [0, 0, 0],
													isTrigger: item.collider?.isTrigger ?? false,
												}
											: { ...(item.collider ?? {}), enabled: false },
									})
								}
								className="h-3 w-3 accent-emerald-500"
							/>
						</label>
						{item.collider?.enabled && (
							<div className="space-y-1">
								<CompactVec3Row
									label="Offset"
									axes={["OX", "OY", "OZ"]}
									value={(item.collider?.offset ?? [0, 0, 0]) as [number, number, number]}
									step={0.05}
									onChange={(off) =>
										updateBox({
											collider: {
												...item.collider!,
												offset: [clampNum(off[0]), clampNum(off[1]), clampNum(off[2])],
											},
										})
									}
								/>
								<CompactVec3Row
									label="Collider Size"
									axes={["CW", "CH", "CD"]}
									value={(item.collider?.size ?? item.size) as [number, number, number]}
									step={0.05}
									min={0.05}
									onChange={(sz) =>
										updateBox({
											collider: {
												...item.collider!,
												size: [
													Math.max(0.05, clampNum(sz[0], 0.1)),
													Math.max(0.05, clampNum(sz[1], 0.1)),
													Math.max(0.05, clampNum(sz[2], 0.1)),
												],
											},
										})
									}
								/>
								<label className="flex items-center gap-1 text-[10px] text-stone-300">
									<input
										type="checkbox"
										checked={Boolean(item.collider.isTrigger)}
										onChange={(e) =>
											updateBox({ collider: { ...item.collider!, isTrigger: e.target.checked } })
										}
										className="h-3 w-3 accent-emerald-500"
									/>
									<span>Trigger only (non-blocking)</span>
								</label>
							</div>
						)}
					</CompactSection>

					<CompactSection title="Interactable Component" defaultOpen={Boolean(item.interactable?.enabled)}>
						<label className="flex items-center justify-between text-[10px] font-semibold text-stone-200">
							<span>Interactable Enabled</span>
							<input
								type="checkbox"
								checked={Boolean(item.interactable?.enabled)}
								onChange={(e) =>
									updateBox({
										interactable: e.target.checked
											? {
													enabled: true,
													label: item.interactable?.label ?? item.label ?? "Interact",
													outlineColor: item.interactable?.outlineColor ?? "#ffffff",
													routineId: item.interactable?.routineId ?? "",
												}
											: { ...(item.interactable ?? {}), enabled: false },
									})
								}
								className="h-3 w-3 accent-amber-500"
							/>
						</label>
						{item.interactable?.enabled && (
							<div className="space-y-1">
								<label className="block text-[10px] text-stone-400">
									Hover Label
									<input
										type="text"
										value={item.interactable.label ?? ""}
										onChange={(e) =>
											updateBox({ interactable: { ...item.interactable!, label: e.target.value } })
										}
										className="mt-0.5 w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<div>
									<div className="mb-0.5 text-[9px] text-stone-400">Routine ID</div>
									<ComboAutocomplete
										value={item.interactable.routineId ?? ""}
										options={routineOptions}
										onChange={(val) =>
											updateBox({ interactable: { ...item.interactable!, routineId: val } })
										}
										placeholder="Select subroutine..."
									/>
								</div>
							</div>
						)}
					</CompactSection>
				</div>
			);
		}

		if (category === "props") {
			const propItem = bundle.geometry.props?.[selectedIndex];
			if (!propItem) return <div className="text-[10px] text-stone-400">No 3D prop selected.</div>;
			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(propItem.rotDeg);
			const curScale = propItem.scale ?? [1, 1, 1];
			const updateProp = (patch: Partial<HouseLoaderTypes.HousePropPlacementDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					if (next.geometry.props?.[selectedIndex]) {
						Object.assign(next.geometry.props[selectedIndex], patch);
					}
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between gap-1">
						<span className="truncate font-bold text-amber-200">
							Prop: {propItem.label ?? propItem.id}
						</span>
						<span className="font-mono text-[9px] text-stone-400">{propItem.partId}</span>
					</div>
					{layerSelector((layerId) => updateProp({ layerId }))}
					<label className="block text-[10px] text-stone-400">
						Part Asset
						<select
							data-testid="house-prop-part-select"
							value={propItem.partId}
							onChange={(e) => {
								const nextPartId = e.target.value;
								const pMeta = ElectricalCatalog.PROPS[nextPartId];
								updateProp({
									partId: nextPartId,
									label: pMeta?.name ?? propItem.label,
									interactable: pMeta?.interactable ? structuredClone(pMeta.interactable) : propItem.interactable,
								});
							}}
							className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
						>
							{propCatalogList.map((p) => (
								<option key={p.id} value={p.id}>
									{p.name} ({p.id})
								</option>
							))}
						</select>
					</label>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Prop ID (Target)
							<input
								type="text"
								value={propItem.id}
								onChange={(e) => updateProp({ id: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={propItem.label ?? ""}
								onChange={(e) => updateProp({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<CompactVec3Row
						label="Position (m)"
						value={propItem.pos}
						step={0.1}
						onChange={(nextPos) => updateProp({ pos: [clampNum(nextPos[0]), clampNum(nextPos[1]), clampNum(nextPos[2])] })}
					/>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={curRotDeg}
						step={5}
						onChange={(deg) =>
							updateProp({
								rotDeg: [
									RotationDegreesUtils.roundDeg(deg[0]),
									RotationDegreesUtils.roundDeg(deg[1]),
									RotationDegreesUtils.roundDeg(deg[2]),
								],
							})
						}
					/>
					<CompactVec3Row
						label="Scale"
						axes={["SX", "SY", "SZ"]}
						value={curScale}
						step={0.1}
						min={0.1}
						onChange={(sc) =>
							updateProp({
								scale: [
									Math.max(0.1, clampNum(sc[0], 1)),
									Math.max(0.1, clampNum(sc[1], 1)),
									Math.max(0.1, clampNum(sc[2], 1)),
								],
							})
						}
					/>
					<div className="flex flex-wrap items-center gap-2 pt-0.5">
						<label className="flex items-center gap-1 text-[10px] text-stone-200">
							<input
								type="checkbox"
								data-testid="house-prop-collider-toggle"
								checked={propItem.colliderEnabled !== false}
								onChange={(e) => updateProp({ colliderEnabled: e.target.checked })}
								className="h-3 w-3 accent-emerald-500"
							/>
							<span>Part Colliders</span>
						</label>
						<label className="flex items-center gap-1 text-[10px] text-stone-200">
							<input
								type="checkbox"
								checked={propItem.castShadow !== false}
								onChange={(e) => updateProp({ castShadow: e.target.checked })}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Cast Shadow</span>
						</label>
					</div>
					<CompactSection title="Interactable Component" defaultOpen={Boolean(propItem.interactable?.enabled)}>
						<label className="flex items-center justify-between text-[10px] font-semibold text-stone-200">
							<span>Interactable Enabled</span>
							<input
								type="checkbox"
								checked={Boolean(propItem.interactable?.enabled)}
								onChange={(e) =>
									updateProp({
										interactable: e.target.checked
											? {
													enabled: true,
													label: propItem.interactable?.label ?? propItem.label ?? "Inspect Prop",
													outlineColor: propItem.interactable?.outlineColor ?? "#ffffff",
													routineId: propItem.interactable?.routineId ?? "",
												}
											: { ...(propItem.interactable ?? {}), enabled: false },
									})
								}
								className="h-3 w-3 accent-amber-500"
							/>
						</label>
						{propItem.interactable?.enabled && (
							<div className="space-y-1">
								<label className="block text-[10px] text-stone-400">
									Hover Label
									<input
										type="text"
										value={propItem.interactable.label ?? ""}
										onChange={(e) =>
											updateProp({ interactable: { ...propItem.interactable!, label: e.target.value } })
										}
										className="mt-0.5 w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<div>
									<div className="mb-0.5 text-[9px] text-stone-400">Routine ID</div>
									<ComboAutocomplete
										value={propItem.interactable.routineId ?? ""}
										options={routineOptions}
										onChange={(val) =>
											updateProp({ interactable: { ...propItem.interactable!, routineId: val } })
										}
										placeholder="Select subroutine..."
									/>
								</div>
							</div>
						)}
					</CompactSection>
				</div>
			);
		}

		if (category === "terrains") {
			const terr = bundle.geometry.terrains?.[selectedIndex];
			if (!terr) return <div className="text-[10px] text-stone-400">No terrain selected.</div>;
			const cols = terr.resolutionX + 1;
			const safeCol = Math.max(0, Math.min(terr.resolutionX, terrainNodeCol));
			const safeRow = Math.max(0, Math.min(terr.resolutionZ, terrainNodeRow));
			const nodeHeight = terr.heights[safeRow * cols + safeCol] ?? 0;

			const replaceTerrain = (nextTerrain: TerrainCoreTypes.TerrainDef) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					if (next.geometry.terrains?.[selectedIndex]) {
						next.geometry.terrains[selectedIndex] = nextTerrain;
					}
					return next;
				});
			};

			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between">
						<span className="font-bold text-lime-300">Terrain: {terr.label}</span>
						<span className="font-mono text-[9px] text-stone-400">
							{terr.resolutionX}x{terr.resolutionZ}
						</span>
					</div>
					{layerSelector((layerId) => replaceTerrain({ ...terr, layerId }))}

					<div className="grid grid-cols-4 gap-0.5 border border-stone-700 bg-stone-900 p-0.5">
						{(
							[
								["object", "Object"],
								["node", "Node H"],
								["sculpt", "Sculpt"],
								["paint", "Paint"],
							] as const
						).map(([mId, mLbl]) => (
							<button
								key={mId}
								type="button"
								data-testid={`terrain-tool-${mId}`}
								onClick={() => setTerrainToolMode(mId)}
								className={`rounded-none px-1 py-0.5 text-[10px] font-bold ${
									terrainToolMode === mId
										? "bg-lime-500 text-stone-950"
										: "bg-stone-800 text-stone-300 hover:bg-stone-700"
								}`}
							>
								{mLbl}
							</button>
						))}
					</div>

					<CompactVec3Row
						label="Origin Pos (m)"
						value={terr.pos}
						step={0.5}
						onChange={(pos) => replaceTerrain({ ...terr, pos: [clampNum(pos[0]), clampNum(pos[1]), clampNum(pos[2])] })}
					/>

					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Width (m)
							<input
								type="number"
								min={2}
								step={1}
								value={terr.width}
								onChange={(e) => replaceTerrain({ ...terr, width: Math.max(2, clampNum(Number(e.target.value), 40)) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Depth (m)
							<input
								type="number"
								min={2}
								step={1}
								value={terr.depth}
								onChange={(e) => replaceTerrain({ ...terr, depth: Math.max(2, clampNum(Number(e.target.value), 40)) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>

					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Grid Res X (2..96)
							<input
								type="number"
								min={2}
								max={96}
								data-testid="terrain-res-x"
								value={terr.resolutionX}
								onChange={(e) =>
									replaceTerrain(TerrainCore.setTerrainResolution(terr, Number(e.target.value) || 8, terr.resolutionZ))
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Grid Res Z (2..96)
							<input
								type="number"
								min={2}
								max={96}
								data-testid="terrain-res-z"
								value={terr.resolutionZ}
								onChange={(e) =>
									replaceTerrain(TerrainCore.setTerrainResolution(terr, terr.resolutionX, Number(e.target.value) || 8))
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>

					{terrainToolMode === "node" && (
						<CompactSection title="Node Height Editor (Click Vertex in 3D)" accentClass="text-amber-300">
							<div className="grid grid-cols-3 gap-1">
								<label className="text-[10px] text-stone-400">
									Col (0..{terr.resolutionX})
									<input
										type="number"
										min={0}
										max={terr.resolutionX}
										value={safeCol}
										onChange={(e) => setTerrainNodeCol(Math.max(0, Math.min(terr.resolutionX, Number(e.target.value) || 0)))}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[10px] text-stone-400">
									Row (0..{terr.resolutionZ})
									<input
										type="number"
										min={0}
										max={terr.resolutionZ}
										value={safeRow}
										onChange={(e) => setTerrainNodeRow(Math.max(0, Math.min(terr.resolutionZ, Number(e.target.value) || 0)))}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[10px] text-stone-400">
									Node H (m)
									<input
										type="number"
										step={0.05}
										data-testid="terrain-node-height"
										value={nodeHeight}
										onChange={(e) =>
											replaceTerrain(
												TerrainCore.setTerrainNodeHeight(terr, safeCol, safeRow, Number(e.target.value) || 0),
											)
										}
										className="mt-0.5 w-full rounded-none border border-amber-500/60 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-amber-200"
									/>
								</label>
							</div>
						</CompactSection>
					)}

					{terrainToolMode === "sculpt" && (
						<CompactSection title="Sculpt Brush (Drag on Terrain in 3D)" accentClass="text-amber-300">
							<div className="grid grid-cols-4 gap-0.5">
								{(["raise", "lower", "smooth", "flatten"] as const).map((bKind) => (
									<button
										key={bKind}
										type="button"
										onClick={() => setTerrainSculptBrush(bKind)}
										className={`rounded-none border px-1 py-0.5 text-[9px] font-bold uppercase ${
											terrainSculptBrush === bKind
												? "border-amber-400 bg-amber-500 text-stone-950"
												: "border-stone-700 bg-stone-900 text-stone-300"
										}`}
									>
										{bKind}
									</button>
								))}
							</div>
							<div className="grid grid-cols-3 gap-1">
								<label className="text-[10px] text-stone-400">
									Radius
									<input
										type="number"
										step={0.25}
										min={0.3}
										value={terrainBrushRadius}
										onChange={(e) => setTerrainBrushRadius(Math.max(0.3, Number(e.target.value) || 1))}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[10px] text-stone-400">
									Strength
									<input
										type="number"
										step={0.02}
										min={0.01}
										max={1}
										value={terrainBrushStrength}
										onChange={(e) =>
											setTerrainBrushStrength(Math.max(0.01, Math.min(1, Number(e.target.value) || 0.1)))
										}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[10px] text-stone-400">
									Target H
									<input
										type="number"
										step={0.05}
										value={terrainBrushTargetHeight}
										onChange={(e) => setTerrainBrushTargetHeight(Number(e.target.value) || 0)}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
							</div>
						</CompactSection>
					)}

					<CompactSection title="Terrain Material & Texture Paint" accentClass="text-sky-300" defaultOpen={true}>
						<div className="grid grid-cols-2 gap-1">
							<label className="text-[10px] text-stone-400">
								Wrap Mode
								<select
									data-testid="terrain-wrap-mode"
									value={terr.wrapMode}
									onChange={(e) =>
										replaceTerrain({ ...terr, wrapMode: e.target.value as TerrainCoreTypes.TerrainWrapMode })
									}
									className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
								>
									<option value="tile_uniform">Tile Uniform (Hills)</option>
									<option value="stretch">Stretch (Flat)</option>
								</select>
							</label>
							<label className="text-[10px] text-stone-400">
								UV Repeat Scale
								<input
									type="number"
									step={0.05}
									min={0.05}
									value={terr.uvScale[0]}
									onChange={(e) => {
										const s = Math.max(0.05, Number(e.target.value) || 0.25);
										replaceTerrain({ ...terr, uvScale: [s, s] });
									}}
									className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						</div>
						<div>
							<div className="mb-0.5 text-[9px] text-stone-400">Base Texture</div>
							<ComboAutocomplete
								value={terr.paintBaseTextureId}
								options={textureOptions}
								onChange={(id) => replaceTerrain({ ...terr, paintBaseTextureId: id })}
								placeholder="Base texture..."
							/>
						</div>
						<div className="grid grid-cols-2 gap-1">
							<label className="text-[10px] text-stone-400">
								Paint Canvas X
								<select
									value={terr.paintResX}
									onChange={(e) =>
										replaceTerrain({
											...terr,
											paintResX: Number(e.target.value) || 256,
											paintResZ: Number(e.target.value) || 256,
										})
									}
									className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								>
									<option value={64}>64x64</option>
									<option value={128}>128x128</option>
									<option value={256}>256x256</option>
									<option value={512}>512x512</option>
								</select>
							</label>
							<label className="text-[10px] text-stone-400">
								Paint Opacity
								<input
									type="number"
									step={0.1}
									min={0.1}
									max={1}
									value={terrainPaintOpacity}
									onChange={(e) => setTerrainPaintOpacity(Math.max(0.1, Math.min(1, Number(e.target.value) || 0.8)))}
									className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						</div>
						<div>
							<div className="mb-0.5 text-[9px] text-stone-400">Paint Brush Texture (Drag in Paint Mode)</div>
							<ComboAutocomplete
								value={terrainPaintTextureId}
								options={textureOptions}
								onChange={setTerrainPaintTextureId}
								placeholder="Brush texture..."
							/>
						</div>
						{terr.paintCanvasDataUrl && (
							<button
								type="button"
								onClick={() => replaceTerrain({ ...terr, paintCanvasDataUrl: undefined })}
								className="w-full rounded-none border border-rose-500/50 bg-rose-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-900"
							>
								Reset Paint Splat Overlay
							</button>
						)}
					</CompactSection>
				</div>
			);
		}

		if (category === "vegetations") {
			const veg = bundle.geometry.vegetations?.[selectedIndex];
			if (!veg) return <div className="text-[10px] text-stone-400">No vegetation selected.</div>;
			const updateVeg = (patch: Partial<TerrainCoreTypes.VegetationDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					if (next.geometry.vegetations?.[selectedIndex]) {
						Object.assign(next.geometry.vegetations[selectedIndex], patch);
					}
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between">
						<span className="font-bold text-emerald-300">Vegetation: {veg.label}</span>
						<span className="font-mono text-[9px] text-stone-400">{veg.mode}</span>
					</div>
					{layerSelector((layerId) => updateVeg({ layerId }))}
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={veg.label}
								onChange={(e) => updateVeg({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Card Mode
							<select
								data-testid="veg-mode-select"
								value={veg.mode}
								onChange={(e) => updateVeg({ mode: e.target.value as TerrainCoreTypes.VegetationMode })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value="crossed_planes">Crossed Planes (Preferred)</option>
								<option value="billboard">Camera Billboard</option>
							</select>
						</label>
					</div>
					<CompactVec3Row
						label="Patch Center (m)"
						value={veg.pos}
						step={0.25}
						onChange={(pos) => updateVeg({ pos: [clampNum(pos[0]), clampNum(pos[1]), clampNum(pos[2])] })}
					/>
					<div className="grid grid-cols-3 gap-1">
						<label className="text-[10px] text-stone-400">
							Count
							<input
								type="number"
								min={1}
								max={120}
								value={veg.count}
								onChange={(e) => updateVeg({ count: Math.max(1, Math.min(120, Number(e.target.value) || 8)) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Area W
							<input
								type="number"
								min={0.5}
								step={0.5}
								value={veg.areaSize[0]}
								onChange={(e) => updateVeg({ areaSize: [Math.max(0.5, Number(e.target.value) || 2), veg.areaSize[1]] })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Area D
							<input
								type="number"
								min={0.5}
								step={0.5}
								value={veg.areaSize[1]}
								onChange={(e) => updateVeg({ areaSize: [veg.areaSize[0], Math.max(0.5, Number(e.target.value) || 2)] })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<div className="grid grid-cols-3 gap-1">
						<label className="text-[10px] text-stone-400">
							Min H
							<input
								type="number"
								step={0.05}
								min={0.1}
								value={veg.minHeight}
								onChange={(e) => updateVeg({ minHeight: Math.max(0.1, Number(e.target.value) || 0.3) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Max H
							<input
								type="number"
								step={0.05}
								min={0.15}
								value={veg.maxHeight}
								onChange={(e) => updateVeg({ maxHeight: Math.max(0.15, Number(e.target.value) || 0.7) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Tint
							<input
								type="color"
								value={veg.colorTint ?? "#5a8e43"}
								onChange={(e) => updateVeg({ colorTint: e.target.value })}
								className="mt-0.5 h-5 w-full cursor-pointer border border-stone-600 bg-stone-900"
							/>
						</label>
					</div>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Foliage Texture</div>
						<ComboAutocomplete
							value={veg.textureId}
							options={textureOptions}
							onChange={(textureId) => updateVeg({ textureId })}
							placeholder="Foliage texture..."
						/>
					</div>
				</div>
			);
		}

		if (category === "trees") {
			const tr = bundle.geometry.trees?.[selectedIndex];
			if (!tr) return <div className="text-[10px] text-stone-400">No tree selected.</div>;
			const updateTree = (patch: Partial<TerrainCoreTypes.TreeDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					if (next.geometry.trees?.[selectedIndex]) {
						Object.assign(next.geometry.trees[selectedIndex], patch);
					}
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between">
						<span className="font-bold text-emerald-200">Tree: {tr.label}</span>
						<span className="font-mono text-[9px] text-stone-400">{tr.mode}</span>
					</div>
					{layerSelector((layerId) => updateTree({ layerId }))}
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={tr.label}
								onChange={(e) => updateTree({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Tree Mode
							<select
								data-testid="tree-mode-select"
								value={tr.mode}
								onChange={(e) => updateTree({ mode: e.target.value as TerrainCoreTypes.TreeMode })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value="local_mesh">Local Mesh (3D + Collider)</option>
								<option value="distant_crossed">Distant Crossed Planes</option>
							</select>
						</label>
					</div>
					<CompactVec3Row
						label="Position (m)"
						value={tr.pos}
						step={0.25}
						onChange={(pos) => updateTree({ pos: [clampNum(pos[0]), clampNum(pos[1]), clampNum(pos[2])] })}
					/>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={tr.rotDeg ?? [0, 0, 0]}
						step={5}
						onChange={(deg) => updateTree({ rotDeg: deg })}
					/>
					<CompactVec3Row
						label="Scale"
						axes={["SX", "SY", "SZ"]}
						value={tr.scale ?? [1, 1, 1]}
						step={0.1}
						min={0.2}
						onChange={(sc) =>
							updateTree({
								scale: [Math.max(0.2, sc[0]), Math.max(0.2, sc[1]), Math.max(0.2, sc[2])],
							})
						}
					/>
					<div className="grid grid-cols-3 gap-1">
						<label className="text-[10px] text-stone-400">
							Trunk H
							<input
								type="number"
								step={0.2}
								min={0.5}
								value={tr.trunkHeight}
								onChange={(e) => updateTree({ trunkHeight: Math.max(0.5, Number(e.target.value) || 2) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Trunk R
							<input
								type="number"
								step={0.05}
								min={0.06}
								value={tr.trunkRadius}
								onChange={(e) => updateTree({ trunkRadius: Math.max(0.06, Number(e.target.value) || 0.2) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Canopy R
							<input
								type="number"
								step={0.1}
								min={0.4}
								value={tr.canopyRadius}
								onChange={(e) => updateTree({ canopyRadius: Math.max(0.4, Number(e.target.value) || 1.5) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Trunk Material</div>
						<ComboAutocomplete
							value={tr.trunkMaterialId ?? "mat_tree_bark"}
							options={materialOptions}
							onChange={(trunkMaterialId) => updateTree({ trunkMaterialId })}
						/>
					</div>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Foliage Card Texture</div>
						<ComboAutocomplete
							value={tr.foliageTextureId ?? "tex_foliage_leaf"}
							options={textureOptions}
							onChange={(foliageTextureId) => updateTree({ foliageTextureId })}
						/>
					</div>
					<label className="flex items-center gap-1.5 text-[10px] text-stone-200">
						<input
							type="checkbox"
							checked={tr.colliderEnabled !== false}
							onChange={(e) => updateTree({ colliderEnabled: e.target.checked })}
							className="h-3 w-3 accent-emerald-500"
						/>
						<span>Trunk Collider Active (Local Mesh mode)</span>
					</label>
				</div>
			);
		}

		if (category === "buildingMeshes") {
			const bm = bundle.geometry.buildingMeshes?.[selectedIndex];
			if (!bm) return <div className="text-[10px] text-stone-400">No building mesh selected.</div>;
			const updateBldg = (patch: Partial<TerrainCoreTypes.BuildingMeshDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					if (next.geometry.buildingMeshes?.[selectedIndex]) {
						Object.assign(next.geometry.buildingMeshes[selectedIndex], patch);
					}
					return next;
				});
			};
			const handleGenerateMatchingExteriorShell = () => {
				const srcAsset = AssetLibrary.getMeshById(bm.meshAssetId, DeveloperContentStore.getAssets());
				const srcMesh =
					AssetLibrary.resolveMeshEditableData(srcAsset) ??
					MeshModelerCore.createPrimitive({ kind: "box", size: [3.2, 2.5, 3.0], pos: [0, 1.25, 0] });
				const gap = Math.max(0.04, bm.gapPadding ?? 0.14);
				const shells = MeshModelerCore.createExteriorInteriorShellPair(srcMesh, gap);
				const extId = `${bm.id}_ext_shell`;
				DeveloperContentStore.saveCustomMeshAsset({
					id: extId,
					name: `${bm.label} Exterior Shell (+${gap}m)`,
					meshClass: "exterior",
					editableMesh: shells.exterior,
					defaultMaterialId: "mat_brick_exterior",
					gapPadding: gap,
				});
				let addedIdx = 0;
				setBundle((prev) => {
					const next = structuredClone(prev);
					next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
					next.geometry.buildingMeshes.push({
						id: `${bm.id}_ext`,
						label: `${bm.label} Exterior`,
						layerId: bm.layerId,
						meshAssetId: extId,
						materialId: "mat_brick_exterior",
						meshClass: "exterior",
						gapPadding: gap,
						pos: [...bm.pos],
						rotDeg: [...(bm.rotDeg ?? [0, 0, 0])],
						scale: [...(bm.scale ?? [1, 1, 1])],
						colliderEnabled: bm.colliderEnabled,
						mount: bm.mount,
					});
					addedIdx = next.geometry.buildingMeshes.length - 1;
					return next;
				});
				applyPrimarySelection(makeHouseItemKey("buildingMeshes", addedIdx));
				setStatusMsg(`Generated paired exterior shell (+${gap}m gap) "${extId}".`);
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between">
						<span className="font-bold text-amber-300">Building Mesh: {bm.label}</span>
						<span className="font-mono text-[9px] text-stone-400">{bm.meshClass}</span>
					</div>
					{layerSelector((layerId) => updateBldg({ layerId }))}
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={bm.label}
								onChange={(e) => updateBldg({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Shell Class
							<select
								data-testid="building-mesh-class"
								value={bm.meshClass}
								onChange={(e) =>
									updateBldg({ meshClass: e.target.value as TerrainCoreTypes.BuildingMeshDef["meshClass"] })
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value="exterior">Exterior (Unenterable)</option>
								<option value="interior">Interior (Tunnel/Room)</option>
								<option value="combined">Combined (Two-Sided)</option>
							</select>
						</label>
					</div>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Mesh Asset ID</div>
						<ComboAutocomplete
							value={bm.meshAssetId ?? ""}
							options={meshAssetOptions}
							onChange={(meshAssetId) => updateBldg({ meshAssetId })}
						/>
					</div>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Material Override</div>
						<ComboAutocomplete
							value={bm.materialId ?? ""}
							options={materialOptions}
							onChange={(materialId) => updateBldg({ materialId: materialId || undefined })}
						/>
					</div>
					<CompactVec3Row
						label="Position (m)"
						value={bm.pos}
						step={0.1}
						onChange={(pos) => updateBldg({ pos: [clampNum(pos[0]), clampNum(pos[1]), clampNum(pos[2])] })}
					/>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={bm.rotDeg ?? [0, 0, 0]}
						step={5}
						onChange={(rotDeg) => updateBldg({ rotDeg })}
					/>
					<CompactVec3Row
						label="Scale"
						axes={["SX", "SY", "SZ"]}
						value={bm.scale ?? [1, 1, 1]}
						step={0.1}
						min={0.1}
						onChange={(sc) =>
							updateBldg({
								scale: [Math.max(0.1, sc[0]), Math.max(0.1, sc[1]), Math.max(0.1, sc[2])],
							})
						}
					/>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Shell Gap Padding (m)
							<input
								type="number"
								step={0.02}
								min={0.02}
								value={bm.gapPadding ?? 0.14}
								onChange={(e) => updateBldg({ gapPadding: Math.max(0.02, Number(e.target.value) || 0.14) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<div className="flex flex-col justify-end gap-0.5">
							<label className="flex items-center gap-1 text-[10px] text-stone-200">
								<input
									type="checkbox"
									checked={bm.colliderEnabled !== false}
									onChange={(e) => updateBldg({ colliderEnabled: e.target.checked })}
									className="h-3 w-3 accent-emerald-500"
								/>
								<span>Collider Active</span>
							</label>
							<label className="flex items-center gap-1 text-[10px] text-stone-200">
								<input
									type="checkbox"
									checked={Boolean(bm.mount)}
									onChange={(e) => updateBldg({ mount: e.target.checked })}
									className="h-3 w-3 accent-amber-500"
								/>
								<span>Mountable</span>
							</label>
						</div>
					</div>
					<button
						type="button"
						data-testid="btn-gen-paired-exterior-shell"
						onClick={handleGenerateMatchingExteriorShell}
						className="w-full rounded-none border border-amber-500/50 bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
					>
						Generate Matching Exterior Shell (Gap Padding)
					</button>
				</div>
			);
		}

		if (category === "skybox") {
			const sb = bundle.geometry.skybox ?? TerrainCore.createDefaultSkybox();
			const updateSkybox = (patch: Partial<TerrainCoreTypes.SkyboxDef>) => {
				setBundle((prev) => ({
					...prev,
					geometry: {
						...prev.geometry,
						skybox: { ...(prev.geometry.skybox ?? TerrainCore.createDefaultSkybox()), ...patch },
					},
				}));
			};
			return (
				<div className="space-y-1 text-[10px]">
					<div className="flex items-center justify-between">
						<span className="font-bold text-sky-300">Skybox Box Enclosure</span>
						<label className="flex items-center gap-1 text-[10px] text-stone-200">
							<input
								type="checkbox"
								data-testid="skybox-enabled-toggle"
								checked={sb.enabled}
								onChange={(e) => updateSkybox({ enabled: e.target.checked })}
								className="h-3 w-3 accent-sky-500"
							/>
							<span>Enabled</span>
						</label>
					</div>
					<CompactVec3Row
						label="Skybox Size (W / H / D)"
						axes={["W", "H", "D"]}
						value={sb.size}
						step={5}
						min={20}
						onChange={(sz) =>
							updateSkybox({ size: [Math.max(20, sz[0]), Math.max(20, sz[1]), Math.max(20, sz[2])] })
						}
					/>
					<CompactVec3Row
						label="Center Pos"
						value={sb.pos ?? [0, 14, 0]}
						step={1}
						onChange={(pos) => updateSkybox({ pos })}
					/>
					<div>
						<div className="mb-0.5 text-[9px] text-stone-400">Custom Skybox Texture (Optional)</div>
						<ComboAutocomplete
							value={sb.textureId ?? ""}
							options={textureOptions}
							onChange={(val) => updateSkybox({ textureId: val || undefined })}
							placeholder="Procedural day/night gradient"
						/>
					</div>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Day Horizon
							<input
								type="color"
								value={sb.dayHorizonColor}
								onChange={(e) => updateSkybox({ dayHorizonColor: e.target.value })}
								className="mt-0.5 h-5 w-full cursor-pointer border border-stone-600 bg-stone-900"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Night Horizon
							<input
								type="color"
								value={sb.nightHorizonColor}
								onChange={(e) => updateSkybox({ nightHorizonColor: e.target.value })}
								className="mt-0.5 h-5 w-full cursor-pointer border border-stone-600 bg-stone-900"
							/>
						</label>
					</div>
				</div>
			);
		}

		if (category === "colliders") {
			const col = bundle.geometry.colliders[selectedIndex];
			if (!col) return <div className="text-[10px] text-stone-400">No collider selected.</div>;
			const cx = clampNum((col.minX + col.maxX) * 0.5);
			const cy = clampNum((col.minY + col.maxY) * 0.5);
			const cz = clampNum((col.minZ + col.maxZ) * 0.5);
			const sx = clampNum(col.maxX - col.minX, 0.2);
			const sy = clampNum(col.maxY - col.minY, 0.2);
			const sz = clampNum(col.maxZ - col.minZ, 0.2);
			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(col.rotDeg, undefined, col.rotY);

			const updateCol = (patch: Partial<HouseLoaderTypes.HouseColliderDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					Object.assign(next.geometry.colliders[selectedIndex], patch);
					return next;
				});
			};

			return (
				<div className="space-y-1 text-[10px]">
					{layerSelector((layerId) => updateCol({ layerId }))}
					<label className="block text-[10px] text-stone-400">
						Collider Label
						<input
							type="text"
							value={col.label ?? col.id ?? ""}
							onChange={(e) => updateCol({ label: e.target.value })}
							className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
						/>
					</label>
					<CompactVec3Row
						label="Center (m)"
						value={[cx, cy, cz]}
						step={0.1}
						onChange={(c) =>
							updateCol({
								minX: clampNum(c[0] - sx * 0.5),
								maxX: clampNum(c[0] + sx * 0.5),
								minY: clampNum(c[1] - sy * 0.5),
								maxY: clampNum(c[1] + sy * 0.5),
								minZ: clampNum(c[2] - sz * 0.5),
								maxZ: clampNum(c[2] + sz * 0.5),
							})
						}
					/>
					<CompactVec3Row
						label="Size (W / H / D)"
						axes={["W", "H", "D"]}
						value={[sx, sy, sz]}
						step={0.1}
						min={0.1}
						onChange={(s) => {
							const hx = Math.max(0.05, clampNum(s[0]) * 0.5);
							const hy = Math.max(0.05, clampNum(s[1]) * 0.5);
							const hz = Math.max(0.05, clampNum(s[2]) * 0.5);
							updateCol({
								minX: clampNum(cx - hx),
								maxX: clampNum(cx + hx),
								minY: clampNum(cy - hy),
								maxY: clampNum(cy + hy),
								minZ: clampNum(cz - hz),
								maxZ: clampNum(cz + hz),
							});
						}}
					/>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={curRotDeg}
						step={5}
						onChange={(deg) =>
							updateCol({
								rotDeg: [
									RotationDegreesUtils.roundDeg(deg[0]),
									RotationDegreesUtils.roundDeg(deg[1]),
									RotationDegreesUtils.roundDeg(deg[2]),
								],
								rotY: clampNum(RotationDegreesUtils.degToRad(deg[1])),
							})
						}
					/>
					<label className="flex items-center gap-1.5 text-[10px] text-stone-200">
						<input
							type="checkbox"
							checked={col.enabled !== false}
							onChange={(e) => updateCol({ enabled: e.target.checked })}
							className="h-3 w-3 accent-emerald-500"
						/>
						<span>Collider Enabled</span>
					</label>
				</div>
			);
		}

		if (category === "windows") {
			const wItem = bundle.geometry.windows[selectedIndex];
			if (!wItem) return <div className="text-[10px] text-stone-400">No window selected.</div>;
			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(wItem.rotDeg, undefined, wItem.rotY);
			const updateWin = (patch: Partial<HouseLoaderTypes.HouseWindowDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					Object.assign(next.geometry.windows[selectedIndex], patch);
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					{layerSelector((layerId) => updateWin({ layerId }))}
					<CompactVec3Row
						label="Position (m)"
						value={wItem.pos}
						step={0.1}
						onChange={(pos) => updateWin({ pos: [clampNum(pos[0]), clampNum(pos[1]), clampNum(pos[2])] })}
					/>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Width
							<input
								type="number"
								step={0.1}
								min={0.4}
								value={wItem.width ?? 1.36}
								onChange={(e) => updateWin({ width: Math.max(0.4, clampNum(Number(e.target.value), 1.36)) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Height
							<input
								type="number"
								step={0.1}
								min={0.4}
								value={wItem.height ?? 1.36}
								onChange={(e) => updateWin({ height: Math.max(0.4, clampNum(Number(e.target.value), 1.36)) })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={curRotDeg}
						step={5}
						onChange={(deg) =>
							updateWin({
								rotDeg: [
									RotationDegreesUtils.roundDeg(deg[0]),
									RotationDegreesUtils.roundDeg(deg[1]),
									RotationDegreesUtils.roundDeg(deg[2]),
								],
								rotY: clampNum(RotationDegreesUtils.degToRad(deg[1])),
							})
						}
					/>
				</div>
			);
		}

		if (category === "recommendedSlots") {
			const slot = bundle.meta.recommendedSlots[selectedIndex];
			if (!slot) return <div className="text-[10px] text-stone-400">No mount slot selected.</div>;
			const updateSlot = (patch: Partial<HouseLoaderTypes.RecommendedMountSlotDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					Object.assign(next.meta.recommendedSlots[selectedIndex], patch);
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					{layerSelector((layerId) => updateSlot({ layerId }))}
					<label className="block text-[10px] text-stone-400">
						Slot Label
						<input
							type="text"
							value={slot.label}
							onChange={(e) => updateSlot({ label: e.target.value })}
							className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
						/>
					</label>
					<CompactVec3Row
						label="Slot Position (m)"
						value={[slot.position.x, slot.position.y, slot.position.z]}
						step={0.1}
						onChange={(p) => updateSlot({ position: { x: clampNum(p[0]), y: clampNum(p[1]), z: clampNum(p[2]) } })}
					/>
				</div>
			);
		}

		if (category === "rooms") {
			const rm = bundle.meta.rooms[selectedIndex];
			if (!rm) return <div className="text-[10px] text-stone-400">No room selected.</div>;
			const cx = clampNum((rm.minX + rm.maxX) * 0.5);
			const cy = clampNum((rm.minY + rm.maxY) * 0.5);
			const cz = clampNum((rm.minZ + rm.maxZ) * 0.5);
			const sx = clampNum(Math.max(0.2, rm.maxX - rm.minX), 1);
			const sy = clampNum(Math.max(0.2, rm.maxY - rm.minY), 1);
			const sz = clampNum(Math.max(0.2, rm.maxZ - rm.minZ), 1);
			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(rm.rotDeg);
			const updateRoom = (patch: Partial<HouseLoaderTypes.RoomBoundsDef>) => {
				setBundle((prev) => {
					const next = structuredClone(prev);
					Object.assign(next.meta.rooms[selectedIndex], patch);
					return next;
				});
			};
			return (
				<div className="space-y-1 text-[10px]">
					{layerSelector((layerId) => updateRoom({ layerId }))}
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[10px] text-stone-400">
							Room ID
							<input
								type="text"
								value={rm.id}
								onChange={(e) => updateRoom({ id: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Label
							<input
								type="text"
								value={rm.label ?? rm.id}
								onChange={(e) => updateRoom({ label: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<CompactVec3Row
						label="Center (m)"
						value={[cx, cy, cz]}
						step={0.25}
						onChange={(c) =>
							updateRoom({
								minX: clampNum(c[0] - sx * 0.5),
								maxX: clampNum(c[0] + sx * 0.5),
								minY: clampNum(c[1] - sy * 0.5),
								maxY: clampNum(c[1] + sy * 0.5),
								minZ: clampNum(c[2] - sz * 0.5),
								maxZ: clampNum(c[2] + sz * 0.5),
							})
						}
					/>
					<div className="grid grid-cols-3 gap-0.5">
						<label className="text-[10px] text-stone-400">
							Size W
							<input
								type="number"
								step={0.25}
								min={0.4}
								data-testid="room-size-w"
								value={sx}
								onChange={(e) => {
									const h = Math.max(0.2, clampNum(Number(e.target.value)) * 0.5);
									updateRoom({ minX: clampNum(cx - h), maxX: clampNum(cx + h) });
								}}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Size H
							<input
								type="number"
								step={0.25}
								min={0.4}
								value={sy}
								onChange={(e) => {
									const h = Math.max(0.2, clampNum(Number(e.target.value)) * 0.5);
									updateRoom({ minY: clampNum(cy - h), maxY: clampNum(cy + h) });
								}}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Size D
							<input
								type="number"
								step={0.25}
								min={0.4}
								value={sz}
								onChange={(e) => {
									const h = Math.max(0.2, clampNum(Number(e.target.value)) * 0.5);
									updateRoom({ minZ: clampNum(cz - h), maxZ: clampNum(cz + h) });
								}}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
					<CompactVec3Row
						label="Rotation (°)"
						axes={["X°", "Y°", "Z°"]}
						value={curRotDeg}
						step={5}
						onChange={(deg) =>
							updateRoom({
								rotDeg: [
									RotationDegreesUtils.roundDeg(deg[0]),
									RotationDegreesUtils.roundDeg(deg[1]),
									RotationDegreesUtils.roundDeg(deg[2]),
								],
							})
						}
					/>
					<details className="rounded-none border border-stone-800 bg-stone-900/50 p-1">
						<summary className="cursor-pointer text-[9px] text-stone-400">Raw Bounds (min/max)</summary>
						<div className="mt-1 grid grid-cols-2 gap-1">
							{(["minX", "maxX", "minY", "maxY", "minZ", "maxZ"] as const).map((field) => (
								<label key={field} className="text-[9px] text-stone-400">
									{field}
									<input
										type="number"
										step={0.25}
										value={rm[field]}
										onChange={(e) => updateRoom({ [field]: clampNum(Number(e.target.value)) })}
										className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[9px] text-stone-100"
									/>
								</label>
							))}
						</div>
					</details>
				</div>
			);
		}
		return null;
	};

	const activeDisplayTransform = useMemo(() => {
		if (liveTransformReadout?.dragging) {
			return liveTransformReadout;
		}
		const c = getHouseItemWorldCenter(bundle, category, selectedIndex);
		let rotDeg: [number, number, number] = [0, 0, 0];
		let size: [number, number, number] = [1, 1, 1];
		if (
			category === "walls" ||
			category === "ceilingsAndFloors" ||
			category === "furnishings" ||
			category === "upperRailing"
		) {
			const it = bundle.geometry[category][selectedIndex];
			if (it) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(it.rotDeg, it.rot, it.rotY);
				size = it.size;
			}
		} else if (category === "props") {
			const pr = bundle.geometry.props?.[selectedIndex];
			if (pr) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(pr.rotDeg);
				size = pr.scale ?? [1, 1, 1];
			}
		} else if (category === "trees") {
			const tr = bundle.geometry.trees?.[selectedIndex];
			if (tr) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(tr.rotDeg);
				size = tr.scale ?? [1, 1, 1];
			}
		} else if (category === "buildingMeshes") {
			const bm = bundle.geometry.buildingMeshes?.[selectedIndex];
			if (bm) {
				rotDeg = RotationDegreesUtils.resolveEulerDegrees(bm.rotDeg);
				size = bm.scale ?? [1, 1, 1];
			}
		} else if (category === "terrains") {
			const t = bundle.geometry.terrains?.[selectedIndex];
			if (t) size = [t.width, 1, t.depth];
		} else if (category === "skybox") {
			const sb = bundle.geometry.skybox;
			if (sb) size = sb.size;
		} else if (category === "windows") {
			const w = bundle.geometry.windows[selectedIndex];
			if (w) rotDeg = RotationDegreesUtils.resolveEulerDegrees(w.rotDeg, undefined, w.rotY);
		} else if (category === "colliders") {
			const col = bundle.geometry.colliders[selectedIndex];
			if (col) rotDeg = RotationDegreesUtils.resolveEulerDegrees(col.rotDeg, undefined, col.rotY);
		} else if (category === "rooms") {
			const rm = bundle.meta.rooms[selectedIndex];
			if (rm) rotDeg = RotationDegreesUtils.resolveEulerDegrees(rm.rotDeg);
		}
		return {
			pos: [clampNum(c.x), clampNum(c.y), clampNum(c.z)] as [number, number, number],
			rotDeg,
			size,
			activeAxis: axisConstraint === "free" ? null : axisConstraint,
			dragging: false,
		};
	}, [liveTransformReadout, bundle, category, selectedIndex, axisConstraint]);

	const unifiedMapEntities = useMemo<UnifiedSceneModelTypes.UnifiedEntity[]>(
		() => UnifiedSceneModel.extractFromMap(bundle),
		[bundle],
	);

	const onStatusChangeRef = useRef(onStatusChange);
	onStatusChangeRef.current = onStatusChange;

	const currentStatusInfo = useMemo<StudioBridgeTypes.StudioStatusInfo>(
		() => ({
			coords: activeDisplayTransform.pos,
			angles: activeDisplayTransform.rotDeg,
			selectionCount: mode === "navmesh" ? (selectedNodeId ? 1 : 0) : selectedKeys.length,
			targetKind:
				mode === "navmesh"
					? selectedNavNode
						? "NavNode"
						: "NavMesh"
					: selectedKeys.length > 1
						? "Multi"
						: category,
			categoryPath: `Maps/${bundle.meta.id}`,
			itemId: bundle.meta.id,
			progressText: statusMsg,
		}),
		[activeDisplayTransform, mode, selectedNodeId, selectedNavNode, selectedKeys.length, category, bundle.meta.id, statusMsg],
	);

	useEffect(() => {
		if (!isActive) return;
		onStatusChangeRef.current?.(currentStatusInfo);
	}, [isActive, currentStatusInfo]);

	useEffect(() => {
		if (!bridgeRef) return;
		bridgeRef.current = {
			createNew: () => {
				const newId = `custom_map_${Date.now().toString(36).slice(-4)}`;
				const base = structuredClone(HouseLoader.loadHouse(houseIds[0] ?? "suburban_ranch"));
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
				bundleRef.current = nextBundle;
				setBundleRaw(nextBundle);
				setSelectedHouseId(newId);
				setCategory("walls");
				setSelectedIndex(0);
				setSelectedKeys(["walls:0"]);
				setStatusMsg(`Created blank map "${nextBundle.meta.name}" (${newId}).`);
			},
			openItem: (itemId) => {
				switchHouse(itemId);
			},
			save: () => {
				const trimmedId = bundleRef.current.meta.id.trim() || `custom_house_${Date.now().toString(36).slice(-4)}`;
				handleSaveHouse();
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
					...bundleRef.current,
					meta: {
						...bundleRef.current.meta,
						id: savedId,
						name: name?.trim() || bundleRef.current.meta.name || savedId,
						isCustom: true,
					},
					geometry: {
						...bundleRef.current.geometry,
						layers: EditorLayerUtils.ensureHouseLayers(bundleRef.current.geometry.layers),
					},
				};
				DeveloperContentStore.saveCustomHouse(toSave);
				bundleRef.current = toSave;
				setBundleRaw(toSave);
				setHouseIds(HouseLoader.listHouseIds());
				setSelectedHouseId(savedId);
				onHouseSaved(toSave);
				setStatusMsg(`Saved As ${val.normalizedPath} (${savedId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: `${bundleRef.current.meta.id || "map"}.json`,
				content: JSON.stringify(bundleRef.current, null, "\t"),
				mimeType: "application/json",
			}),
			hasSelection: () =>
				modeRef.current === "navmesh" ? selectedNodeId !== null : selectedKeysRef.current.length > 0,
			getSelectionLabel: () => {
				if (modeRef.current === "navmesh") return selectedNodeId ?? "Node";
				return `${selectedKeysRef.current.length} map item(s)`;
			},
			copySelection: () => {
				if (modeRef.current === "navmesh") return null;
				const items: Array<{ category: ElementCategory; data: unknown }> = [];
				for (const k of selectedKeysRef.current) {
					const parsed = parseHouseItemKey(k);
					if (!parsed) continue;
					const { category: cat, idx } = parsed;
					let data: unknown = null;
					if (cat === "rooms") data = bundleRef.current.meta.rooms[idx];
					else if (cat === "recommendedSlots") data = bundleRef.current.meta.recommendedSlots[idx];
					else if (cat === "props") data = bundleRef.current.geometry.props?.[idx];
					else if (cat === "terrains") data = bundleRef.current.geometry.terrains?.[idx];
					else if (cat === "vegetations") data = bundleRef.current.geometry.vegetations?.[idx];
					else if (cat === "trees") data = bundleRef.current.geometry.trees?.[idx];
					else if (cat === "buildingMeshes") data = bundleRef.current.geometry.buildingMeshes?.[idx];
					else if (cat === "skybox") data = bundleRef.current.geometry.skybox;
					else data = bundleRef.current.geometry[cat][idx];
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
				if (modeRef.current === "navmesh") return null;
				const items: Array<{ category: ElementCategory; data: unknown }> = [];
				for (const k of selectedKeysRef.current) {
					const parsed = parseHouseItemKey(k);
					if (!parsed) continue;
					const { category: cat, idx } = parsed;
					let data: unknown = null;
					if (cat === "rooms") data = bundleRef.current.meta.rooms[idx];
					else if (cat === "recommendedSlots") data = bundleRef.current.meta.recommendedSlots[idx];
					else if (cat === "props") data = bundleRef.current.geometry.props?.[idx];
					else if (cat === "terrains") data = bundleRef.current.geometry.terrains?.[idx];
					else if (cat === "vegetations") data = bundleRef.current.geometry.vegetations?.[idx];
					else if (cat === "trees") data = bundleRef.current.geometry.trees?.[idx];
					else if (cat === "buildingMeshes") data = bundleRef.current.geometry.buildingMeshes?.[idx];
					else if (cat === "skybox") data = bundleRef.current.geometry.skybox;
					else data = bundleRef.current.geometry[cat][idx];
					if (data) items.push({ category: cat, data: structuredClone(data) });
				}
				if (items.length === 0) return null;
				handleDeleteSelected();
				return {
					kind: "house_items",
					payload: items,
					label: `${items.length} map element(s)`,
				};
			},
			pasteClipboard: (clip) => {
				if (!clip || clip.kind !== "house_items" || !Array.isArray(clip.payload)) return false;
				const entries = clip.payload as Array<{ category: ElementCategory; data: Record<string, unknown> }>;
				if (entries.length === 0) return false;
				const addedKeys: string[] = [];
				setBundle((prev) => {
					const next = structuredClone(prev);
					for (const entry of entries) {
						const clone = structuredClone(entry.data);
						if (Array.isArray(clone.pos)) {
							clone.pos = [clampNum(Number(clone.pos[0]) + 0.5), Number(clone.pos[1]), Number(clone.pos[2])];
						}
						if (typeof clone.id === "string") {
							clone.id = `${clone.id}_copy_${Date.now().toString(36).slice(-3)}`;
						}
						const cat = entry.category;
						if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
							next.geometry[cat].push(clone as unknown as HouseLoaderTypes.HouseBoxElement);
							addedKeys.push(makeHouseItemKey(cat, next.geometry[cat].length - 1));
						} else if (cat === "windows") {
							next.geometry.windows.push(clone as unknown as HouseLoaderTypes.HouseWindowDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.windows.length - 1));
						} else if (cat === "colliders") {
							next.geometry.colliders.push(clone as unknown as HouseLoaderTypes.HouseColliderDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.colliders.length - 1));
						} else if (cat === "props") {
							next.geometry.props = next.geometry.props ?? [];
							next.geometry.props.push(clone as unknown as HouseLoaderTypes.HousePropPlacementDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.props.length - 1));
						} else if (cat === "terrains") {
							next.geometry.terrains = next.geometry.terrains ?? [];
							next.geometry.terrains.push(clone as unknown as TerrainCoreTypes.TerrainDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.terrains.length - 1));
						} else if (cat === "vegetations") {
							next.geometry.vegetations = next.geometry.vegetations ?? [];
							next.geometry.vegetations.push(clone as unknown as TerrainCoreTypes.VegetationDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.vegetations.length - 1));
						} else if (cat === "trees") {
							next.geometry.trees = next.geometry.trees ?? [];
							next.geometry.trees.push(clone as unknown as TerrainCoreTypes.TreeDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.trees.length - 1));
						} else if (cat === "buildingMeshes") {
							next.geometry.buildingMeshes = next.geometry.buildingMeshes ?? [];
							next.geometry.buildingMeshes.push(clone as unknown as TerrainCoreTypes.BuildingMeshDef);
							addedKeys.push(makeHouseItemKey(cat, next.geometry.buildingMeshes.length - 1));
						}
					}
					return next;
				}, "Paste Map Element(s)");
				if (addedKeys.length > 0) {
					setSelectedKeys(addedKeys);
					const first = parseHouseItemKey(addedKeys[0]);
					if (first) {
						setCategory(first.category);
						setSelectedIndex(first.idx);
					}
					setStatusMsg(`Pasted ${addedKeys.length} map item(s).`);
					return true;
				}
				return false;
			},
			duplicateSelection: () => {
				if (modeRef.current === "house") handleDuplicateSelected();
			},
			deleteSelection: () => {
				if (modeRef.current === "navmesh") handleDeleteSelectedNavNode();
				else handleDeleteSelected();
			},
			getViewOptions: () => [
				{ id: "colliders", label: "Show Colliders Overlay", checked: showColliders },
				{ id: "grid", label: "Show Floor Grid", checked: gridConfig.enabled },
				{ id: "snap", label: "Grid & Rotation Snap", checked: gridConfig.snapEnabled },
				{ id: "origin", label: "Camera Origin Pivot Gizmo", checked: cameraState.showOriginGizmo },
				{ id: "cam_persp", label: "Camera: Perspective", action: true },
				{ id: "cam_top", label: "Camera: Top Ortho-Like", action: true },
			],
			toggleViewOption: (optId) => {
				if (optId === "colliders") setShowColliders((v) => !v);
				else if (optId === "grid") setGridConfig((g) => ({ ...g, enabled: !g.enabled }));
				else if (optId === "snap") setGridConfig((g) => ({ ...g, snapEnabled: !g.snapEnabled }));
				else if (optId === "origin") setCameraState((c) => ({ ...c, showOriginGizmo: !c.showOriginGizmo }));
				else if (optId === "cam_persp") handleSnapCameraView("persp");
				else if (optId === "cam_top") handleSnapCameraView("top");
			},
			getStatus: () => currentStatusInfo,
		};
	}, [
		bridgeRef,
		houseIds,
		switchHouse,
		handleSaveHouse,
		onHouseSaved,
		handleDuplicateSelected,
		handleDeleteSelected,
		showColliders,
		gridConfig.enabled,
		gridConfig.snapEnabled,
		cameraState.showOriginGizmo,
		handleSnapCameraView,
		currentStatusInfo,
		selectedNodeId,
	]);

	return (
		<div className="flex h-full min-h-0 flex-col gap-0.5">
			{/* Top Toolbar */}
			<div className="flex flex-wrap items-center justify-between gap-1 rounded-none border border-stone-700 bg-[#10141b] px-1 py-0.5">
				<div className="flex flex-wrap items-center gap-1">
					<select
						data-testid="house-editor-select"
						value={selectedHouseId}
						onChange={(e) => switchHouse(e.target.value)}
						className="rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] font-semibold text-stone-100"
					>
						{houseIds.map((hid) => (
							<option key={hid} value={hid}>
								Map: {hid}
							</option>
						))}
					</select>

					<input
						type="text"
						aria-label="Map ID"
						value={bundle.meta.id}
						onChange={(e) =>
							setBundle((prev) => ({ ...prev, meta: { ...prev.meta, id: e.target.value } }))
						}
						className="w-24 rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
					/>
					<input
						type="text"
						aria-label="Map Name"
						value={bundle.meta.name}
						onChange={(e) =>
							setBundle((prev) => ({ ...prev, meta: { ...prev.meta, name: e.target.value } }))
						}
						className="w-44 rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
					/>

					{mode === "house" && (
						<div className="flex items-center gap-0.5 border-l border-stone-700 pl-1">
							{(
								[
									["translate", Move, "Move [G]"],
									["rotate", RotateCw, "Rotate [R]"],
									["scale", Scale, "Resize [S]"],
								] as const
							).map(([gm, Icon, label]) => (
								<button
									key={gm}
									type="button"
									data-testid={`btn-gizmo-${gm}`}
									onClick={() => setGizmoMode(gm)}
									className={`inline-flex items-center gap-0.5 rounded-none px-1 py-0.5 text-[10px] font-semibold ${
										gizmoMode === gm
											? "bg-amber-500 text-stone-950"
											: "bg-stone-800 text-stone-300 hover:bg-stone-700"
									}`}
								>
									<Icon className="h-3 w-3" />
									<span>{label}</span>
								</button>
							))}
						</div>
					)}
				</div>

				<div className="flex flex-wrap items-center gap-1">
					<label className="inline-flex items-center gap-1 rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-200">
						<input
							type="checkbox"
							data-testid="toggle-show-colliders"
							checked={showColliders}
							onChange={(e) => setShowColliders(e.target.checked)}
							className="h-3 w-3 accent-emerald-500"
						/>
						<Box className="h-3 w-3 text-emerald-400" />
						<span>Colliders ({bundle.geometry.colliders.length})</span>
					</label>

					{mode === "house" && (
						<button
							type="button"
							data-testid="btn-autogen-colliders"
							onClick={handleAutoGenerateColliders}
							className="inline-flex items-center gap-1 rounded-none border border-emerald-500/50 bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-900"
						>
							<ShieldCheck className="h-3 w-3" />
							<span>Auto Colliders</span>
						</button>
					)}

					<button
						type="button"
						data-testid="btn-save-house"
						onClick={handleSaveHouse}
						className="inline-flex items-center gap-1 rounded-none bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
					>
						<Save className="h-3 w-3" />
						<span>Save Map</span>
					</button>

					<button
						type="button"
						onClick={() => setExportJson(JSON.stringify(bundle, null, "\t"))}
						className="inline-flex items-center gap-0.5 rounded-none border border-stone-600 bg-stone-800 px-1 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-700"
					>
						<Download className="h-3 w-3" />
						<span>JSON</span>
					</button>
				</div>
			</div>

			{/* Advanced Grid, Snap, Camera Mode, Fixed Origin & Keybind Status Bar */}
			<EditorGridCameraBar
				gridConfig={gridConfig}
				gridPresets={HOUSE_GRID_PRESETS}
				cameraState={cameraState}
				selectionMode={selectionMode}
				axisConstraint={axisConstraint}
				activeKeybindGroup={keybindSummary.group}
				activeKeybindLayers={keybindSummary.layers}
				onChangeGridConfig={setGridConfig}
				onChangeCameraState={setCameraState}
				onSnapCameraView={handleSnapCameraView}
				onSetPivotToSelection={() => {
					const c = getHouseItemWorldCenter(bundle, category, selectedIndex);
					setCameraState((prev) => ({
						...prev,
						fixedOrigin: [clampNum(c.x), clampNum(c.y), clampNum(c.z)],
					}));
				}}
				onResetPivot={() =>
					setCameraState((prev) => ({ ...prev, fixedOrigin: [0, 1.4, 0] }))
				}
				onChangeSelectionMode={setSelectionMode}
				onChangeAxisConstraint={setAxisConstraint}
			/>

			{/* Main 3-Pane IDE Layout: Left Hierarchy | Center 3D Viewport | Conditional Right Inspector */}
			<div className="flex min-h-0 flex-1 gap-1">
				{/* LEFT PANE: Scene Hierarchy & Layers */}
				<aside
					data-testid="house-left-hierarchy"
					className="flex h-full min-h-0 w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-none border border-stone-700 bg-[#10141b] p-1"
				>
					{mode === "house" ? (
						<>
							<div className="flex items-center justify-between gap-0.5">
								<div className="flex gap-0.5">
									{(
										[
											["hierarchy", ListTree, "Hierarchy"],
											["layers", Layers, `Layers (${layers.length})`],
										] as const
									).map(([tId, Icon, lbl]) => (
										<button
											key={tId}
											type="button"
											data-testid={`house-side-tab-${tId}`}
											onClick={() => setSidePanelTab(tId)}
											className={`inline-flex items-center gap-0.5 rounded-none px-1.5 py-0.5 text-[10px] font-semibold ${
												sidePanelTab !== "layers" && tId === "hierarchy"
													? "bg-amber-500 text-stone-950"
													: sidePanelTab === tId
														? "bg-amber-500 text-stone-950"
														: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
										>
											<Icon className="h-3 w-3" />
											<span>{lbl}</span>
										</button>
									))}
								</div>
							</div>

							<div className="flex flex-wrap items-center gap-0.5 border-b border-stone-800 pb-1">
								<select
									data-testid="select-house-add-category"
									value={category}
									onChange={(e) => setCategory(e.target.value as ElementCategory)}
									className="min-w-0 flex-1 rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-200"
								>
									<option value="terrains">Terrain</option>
									<option value="vegetations">Vegetation</option>
									<option value="trees">Tree</option>
									<option value="buildingMeshes">Building Mesh</option>
									<option value="skybox">Skybox</option>
									<option value="walls">Wall</option>
									<option value="ceilingsAndFloors">Floor/Slab</option>
									<option value="windows">Window</option>
									<option value="upperRailing">Railing</option>
									<option value="furnishings">Furniture</option>
									<option value="props">3D Prop</option>
									<option value="colliders">Collider</option>
									<option value="recommendedSlots">Slot</option>
									<option value="rooms">Room</option>
								</select>
								{category === "props" && (
									<select
										data-testid="select-add-prop-type"
										value={selectedAddPropId}
										onChange={(e) => setSelectedAddPropId(e.target.value)}
										className="max-w-[78px] rounded-none border border-amber-500/40 bg-stone-900 px-1 py-0.5 text-[10px] text-amber-200"
									>
										{propCatalogList.map((p) => (
											<option key={p.id} value={p.id}>
												{p.name}
											</option>
										))}
									</select>
								)}
								<button
									type="button"
									data-testid="btn-add-house-el"
									onClick={handleAddElement}
									className="inline-flex items-center gap-0.5 rounded-none bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-500"
								>
									<Plus className="h-3 w-3" />
									<span>Add</span>
								</button>
							</div>

							{sidePanelTab === "layers" ? (
								<EditorLayerPanel
									layers={layers}
									activeLayerId={activeLayerId}
									limitSelectionToActiveLayer={limitSelectionToActiveLayer}
									itemCountsByLayer={itemCountsByLayer}
									selectedCount={selectedKeys.length}
									onSelectActiveLayer={(id) => {
										setActiveLayerId(id);
										setStatusMsg(`Active Layer set to "${id}".`);
									}}
									onToggleLimitToActiveLayer={setLimitSelectionToActiveLayer}
									onToggleLayerVisible={(id) => {
										setBundle((prev) => {
											const next = structuredClone(prev);
											next.geometry.layers = EditorLayerUtils.ensureHouseLayers(next.geometry.layers).map((l) =>
												l.id === id ? { ...l, visible: !l.visible } : l,
											);
											return next;
										});
									}}
									onToggleLayerLocked={(id) => {
										setBundle((prev) => {
											const next = structuredClone(prev);
											next.geometry.layers = EditorLayerUtils.ensureHouseLayers(next.geometry.layers).map((l) =>
												l.id === id ? { ...l, locked: !l.locked } : l,
											);
											return next;
										});
									}}
									onCreateLayer={(idInput, labelInput) => {
										const res = EditorLayerUtils.createLayer(layers, idInput, labelInput);
										setBundle((prev) => ({
											...prev,
											geometry: { ...prev.geometry, layers: res.nextLayers },
										}));
										setActiveLayerId(res.created.id);
										setStatusMsg(`Created layer "${res.created.label}" (${res.created.id}).`);
									}}
									onEditLayer={(targetId, patch) => {
										let errOut: string | undefined;
										let resolved = targetId;
										setBundle((prev) => {
											const next = structuredClone(prev);
											const curLayers = EditorLayerUtils.ensureHouseLayers(next.geometry.layers);
											const res = EditorLayerUtils.updateLayer(
												curLayers,
												targetId,
												patch,
												(oldId, newId) => migrateBundleLayerIds(next, oldId, newId),
											);
											if (res.error) {
												errOut = res.error;
												return prev;
											}
											resolved = res.resolvedId;
											next.geometry.layers = res.nextLayers;
											return next;
										});
										if (errOut) return { error: errOut };
										if (activeLayerId === targetId && resolved !== targetId) {
											setActiveLayerId(resolved);
										}
										setStatusMsg(`Updated layer "${resolved}".`);
										return {};
									}}
									onDeleteLayer={(deleteId) => {
										let fallback = activeLayerId;
										setBundle((prev) => {
											const next = structuredClone(prev);
											const curLayers = EditorLayerUtils.ensureHouseLayers(next.geometry.layers);
											const res = EditorLayerUtils.deleteLayer(curLayers, deleteId, (oldId, fbId) =>
												migrateBundleLayerIds(next, oldId, fbId),
											);
											if (res.error) return prev;
											fallback = res.fallbackId;
											next.geometry.layers = res.nextLayers;
											return next;
										});
										if (activeLayerId === deleteId) {
											setActiveLayerId(fallback);
										}
										setStatusMsg(`Deleted layer "${deleteId}"; reassigned items to "${fallback}".`);
									}}
									onAssignSelectedToLayer={(layerId) => handleAssignKeysToLayer(selectedKeys, layerId)}
									onSelectAllInLayer={(layerId) => {
										const inLayer = hierarchyItems
											.filter((it) => it.layerId === layerId)
											.map((it) => it.key);
										if (inLayer.length > 0) {
											applyPrimarySelection(inLayer[0], inLayer);
											setStatusMsg(`Selected ${inLayer.length} object(s) in layer "${layerId}".`);
										}
									}}
								/>
							) : (
								<MapSceneHierarchyPanel
									bundle={bundle}
									layers={layers}
									activeLayerId={activeLayerId}
									limitSelectionToActiveLayer={limitSelectionToActiveLayer}
									items={hierarchyItems}
									selectedKeys={selectedKeys}
									primaryKey={primaryKey}
									onOpenInspector={() => setRightInspectorTab("components")}
									onSelectItem={(key, mods) => {
										const item = hierarchyItems.find((i) => i.key === key);
										if (
											item &&
											!EditorLayerUtils.isItemSelectable(
												item.layerId,
												layers,
												activeLayerId,
												limitSelectionToActiveLayer,
											)
										) {
											setStatusMsg(
												`Blocked: item is in layer "${item.layerId}" (locked/hidden or filtered to active layer "${activeLayerId}").`,
											);
											return;
										}
										if (mods.shift && lastClickedKey) {
											const aIdx = hierarchyItems.findIndex((i) => i.key === lastClickedKey);
											const bIdx = hierarchyItems.findIndex((i) => i.key === key);
											if (aIdx !== -1 && bIdx !== -1) {
												const lo = Math.min(aIdx, bIdx);
												const hi = Math.max(aIdx, bIdx);
												const rangeKeys = hierarchyItems
													.slice(lo, hi + 1)
													.filter((i) =>
														EditorLayerUtils.isItemSelectable(
															i.layerId,
															layers,
															activeLayerId,
															limitSelectionToActiveLayer,
														),
													)
													.map((i) => i.key);
												applyPrimarySelection(key, Array.from(new Set([...selectedKeys, ...rangeKeys])));
												return;
											}
										}
										if (mods.ctrl) {
											const exists = selectedKeys.includes(key);
											const nextList = exists
												? selectedKeys.filter((k) => k !== key)
												: [...selectedKeys, key];
											applyPrimarySelection(key, nextList.length > 0 ? nextList : [key]);
											return;
										}
										applyPrimarySelection(key);
									}}
									onSelectAll={() => {
										const eligible = hierarchyItems
											.filter((it) =>
												EditorLayerUtils.isItemSelectable(
													it.layerId,
													layers,
													activeLayerId,
													limitSelectionToActiveLayer,
												),
											)
											.map((it) => it.key);
										if (eligible.length > 0) {
											applyPrimarySelection(eligible[0], eligible);
										}
									}}
									onInvertSelection={() => {
										const sel = new Set(selectedKeys);
										const inverted = hierarchyItems
											.filter(
												(it) =>
													!sel.has(it.key) &&
													EditorLayerUtils.isItemSelectable(
														it.layerId,
														layers,
														activeLayerId,
														limitSelectionToActiveLayer,
													),
											)
											.map((it) => it.key);
										if (inverted.length > 0) {
											applyPrimarySelection(inverted[0], inverted);
										} else {
											setSelectedKeys([]);
										}
									}}
									onDeselectAll={() => setSelectedKeys([])}
									onDuplicateSelected={handleDuplicateSelected}
									onDeleteSelected={handleDeleteSelected}
									onFocusSelected={handleFocusSelection}
								/>
							)}
						</>
					) : (
						<div className="flex min-h-0 flex-1 flex-col gap-1">
							<div className="rounded-none border border-stone-800 bg-[#0b0e14] p-1">
								<div className="flex items-center justify-between">
									<span className="text-[10px] font-bold text-stone-200">NavMesh Graph</span>
									<span data-testid="navmesh-stats" className="font-mono text-[10px] text-amber-300">
										{bundle.meta.navMesh?.nodes.length ?? 0}n · {bundle.meta.navMesh?.edges.length ?? 0}e
									</span>
								</div>
								<div className="mt-1 grid grid-cols-2 gap-1">
									<button
										type="button"
										data-testid="btn-generate-navmesh"
										onClick={handleGenerateNavMesh}
										className="rounded-none bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-stone-950 hover:bg-amber-400"
									>
										Generate
									</button>
									<button
										type="button"
										data-testid="btn-clear-navmesh"
										onClick={handleClearNavMesh}
										className="rounded-none border border-rose-500/50 bg-rose-950/60 px-1 py-0.5 text-[9px] font-semibold text-rose-200 hover:bg-rose-900"
									>
										Clear
									</button>
									<button
										type="button"
										onClick={handleAddNavNode}
										className="rounded-none border border-stone-600 bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
									>
										+ Node
									</button>
									<button
										type="button"
										data-testid="btn-test-navpath"
										onClick={handleTestNavMeshPath}
										className="inline-flex items-center justify-center gap-0.5 rounded-none border border-emerald-500/50 bg-emerald-950/70 px-1 py-0.5 text-[9px] font-semibold text-emerald-200 hover:bg-emerald-900"
									>
										<Route className="h-3 w-3" />
										<span>Test A*</span>
									</button>
								</div>
								<label className="mt-1 flex items-center gap-1 text-[9px] text-stone-300">
									<input
										type="checkbox"
										checked={placeOnFloorClick}
										onChange={(e) => setPlaceOnFloorClick(e.target.checked)}
										className="h-3 w-3 accent-amber-500"
									/>
									<span>Drop node on floor click</span>
								</label>
							</div>
							<div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto border border-stone-800 bg-[#0b0e14] p-1">
								{(bundle.meta.navMesh?.nodes ?? []).map((n) => (
									<button
										key={n.id}
										type="button"
										onClick={() => setSelectedNodeId(n.id)}
										className={`flex w-full items-center justify-between px-1 py-0.5 text-left font-mono text-[9px] ${
											selectedNodeId === n.id
												? "bg-lime-500/20 font-bold text-lime-200"
												: "text-stone-300 hover:bg-stone-800"
										}`}
									>
										<span className="truncate">{n.id}</span>
										<span className="text-[8px] text-stone-400">{n.floorTag}</span>
									</button>
								))}
							</div>
						</div>
					)}
				</aside>

				{/* CENTER PANE: 3D Viewport */}
				<div className="relative min-h-[360px] min-w-0 flex-1 overflow-hidden rounded-none border border-stone-700 bg-[#0b1017]">
					<div ref={canvasHostRef} data-testid="house-editor-canvas-host" className="h-full w-full" />

					{marqueeRect && (
						<div
							className="pointer-events-none absolute border border-sky-400 bg-sky-400/20"
							style={{
								left: `${marqueeRect.left}px`,
								top: `${marqueeRect.top}px`,
								width: `${marqueeRect.width}px`,
								height: `${marqueeRect.height}px`,
							}}
						/>
					)}

					<div className="pointer-events-none absolute left-1 top-1 flex flex-col gap-0.5">
						<div
							data-testid="house-editor-info-hud"
							className="rounded-none border border-stone-700/90 bg-black/80 px-1.5 py-0.5 font-mono text-[9px] text-stone-200"
						>
							<div className="flex items-center gap-1">
								<span className="font-bold text-amber-300">
									Sel ({selectedKeys.length}): {selectedKeys.length > 0 ? primaryKey : "None"}
								</span>
								<span>·</span>
								<span className="text-sky-300">
									Layer: {activeLayerId}
									{limitSelectionToActiveLayer ? " [LOCKED]" : ""}
								</span>
							</div>
							<div className="text-[9px] text-stone-300">
								Pos: [{activeDisplayTransform.pos.join(", ")}] · Rot°: [{activeDisplayTransform.rotDeg.join(", ")}] · Axis:{" "}
								<strong className="text-emerald-300">
									{activeDisplayTransform.activeAxis ?? axisConstraint}
								</strong>
								{activeDisplayTransform.dragging ? " · DRAGGING" : ""}
							</div>
							<div className="text-[9px] text-stone-400">{hoveredHudInfo}</div>
						</div>
					</div>

					<div className="pointer-events-none absolute bottom-1 left-1 rounded-none border border-stone-700 bg-black/80 px-1.5 py-0.5 text-[9px] text-stone-300">
						{statusMsg}
					</div>
				</div>

				{/* RIGHT PANE: Property Inspector — Rendered ONLY when >= 1 item is selected */}
				{((mode === "house" && selectedKeys.length > 0) || (mode === "navmesh" && selectedNavNode !== null)) && (
					<aside
						data-testid="house-right-inspector"
						className="flex h-full min-h-0 w-72 shrink-0 flex-col overflow-y-auto rounded-none border border-stone-700 bg-[#10141b] p-1"
					>
						{mode === "house" ? (
							<>
								<div className="mb-1 flex items-center justify-between gap-1 border-b border-stone-800 pb-1">
									<div className="flex gap-0.5">
										<button
											type="button"
											data-testid="house-insp-tab-components"
											onClick={() => setRightInspectorTab("components")}
											className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
												rightInspectorTab === "components"
													? "bg-amber-500 text-stone-950"
													: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
										>
											<Sliders className="h-3 w-3" />
											<span>Components</span>
										</button>
										<button
											type="button"
											data-testid="house-insp-tab-details"
											onClick={() => setRightInspectorTab("details")}
											className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
												rightInspectorTab === "details"
													? "bg-amber-500 text-stone-950"
													: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
										>
											<Box className="h-3 w-3" />
											<span>Tools &amp; Raw</span>
										</button>
									</div>
									<button
										type="button"
										data-testid="house-insp-deselect"
										onClick={() => setSelectedKeys([])}
										className="border border-stone-700 bg-stone-900 px-1 py-0.5 text-[9px] text-stone-400 hover:text-white"
									>
										Deselect
									</button>
								</div>

								{rightInspectorTab === "components" ? (
									<div className="min-h-0 flex-1 overflow-y-auto">
										<ComponentInspectorPanel
											entities={unifiedMapEntities}
											selectedKeys={selectedKeys}
											targetKind="map"
											onUpdateEntities={(nextEntities, actionLabel) => {
												setBundle((prev) => UnifiedSceneModel.applyToMap(prev, nextEntities), actionLabel);
											}}
										/>
									</div>
								) : (
									<div className="min-h-0 flex-1 overflow-y-auto rounded-none border border-stone-800 bg-[#0b0e14] p-1">
										{renderSelectedInspector()}
									</div>
								)}
							</>
						) : (
							selectedNavNode && (
								<div className="space-y-1 rounded-none border border-stone-800 bg-[#0b0e14] p-1 text-[10px]">
									<div className="flex items-center justify-between">
										<span className="font-mono font-bold text-lime-300">Node {selectedNavNode.id}</span>
										<button
											type="button"
											onClick={handleDeleteSelectedNavNode}
											className="inline-flex items-center gap-0.5 rounded-none bg-rose-900/70 px-1 py-0.5 text-[9px] text-rose-200 hover:bg-rose-800"
										>
											<Trash2 className="h-3 w-3" />
											<span>Delete</span>
										</button>
									</div>
									<div className="grid grid-cols-3 gap-0.5">
										{(["x", "y", "z"] as const).map((k) => (
											<label key={k} className="text-[9px] text-stone-400">
												{k.toUpperCase()}
												<input
													type="number"
													step={0.15}
													value={selectedNavNode[k]}
													onChange={(e) => {
														const v = clampNum(Number(e.target.value));
														setBundle((prev) => {
															if (!prev.meta.navMesh) return prev;
															return {
																...prev,
																meta: {
																	...prev.meta,
																	navMesh: {
																		...prev.meta.navMesh,
																		nodes: prev.meta.navMesh.nodes.map((n) =>
																			n.id === selectedNavNode.id ? { ...n, [k]: v } : n,
																		),
																	},
																},
															};
														});
													}}
													className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
												/>
											</label>
										))}
									</div>
									<div className="flex items-center justify-between gap-1">
										<select
											value={selectedNavNode.floorTag}
											onChange={(e) => {
												const tag = e.target.value as HouseLoaderTypes.HouseNavNodeDef["floorTag"];
												setBundle((prev) => {
													if (!prev.meta.navMesh) return prev;
													return {
														...prev,
														meta: {
															...prev.meta,
															navMesh: {
																...prev.meta.navMesh,
																nodes: prev.meta.navMesh.nodes.map((n) =>
																	n.id === selectedNavNode.id ? { ...n, floorTag: tag } : n,
																),
															},
														},
													};
												});
											}}
											className="rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
										>
											<option value="ground">ground</option>
											<option value="upper">upper</option>
											<option value="basement">basement</option>
											<option value="stair">stair</option>
											<option value="custom">custom</option>
										</select>
										<button
											type="button"
											onClick={() =>
												setConnectSourceNodeId((prev) =>
													prev === selectedNavNode.id ? null : selectedNavNode.id,
												)
											}
											className={`rounded-none px-1.5 py-0.5 text-[10px] font-semibold ${
												connectSourceNodeId === selectedNavNode.id
													? "bg-rose-500 text-white"
													: "bg-sky-600 text-white hover:bg-sky-500"
											}`}
										>
											{connectSourceNodeId === selectedNavNode.id ? "Click Target Node..." : "Connect / Cut Edge"}
										</button>
									</div>
								</div>
							)
						)}
					</aside>
				)}
			</div>

			{exportJson !== null && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2">
					<div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-none border border-stone-700 bg-[#151a22] p-2 text-stone-100 shadow-2xl">
						<div className="flex items-center justify-between pb-1">
							<h3 className="text-xs font-bold">Exported House JSON ({bundle.meta.id})</h3>
							<button
								type="button"
								onClick={() => setExportJson(null)}
								className="rounded-none bg-stone-800 px-2 py-0.5 text-[10px] hover:bg-stone-700"
							>
								Close
							</button>
						</div>
						<textarea
							readOnly
							value={exportJson}
							className="h-80 w-full rounded-none border border-stone-700 bg-[#0b0e13] p-1.5 font-mono text-[10px] text-emerald-300"
						/>
					</div>
				</div>
			)}
		</div>
	);
};
