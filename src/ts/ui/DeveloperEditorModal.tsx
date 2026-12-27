import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ENGINE_VERSION } from "../../ghr/EngineVersion";
import { ContentManifestTypes } from "../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../ghr/content/ContentPackageSystem";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../simulation/ElectricalCatalog";
import { IndexedDbContentStore } from "../storage/IndexedDbContentStore";
import { RuntimeZipPackageTypes } from "../storage/RuntimeZipPackageTypes";
import { ZipArchiveCodec } from "../storage/ZipArchiveCodec";
import { KeybindManager } from "../input/KeybindManager";
import { EditorHistoryManager } from "../editor/EditorHistoryManager";
import { EditorSettings } from "../editor/EditorSettings";
import { EditorSettingsTypes } from "../editor/EditorSettingsTypes";
import { StudioBridgeTypes } from "../editor/StudioBridgeTypes";
import { LargeDataAllocator } from "../memory/LargeDataAllocator";
import { MeshModelerCore } from "../modeling/MeshModelerCore";
import { ObjCodec } from "../modeling/ObjCodec";
import { BitmapPixelFont } from "./BitmapPixelFont";
import { DialogViewspaceStore } from "./DialogViewspaceStore";
import { HouseGeometryEditor } from "./editor/HouseGeometryEditor";
import { PartAssetEditor } from "./editor/PartAssetEditor";
import { MissionEditorPanel } from "./editor/MissionEditorPanel";
import { SubroutineEditorPanel } from "./editor/SubroutineEditorPanel";
import { AssetLibraryPanel } from "./editor/AssetLibraryPanel";
import { BaseGameEditorPanel } from "./editor/BaseGameEditorPanel";
import { StudioDialogKind, StudioMenuDialogs } from "./editor/StudioMenuDialogs";
import {
	AlertTriangle,
	Archive,
	Box,
	Check,
	ChevronRight,
	ClipboardList,
	Copy,
	Cpu,
	Database,
	Download,
	FolderOpen,
	HelpCircle,
	History,
	Keyboard,
	Map as MapIcon,
	MousePointer,
	Move,
	Mountain,
	Navigation,
	Package,
	Plus,
	Redo2,
	RotateCw,
	Save,
	Scale,
	Scissors,
	Settings2,
	Sliders,
	Sparkles,
	Trash2,
	Undo2,
	Upload,
	Workflow,
	X,
} from "lucide-react";

export interface DeveloperEditorModalProps {
	activeHouseId: string;
	onHouseSaved: (bundle: HouseLoaderTypes.LoadedHouseBundle) => void;
	onPartSaved: (partId: string) => void;
	onMissionSaved: (missionId: string) => void;
	onRoutineSaved?: (routineId: string) => void;
	onBundleImported?: () => void;
	onPlaytestMission: (missionId: string) => void;
	onClearCustomContent: () => void;
	onClose: () => void;
	onExitToTitle?: () => void;
}

type StudioWorkspace = StudioBridgeTypes.StudioWorkspaceId;
type TopMenuId = "file" | "edit" | "view" | "tools" | "help";

interface GlobalStudioToolDef {
	id: string;
	label: string;
	icon: React.FC<{ className?: string }>;
	availableIn: StudioWorkspace[];
	switchToWorkspace?: StudioWorkspace;
}

const WORKSPACES_WITH_TOOLBAR = new Set<StudioWorkspace>([
	"house",
	"navmesh",
	"parts",
]);

const GLOBAL_STUDIO_TOOLS: GlobalStudioToolDef[] = [
	{
		id: "select",
		label: "Select",
		icon: MousePointer,
		availableIn: ["house", "navmesh", "parts"],
	},
	{
		id: "move",
		label: "Move [G]",
		icon: Move,
		availableIn: ["house", "navmesh", "parts"],
	},
	{
		id: "rotate",
		label: "Rotate [R]",
		icon: RotateCw,
		availableIn: ["house", "parts"],
	},
	{
		id: "scale",
		label: "Scale [S]",
		icon: Scale,
		availableIn: ["house", "parts"],
	},
	{
		id: "model",
		label: "Mesh Edit",
		icon: Box,
		availableIn: ["parts"],
	},
	{
		id: "carve",
		label: "Weld / Carve",
		icon: Scissors,
		availableIn: ["parts"],
	},
	{
		id: "loopcut",
		label: "Loop / Subdiv",
		icon: Sparkles,
		availableIn: ["parts"],
	},
	{
		id: "terrain",
		label: "Terrain Brush",
		icon: Mountain,
		availableIn: ["house"],
	},
	{
		id: "navmesh",
		label: "NavMesh Link",
		icon: Navigation,
		availableIn: ["house", "navmesh"],
		switchToWorkspace: "navmesh",
	},
];

function resolveExpectedCategory(
	workspace: StudioWorkspace,
	statusCategoryPath?: string,
): ContentManifestTypes.PackageCategory {
	const prefix = (statusCategoryPath ?? "").split("/")[0];
	if (
		prefix === "Maps" ||
		prefix === "Parts" ||
		prefix === "Meshes" ||
		prefix === "Textures" ||
		prefix === "Materials" ||
		prefix === "Audio" ||
		prefix === "Missions" ||
		prefix === "Routines" ||
		prefix === "Other"
	) {
		return prefix;
	}
	switch (workspace) {
		case "house":
		case "navmesh":
			return "Maps";
		case "parts":
			return "Parts";
		case "missions":
			return "Missions";
		case "routines":
			return "Routines";
		case "baseGameEditor":
			return "Other";
		case "assets":
			return "Textures";
	}
}

export const DeveloperEditorModal: React.FC<DeveloperEditorModalProps> = ({
	activeHouseId,
	onHouseSaved,
	onPartSaved,
	onMissionSaved,
	onRoutineSaved,
	onBundleImported,
	onPlaytestMission,
	onClearCustomContent,
	onClose,
	onExitToTitle,
}) => {
	const [workspace, setWorkspace] = useState<StudioWorkspace>("house");
	const [activeStudioTool, setActiveStudioTool] = useState<string>("move");
	const [toolSeq, setToolSeq] = useState<number>(0);
	const [showEditorSettings, setShowEditorSettings] = useState<boolean>(false);
	const [editorSettings, setEditorSettings] = useState<EditorSettingsTypes.EditorSettingsData>(() =>
		EditorSettings.get(),
	);

	const [openMenu, setOpenMenu] = useState<TopMenuId | null>(null);
	const [showFileNewSubmenu, setShowFileNewSubmenu] = useState<boolean>(false);
	const [clipboard, setClipboard] = useState<StudioBridgeTypes.StudioClipboardItem | null>(null);
	const [dialog, setDialog] = useState<StudioDialogKind>(null);
	const [documentTabs, setDocumentTabs] = useState<StudioBridgeTypes.StudioDocumentTab[]>([
		{
			id: "tab_house",
			title: `Map: ${activeHouseId}`,
			workspace: "house",
			itemId: activeHouseId,
			categoryPath: `Maps/${activeHouseId}`,
		},
		{
			id: "tab_parts",
			title: "Parts & Mesh",
			workspace: "parts",
			itemId: "default",
			categoryPath: "Parts/default",
		},
		{
			id: "tab_routines",
			title: "Subroutines",
			workspace: "routines",
			itemId: "default",
			categoryPath: "Routines/default",
		},
	]);
	const [activeTabId, setActiveTabId] = useState<string>("tab_house");

	const [statusInfo, setStatusInfo] = useState<StudioBridgeTypes.StudioStatusInfo>({
		selectionCount: 0,
		targetKind: "Map",
		categoryPath: `Maps/${activeHouseId}`,
		itemId: activeHouseId,
	});
	const [allocStats, setAllocStats] = useState(() => LargeDataAllocator.getShared().getStats());
	const [activeKeybindGroup, setActiveKeybindGroup] = useState(() => KeybindManager.getActiveGroupId());
	const [idbStatus, setIdbStatus] = useState(() => IndexedDbContentStore.getStatus());
	const [revision, setRevision] = useState(0);
	const [resetKey, setResetKey] = useState(0);
	const [exportMode, setExportMode] = useState<RuntimeZipPackageTypes.ModPackageType>("addon");
	const [showHistoryStack, setShowHistoryStack] = useState<boolean>(false);
	const [zipStatus, setZipStatus] = useState<{ text: string; isWarn?: boolean } | null>(null);
	const zipInputRef = useRef<HTMLInputElement | null>(null);
	const menuBarRef = useRef<HTMLDivElement | null>(null);

	// Bridges to permanently mounted workspaces
	const houseBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);
	const partsBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);
	const assetsBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);
	const missionsBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);
	const routinesBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);
	const baseGameBridgeRef = useRef<StudioBridgeTypes.StudioWorkspaceHandle | null>(null);

	const historyManager = useMemo(() => new EditorHistoryManager(120, 450), []);
	const [historySnapshot, setHistorySnapshot] = useState(() => historyManager.getSnapshot());
	const workspaceRef = useRef<StudioWorkspace>(workspace);
	workspaceRef.current = workspace;

	const getBridgeForWorkspace = useCallback(
		(ws: StudioWorkspace): StudioBridgeTypes.StudioWorkspaceHandle | null => {
			switch (ws) {
				case "house":
				case "navmesh":
					return houseBridgeRef.current;
				case "parts":
					return partsBridgeRef.current;
				case "assets":
					return assetsBridgeRef.current;
				case "missions":
					return missionsBridgeRef.current;
				case "routines":
					return routinesBridgeRef.current;
				case "baseGameEditor":
					return baseGameBridgeRef.current;
			}
		},
		[],
	);

	const getActiveBridge = useCallback(
		() => getBridgeForWorkspace(workspaceRef.current),
		[getBridgeForWorkspace],
	);

	useEffect(() => {
		return historyManager.subscribe(setHistorySnapshot);
	}, [historyManager]);

	useEffect(() => {
		return LargeDataAllocator.getShared().subscribe(setAllocStats);
	}, []);

	useEffect(() => {
		if (editorSettings.useBitmapPixelFont) {
			BitmapPixelFont.ensureInstalled();
		}
	}, [editorSettings.useBitmapPixelFont]);

	// Refresh status bar whenever workspace changes
	useEffect(() => {
		const bridge = getBridgeForWorkspace(workspace);
		if (bridge) {
			setStatusInfo(bridge.getStatus());
		}
	}, [workspace, getBridgeForWorkspace, revision]);

	// Close menus on outside click
	useEffect(() => {
		if (!openMenu) {
			setShowFileNewSubmenu(false);
			return;
		}
		const handleDown = (ev: MouseEvent) => {
			if (menuBarRef.current && !menuBarRef.current.contains(ev.target as Node)) {
				setOpenMenu(null);
				setShowFileNewSubmenu(false);
			}
		};
		window.addEventListener("mousedown", handleDown);
		return () => window.removeEventListener("mousedown", handleDown);
	}, [openMenu]);

	const handleGlobalUndo = useCallback(() => {
		const entry = historyManager.undo();
		if (entry && entry.tab !== workspaceRef.current) {
			setWorkspace(entry.tab);
		}
	}, [historyManager]);

	const handleGlobalRedo = useCallback(() => {
		const entry = historyManager.redo();
		if (entry && entry.tab !== workspaceRef.current) {
			setWorkspace(entry.tab);
		}
	}, [historyManager]);

	const summary = useMemo(() => {
		void revision;
		return DeveloperContentStore.getSummary();
	}, [revision]);

	const activeBundleMeta = useMemo(() => {
		void revision;
		return DeveloperContentStore.loadBundle().packageMeta;
	}, [revision]);

	const bakeTotals = useMemo(() => {
		void revision;
		const stats = ElectricalCatalog.getStartupBakeStats();
		let bakedElements = 0;
		let totalTris = 0;
		for (const st of stats) {
			bakedElements += st.bakedElementCount;
			totalTris += st.triangleCount;
		}
		return {
			partCount: stats.length,
			bakedElements,
			totalTris,
		};
	}, [revision]);

	useEffect(() => {
		return IndexedDbContentStore.subscribe(() => {
			setIdbStatus(IndexedDbContentStore.getStatus());
			setRevision((r) => r + 1);
		});
	}, []);

	useEffect(() => {
		return EditorSettings.subscribe(() => {
			setEditorSettings(EditorSettings.get());
		});
	}, []);

	// F10 Preferences, Esc closes open menu/dialog, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y Undo/Redo
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "F10") {
				e.preventDefault();
				e.stopPropagation();
				setShowEditorSettings((v) => !v);
				return;
			}
			if (e.key === "Escape") {
				if (openMenu) {
					e.preventDefault();
					e.stopPropagation();
					setOpenMenu(null);
					return;
				}
				if (dialog) {
					e.preventDefault();
					e.stopPropagation();
					setDialog(null);
					return;
				}
			}
			const mod = e.ctrlKey || e.metaKey;
			if (!mod || e.altKey) return;
			const k = e.key.toLowerCase();
			if (k === "z" && !e.shiftKey) {
				if (historyManager.canUndo()) {
					e.preventDefault();
					e.stopPropagation();
					handleGlobalUndo();
				}
			} else if ((k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey)) {
				if (historyManager.canRedo()) {
					e.preventDefault();
					e.stopPropagation();
					handleGlobalRedo();
				}
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [historyManager, handleGlobalUndo, handleGlobalRedo, openMenu, dialog]);

	useEffect(() => {
		if (workspace === "missions" || workspace === "routines") {
			KeybindManager.setActiveGroup("mission_editor");
		} else if (workspace === "parts") {
			KeybindManager.setActiveGroup("part_editor");
		} else {
			KeybindManager.setActiveGroup("house_editor");
		}
		setActiveKeybindGroup(KeybindManager.getActiveGroupId());
		return KeybindManager.subscribe(() => {
			setActiveKeybindGroup(KeybindManager.getActiveGroupId());
		});
	}, [workspace]);

	const openOrFocusTab = useCallback(
		(ws: StudioWorkspace, itemId: string, categoryPath: string, title?: string) => {
			setWorkspace(ws);
			setDocumentTabs((prev) => {
				const existing = prev.find(
					(t) => t.workspace === ws && (t.itemId === itemId || t.categoryPath === categoryPath),
				);
				if (existing) {
					setActiveTabId(existing.id);
					return prev;
				}
				const tabId = `doc_${ws}_${itemId}_${Date.now().toString(36).slice(-4)}`;
				setActiveTabId(tabId);
				return [
					...prev,
					{
						id: tabId,
						title: title ?? itemId,
						workspace: ws,
						itemId,
						categoryPath,
					},
				];
			});
		},
		[],
	);

	const handleWorkspaceTabClick = useCallback((ws: StudioWorkspace) => {
		setWorkspace(ws);
		setDocumentTabs((prev) => {
			const match = prev.find((t) => t.workspace === ws);
			if (match) {
				setActiveTabId(match.id);
			}
			return prev;
		});
	}, []);

	const handleCloseDocumentTab = useCallback(
		(tabId: string) => {
			setDocumentTabs((prev) => {
				if (prev.length <= 1) return prev;
				const idx = prev.findIndex((t) => t.id === tabId);
				const next = prev.filter((t) => t.id !== tabId);
				if (activeTabId === tabId) {
					const fallback = next[Math.max(0, idx - 1)] ?? next[0];
					if (fallback) {
						setActiveTabId(fallback.id);
						setWorkspace(fallback.workspace);
					}
				}
				return next;
			});
		},
		[activeTabId],
	);

	const handleTriggerGlobalTool = (tool: GlobalStudioToolDef) => {
		if (!tool.availableIn.includes(workspace)) return;
		if (tool.switchToWorkspace && tool.switchToWorkspace !== workspace) {
			setWorkspace(tool.switchToWorkspace);
		}
		setActiveStudioTool(tool.id);
		setToolSeq((s) => s + 1);
	};

	const triggerZipDownload = (bytes: Uint8Array, filename: string) => {
		const copy = new Uint8Array(bytes.byteLength);
		copy.set(bytes);
		const blob = new Blob([copy], { type: "application/zip" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = filename;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	const handleExportZip = () => {
		try {
			const bundle = DeveloperContentStore.loadBundle();
			const bakedObjs = ElectricalCatalog.exportAllBakedObjs();
			const bytes = ZipArchiveCodec.exportBundleToZipBytes(bundle, bakedObjs, {
				packageType: exportMode,
			});
			triggerZipDownload(
				bytes,
				`grandma-studio-${exportMode}-${new Date().toISOString().slice(0, 10)}.zip`,
			);
			setZipStatus({
				text: `Exported [${exportMode}] ZIP (${Object.keys(bakedObjs).length} baked OBJs, ${summary.partCount} parts, ${summary.houseCount} maps, ${summary.routineCount} routines).`,
			});
		} catch (err) {
			setZipStatus({
				text: `ZIP export failed: ${err instanceof Error ? err.message : "unknown error"}`,
				isWarn: true,
			});
		}
	};

	const handleExportCorePackZip = () => {
		try {
			const bundle = DeveloperContentStore.loadBundle();
			const bakedObjs = ElectricalCatalog.exportAllBakedObjs();
			const bytes = ZipArchiveCodec.exportCoreBundleToZipBytes(bundle, bakedObjs, {
				packageType: exportMode,
			});
			triggerZipDownload(
				bytes,
				`grandma-core-pack-${exportMode}-${new Date().toISOString().slice(0, 10)}.zip`,
			);
			setZipStatus({
				text: `Exported Full Core Asset Pack [${exportMode}] ZIP (${bakeTotals.partCount} parts, builtins + custom assets, overrides & baked OBJs).`,
			});
		} catch (err) {
			setZipStatus({
				text: `Core Pack ZIP export failed: ${err instanceof Error ? err.message : "unknown error"}`,
				isWarn: true,
			});
		}
	};

	const handleImportZipFile = async (file: File | null) => {
		if (!file) return;
		try {
			const buffer = await file.arrayBuffer();
			const res = ZipArchiveCodec.importBundleFromZipBytes(
				new Uint8Array(buffer),
				DeveloperContentStore.loadBundle(),
			);
			if (!res.ok) {
				setZipStatus({
					text: `ZIP import failed: ${res.warnings.join("; ") || "invalid archive"}`,
					isWarn: true,
				});
				return;
			}
			DeveloperContentStore.saveBundle(res.bundle);
			ElectricalCatalog.reloadRegistry();
			setRevision((r) => r + 1);
			setResetKey((k) => k + 1);
			onBundleImported?.();
			const importedAssetsCount =
				(res.importedTextures ?? 0) +
				(res.importedMaterials ?? 0) +
				(res.importedMeshAssets ?? 0) +
				(res.importedSounds ?? 0);
			const crcNote =
				res.checksumMismatches && res.checksumMismatches > 0
					? ` [CRC32 WARNING: ${res.checksumMismatches} checksum mismatch(es)]`
					: " [CRC32 verified]";
			const replaceNote = res.packageMeta?.replaceBaseAssets
				? ` [REPLACE MOD ACTIVE: ${res.packageMeta.id}]`
				: "";
			setZipStatus({
				text: `Imported ZIP: ${res.importedParts} parts, ${res.importedHouses} maps, ${res.importedMissions} missions, ${res.importedRoutines} routines, ${importedAssetsCount} assets, ${res.importedBakedObjs} OBJs.${crcNote}${replaceNote}`,
				isWarn: Boolean((res.checksumMismatches && res.checksumMismatches > 0) || res.warnings.length > 0),
			});
		} catch (err) {
			setZipStatus({
				text: `ZIP import error: ${err instanceof Error ? err.message : "read error"}`,
				isWarn: true,
			});
		} finally {
			if (zipInputRef.current) {
				zipInputRef.current.value = "";
			}
		}
	};

	const handleMenuFileNew = (kind: "map" | "part" | "mesh" | "asset" | "mission" | "routine") => {
		setOpenMenu(null);
		setShowFileNewSubmenu(false);
		if (kind === "asset") {
			setDialog({ kind: "asset_wizard" });
			return;
		}
		if (kind === "mesh") {
			const meshId = `mesh_${Date.now().toString(36).slice(-5)}`;
			const meshData = MeshModelerCore.createPrimitive({ kind: "box", size: [0.8, 0.8, 0.8] });
			DeveloperContentStore.saveCustomMeshAsset({
				id: meshId,
				name: `Mesh ${meshId}`,
				meshClass: "general",
				editableMesh: meshData,
				objText: ObjCodec.serializeToObj(meshData, meshId),
				defaultMaterialId: "mat_metal_brushed",
				isCustom: true,
			});
			setRevision((r) => r + 1);
			onBundleImported?.();
			setWorkspace("assets");
			window.setTimeout(() => {
				assetsBridgeRef.current?.openItem(meshId, "meshes");
			}, 0);
			openOrFocusTab("assets", meshId, `Meshes/${meshId}`, `Mesh: ${meshId}`);
			setZipStatus({ text: `Created Mesh asset "${meshId}" in Meshes/.` });
			return;
		}
		const targetWs: StudioWorkspace =
			kind === "map"
				? "house"
				: kind === "part"
					? "parts"
					: kind === "mission"
						? "missions"
						: "routines";
		setWorkspace(targetWs);
		window.setTimeout(() => {
			const bridge = getBridgeForWorkspace(targetWs);
			bridge?.createNew(kind);
			const st = bridge?.getStatus();
			if (st) {
				setStatusInfo(st);
				openOrFocusTab(targetWs, st.itemId, st.categoryPath, `${st.targetKind}: ${st.itemId}`);
			}
		}, 0);
	};

	const handleMenuFileSave = () => {
		setOpenMenu(null);
		const bridge = getActiveBridge();
		if (!bridge) return;
		const res = bridge.save();
		if (res.needsSaveAs) {
			const st = bridge.getStatus();
			const expectedCategory = res.category ?? resolveExpectedCategory(workspace, st.categoryPath);
			setDialog({
				kind: "save_as",
				expectedCategory,
				defaultPath: `${expectedCategory}/${res.defaultName ?? st.itemId ?? "untitled"}`,
				defaultName: res.defaultName ?? st.itemId,
			});
			return;
		}
		if (res.ok) {
			setZipStatus({ text: res.message ?? `Saved ${res.savedId ?? "item"}.` });
			setRevision((r) => r + 1);
		} else {
			setZipStatus({ text: res.message ?? "Save failed.", isWarn: true });
			DialogViewspaceStore.reportWarning("Save Failed", res.message ?? "Could not save item.", undefined, "Studio");
		}
	};

	const handleMenuFileSaveAs = () => {
		setOpenMenu(null);
		const bridge = getActiveBridge();
		const st = bridge?.getStatus();
		const expectedCategory = resolveExpectedCategory(workspace, st?.categoryPath);
		const fallbackPath =
			st?.categoryPath && st.categoryPath.startsWith(`${expectedCategory}/`)
				? st.categoryPath
				: `${expectedCategory}/${st?.itemId || "new_item"}`;
		setDialog({
			kind: "save_as",
			expectedCategory,
			defaultPath: fallbackPath,
			defaultName: st?.itemId,
		});
	};

	const handleMenuFileExport = () => {
		setOpenMenu(null);
		const bridge = getActiveBridge();
		const payload = bridge?.exportContent();
		if (!payload) {
			handleExportZip();
			return;
		}
		setDialog({
			kind: "export_file",
			defaultFilename: payload.defaultFilename,
			content: payload.content,
			mimeType: payload.mimeType,
		});
	};

	const handleMenuExit = (e: React.MouseEvent<HTMLButtonElement>) => {
		setOpenMenu(null);
		if (e.shiftKey && onExitToTitle) {
			onExitToTitle();
			return;
		}
		onClose();
	};

	const handleOpenTargetFromDialog = (
		targetWs: StudioWorkspace,
		itemId: string,
		categoryPath: string,
		subCategory?: string,
	) => {
		setWorkspace(targetWs);
		window.setTimeout(() => {
			const bridge = getBridgeForWorkspace(targetWs);
			bridge?.openItem(itemId, subCategory);
			const st = bridge?.getStatus();
			if (st) {
				setStatusInfo(st);
			}
		}, 0);
		openOrFocusTab(targetWs, itemId, categoryPath, categoryPath);
	};

	const handleConfirmSaveAsFromDialog = (
		normalizedPath: string,
		displayName: string,
	): { ok: boolean; error?: string } => {
		const bridge = getActiveBridge();
		if (!bridge) {
			return { ok: false, error: "No active studio workspace." };
		}
		const res = bridge.saveAsPath(normalizedPath, displayName);
		if (!res.ok) {
			DialogViewspaceStore.reportWarning(
				"Invalid Save As Path",
				res.error ?? "Save As validation failed.",
				normalizedPath,
				"Save As",
			);
			return res;
		}
		setRevision((r) => r + 1);
		setZipStatus({ text: `Saved to ${res.savedPath ?? normalizedPath}.` });
		const st = bridge.getStatus();
		setStatusInfo(st);
		return { ok: true };
	};

	const activeBridge = getActiveBridge();
	const activeHasSelection = activeBridge?.hasSelection() ?? false;
	const activeSelectionLabel = activeBridge?.getSelectionLabel() ?? "";
	const activeViewOptions = activeBridge?.getViewOptions() ?? [];

	const kbStored = (idbStatus.storageBytesApprox / 1024).toFixed(1);
	const allocMb = (allocStats.totalBytes / (1024 * 1024)).toFixed(2);
	const assetCountTotal =
		(summary.textureAssetCount ?? 0) +
		(summary.materialAssetCount ?? 0) +
		(summary.meshAssetCount ?? 0) +
		(summary.soundAssetCount ?? 0);
	const showToolStrip = WORKSPACES_WITH_TOOLBAR.has(workspace);

	const menuBtnClass = (id: TopMenuId) =>
		`px-2 py-0.5 text-[10px] font-semibold transition-colors ${
			openMenu === id
				? "bg-amber-500 text-stone-950"
				: "text-stone-200 hover:bg-stone-800 hover:text-white"
		}`;

	return (
		<div
			data-testid="developer-editor-modal"
			className={`studio-shell fixed inset-0 z-50 flex flex-col bg-[#0b0e13] text-stone-100 ${
				editorSettings.useBitmapPixelFont ? "studio-bitmap-font" : ""
			}`}
			style={
				{
					"--studio-ui-scale": String(editorSettings.uiScale),
					zoom: editorSettings.uiScale,
				} as React.CSSProperties
			}
			role="dialog"
			aria-modal="true"
			aria-label="Developer Studio"
		>
			{/* Appendix A Top Menu Bar */}
			<div
				ref={menuBarRef}
				data-testid="studio-menu-bar"
				className="relative z-40 flex items-center justify-between border-b border-stone-800 bg-[#0d1118] px-1 py-0.5"
			>
				<div className="flex items-center gap-0.5">
					<span className="mr-1.5 font-pixel text-[10px] font-bold tracking-tight text-amber-300">
						REPAIRMAN STUDIO
					</span>

					{/* FILE MENU */}
					<div className="relative">
						<button
							type="button"
							data-testid="menu-file-btn"
							onClick={() => setOpenMenu((m) => (m === "file" ? null : "file"))}
							onMouseEnter={() => {
								if (openMenu) setOpenMenu("file");
							}}
							className={menuBtnClass("file")}
						>
							File
						</button>
						{openMenu === "file" && (
							<div
								data-testid="menu-file-dropdown"
								className="absolute left-0 top-full z-50 min-w-[215px] border border-stone-600 bg-[#141923] py-0.5 text-[10px] shadow-2xl"
							>
								<div
									className="relative"
									onMouseEnter={() => setShowFileNewSubmenu(true)}
									onMouseLeave={() => setShowFileNewSubmenu(false)}
								>
									<button
										type="button"
										data-testid="menu-file-new"
										onClick={() => setShowFileNewSubmenu((v) => !v)}
										className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
									>
										<span className="inline-flex items-center gap-1.5">
											<Plus className="h-3 w-3" />
											<span>New</span>
										</span>
										<ChevronRight className="h-3 w-3" />
									</button>
									{showFileNewSubmenu && (
										<div
											data-testid="menu-file-new-submenu"
											className="absolute left-full top-0 z-50 min-w-[165px] border border-stone-600 bg-[#141923] py-0.5 shadow-2xl"
										>
											<button
												type="button"
												data-testid="menu-new-map"
												onClick={() => handleMenuFileNew("map")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<MapIcon className="h-3 w-3" />
												<span>Map</span>
											</button>
											<button
												type="button"
												data-testid="menu-new-part"
												onClick={() => handleMenuFileNew("part")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<Cpu className="h-3 w-3" />
												<span>Part</span>
											</button>
											<button
												type="button"
												data-testid="menu-new-mesh"
												onClick={() => handleMenuFileNew("mesh")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<Box className="h-3 w-3" />
												<span>Mesh</span>
											</button>
											<button
												type="button"
												data-testid="menu-new-asset"
												onClick={() => handleMenuFileNew("asset")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<FolderOpen className="h-3 w-3" />
												<span>Asset…</span>
											</button>
											<button
												type="button"
												data-testid="menu-new-mission"
												onClick={() => handleMenuFileNew("mission")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<ClipboardList className="h-3 w-3" />
												<span>Mission</span>
											</button>
											<button
												type="button"
												data-testid="menu-new-routine"
												onClick={() => handleMenuFileNew("routine")}
												className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
											>
												<Workflow className="h-3 w-3" />
												<span>Routine</span>
											</button>
										</div>
									)}
								</div>
								<button
									type="button"
									data-testid="menu-file-open"
									onClick={() => {
										setOpenMenu(null);
										setDialog({
											kind: "open",
											initialCategory: resolveExpectedCategory(workspace, statusInfo.categoryPath),
										});
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<FolderOpen className="h-3 w-3" />
									<span>Open…</span>
								</button>
								<div className="my-0.5 border-t border-stone-700" />
								<button
									type="button"
									data-testid="menu-file-save"
									onClick={handleMenuFileSave}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Save className="h-3 w-3" />
									<span>Save</span>
								</button>
								<button
									type="button"
									data-testid="menu-file-save-as"
									onClick={handleMenuFileSaveAs}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Save className="h-3 w-3" />
									<span>Save As…</span>
								</button>
								<div className="my-0.5 border-t border-stone-700" />
								<button
									type="button"
									data-testid="menu-file-import"
									onClick={() => {
										setOpenMenu(null);
										setDialog({ kind: "import_file" });
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Upload className="h-3 w-3" />
									<span>Import…</span>
								</button>
								<button
									type="button"
									data-testid="menu-file-export"
									onClick={handleMenuFileExport}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Download className="h-3 w-3" />
									<span>Export…</span>
								</button>
								<div className="my-0.5 border-t border-stone-700" />
								<button
									type="button"
									data-testid="menu-file-exit"
									onClick={handleMenuExit}
									title="Exit Developer Editor (Shift+Click: force exit to Title Screen)"
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-rose-500 hover:text-white"
								>
									<span className="inline-flex items-center gap-1.5">
										<X className="h-3 w-3" />
										<span>Exit Developer Editor</span>
									</span>
									<span className="font-mono text-[8px] opacity-70">Shift=Title</span>
								</button>
							</div>
						)}
					</div>

					{/* EDIT MENU */}
					<div className="relative">
						<button
							type="button"
							data-testid="menu-edit-btn"
							onClick={() => setOpenMenu((m) => (m === "edit" ? null : "edit"))}
							onMouseEnter={() => {
								if (openMenu) setOpenMenu("edit");
							}}
							className={menuBtnClass("edit")}
						>
							Edit
						</button>
						{openMenu === "edit" && (
							<div
								data-testid="menu-edit-dropdown"
								className="absolute left-0 top-full z-50 min-w-[205px] border border-stone-600 bg-[#141923] py-0.5 text-[10px] shadow-2xl"
							>
								<button
									type="button"
									data-testid="menu-edit-undo"
									disabled={!historySnapshot.canUndo}
									onClick={() => {
										setOpenMenu(null);
										handleGlobalUndo();
									}}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<span className="inline-flex items-center gap-1.5">
										<Undo2 className="h-3 w-3" />
										<span>Undo</span>
									</span>
									<span className="font-mono text-[8px] opacity-75">Ctrl+Z</span>
								</button>
								<button
									type="button"
									data-testid="menu-edit-redo"
									disabled={!historySnapshot.canRedo}
									onClick={() => {
										setOpenMenu(null);
										handleGlobalRedo();
									}}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<span className="inline-flex items-center gap-1.5">
										<Redo2 className="h-3 w-3" />
										<span>Redo</span>
									</span>
									<span className="font-mono text-[8px] opacity-75">Ctrl+Y</span>
								</button>
								<div className="my-0.5 border-t border-stone-700" />
								<button
									type="button"
									data-testid="menu-edit-cut"
									disabled={!activeHasSelection}
									onClick={() => {
										setOpenMenu(null);
										const clip = activeBridge?.cutSelection();
										if (clip) {
											setClipboard(clip);
											setZipStatus({ text: `Cut: ${clip.label}` });
										}
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<Scissors className="h-3 w-3" />
									<span>Cut</span>
								</button>
								<button
									type="button"
									data-testid="menu-edit-copy"
									disabled={!activeHasSelection}
									onClick={() => {
										setOpenMenu(null);
										const clip = activeBridge?.copySelection();
										if (clip) {
											setClipboard(clip);
											setZipStatus({ text: `Copied: ${clip.label}` });
										}
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<Copy className="h-3 w-3" />
									<span>Copy</span>
								</button>
								<button
									type="button"
									data-testid="menu-edit-paste"
									disabled={!clipboard}
									onClick={() => {
										setOpenMenu(null);
										const ok = activeBridge?.pasteClipboard(clipboard);
										if (ok && clipboard) {
											setZipStatus({ text: `Pasted: ${clipboard.label}` });
										}
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<ClipboardList className="h-3 w-3" />
									<span>{clipboard ? `Paste (${clipboard.label})` : "Paste"}</span>
								</button>
								{activeHasSelection && (
									<>
										<div
											data-testid="menu-edit-selection-divider"
											className="my-0.5 border-t border-stone-700"
										/>
										<button
											type="button"
											data-testid="menu-edit-duplicate"
											onClick={() => {
												setOpenMenu(null);
												activeBridge?.duplicateSelection();
											}}
											className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
										>
											<span>Duplicate ({activeSelectionLabel || "Selection"})</span>
										</button>
										<button
											type="button"
											data-testid="menu-edit-delete"
											onClick={() => {
												setOpenMenu(null);
												activeBridge?.deleteSelection();
											}}
											className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-rose-300 hover:bg-rose-600 hover:text-white"
										>
											<Trash2 className="h-3 w-3" />
											<span>Delete ({activeSelectionLabel || "Selection"})</span>
										</button>
									</>
								)}
							</div>
						)}
					</div>

					{/* VIEW MENU */}
					<div className="relative">
						<button
							type="button"
							data-testid="menu-view-btn"
							onClick={() => setOpenMenu((m) => (m === "view" ? null : "view"))}
							onMouseEnter={() => {
								if (openMenu) setOpenMenu("view");
							}}
							className={menuBtnClass("view")}
						>
							View
						</button>
						{openMenu === "view" && (
							<div
								data-testid="menu-view-dropdown"
								className="absolute left-0 top-full z-50 min-w-[210px] border border-stone-600 bg-[#141923] py-0.5 text-[10px] shadow-2xl"
							>
								{activeViewOptions.map((opt) => (
									<button
										key={opt.id}
										type="button"
										onClick={() => {
											setOpenMenu(null);
											activeBridge?.toggleViewOption(opt.id);
										}}
										className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
									>
										<span>{opt.label}</span>
										{opt.checked && <Check className="h-3 w-3" />}
									</button>
								))}
								{activeViewOptions.length > 0 && <div className="my-0.5 border-t border-stone-700" />}
								<button
									type="button"
									onClick={() => EditorSettings.update({ gridVisible: !editorSettings.gridVisible })}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<span>Show Grid</span>
									{editorSettings.gridVisible && <Check className="h-3 w-3" />}
								</button>
								<button
									type="button"
									onClick={() =>
										EditorSettings.update({ showDropdownPreviews: !editorSettings.showDropdownPreviews })
									}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<span>Dropdown Asset Previews</span>
									{editorSettings.showDropdownPreviews && <Check className="h-3 w-3" />}
								</button>
								<button
									type="button"
									onClick={() =>
										EditorSettings.update({ useBitmapPixelFont: !editorSettings.useBitmapPixelFont })
									}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<span>Bitmap Pixel Font</span>
									{editorSettings.useBitmapPixelFont && <Check className="h-3 w-3" />}
								</button>
							</div>
						)}
					</div>

					{/* TOOLS MENU */}
					<div className="relative">
						<button
							type="button"
							data-testid="menu-tools-btn"
							onClick={() => setOpenMenu((m) => (m === "tools" ? null : "tools"))}
							onMouseEnter={() => {
								if (openMenu) setOpenMenu("tools");
							}}
							className={menuBtnClass("tools")}
						>
							Tools
						</button>
						{openMenu === "tools" && (
							<div
								data-testid="menu-tools-dropdown"
								className="absolute left-0 top-full z-50 min-w-[230px] border border-stone-600 bg-[#141923] py-0.5 text-[10px] shadow-2xl"
							>
								<button
									type="button"
									onClick={() => {
										setOpenMenu(null);
										setShowEditorSettings((v) => !v);
									}}
									className="flex w-full items-center justify-between px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<span className="inline-flex items-center gap-1.5">
										<Settings2 className="h-3 w-3" />
										<span>Preferences / Settings…</span>
									</span>
									<span className="font-mono text-[8px] opacity-75">F10</span>
								</button>
								<button
									type="button"
									onClick={() => {
										setOpenMenu(null);
										setShowHistoryStack((v) => !v);
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<History className="h-3 w-3" />
									<span>Global Action History Stack</span>
								</button>
								<button
									type="button"
									data-testid="menu-tools-allocator"
									onClick={() => {
										setOpenMenu(null);
										const st = LargeDataAllocator.getShared().getStats();
										DialogViewspaceStore.reportInfo(
											"Large Data Allocator Report",
											`Active: ${st.activeCount} allocation(s), Total: ${(st.totalBytes / (1024 * 1024)).toFixed(2)} MB (Peak ${(st.peakBytes / (1024 * 1024)).toFixed(2)} MB)`,
											JSON.stringify(
												{
													byKind: st.byKind,
													entries: st.entries.slice(0, 24),
												},
												null,
												2,
											),
											"Memory",
										);
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Database className="h-3 w-3" />
									<span>Large Data Allocator Report…</span>
								</button>
								<div className="my-0.5 border-t border-stone-700" />
								<button
									type="button"
									onClick={() => {
										setOpenMenu(null);
										handleExportZip();
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Archive className="h-3 w-3" />
									<span>Export Content Package (.zip)…</span>
								</button>
								<button
									type="button"
									onClick={() => {
										setOpenMenu(null);
										handleExportCorePackZip();
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Package className="h-3 w-3" />
									<span>Export Core Asset Pack (.zip)…</span>
								</button>
								<button
									type="button"
									onClick={() => {
										setOpenMenu(null);
										handleWorkspaceTabClick("baseGameEditor");
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<Sliders className="h-3 w-3" />
									<span>Base Game Asset References</span>
								</button>
							</div>
						)}
					</div>

					{/* HELP MENU */}
					<div className="relative">
						<button
							type="button"
							data-testid="menu-help-btn"
							onClick={() => setOpenMenu((m) => (m === "help" ? null : "help"))}
							onMouseEnter={() => {
								if (openMenu) setOpenMenu("help");
							}}
							className={menuBtnClass("help")}
						>
							Help
						</button>
						{openMenu === "help" && (
							<div
								data-testid="menu-help-dropdown"
								className="absolute left-0 top-full z-50 min-w-[210px] border border-stone-600 bg-[#141923] py-0.5 text-[10px] shadow-2xl"
							>
								<button
									type="button"
									data-testid="menu-help-reference"
									onClick={() => {
										setOpenMenu(null);
										DialogViewspaceStore.reportInfo(
											`Repairman Engine ${ENGINE_VERSION} Studio`,
											"Transforms: [G] Move · [R] Rotate · [S] Scale · [Ctrl+Z]/[Ctrl+Y] Global Undo/Redo · [F10] Preferences · Shift+Click Exit returns to Title.",
											"Content packages use index.json, checksums.json, and categorized Maps/, Parts/, Meshes/, Textures/, Materials/, Audio/, Missions/, Routines/, Other/ folders.",
											"Reference",
										);
									}}
									className="flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950"
								>
									<HelpCircle className="h-3 w-3" />
									<span>Engine 2.0.0 Reference</span>
								</button>
							</div>
						)}
					</div>
				</div>

				<div className="flex items-center gap-1.5 font-mono text-[9px] text-stone-400">
					<span>Engine {ENGINE_VERSION}</span>
					<span className="hidden xl:inline text-stone-500">·</span>
					<span className="hidden xl:inline">
						{summary.houseCount}M·{summary.partCount}P·{summary.missionCount}Q·{summary.routineCount}R·{assetCountTotal}A
					</span>
				</div>
			</div>

			{/* Primary Workspace + Document Tab Bar */}
			<div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-700 bg-[#121720] px-1.5 py-0.5">
				<div className="flex flex-wrap items-center gap-1">
					<div className="flex flex-wrap items-center gap-0.5">
						{(
							[
								["house", "dev-tab-house", MapIcon, "Maps & Terrain"],
								["navmesh", "dev-tab-navmesh", Navigation, "NavMesh"],
								["parts", "dev-tab-parts", Cpu, "Parts & Mesh"],
								["assets", "dev-tab-assets", FolderOpen, "Assets"],
								["missions", "dev-tab-missions", ClipboardList, "Missions"],
								["routines", "dev-tab-routines", Workflow, "Subroutines"],
								["baseGameEditor", "dev-tab-base-game", Sliders, "baseGameEditor"],
							] as const
						).map(([tabId, testId, Icon, label]) => (
							<button
								key={tabId}
								type="button"
								data-testid={testId}
								onClick={() => handleWorkspaceTabClick(tabId)}
								className={`inline-flex items-center gap-1 rounded-none px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
									workspace === tabId
										? "bg-amber-500 text-stone-950"
										: "bg-stone-800 text-stone-300 hover:bg-stone-700"
								}`}
							>
								<Icon className="h-3 w-3" />
								<span>{label}</span>
							</button>
						))}
					</div>

					{/* Open Document Tabs Strip */}
					{documentTabs.length > 0 && (
						<div
							data-testid="studio-doc-tabs"
							className="hidden lg:flex items-center gap-0.5 border-l border-stone-700 pl-1.5"
						>
							{documentTabs.map((dt) => {
								const isCurrent = dt.id === activeTabId && workspace === dt.workspace;
								return (
									<div
										key={dt.id}
										data-testid={`studio-doc-tab-${dt.id}`}
										className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[9px] ${
											isCurrent
												? "border-amber-500/70 bg-amber-950/50 text-amber-200"
												: "border-stone-700 bg-stone-900/70 text-stone-400 hover:text-stone-200"
										}`}
									>
										<button
											type="button"
											onClick={() => {
												setActiveTabId(dt.id);
												setWorkspace(dt.workspace);
											}}
											className="max-w-[110px] truncate font-mono"
											title={dt.categoryPath}
										>
											{dt.title}
										</button>
										{documentTabs.length > 1 && (
											<button
												type="button"
												onClick={() => handleCloseDocumentTab(dt.id)}
												className="text-stone-500 hover:text-rose-300"
												title="Close tab"
											>
												<X className="h-2.5 w-2.5" />
											</button>
										)}
									</div>
								);
							})}
						</div>
					)}
				</div>

				<div className="flex flex-wrap items-center gap-1">
					{/* Global Undo / Redo / Action Stack */}
					<div className="relative flex items-center gap-0.5 border-r border-stone-700 pr-1">
						<button
							type="button"
							data-testid="dev-undo-btn"
							disabled={!historySnapshot.canUndo}
							onClick={handleGlobalUndo}
							title={historySnapshot.undoLabel ? `Undo: ${historySnapshot.undoLabel} (Ctrl+Z)` : "Nothing to undo"}
							className="inline-flex items-center gap-0.5 rounded-none border border-stone-600 bg-stone-800 px-1 py-0.5 text-[10px] font-bold text-stone-200 hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40"
						>
							<Undo2 className="h-3 w-3" />
							<span className="hidden xl:inline">Undo</span>
						</button>
						<button
							type="button"
							data-testid="dev-redo-btn"
							disabled={!historySnapshot.canRedo}
							onClick={handleGlobalRedo}
							title={historySnapshot.redoLabel ? `Redo: ${historySnapshot.redoLabel} (Ctrl+Shift+Z)` : "Nothing to redo"}
							className="inline-flex items-center gap-0.5 rounded-none border border-stone-600 bg-stone-800 px-1 py-0.5 text-[10px] font-bold text-stone-200 hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40"
						>
							<Redo2 className="h-3 w-3" />
							<span className="hidden xl:inline">Redo</span>
						</button>
						<button
							type="button"
							data-testid="dev-history-stack-btn"
							onClick={() => setShowHistoryStack((v) => !v)}
							title="Open Global Action History Stack"
							className={`inline-flex items-center gap-0.5 rounded-none border px-1 py-0.5 font-mono text-[9px] font-bold ${
								showHistoryStack
									? "border-amber-400 bg-amber-500/20 text-amber-200"
									: "border-stone-600 bg-stone-900 text-stone-300 hover:bg-stone-800"
							}`}
						>
							<History className="h-2.5 w-2.5" />
							<span>
								{historySnapshot.undoCount}/{historySnapshot.redoCount}
							</span>
						</button>
						{showHistoryStack && (
							<div
								data-testid="dev-history-stack-popover"
								className="absolute right-0 top-full z-50 mt-0.5 w-64 border border-stone-600 bg-[#121720] p-1 text-[9px] shadow-2xl"
							>
								<div className="mb-1 flex items-center justify-between border-b border-stone-700 pb-0.5">
									<span className="font-bold text-amber-300">Global Action Stack</span>
									<button
										type="button"
										onClick={() => historyManager.clear()}
										className="text-stone-400 hover:text-rose-300"
									>
										Clear
									</button>
								</div>
								<div className="max-h-48 space-y-0.5 overflow-y-auto">
									{historySnapshot.undoStack.length === 0 && historySnapshot.redoStack.length === 0 && (
										<div className="py-1 text-stone-500">No actions recorded yet.</div>
									)}
									{historySnapshot.redoStack
										.slice()
										.reverse()
										.map((item) => (
											<div
												key={item.id}
												className="flex items-center justify-between border border-stone-800 bg-stone-950/60 px-1 py-0.5 text-stone-500 line-through"
											>
												<span className="truncate">{item.label}</span>
												<span className="ml-1 shrink-0 font-mono text-[8px] text-stone-600">
													{item.tab}
												</span>
											</div>
										))}
									{historySnapshot.undoStack.map((item, idx) => (
										<div
											key={item.id}
											className={`flex items-center justify-between border px-1 py-0.5 ${
												idx === 0
													? "border-amber-500/60 bg-amber-950/40 text-amber-100"
													: "border-stone-800 bg-stone-900/70 text-stone-200"
											}`}
										>
											<span className="truncate">{item.label}</span>
											<span className="ml-1 shrink-0 font-mono text-[8px] text-sky-300">
												{item.tab}
											</span>
										</div>
									))}
								</div>
							</div>
						)}
					</div>

					<button
						type="button"
						data-testid="dev-editor-settings-btn"
						onClick={() => setShowEditorSettings((v) => !v)}
						className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0.5 text-[10px] font-bold ${
							showEditorSettings
								? "border-amber-400 bg-amber-500/20 text-amber-200"
								: "border-stone-600 bg-stone-800 text-stone-200 hover:bg-stone-700"
						}`}
						title="Editor Preferences (F10)"
					>
						<Settings2 className="h-3 w-3" />
						<span>F10 Prefs</span>
					</button>

					<select
						data-testid="dev-export-mode-select"
						value={exportMode}
						onChange={(e) => setExportMode(e.target.value as RuntimeZipPackageTypes.ModPackageType)}
						title="Package Manifest Export Mode (addon or replace)"
						className="rounded-none border border-indigo-500/50 bg-stone-950 px-1 py-0.5 text-[9px] font-bold text-indigo-200"
					>
						<option value="addon">Mode: addon</option>
						<option value="replace">Mode: replace</option>
					</select>

					<button
						type="button"
						data-testid="dev-export-zip-btn"
						onClick={handleExportZip}
						className="inline-flex items-center gap-1 rounded-none border border-indigo-500/50 bg-indigo-950/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200 hover:bg-indigo-900"
						title="Export custom parts, maps, missions, routines, assets, overrides, and baked .obj meshes to ZIP"
					>
						<Archive className="h-3 w-3" />
						<span>ZIP</span>
					</button>

					<button
						type="button"
						data-testid="dev-export-core-zip-btn"
						onClick={handleExportCorePackZip}
						className="inline-flex items-center gap-1 rounded-none border border-amber-500/50 bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
						title="Export complete default Core Asset Pack ZIP"
					>
						<Package className="h-3 w-3" />
						<span>Core ZIP</span>
					</button>

					<input
						ref={zipInputRef}
						type="file"
						accept=".zip,application/zip"
						data-testid="dev-import-zip-input"
						className="hidden"
						onChange={(e) => {
							void handleImportZipFile(e.target.files?.[0] ?? null);
						}}
					/>
					<button
						type="button"
						data-testid="dev-import-zip-btn"
						onClick={() => zipInputRef.current?.click()}
						className="inline-flex items-center gap-1 rounded-none border border-teal-500/50 bg-teal-950/70 px-1.5 py-0.5 text-[10px] font-bold text-teal-200 hover:bg-teal-900"
						title="Import studio bundle or manifest mod (.zip)"
					>
						<Upload className="h-3 w-3" />
						<span>Import</span>
					</button>

					{(summary.houseCount > 0 ||
						summary.partCount > 0 ||
						summary.missionCount > 0 ||
						summary.routineCount > 0 ||
						assetCountTotal > 0 ||
						(summary.bakedObjCount ?? 0) > 0 ||
						Boolean(activeBundleMeta)) && (
						<button
							type="button"
							onClick={() => {
								onClearCustomContent();
								setRevision((r) => r + 1);
								setResetKey((k) => k + 1);
								setZipStatus({ text: "Cleared custom IndexedDB/local content and mod overrides." });
							}}
							className="inline-flex items-center gap-1 rounded-none border border-rose-500/50 bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-900"
							title="Reset custom local edits"
						>
							<Trash2 className="h-3 w-3" />
							<span>Reset</span>
						</button>
					)}

					<button
						type="button"
						data-testid="dev-editor-close"
						onClick={handleMenuExit}
						className="inline-flex items-center gap-1 rounded-none border border-stone-600 bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-stone-100 hover:bg-stone-700"
					>
						<X className="h-3.5 w-3.5" />
						<span>Close</span>
					</button>
				</div>
			</div>

			{/* Contextual Tool Bar — hidden completely on tabs that do not use it */}
			{showToolStrip && (
				<div
					data-testid="dev-global-tool-strip"
					className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-800 bg-[#0d1118] px-1.5 py-0.5"
				>
					<div className="flex flex-wrap items-center gap-0.5">
						<span className="mr-1 font-mono text-[9px] font-bold uppercase text-stone-500">
							Tools:
						</span>
						{GLOBAL_STUDIO_TOOLS.filter((tool) => tool.availableIn.includes(workspace)).map(
							(tool) => {
								const active = activeStudioTool === tool.id;
								const Icon = tool.icon;
								return (
									<button
										key={tool.id}
										type="button"
										data-testid={`studio-tool-${tool.id}`}
										onClick={() => handleTriggerGlobalTool(tool)}
										title={`Activate ${tool.label}`}
										className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0 text-[9px] font-semibold transition-colors ${
											active
												? "border-amber-400 bg-amber-500/20 text-amber-200"
												: "border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500 hover:text-white"
										}`}
									>
										<Icon className="h-2.5 w-2.5" />
										<span>{tool.label}</span>
									</button>
								);
							},
						)}
					</div>

					<div className="flex items-center gap-2 font-mono text-[9px] text-stone-400">
						<span>
							Snap: {editorSettings.defaultSnapEnabled ? `${editorSettings.defaultSnapStep}m` : "OFF"} /{" "}
							{editorSettings.defaultRotSnapDeg}°
						</span>
						<span>·</span>
						<span className="inline-flex items-center gap-1 text-sky-300">
							<Keyboard className="h-2.5 w-2.5" />
							<span>{activeKeybindGroup}</span>
						</span>
					</div>
				</div>
			)}

			{/* Active "replace" Mod Warning Banner */}
			{activeBundleMeta?.replaceBaseAssets && (
				<div
					data-testid="dev-replace-mod-warning"
					className="flex items-center justify-between border-b border-rose-500/60 bg-rose-950/80 px-2 py-0.5 text-[10px] text-rose-100"
				>
					<div className="flex items-center gap-1.5">
						<AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
						<span>
							<strong>REPLACE MOD ACTIVE ({activeBundleMeta.id}):</strong> Base game textures,
							materials, meshes, and audio are shadowed by package contents.
						</span>
					</div>
					<span className="font-mono text-[9px] text-rose-300">
						type=&quot;replace&quot; · CRC32 mismatches: {activeBundleMeta.checksumMismatches}
					</span>
				</div>
			)}

			{zipStatus && (
				<div
					data-testid="dev-zip-status"
					className={`flex items-center justify-between border-b px-2 py-0.5 text-[10px] ${
						zipStatus.isWarn
							? "border-amber-500/60 bg-amber-950/70 text-amber-100"
							: "border-indigo-500/40 bg-indigo-950/60 text-indigo-100"
					}`}
				>
					<span>{zipStatus.text}</span>
					<button
						type="button"
						onClick={() => setZipStatus(null)}
						className="rounded-none px-1 py-0.5 text-[9px] text-stone-300 hover:bg-black/30"
					>
						Dismiss
					</button>
				</div>
			)}

			{/* F10 Editor Settings Overlay */}
			{showEditorSettings && (
				<div
					data-testid="editor-settings-popover"
					className="border-b border-amber-500/50 bg-[#141923] px-2 py-1.5 text-[10px] text-stone-200"
				>
					<div className="mb-1 flex items-center justify-between">
						<span className="font-bold uppercase tracking-wider text-amber-300">
							F10 Editor Settings
						</span>
						<div className="flex items-center gap-1">
							<button
								type="button"
								onClick={() => EditorSettings.reset()}
								className="border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[9px] text-stone-300 hover:bg-stone-800"
							>
								Reset Prefs
							</button>
							<button
								type="button"
								onClick={() => setShowEditorSettings(false)}
								className="border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[9px] font-bold text-stone-100 hover:bg-stone-700"
							>
								Done
							</button>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
						<label className="inline-flex items-center gap-1 border border-stone-800 bg-stone-950/70 px-1.5 py-1">
							<input
								type="checkbox"
								data-testid="editor-pref-dropdown-previews"
								checked={editorSettings.showDropdownPreviews}
								onChange={(e) =>
									EditorSettings.update({ showDropdownPreviews: e.target.checked })
								}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Dropdown Swatches</span>
						</label>
						<label className="inline-flex items-center gap-1 border border-stone-800 bg-stone-950/70 px-1.5 py-1">
							<input
								type="checkbox"
								checked={editorSettings.gridVisible}
								onChange={(e) => EditorSettings.update({ gridVisible: e.target.checked })}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Show Grid</span>
						</label>
						<label className="inline-flex items-center gap-1 border border-stone-800 bg-stone-950/70 px-1.5 py-1">
							<input
								type="checkbox"
								checked={editorSettings.defaultSnapEnabled}
								onChange={(e) =>
									EditorSettings.update({ defaultSnapEnabled: e.target.checked })
								}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Default Snap</span>
						</label>
						<label className="text-[9px] text-stone-400">
							Rot Snap (°)
							<input
								type="number"
								min={1}
								max={90}
								value={editorSettings.defaultRotSnapDeg}
								onChange={(e) =>
									EditorSettings.update({
										defaultRotSnapDeg: Math.max(1, Number(e.target.value) || 15),
									})
								}
								className="ml-1 w-12 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[9px] text-stone-400">
							OBJ Up Axis
							<select
								value={editorSettings.preferredObjUpAxis}
								onChange={(e) =>
									EditorSettings.update({
										preferredObjUpAxis: e.target.value as EditorSettingsTypes.PreferredUpAxis,
									})
								}
								className="ml-1 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="y">+Y Up</option>
								<option value="z">+Z Up</option>
								<option value="-z">-Z Up</option>
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							OBJ Scale
							<input
								type="number"
								step={0.1}
								min={0.01}
								value={editorSettings.preferredObjScale}
								onChange={(e) =>
									EditorSettings.update({
										preferredObjScale: Math.max(0.01, Number(e.target.value) || 1),
									})
								}
								className="ml-1 w-14 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="inline-flex items-center gap-1 border border-stone-800 bg-stone-950/70 px-1.5 py-1">
							<input
								type="checkbox"
								data-testid="editor-pref-pixel-font"
								checked={editorSettings.useBitmapPixelFont}
								onChange={(e) =>
									EditorSettings.update({ useBitmapPixelFont: e.target.checked })
								}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Bitmap Pixel Font</span>
						</label>
						<label className="flex items-center gap-1 border border-stone-800 bg-stone-950/70 px-1.5 py-1 text-[9px] text-stone-300">
							<span>UI Scale ({Math.round(editorSettings.uiScale * 100)}%)</span>
							<input
								type="range"
								data-testid="editor-pref-ui-scale"
								min={0.75}
								max={1.25}
								step={0.05}
								value={editorSettings.uiScale}
								onChange={(e) =>
									EditorSettings.update({
										uiScale: Math.max(0.75, Math.min(1.25, Number(e.target.value) || 1)),
									})
								}
								className="w-16 accent-amber-500"
							/>
						</label>
					</div>
				</div>
			)}

			{/* Active Workspaces — kept permanently mounted so switching tabs NEVER loses draft state */}
			<div className="min-h-0 flex flex-1 flex-col p-1">
				<div
					className={
						workspace === "house" || workspace === "navmesh"
							? "flex h-full min-h-0 flex-1 flex-col"
							: "hidden"
					}
				>
					<HouseGeometryEditor
						key={`house_${resetKey}`}
						mode={workspace === "navmesh" ? "navmesh" : "house"}
						isActive={workspace === "house" || workspace === "navmesh"}
						history={historyManager}
						initialHouseId={activeHouseId}
						externalToolCmd={{ tool: activeStudioTool, seq: toolSeq }}
						bridgeRef={houseBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "house" || workspaceRef.current === "navmesh") {
								setStatusInfo(s);
							}
						}}
						onHouseSaved={(b) => {
							setRevision((r) => r + 1);
							onHouseSaved(b);
						}}
					/>
				</div>
				<div className={workspace === "parts" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}>
					<PartAssetEditor
						key={`parts_${resetKey}`}
						isActive={workspace === "parts"}
						history={historyManager}
						externalToolCmd={{ tool: activeStudioTool, seq: toolSeq }}
						bridgeRef={partsBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "parts") {
								setStatusInfo(s);
							}
						}}
						onPartSaved={(id) => {
							setRevision((r) => r + 1);
							onPartSaved(id);
						}}
					/>
				</div>
				<div className={workspace === "assets" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}>
					<AssetLibraryPanel
						key={`assets_${resetKey}`}
						isActive={workspace === "assets"}
						history={historyManager}
						bridgeRef={assetsBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "assets") {
								setStatusInfo(s);
							}
						}}
						onAssetsChanged={() => {
							setRevision((r) => r + 1);
							onBundleImported?.();
						}}
					/>
				</div>
				<div className={workspace === "missions" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}>
					<MissionEditorPanel
						key={`missions_${resetKey}`}
						isActive={workspace === "missions"}
						history={historyManager}
						bridgeRef={missionsBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "missions") {
								setStatusInfo(s);
							}
						}}
						onMissionSaved={(id) => {
							setRevision((r) => r + 1);
							onMissionSaved(id);
						}}
						onPlaytestMission={onPlaytestMission}
					/>
				</div>
				<div className={workspace === "routines" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}>
					<SubroutineEditorPanel
						key={`routines_${resetKey}`}
						isActive={workspace === "routines"}
						history={historyManager}
						bridgeRef={routinesBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "routines") {
								setStatusInfo(s);
							}
						}}
						onRoutineSaved={(id) => {
							setRevision((r) => r + 1);
							onRoutineSaved?.(id);
						}}
					/>
				</div>
				<div className={workspace === "baseGameEditor" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}>
					<BaseGameEditorPanel
						key={`base_game_${resetKey}`}
						isActive={workspace === "baseGameEditor"}
						history={historyManager}
						bridgeRef={baseGameBridgeRef}
						onStatusChange={(s) => {
							if (workspaceRef.current === "baseGameEditor") {
								setStatusInfo(s);
							}
						}}
						onOverridesSaved={() => {
							setRevision((r) => r + 1);
							onBundleImported?.();
						}}
					/>
				</div>
			</div>

			{/* Appendix A Bottom Status Bar */}
			<div
				data-testid="studio-status-bar"
				className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-800 bg-[#0d1118] px-2 py-0.5 font-mono text-[9px] text-stone-300"
			>
				<div className="flex flex-wrap items-center gap-2">
					<span className="font-bold text-amber-300">{statusInfo.categoryPath || workspace}</span>
					<span className="text-stone-500">·</span>
					<span>Target: {statusInfo.targetKind}</span>
					<span className="text-stone-500">·</span>
					<span>Sel: {statusInfo.selectionCount}</span>
					{statusInfo.coords && (
						<>
							<span className="text-stone-500">·</span>
							<span data-testid="studio-status-coords" className="text-sky-300">
								Pos [{statusInfo.coords[0].toFixed(2)}, {statusInfo.coords[1].toFixed(2)},{" "}
								{statusInfo.coords[2].toFixed(2)}]
							</span>
						</>
					)}
					{statusInfo.angles && (
						<>
							<span className="text-stone-500">·</span>
							<span data-testid="studio-status-angles" className="text-emerald-300">
								Rot [{statusInfo.angles[0].toFixed(1)}°, {statusInfo.angles[1].toFixed(1)}°,{" "}
								{statusInfo.angles[2].toFixed(1)}°]
							</span>
						</>
					)}
					{statusInfo.progressText && (
						<>
							<span className="text-stone-500">·</span>
							<span className="text-stone-400">{statusInfo.progressText}</span>
						</>
					)}
				</div>

				<div className="flex flex-wrap items-center gap-2">
					{zipStatus && (
						<span className={zipStatus.isWarn ? "text-amber-300" : "text-indigo-300"}>
							{zipStatus.text}
						</span>
					)}
					<span
						data-testid="studio-status-memory"
						className="text-cyan-300"
						title="LargeDataAllocator live buffer footprint"
					>
						Mem {allocMb} MB ({allocStats.activeCount} allocs)
					</span>
					<span
						data-testid="dev-idb-status"
						className="text-emerald-300"
						title="IndexedDB persistence footprint"
					>
						{idbStatus.supported
							? idbStatus.hydrated
								? `IDB ${kbStored}KB`
								: "IDB…"
							: "Mem/LS"}
					</span>
				</div>
			</div>

			{/* Studio File Menu Dialogs (Open, Save As, Asset Wizard, Import, Export) */}
			<StudioMenuDialogs
				key={
					dialog
						? `${dialog.kind}:${dialog.kind === "save_as" ? dialog.defaultPath : dialog.kind === "open" ? (dialog.initialCategory ?? "") : ""}`
						: "closed"
				}
				dialog={dialog}
				onClose={() => setDialog(null)}
				onOpenTarget={handleOpenTargetFromDialog}
				onConfirmSaveAs={handleConfirmSaveAsFromDialog}
				onImportZipFile={async (file) => handleImportZipFile(file)}
				onRefreshStudio={() => {
					setRevision((r) => r + 1);
					onBundleImported?.();
				}}
				onSetStatus={(text, isWarn) => setZipStatus({ text, isWarn })}
			/>
		</div>
	);
};
