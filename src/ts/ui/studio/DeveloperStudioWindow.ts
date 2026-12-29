import { ENGINE_VERSION } from "../../../ghr/EngineVersion";
import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { EditorHistoryManagerTypes } from "../../editor/EditorHistoryManagerTypes";
import { EditorSettings } from "../../editor/EditorSettings";
import { EditorSettingsTypes } from "../../editor/EditorSettingsTypes";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { KeybindManager } from "../../input/KeybindManager";
import { LargeDataAllocator } from "../../memory/LargeDataAllocator";
import { LargeDataAllocatorTypes } from "../../memory/LargeDataAllocatorTypes";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { IndexedDbContentStore } from "../../storage/IndexedDbContentStore";
import { RuntimeZipPackageTypes } from "../../storage/RuntimeZipPackageTypes";
import { ZipArchiveCodec } from "../../storage/ZipArchiveCodec";
import { BitmapPixelFont } from "../BitmapPixelFont";
import { DialogViewspaceStore } from "../DialogViewspaceStore";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { AssetLibraryWorkspace } from "./AssetLibraryWorkspace";
import { BaseGameEditorWorkspace } from "./BaseGameEditorWorkspace";
import { HouseGeometryWorkspace } from "./HouseGeometryWorkspace";
import { MissionEditorWorkspace } from "./MissionEditorWorkspace";
import { PartAssetWorkspace } from "./PartAssetWorkspace";
import { StudioMenuDialogHost } from "./StudioMenuDialogHost";
import { StudioUiTypes } from "./StudioUiTypes";
import { SubroutineEditorWorkspace } from "./SubroutineEditorWorkspace";

export interface DeveloperStudioWindowOptions {
	activeHouseId: string;
	onHouseSaved: (bundle: HouseLoaderTypes.LoadedHouseBundle) => void;
	onPartSaved: (partId: string) => void;
	onMissionSaved: (missionId: string) => void;
	onRoutineSaved?: (routineId: string) => void;
	onUiSaved?: () => void;
	onBundleImported?: () => void;
	onPlaytestMission: (missionId: string) => void;
	onClearCustomContent: () => void;
	onClose: () => void;
	onExitToTitle?: () => void;
}

type TopMenuId = "file" | "edit" | "view" | "tools" | "help";

interface GlobalStudioToolDef {
	id: string;
	label: string;
	icon: string;
	availableIn: StudioBridgeTypes.StudioWorkspaceId[];
	switchToWorkspace?: StudioBridgeTypes.StudioWorkspaceId;
}

const WORKSPACES_WITH_TOOLBAR = new Set<StudioBridgeTypes.StudioWorkspaceId>([
	"house",
	"navmesh",
	"parts",
]);

const GLOBAL_STUDIO_TOOLS: GlobalStudioToolDef[] = [
	{
		id: "select",
		label: "Select",
		icon: "crosshair",
		availableIn: ["house", "navmesh", "parts"],
	},
	{
		id: "move",
		label: "Move [G]",
		icon: "move",
		availableIn: ["house", "navmesh", "parts"],
	},
	{
		id: "rotate",
		label: "Rotate [R]",
		icon: "rotate",
		availableIn: ["house", "parts"],
	},
	{
		id: "scale",
		label: "Scale [S]",
		icon: "scale",
		availableIn: ["house", "parts"],
	},
	{
		id: "model",
		label: "Mesh Edit",
		icon: "cube",
		availableIn: ["parts"],
	},
	{
		id: "carve",
		label: "Weld / Carve",
		icon: "scissors",
		availableIn: ["parts"],
	},
	{
		id: "loopcut",
		label: "Loop / Subdiv",
		icon: "sparkles",
		availableIn: ["parts"],
	},
	{
		id: "terrain",
		label: "Terrain Brush",
		icon: "map",
		availableIn: ["house"],
	},
	{
		id: "navmesh",
		label: "NavMesh Link",
		icon: "route",
		availableIn: ["house", "navmesh"],
		switchToWorkspace: "navmesh",
	},
];

const WORKSPACE_TAB_DEFS: Array<{
	id: StudioBridgeTypes.StudioWorkspaceId;
	testId: string;
	icon: string;
	label: string;
}> = [
	{ id: "house", testId: "dev-tab-house", icon: "map", label: "Maps & Terrain" },
	{ id: "navmesh", testId: "dev-tab-navmesh", icon: "route", label: "NavMesh" },
	{ id: "parts", testId: "dev-tab-parts", icon: "cpu", label: "Parts & Mesh" },
	{ id: "assets", testId: "dev-tab-assets", icon: "folder", label: "Assets" },
	{ id: "missions", testId: "dev-tab-missions", icon: "check", label: "Missions" },
	{ id: "routines", testId: "dev-tab-routines", icon: "code", label: "Subroutines" },
	{ id: "baseGameEditor", testId: "dev-tab-base-game", icon: "sliders", label: "baseGameEditor" },
];

function resolveExpectedCategory(
	workspace: StudioBridgeTypes.StudioWorkspaceId,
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
		prefix === "UIs" ||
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

export class DeveloperStudioWindow {
	public readonly root: HTMLElement;

	private readonly opts: DeveloperStudioWindowOptions;
	private readonly historyManager = new EditorHistoryManager(120, 450);

	private isOpen = false;
	private disposed = false;
	private lastSyncedGameHouseId: string;

	private workspace: StudioBridgeTypes.StudioWorkspaceId = "house";
	private activeStudioTool = "move";
	private toolSeq = 0;
	private showEditorSettings = false;
	private editorSettings: EditorSettingsTypes.EditorSettingsData = EditorSettings.get();
	private openMenu: TopMenuId | null = null;
	private showFileNewSubmenu = false;
	private clipboard: StudioBridgeTypes.StudioClipboardItem | null = null;
	private showHistoryStack = false;
	private exportMode: RuntimeZipPackageTypes.ModPackageType = "addon";
	private zipStatus: { text: string; isWarn?: boolean } | null = null;
	private activeKeybindGroup = KeybindManager.getActiveGroupId();
	private idbStatus = IndexedDbContentStore.getStatus();
	private allocStats: LargeDataAllocatorTypes.AllocatorStats = LargeDataAllocator.getShared().getStats();
	private historySnapshot: EditorHistoryManagerTypes.EditorHistorySnapshot = this.historyManager.getSnapshot();

	private documentTabs: StudioBridgeTypes.StudioDocumentTab[];
	private activeTabId = "tab_house";
	private statusInfo: StudioBridgeTypes.StudioStatusInfo;

	private houseWorkspace!: HouseGeometryWorkspace;
	private partsWorkspace!: PartAssetWorkspace;
	private assetsWorkspace!: AssetLibraryWorkspace;
	private missionsWorkspace!: MissionEditorWorkspace;
	private routinesWorkspace!: SubroutineEditorWorkspace;
	private baseGameWorkspace!: BaseGameEditorWorkspace;

	private readonly houseSlot: HTMLElement;
	private readonly partsSlot: HTMLElement;
	private readonly assetsSlot: HTMLElement;
	private readonly missionsSlot: HTMLElement;
	private readonly routinesSlot: HTMLElement;
	private readonly baseGameSlot: HTMLElement;

	private readonly menuBarEl: HTMLElement;
	private readonly menuButtons = new Map<TopMenuId, HTMLButtonElement>();
	private readonly menuDropdownEl: HTMLElement;
	private readonly menuBarCountsEl: HTMLSpanElement;

	private readonly wsTabButtons = new Map<StudioBridgeTypes.StudioWorkspaceId, HTMLButtonElement>();
	private readonly docTabsEl: HTMLElement;
	private readonly undoBtn: HTMLButtonElement;
	private readonly redoBtn: HTMLButtonElement;
	private readonly historyStackBtn: HTMLButtonElement;
	private readonly historyStackTextEl: HTMLSpanElement;
	private readonly historyPopoverEl: HTMLElement;
	private readonly historyListEl: HTMLElement;
	private readonly settingsBtn: HTMLButtonElement;
	private readonly exportModeSelect: HTMLSelectElement;
	private readonly resetBtn: HTMLButtonElement;
	private readonly zipInput: HTMLInputElement;

	private readonly toolStripEl: HTMLElement;
	private readonly toolButtonsHost: HTMLElement;
	private readonly toolSnapReadoutEl: HTMLSpanElement;
	private readonly toolKeybindReadoutEl: HTMLSpanElement;

	private readonly replaceWarningBannerEl: HTMLElement;
	private readonly replaceWarningTextEl: HTMLElement;
	private readonly replaceWarningMetaEl: HTMLSpanElement;
	private readonly zipStatusBannerEl: HTMLElement;
	private readonly zipStatusBannerTextEl: HTMLSpanElement;

	private readonly settingsPopoverEl: HTMLElement;
	private readonly prefDropdownPreviewsCb: HTMLInputElement;
	private readonly prefGridVisibleCb: HTMLInputElement;
	private readonly prefSnapEnabledCb: HTMLInputElement;
	private readonly prefRotSnapInput: HTMLInputElement;
	private readonly prefObjAxisSelect: HTMLSelectElement;
	private readonly prefObjScaleInput: HTMLInputElement;
	private readonly prefPixelFontCb: HTMLInputElement;
	private readonly prefUiScaleLabel: HTMLSpanElement;
	private readonly prefUiScaleRange: HTMLInputElement;

	private readonly statusCategoryEl: HTMLSpanElement;
	private readonly statusTargetEl: HTMLSpanElement;
	private readonly statusSelEl: HTMLSpanElement;
	private readonly statusCoordsSepEl: HTMLSpanElement;
	private readonly statusCoordsEl: HTMLSpanElement;
	private readonly statusAnglesSepEl: HTMLSpanElement;
	private readonly statusAnglesEl: HTMLSpanElement;
	private readonly statusProgressSepEl: HTMLSpanElement;
	private readonly statusProgressEl: HTMLSpanElement;
	private readonly statusZipEl: HTMLSpanElement;
	private readonly statusMemoryEl: HTMLSpanElement;
	private readonly statusIdbEl: HTMLSpanElement;

	private readonly dialogHost: StudioMenuDialogHost;

	private readonly unsubs: Array<() => void> = [];
	private readonly onWindowMouseDown: (ev: MouseEvent) => void;
	private readonly onWindowKeyDown: (ev: KeyboardEvent) => void;

	constructor(opts: DeveloperStudioWindowOptions) {
		this.opts = opts;
		this.lastSyncedGameHouseId = opts.activeHouseId;
		this.documentTabs = [
			{
				id: "tab_house",
				title: `Map: ${opts.activeHouseId}`,
				workspace: "house",
				itemId: opts.activeHouseId,
				categoryPath: `Maps/${opts.activeHouseId}`,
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
		];
		this.statusInfo = {
			selectionCount: 0,
			targetKind: "Map",
			categoryPath: `Maps/${opts.activeHouseId}`,
			itemId: opts.activeHouseId,
		};

		// 1. Top Aqua Menu Bar
		this.menuDropdownEl = DomBuilder.el("div", {
			hidden: true,
			className: "aqua-menu-dropdown absolute left-0 top-full",
		});
		this.menuBarCountsEl = DomBuilder.el("span", {
			className: "hidden text-[10px] text-[#555f6e] xl:inline",
		});

		const menuDefs: Array<{ id: TopMenuId; label: string; testId: string }> = [
			{ id: "file", label: "File", testId: "menu-file-btn" },
			{ id: "edit", label: "Edit", testId: "menu-edit-btn" },
			{ id: "view", label: "View", testId: "menu-view-btn" },
			{ id: "tools", label: "Tools", testId: "menu-tools-btn" },
			{ id: "help", label: "Help", testId: "menu-help-btn" },
		];

		const menuLeft = DomBuilder.el(
			"div",
			{ className: "flex items-center gap-0.5" },
			DomBuilder.el(
				"span",
				{ className: "inline-flex items-center gap-1.5 px-2 font-bold tracking-tight text-[#14171c]" },
				AquaIcons.create("apple", "h-3.5 w-3.5 text-[#1f2937]"),
				DomBuilder.el("span", { className: "text-[11px]", text: "REPAIRMAN STUDIO" }),
			),
		);

		for (const m of menuDefs) {
			const wrap = DomBuilder.el("div", { className: "relative" });
			const btn = DomBuilder.el("button", {
				type: "button",
				testId: m.testId,
				text: m.label,
				className: "aqua-menubar-item",
				onClick: (ev) => {
					ev.stopPropagation();
					this.toggleTopMenu(m.id, wrap);
				},
			});
			btn.addEventListener("mouseenter", () => {
				if (this.openMenu && this.openMenu !== m.id) {
					this.toggleTopMenu(m.id, wrap, true);
				}
			});
			this.menuButtons.set(m.id, btn);
			wrap.appendChild(btn);
			menuLeft.appendChild(wrap);
		}

		this.menuBarEl = DomBuilder.el(
			"div",
			{
				testId: "studio-menu-bar",
				className: "aqua-menubar px-1.5",
			},
			menuLeft,
			DomBuilder.el(
				"div",
				{ className: "flex items-center gap-2 pr-1 font-mono text-[10px] text-[#4b5563]" },
				DomBuilder.el("span", { text: `Engine ${ENGINE_VERSION}` }),
				this.menuBarCountsEl,
			),
		);

		// 2. Primary Workspace Tabs + Document Tabs + Quick Action Bar
		const wsTabStrip = DomBuilder.el("div", { className: "flex flex-wrap items-center gap-0.5" });
		for (const def of WORKSPACE_TAB_DEFS) {
			const btn = DomBuilder.el(
				"button",
				{
					type: "button",
					testId: def.testId,
					className: "aqua-seg-btn aqua-btn-xs font-bold",
					onClick: () => this.handleWorkspaceTabClick(def.id),
				},
				AquaIcons.create(def.icon, "h-3 w-3"),
				DomBuilder.el("span", { text: def.label }),
			);
			this.wsTabButtons.set(def.id, btn);
			wsTabStrip.appendChild(btn);
		}

		this.docTabsEl = DomBuilder.el("div", {
			testId: "studio-doc-tabs",
			className: "hidden items-center gap-0.5 border-l border-[#b8c0cd] pl-1.5 lg:flex",
		});

		this.undoBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "dev-undo-btn",
				className: "aqua-btn aqua-btn-xs font-bold",
				onClick: () => this.handleGlobalUndo(),
			},
			AquaIcons.create("undo", "h-3 w-3"),
			DomBuilder.el("span", { className: "hidden xl:inline", text: "Undo" }),
		);
		this.redoBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "dev-redo-btn",
				className: "aqua-btn aqua-btn-xs font-bold",
				onClick: () => this.handleGlobalRedo(),
			},
			AquaIcons.create("redo", "h-3 w-3"),
			DomBuilder.el("span", { className: "hidden xl:inline", text: "Redo" }),
		);
		this.historyStackTextEl = DomBuilder.el("span", { text: "0/0" });
		this.historyStackBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "dev-history-stack-btn",
				title: "Open Global Action History Stack",
				className: "aqua-seg-btn aqua-btn-xs font-mono font-bold",
				onClick: () => {
					this.showHistoryStack = !this.showHistoryStack;
					this.syncHistoryUi();
				},
			},
			AquaIcons.create("sliders", "h-2.5 w-2.5"),
			this.historyStackTextEl,
		);
		this.historyListEl = DomBuilder.el("div", {
			className: "max-h-48 space-y-0.5 overflow-y-auto",
		});
		this.historyPopoverEl = DomBuilder.el(
			"div",
			{
				hidden: true,
				testId: "dev-history-stack-popover",
				className: "aqua-window absolute right-0 top-full z-50 mt-0.5 w-64 p-1.5 text-[10px]",
			},
			DomBuilder.el(
				"div",
				{ className: "mb-1 flex items-center justify-between border-b border-[#cfd5df] pb-0.5" },
				DomBuilder.el("span", { className: "font-bold text-[#1d5fd1]", text: "Global Action Stack" }),
				DomBuilder.el("button", {
					type: "button",
					text: "Clear",
					className: "aqua-btn-plain text-[10px]",
					onClick: () => this.historyManager.clear(),
				}),
			),
			this.historyListEl,
		);

		this.settingsBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "dev-editor-settings-btn",
				title: "Editor Preferences (F10)",
				className: "aqua-seg-btn aqua-btn-xs font-bold",
				onClick: () => {
					this.showEditorSettings = !this.showEditorSettings;
					this.syncSettingsUi();
				},
			},
			AquaIcons.create("settings", "h-3 w-3"),
			DomBuilder.el("span", { text: "F10 Prefs" }),
		);

		this.exportModeSelect = DomBuilder.el(
			"select",
			{
				testId: "dev-export-mode-select",
				title: "Package Manifest Export Mode (addon or replace)",
				className: "aqua-select py-0.5 text-[10px] font-bold",
				onChange: () => {
					this.exportMode = this.exportModeSelect.value as RuntimeZipPackageTypes.ModPackageType;
				},
			},
			DomBuilder.el("option", { value: "addon", text: "Mode: addon" }),
			DomBuilder.el("option", { value: "replace", text: "Mode: replace" }),
		);
		this.exportModeSelect.value = this.exportMode;

		this.zipInput = DomBuilder.el("input", {
			type: "file",
			testId: "dev-import-zip-input",
			attrs: { accept: ".zip,application/zip" },
			className: "hidden",
			onChange: () => {
				void this.handleImportZipFile(this.zipInput.files?.[0] ?? null);
			},
		});

		this.resetBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "dev-reset-btn",
				hidden: true,
				title: "Reset custom local edits",
				className: "aqua-btn-danger aqua-btn-xs font-bold",
				onClick: () => this.handleResetCustomContent(),
			},
			AquaIcons.create("trash", "h-3 w-3"),
			DomBuilder.el("span", { text: "Reset" }),
		);

		const topDockBar = DomBuilder.el(
			"div",
			{ className: "aqua-toolbar justify-between px-1.5 py-1" },
			DomBuilder.el("div", { className: "flex flex-wrap items-center gap-1" }, wsTabStrip, this.docTabsEl),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-1" },
				DomBuilder.el(
					"div",
					{ className: "relative flex items-center gap-0.5 border-r border-[#b8c0cd] pr-1" },
					this.undoBtn,
					this.redoBtn,
					this.historyStackBtn,
					this.historyPopoverEl,
				),
				this.settingsBtn,
				this.exportModeSelect,
				DomBuilder.el(
					"button",
					{
						type: "button",
						testId: "dev-export-zip-btn",
						title: "Export custom parts, maps, missions, routines, assets, overrides, and baked .obj meshes to ZIP",
						className: "aqua-btn aqua-btn-xs font-bold text-[#1d5fd1]",
						onClick: () => this.handleExportZip(),
					},
					AquaIcons.create("zip", "h-3 w-3"),
					DomBuilder.el("span", { text: "ZIP" }),
				),
				DomBuilder.el(
					"button",
					{
						type: "button",
						testId: "dev-export-core-zip-btn",
						title: "Export complete default Core Asset Pack ZIP",
						className: "aqua-btn aqua-btn-xs font-bold",
						onClick: () => this.handleExportCorePackZip(),
					},
					AquaIcons.create("cube", "h-3 w-3"),
					DomBuilder.el("span", { text: "Core ZIP" }),
				),
				this.zipInput,
				DomBuilder.el(
					"button",
					{
						type: "button",
						testId: "dev-import-zip-btn",
						title: "Import studio bundle or manifest mod (.zip)",
						className: "aqua-btn aqua-btn-xs font-bold",
						onClick: () => this.zipInput.click(),
					},
					AquaIcons.create("upload", "h-3 w-3"),
					DomBuilder.el("span", { text: "Import" }),
				),
				this.resetBtn,
				DomBuilder.el(
					"button",
					{
						type: "button",
						testId: "dev-editor-close",
						title: "Exit Developer Editor (Shift+Click: force exit to Title Screen)",
						className: "aqua-btn aqua-btn-xs font-bold",
						onClick: (ev) => this.handleMenuExit(ev),
					},
					AquaIcons.create("close", "h-3 w-3"),
					DomBuilder.el("span", { text: "Close" }),
				),
			),
		);

		// 3. Contextual Tool Strip
		this.toolButtonsHost = DomBuilder.el("div", { className: "flex flex-wrap items-center gap-0.5" });
		this.toolSnapReadoutEl = DomBuilder.el("span");
		this.toolKeybindReadoutEl = DomBuilder.el("span");
		this.toolStripEl = DomBuilder.el(
			"div",
			{
				testId: "dev-global-tool-strip",
				className: "flex flex-wrap items-center justify-between gap-1 border-b border-[#b8c0cd] bg-[#e9edf3] px-1.5 py-0.5",
			},
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-0.5" },
				DomBuilder.el("span", {
					className: "mr-1 font-mono text-[9.5px] font-bold uppercase text-[#555f6e]",
					text: "Tools:",
				}),
				this.toolButtonsHost,
			),
			DomBuilder.el(
				"div",
				{ className: "flex items-center gap-2 font-mono text-[9.5px] text-[#4b5563]" },
				this.toolSnapReadoutEl,
				DomBuilder.el("span", { text: "·" }),
				DomBuilder.el(
					"span",
					{ className: "studio-chip text-[#1d5fd1]" },
					this.toolKeybindReadoutEl,
				),
			),
		);

		// 4. Banners (Replace warning + ZIP status)
		this.replaceWarningTextEl = DomBuilder.el("span");
		this.replaceWarningMetaEl = DomBuilder.el("span", {
			className: "font-mono text-[9.5px] text-[#991b1b]",
		});
		this.replaceWarningBannerEl = DomBuilder.el(
			"div",
			{
				hidden: true,
				testId: "dev-replace-mod-warning",
				className: "flex items-center justify-between border-b border-[#dc3e37] bg-[#fee2e2] px-2 py-0.5 text-[10px] text-[#7f1d1d]",
			},
			DomBuilder.el(
				"div",
				{ className: "flex items-center gap-1.5" },
				AquaIcons.create("help", "h-3.5 w-3.5 shrink-0 text-[#c72f28]"),
				this.replaceWarningTextEl,
			),
			this.replaceWarningMetaEl,
		);

		this.zipStatusBannerTextEl = DomBuilder.el("span");
		this.zipStatusBannerEl = DomBuilder.el(
			"div",
			{
				hidden: true,
				testId: "dev-zip-status",
				className: "flex items-center justify-between border-b border-[#9ab4e8] bg-[#eef4fc] px-2 py-0.5 text-[10px] text-[#1e3a8a]",
			},
			this.zipStatusBannerTextEl,
			DomBuilder.el("button", {
				type: "button",
				text: "Dismiss",
				className: "aqua-btn aqua-btn-xs",
				onClick: () => {
					this.zipStatus = null;
					this.syncBannersAndStatusBar();
				},
			}),
		);

		// 5. F10 Preferences Popover
		this.prefDropdownPreviewsCb = DomBuilder.el("input", {
			type: "checkbox",
			testId: "editor-pref-dropdown-previews",
			className: "aqua-checkbox",
			onChange: () => {
				EditorSettings.update({ showDropdownPreviews: this.prefDropdownPreviewsCb.checked });
			},
		});
		this.prefGridVisibleCb = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			onChange: () => {
				EditorSettings.update({ gridVisible: this.prefGridVisibleCb.checked });
			},
		});
		this.prefSnapEnabledCb = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			onChange: () => {
				EditorSettings.update({ defaultSnapEnabled: this.prefSnapEnabledCb.checked });
			},
		});
		this.prefRotSnapInput = DomBuilder.el("input", {
			type: "number",
			attrs: { min: "1", max: "90" },
			className: "aqua-input ml-1 w-14 py-0.5 font-mono text-[10px]",
			onChange: () => {
				EditorSettings.update({
					defaultRotSnapDeg: Math.max(1, Number(this.prefRotSnapInput.value) || 15),
				});
			},
		});
		this.prefObjAxisSelect = DomBuilder.el(
			"select",
			{
				className: "aqua-select ml-1 py-0.5 font-mono text-[10px]",
				onChange: () => {
					EditorSettings.update({
						preferredObjUpAxis: this.prefObjAxisSelect.value as EditorSettingsTypes.PreferredUpAxis,
					});
				},
			},
			DomBuilder.el("option", { value: "y", text: "+Y Up" }),
			DomBuilder.el("option", { value: "z", text: "+Z Up" }),
			DomBuilder.el("option", { value: "-z", text: "-Z Up" }),
		);
		this.prefObjScaleInput = DomBuilder.el("input", {
			type: "number",
			attrs: { step: "0.1", min: "0.01" },
			className: "aqua-input ml-1 w-14 py-0.5 font-mono text-[10px]",
			onChange: () => {
				EditorSettings.update({
					preferredObjScale: Math.max(0.01, Number(this.prefObjScaleInput.value) || 1),
				});
			},
		});
		this.prefPixelFontCb = DomBuilder.el("input", {
			type: "checkbox",
			testId: "editor-pref-pixel-font",
			className: "aqua-checkbox",
			onChange: () => {
				EditorSettings.update({ useBitmapPixelFont: this.prefPixelFontCb.checked });
			},
		});
		this.prefUiScaleLabel = DomBuilder.el("span", { text: "UI Scale (100%)" });
		this.prefUiScaleRange = DomBuilder.el("input", {
			type: "range",
			testId: "editor-pref-ui-scale",
			attrs: { min: "0.75", max: "1.25", step: "0.05" },
			className: "w-16 accent-[#2468df]",
			onChange: () => {
				EditorSettings.update({
					uiScale: Math.max(0.75, Math.min(1.25, Number(this.prefUiScaleRange.value) || 1)),
				});
			},
		});

		this.settingsPopoverEl = DomBuilder.el(
			"div",
			{
				hidden: true,
				testId: "editor-settings-popover",
				className: "border-b border-[#aeb4bf] bg-[#f4f6fa] px-2 py-1.5 text-[10px] text-[#181c22]",
			},
			DomBuilder.el(
				"div",
				{ className: "mb-1 flex items-center justify-between" },
				DomBuilder.el("span", {
					className: "font-bold uppercase tracking-wider text-[#1d5fd1]",
					text: "F10 Editor Settings",
				}),
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-1" },
					DomBuilder.el("button", {
						type: "button",
						text: "Reset Prefs",
						className: "aqua-btn aqua-btn-xs",
						onClick: () => EditorSettings.reset(),
					}),
					DomBuilder.el("button", {
						type: "button",
						text: "Done",
						className: "aqua-btn-primary aqua-btn-xs",
						onClick: () => {
							this.showEditorSettings = false;
							this.syncSettingsUi();
						},
					}),
				),
			),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8" },
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row studio-card text-[10px]" },
					this.prefDropdownPreviewsCb,
					DomBuilder.el("span", { text: "Dropdown Swatches" }),
				),
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row studio-card text-[10px]" },
					this.prefGridVisibleCb,
					DomBuilder.el("span", { text: "Show Grid" }),
				),
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row studio-card text-[10px]" },
					this.prefSnapEnabledCb,
					DomBuilder.el("span", { text: "Default Snap" }),
				),
				DomBuilder.el(
					"label",
					{ className: "studio-card flex items-center text-[10px]" },
					DomBuilder.el("span", { text: "Rot Snap (°)" }),
					this.prefRotSnapInput,
				),
				DomBuilder.el(
					"label",
					{ className: "studio-card flex items-center text-[10px]" },
					DomBuilder.el("span", { text: "OBJ Axis" }),
					this.prefObjAxisSelect,
				),
				DomBuilder.el(
					"label",
					{ className: "studio-card flex items-center text-[10px]" },
					DomBuilder.el("span", { text: "OBJ Scale" }),
					this.prefObjScaleInput,
				),
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row studio-card text-[10px]" },
					this.prefPixelFontCb,
					DomBuilder.el("span", { text: "Bitmap Pixel Font" }),
				),
				DomBuilder.el(
					"label",
					{ className: "studio-card flex items-center gap-1 text-[10px]" },
					this.prefUiScaleLabel,
					this.prefUiScaleRange,
				),
			),
		);

		// 6. Permanently Mounted Workspace Slots (NEVER recreated on tab switch)
		this.houseSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col" });
		this.partsSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col", hidden: true });
		this.assetsSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col", hidden: true });
		this.missionsSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col", hidden: true });
		this.routinesSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col", hidden: true });
		this.baseGameSlot = DomBuilder.el("div", { className: "flex h-full min-h-0 flex-1 flex-col", hidden: true });

		this.mountWorkspaces(opts.activeHouseId);

		const workspaceHost = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col p-1" },
			this.houseSlot,
			this.partsSlot,
			this.assetsSlot,
			this.missionsSlot,
			this.routinesSlot,
			this.baseGameSlot,
		);

		// 7. Bottom Status Bar
		this.statusCategoryEl = DomBuilder.el("span", { className: "font-bold text-[#1d5fd1]" });
		this.statusTargetEl = DomBuilder.el("span");
		this.statusSelEl = DomBuilder.el("span");
		this.statusCoordsSepEl = DomBuilder.el("span", { hidden: true, className: "text-[#8a92a0]", text: "·" });
		this.statusCoordsEl = DomBuilder.el("span", {
			hidden: true,
			testId: "studio-status-coords",
			className: "text-[#1e40af]",
		});
		this.statusAnglesSepEl = DomBuilder.el("span", { hidden: true, className: "text-[#8a92a0]", text: "·" });
		this.statusAnglesEl = DomBuilder.el("span", {
			hidden: true,
			testId: "studio-status-angles",
			className: "text-[#166534]",
		});
		this.statusProgressSepEl = DomBuilder.el("span", { hidden: true, className: "text-[#8a92a0]", text: "·" });
		this.statusProgressEl = DomBuilder.el("span", { hidden: true, className: "text-[#4b5563]" });

		this.statusZipEl = DomBuilder.el("span", { hidden: true });
		this.statusMemoryEl = DomBuilder.el("span", {
			testId: "studio-status-memory",
			className: "text-[#1d5fd1]",
			title: "LargeDataAllocator live buffer footprint",
		});
		this.statusIdbEl = DomBuilder.el("span", {
			testId: "dev-idb-status",
			className: "text-[#166534]",
			title: "IndexedDB persistence footprint",
		});

		const statusBar = DomBuilder.el(
			"div",
			{
				testId: "studio-status-bar",
				className: "aqua-statusbar font-mono text-[10px]",
			},
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-1.5" },
				this.statusCategoryEl,
				DomBuilder.el("span", { className: "text-[#8a92a0]", text: "·" }),
				this.statusTargetEl,
				DomBuilder.el("span", { className: "text-[#8a92a0]", text: "·" }),
				this.statusSelEl,
				this.statusCoordsSepEl,
				this.statusCoordsEl,
				this.statusAnglesSepEl,
				this.statusAnglesEl,
				this.statusProgressSepEl,
				this.statusProgressEl,
			),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-2" },
				this.statusZipEl,
				this.statusMemoryEl,
				this.statusIdbEl,
			),
		);

		// 8. Studio Modal Dialogs (Open, Save As, Asset Wizard, Import, Export, Shortcuts, About)
		this.dialogHost = new StudioMenuDialogHost({
			onOpenTarget: (targetWs, itemId, categoryPath, subCategory) => {
				this.handleOpenTargetFromDialog(targetWs, itemId, categoryPath, subCategory);
			},
			onConfirmSaveAs: (normalizedPath, displayName) => {
				return this.handleConfirmSaveAsFromDialog(normalizedPath, displayName);
			},
			onImportZipFile: async (file) => this.handleImportZipFile(file),
			onRefreshStudio: () => {
				this.opts.onBundleImported?.();
				this.syncSummaryAndMetadata();
			},
			onSetStatus: (text, isWarn) => {
				this.zipStatus = { text, isWarn };
				this.syncBannersAndStatusBar();
			},
		});

		this.root = DomBuilder.el(
			"div",
			{
				hidden: true,
				testId: "developer-editor-modal",
				role: "dialog",
				ariaLabel: "Developer Studio",
				attrs: { "aria-modal": "true" },
				className: "studio-shell pointer-events-auto fixed inset-0 z-50 flex flex-col",
			},
			this.menuBarEl,
			topDockBar,
			this.toolStripEl,
			this.replaceWarningBannerEl,
			this.zipStatusBannerEl,
			this.settingsPopoverEl,
			workspaceHost,
			statusBar,
			this.dialogHost.root,
		);

		// Subscriptions
		this.unsubs.push(
			this.historyManager.subscribe((snap) => {
				this.historySnapshot = snap;
				this.syncHistoryUi();
			}),
		);
		this.unsubs.push(
			LargeDataAllocator.getShared().subscribe((stats) => {
				this.allocStats = stats;
				this.syncBannersAndStatusBar();
			}),
		);
		this.unsubs.push(
			IndexedDbContentStore.subscribe(() => {
				this.idbStatus = IndexedDbContentStore.getStatus();
				this.syncSummaryAndMetadata();
				this.syncBannersAndStatusBar();
			}),
		);
		this.unsubs.push(
			EditorSettings.subscribe(() => {
				this.editorSettings = EditorSettings.get();
				this.syncSettingsUi();
				this.syncToolStrip();
			}),
		);
		this.unsubs.push(
			KeybindManager.subscribe(() => {
				this.activeKeybindGroup = KeybindManager.getActiveGroupId();
				this.syncToolStrip();
			}),
		);

		this.onWindowMouseDown = (ev: MouseEvent) => {
			if (!this.isOpen || !this.openMenu) return;
			if (!this.menuBarEl.contains(ev.target as Node)) {
				this.closeTopMenu();
			}
		};
		this.onWindowKeyDown = (ev: KeyboardEvent) => {
			if (!this.isOpen) return;
			if (ev.key === "F10") {
				ev.preventDefault();
				ev.stopPropagation();
				this.showEditorSettings = !this.showEditorSettings;
				this.syncSettingsUi();
				return;
			}
			if (ev.key === "Escape") {
				if (this.openMenu) {
					ev.preventDefault();
					ev.stopPropagation();
					this.closeTopMenu();
					return;
				}
				if (!this.dialogHost.root.hidden) {
					ev.preventDefault();
					ev.stopPropagation();
					this.dialogHost.close();
					return;
				}
				if (this.showHistoryStack) {
					ev.preventDefault();
					ev.stopPropagation();
					this.showHistoryStack = false;
					this.syncHistoryUi();
					return;
				}
			}
			const mod = ev.ctrlKey || ev.metaKey;
			if (!mod || ev.altKey) return;
			const k = ev.key.toLowerCase();
			if (k === "z" && !ev.shiftKey) {
				if (this.historyManager.canUndo()) {
					ev.preventDefault();
					ev.stopPropagation();
					this.handleGlobalUndo();
				}
			} else if ((k === "z" && ev.shiftKey) || (k === "y" && !ev.shiftKey)) {
				if (this.historyManager.canRedo()) {
					ev.preventDefault();
					ev.stopPropagation();
					this.handleGlobalRedo();
				}
			}
		};
		window.addEventListener("mousedown", this.onWindowMouseDown);
		window.addEventListener("keydown", this.onWindowKeyDown, true);

		this.syncAllUi();
	}

	private mountWorkspaces(houseId: string): void {
		this.houseWorkspace?.dispose();
		this.partsWorkspace?.dispose();
		this.assetsWorkspace?.dispose();
		this.missionsWorkspace?.dispose();
		this.routinesWorkspace?.dispose();
		this.baseGameWorkspace?.dispose();

		this.houseWorkspace = new HouseGeometryWorkspace({
			mode: this.workspace === "navmesh" ? "navmesh" : "house",
			initialHouseId: houseId,
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "house" || this.workspace === "navmesh") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onHouseSaved: (b) => {
				this.syncSummaryAndMetadata();
				this.opts.onHouseSaved(b);
			},
		});
		this.partsWorkspace = new PartAssetWorkspace({
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "parts") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onPartSaved: (id) => {
				this.syncSummaryAndMetadata();
				this.opts.onPartSaved(id);
			},
		});
		this.assetsWorkspace = new AssetLibraryWorkspace({
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "assets") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onAssetsChanged: () => {
				this.syncSummaryAndMetadata();
				this.opts.onBundleImported?.();
			},
			onUiSaved: () => {
				this.syncSummaryAndMetadata();
				this.opts.onUiSaved?.();
			},
		});
		this.missionsWorkspace = new MissionEditorWorkspace({
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "missions") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onMissionSaved: (id) => {
				this.syncSummaryAndMetadata();
				this.opts.onMissionSaved(id);
			},
			onPlaytestMission: this.opts.onPlaytestMission,
		});
		this.routinesWorkspace = new SubroutineEditorWorkspace({
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "routines") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onRoutineSaved: (id) => {
				this.syncSummaryAndMetadata();
				this.opts.onRoutineSaved?.(id);
			},
		});
		this.baseGameWorkspace = new BaseGameEditorWorkspace({
			history: this.historyManager,
			onStatusChange: (s) => {
				if (this.workspace === "baseGameEditor") {
					this.statusInfo = s;
					this.syncBannersAndStatusBar();
				}
			},
			onOverridesSaved: () => {
				this.syncSummaryAndMetadata();
				this.opts.onBundleImported?.();
			},
		});

		this.houseSlot.replaceChildren(this.houseWorkspace.root);
		this.partsSlot.replaceChildren(this.partsWorkspace.root);
		this.assetsSlot.replaceChildren(this.assetsWorkspace.root);
		this.missionsSlot.replaceChildren(this.missionsWorkspace.root);
		this.routinesSlot.replaceChildren(this.routinesWorkspace.root);
		this.baseGameSlot.replaceChildren(this.baseGameWorkspace.root);
	}

	public setOpen(open: boolean, activeHouseId?: string): void {
		if (this.disposed) return;
		this.isOpen = open;
		this.root.hidden = !open;
		if (open) {
			if (activeHouseId && activeHouseId !== this.lastSyncedGameHouseId) {
				this.lastSyncedGameHouseId = activeHouseId;
				this.houseWorkspace.openHouseId(activeHouseId);
			}
			this.syncWorkspaceVisibilityAndActiveState();
			this.syncAllUi();
		} else {
			this.closeTopMenu();
			this.dialogHost.close();
			this.houseWorkspace.setActive(false);
			this.partsWorkspace.setActive(false);
			this.assetsWorkspace.setActive(false);
			this.missionsWorkspace.setActive(false);
			this.routinesWorkspace.setActive(false);
			this.baseGameWorkspace.setActive(false);
		}
	}

	private getControllerForWorkspace(
		ws: StudioBridgeTypes.StudioWorkspaceId,
	): StudioUiTypes.StudioWorkspaceController {
		switch (ws) {
			case "house":
			case "navmesh":
				return this.houseWorkspace;
			case "parts":
				return this.partsWorkspace;
			case "assets":
				return this.assetsWorkspace;
			case "missions":
				return this.missionsWorkspace;
			case "routines":
				return this.routinesWorkspace;
			case "baseGameEditor":
				return this.baseGameWorkspace;
		}
	}

	private getBridgeForWorkspace(
		ws: StudioBridgeTypes.StudioWorkspaceId,
	): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.getControllerForWorkspace(ws).getHandle();
	}

	private getActiveBridge(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.getBridgeForWorkspace(this.workspace);
	}

	private switchWorkspace(ws: StudioBridgeTypes.StudioWorkspaceId): void {
		this.workspace = ws;
		if (ws === "house" || ws === "navmesh") {
			this.houseWorkspace.setMode(ws === "navmesh" ? "navmesh" : "house");
		}
		this.syncWorkspaceVisibilityAndActiveState();
		const st = this.getActiveBridge()?.getStatus();
		if (st) {
			this.statusInfo = st;
		}
		this.syncAllUi();
	}

	private syncWorkspaceVisibilityAndActiveState(): void {
		const isHouseOrNav = this.workspace === "house" || this.workspace === "navmesh";
		this.houseSlot.hidden = !isHouseOrNav;
		this.partsSlot.hidden = this.workspace !== "parts";
		this.assetsSlot.hidden = this.workspace !== "assets";
		this.missionsSlot.hidden = this.workspace !== "missions";
		this.routinesSlot.hidden = this.workspace !== "routines";
		this.baseGameSlot.hidden = this.workspace !== "baseGameEditor";

		this.houseWorkspace.setActive(this.isOpen && isHouseOrNav);
		this.partsWorkspace.setActive(this.isOpen && this.workspace === "parts");
		this.assetsWorkspace.setActive(this.isOpen && this.workspace === "assets");
		this.missionsWorkspace.setActive(this.isOpen && this.workspace === "missions");
		this.routinesWorkspace.setActive(this.isOpen && this.workspace === "routines");
		this.baseGameWorkspace.setActive(this.isOpen && this.workspace === "baseGameEditor");

		if (this.workspace === "missions" || this.workspace === "routines") {
			KeybindManager.setActiveGroup("mission_editor");
		} else if (this.workspace === "parts") {
			KeybindManager.setActiveGroup("part_editor");
		} else {
			KeybindManager.setActiveGroup("house_editor");
		}
		this.activeKeybindGroup = KeybindManager.getActiveGroupId();
	}

	private handleWorkspaceTabClick(ws: StudioBridgeTypes.StudioWorkspaceId): void {
		const match = this.documentTabs.find((t) => t.workspace === ws);
		if (match) {
			this.activeTabId = match.id;
		}
		this.switchWorkspace(ws);
	}

	private openOrFocusTab(
		ws: StudioBridgeTypes.StudioWorkspaceId,
		itemId: string,
		categoryPath: string,
		title?: string,
	): void {
		const existing = this.documentTabs.find(
			(t) => t.workspace === ws && (t.itemId === itemId || t.categoryPath === categoryPath),
		);
		if (existing) {
			this.activeTabId = existing.id;
		} else {
			const tabId = `doc_${ws}_${itemId}_${Date.now().toString(36).slice(-4)}`;
			this.activeTabId = tabId;
			this.documentTabs.push({
				id: tabId,
				title: title ?? itemId,
				workspace: ws,
				itemId,
				categoryPath,
			});
		}
		this.switchWorkspace(ws);
	}

	private handleCloseDocumentTab(tabId: string): void {
		if (this.documentTabs.length <= 1) return;
		const idx = this.documentTabs.findIndex((t) => t.id === tabId);
		this.documentTabs = this.documentTabs.filter((t) => t.id !== tabId);
		if (this.activeTabId === tabId) {
			const fallback = this.documentTabs[Math.max(0, idx - 1)] ?? this.documentTabs[0];
			if (fallback) {
				this.activeTabId = fallback.id;
				this.switchWorkspace(fallback.workspace);
				return;
			}
		}
		this.syncDocTabs();
	}

	private handleTriggerGlobalTool(tool: GlobalStudioToolDef): void {
		if (!tool.availableIn.includes(this.workspace)) return;
		if (tool.switchToWorkspace && tool.switchToWorkspace !== this.workspace) {
			this.switchWorkspace(tool.switchToWorkspace);
		}
		this.activeStudioTool = tool.id;
		this.toolSeq += 1;
		if (this.workspace === "house" || this.workspace === "navmesh") {
			this.houseWorkspace.applyExternalTool(tool.id);
		} else if (this.workspace === "parts") {
			this.partsWorkspace.setExternalToolCmd(tool.id, this.toolSeq);
		}
		this.syncToolStrip();
	}

	private handleGlobalUndo(): void {
		const entry = this.historyManager.undo();
		if (entry && entry.tab !== this.workspace) {
			this.switchWorkspace(entry.tab);
		}
	}

	private handleGlobalRedo(): void {
		const entry = this.historyManager.redo();
		if (entry && entry.tab !== this.workspace) {
			this.switchWorkspace(entry.tab);
		}
	}

	private toggleTopMenu(id: TopMenuId, anchorParent: HTMLElement, forceOpen = false): void {
		if (!forceOpen && this.openMenu === id) {
			this.closeTopMenu();
			return;
		}
		this.openMenu = id;
		this.showFileNewSubmenu = false;
		anchorParent.appendChild(this.menuDropdownEl);
		this.menuDropdownEl.hidden = false;
		this.menuDropdownEl.dataset.testid = `menu-${id}-dropdown`;
		this.renderMenuDropdown(id);
		this.syncMenuButtons();
	}

	private closeTopMenu(): void {
		this.openMenu = null;
		this.showFileNewSubmenu = false;
		this.menuDropdownEl.hidden = true;
		this.menuDropdownEl.replaceChildren();
		this.syncMenuButtons();
	}

	private renderMenuDropdown(id: TopMenuId): void {
		const makeMenuRow = (
			label: string,
			opts: {
				icon?: string;
				shortcut?: string;
				testId?: string;
				disabled?: boolean;
				danger?: boolean;
				checked?: boolean;
				hasSubmenu?: boolean;
				onClick: (ev: MouseEvent) => void;
			},
		): HTMLButtonElement => {
			return DomBuilder.el(
				"button",
				{
					type: "button",
					testId: opts.testId,
					disabled: opts.disabled,
					className: `aqua-menu-item ${opts.danger ? "text-[#b91c1c]" : ""}`.trim(),
					onClick: opts.onClick,
				},
				DomBuilder.el(
					"span",
					{ className: "inline-flex items-center gap-1.5" },
					opts.icon ? AquaIcons.create(opts.icon, "h-3 w-3 shrink-0") : null,
					DomBuilder.el("span", { text: label }),
				),
				opts.hasSubmenu
					? AquaIcons.create("chevron-right", "h-3 w-3 shrink-0")
					: opts.checked
						? AquaIcons.create("check", "h-3 w-3 shrink-0 text-[#1d5fd1]")
						: opts.shortcut
							? DomBuilder.el("span", { className: "aqua-shortcut", text: opts.shortcut })
							: null,
			);
		};

		DomBuilder.replaceWithFragment(this.menuDropdownEl, (f) => {
			if (id === "file") {
				const newWrap = DomBuilder.el("div", { className: "relative" });
				const submenuEl = DomBuilder.el(
					"div",
					{
						hidden: true,
						testId: "menu-file-new-submenu",
						className: "aqua-menu-dropdown absolute left-full top-0 min-w-[170px]",
					},
					makeMenuRow("Map", {
						icon: "map",
						testId: "menu-new-map",
						onClick: () => this.handleMenuFileNew("map"),
					}),
					makeMenuRow("Part", {
						icon: "cpu",
						testId: "menu-new-part",
						onClick: () => this.handleMenuFileNew("part"),
					}),
					makeMenuRow("Mesh", {
						icon: "cube",
						testId: "menu-new-mesh",
						onClick: () => this.handleMenuFileNew("mesh"),
					}),
					makeMenuRow("Asset…", {
						icon: "folder",
						testId: "menu-new-asset",
						onClick: () => this.handleMenuFileNew("asset"),
					}),
					makeMenuRow("Mission", {
						icon: "check",
						testId: "menu-new-mission",
						onClick: () => this.handleMenuFileNew("mission"),
					}),
					makeMenuRow("Routine", {
						icon: "code",
						testId: "menu-new-routine",
						onClick: () => this.handleMenuFileNew("routine"),
					}),
				);
				const newBtn = makeMenuRow("New", {
					icon: "plus",
					testId: "menu-file-new",
					hasSubmenu: true,
					onClick: (ev) => {
						ev.stopPropagation();
						this.showFileNewSubmenu = !this.showFileNewSubmenu;
						submenuEl.hidden = !this.showFileNewSubmenu;
					},
				});
				newWrap.addEventListener("mouseenter", () => {
					this.showFileNewSubmenu = true;
					submenuEl.hidden = false;
				});
				newWrap.addEventListener("mouseleave", () => {
					this.showFileNewSubmenu = false;
					submenuEl.hidden = true;
				});
				newWrap.append(newBtn, submenuEl);
				f.appendChild(newWrap);

				f.appendChild(
					makeMenuRow("Open…", {
						icon: "folder",
						testId: "menu-file-open",
						onClick: () => {
							this.closeTopMenu();
							this.dialogHost.open({
								kind: "open",
								initialCategory: resolveExpectedCategory(this.workspace, this.statusInfo.categoryPath),
							});
						},
					}),
				);
				f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				f.appendChild(
					makeMenuRow("Save", {
						icon: "save",
						testId: "menu-file-save",
						shortcut: "Ctrl+S",
						onClick: () => this.handleMenuFileSave(),
					}),
				);
				f.appendChild(
					makeMenuRow("Save As…", {
						icon: "save",
						testId: "menu-file-save-as",
						onClick: () => this.handleMenuFileSaveAs(),
					}),
				);
				f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				f.appendChild(
					makeMenuRow("Import…", {
						icon: "upload",
						testId: "menu-file-import",
						onClick: () => {
							this.closeTopMenu();
							this.dialogHost.open({ kind: "import_file" });
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Export…", {
						icon: "download",
						testId: "menu-file-export",
						onClick: () => this.handleMenuFileExport(),
					}),
				);
				f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				f.appendChild(
					makeMenuRow("Exit Developer Editor", {
						icon: "close",
						shortcut: "Shift=Title",
						testId: "menu-file-exit",
						danger: true,
						onClick: (ev) => this.handleMenuExit(ev),
					}),
				);
			} else if (id === "edit") {
				const bridge = this.getActiveBridge();
				const hasSel = bridge?.hasSelection() ?? false;
				const selLabel = bridge?.getSelectionLabel() || "Selection";
				f.appendChild(
					makeMenuRow("Undo", {
						icon: "undo",
						shortcut: "Ctrl+Z",
						testId: "menu-edit-undo",
						disabled: !this.historySnapshot.canUndo,
						onClick: () => {
							this.closeTopMenu();
							this.handleGlobalUndo();
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Redo", {
						icon: "redo",
						shortcut: "Ctrl+Y",
						testId: "menu-edit-redo",
						disabled: !this.historySnapshot.canRedo,
						onClick: () => {
							this.closeTopMenu();
							this.handleGlobalRedo();
						},
					}),
				);
				f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				f.appendChild(
					makeMenuRow("Cut", {
						icon: "scissors",
						testId: "menu-edit-cut",
						disabled: !hasSel,
						onClick: () => {
							this.closeTopMenu();
							const clip = this.getActiveBridge()?.cutSelection();
							if (clip) {
								this.clipboard = clip;
								this.zipStatus = { text: `Cut: ${clip.label}` };
								this.syncBannersAndStatusBar();
							}
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Copy", {
						icon: "copy",
						testId: "menu-edit-copy",
						disabled: !hasSel,
						onClick: () => {
							this.closeTopMenu();
							const clip = this.getActiveBridge()?.copySelection();
							if (clip) {
								this.clipboard = clip;
								this.zipStatus = { text: `Copied: ${clip.label}` };
								this.syncBannersAndStatusBar();
							}
						},
					}),
				);
				f.appendChild(
					makeMenuRow(this.clipboard ? `Paste (${this.clipboard.label})` : "Paste", {
						icon: "document",
						testId: "menu-edit-paste",
						disabled: !this.clipboard,
						onClick: () => {
							this.closeTopMenu();
							const ok = this.getActiveBridge()?.pasteClipboard(this.clipboard);
							if (ok && this.clipboard) {
								this.zipStatus = { text: `Pasted: ${this.clipboard.label}` };
								this.syncBannersAndStatusBar();
							}
						},
					}),
				);
				if (hasSel) {
					f.appendChild(
						DomBuilder.el("div", {
							testId: "menu-edit-selection-divider",
							className: "aqua-divider-h",
						}),
					);
					f.appendChild(
						makeMenuRow(`Duplicate (${selLabel})`, {
							icon: "copy",
							testId: "menu-edit-duplicate",
							onClick: () => {
								this.closeTopMenu();
								this.getActiveBridge()?.duplicateSelection();
							},
						}),
					);
					f.appendChild(
						makeMenuRow(`Delete (${selLabel})`, {
							icon: "trash",
							testId: "menu-edit-delete",
							danger: true,
							onClick: () => {
								this.closeTopMenu();
								this.getActiveBridge()?.deleteSelection();
							},
						}),
					);
				}
			} else if (id === "view") {
				const bridge = this.getActiveBridge();
				const viewOpts = bridge?.getViewOptions() ?? [];
				for (const opt of viewOpts) {
					f.appendChild(
						makeMenuRow(opt.label, {
							checked: Boolean(opt.checked),
							onClick: () => {
								this.closeTopMenu();
								this.getActiveBridge()?.toggleViewOption(opt.id);
							},
						}),
					);
				}
				if (viewOpts.length > 0) {
					f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				}
				f.appendChild(
					makeMenuRow("Show Grid", {
						checked: this.editorSettings.gridVisible,
						onClick: () => {
							EditorSettings.update({ gridVisible: !this.editorSettings.gridVisible });
							this.renderMenuDropdown("view");
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Dropdown Asset Previews", {
						checked: this.editorSettings.showDropdownPreviews,
						onClick: () => {
							EditorSettings.update({
								showDropdownPreviews: !this.editorSettings.showDropdownPreviews,
							});
							this.renderMenuDropdown("view");
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Bitmap Pixel Font", {
						checked: this.editorSettings.useBitmapPixelFont,
						onClick: () => {
							EditorSettings.update({
								useBitmapPixelFont: !this.editorSettings.useBitmapPixelFont,
							});
							this.renderMenuDropdown("view");
						},
					}),
				);
			} else if (id === "tools") {
				f.appendChild(
					makeMenuRow("Preferences / Settings…", {
						icon: "settings",
						shortcut: "F10",
						onClick: () => {
							this.closeTopMenu();
							this.showEditorSettings = !this.showEditorSettings;
							this.syncSettingsUi();
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Global Action History Stack", {
						icon: "sliders",
						onClick: () => {
							this.closeTopMenu();
							this.showHistoryStack = !this.showHistoryStack;
							this.syncHistoryUi();
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Large Data Allocator Report…", {
						icon: "cpu",
						testId: "menu-tools-allocator",
						onClick: () => {
							this.closeTopMenu();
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
						},
					}),
				);
				f.appendChild(DomBuilder.el("div", { className: "aqua-divider-h" }));
				f.appendChild(
					makeMenuRow("Export Content Package (.zip)…", {
						icon: "zip",
						onClick: () => {
							this.closeTopMenu();
							this.handleExportZip();
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Export Core Asset Pack (.zip)…", {
						icon: "cube",
						onClick: () => {
							this.closeTopMenu();
							this.handleExportCorePackZip();
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Base Game Asset References", {
						icon: "sliders",
						onClick: () => {
							this.closeTopMenu();
							this.handleWorkspaceTabClick("baseGameEditor");
						},
					}),
				);
			} else if (id === "help") {
				f.appendChild(
					makeMenuRow(`Engine ${ENGINE_VERSION} Reference`, {
						icon: "help",
						testId: "menu-help-reference",
						onClick: () => {
							this.closeTopMenu();
							DialogViewspaceStore.reportInfo(
								`Repairman Engine ${ENGINE_VERSION} Studio`,
								"Transforms: [G] Move · [R] Rotate · [S] Scale · [Ctrl+Z]/[Ctrl+Y] Global Undo/Redo · [F10] Preferences · Shift+Click Exit returns to Title.",
								"Content packages use index.json, checksums.json, and categorized Maps/, Parts/, Meshes/, Textures/, Materials/, Audio/, Missions/, Routines/, UIs/, Other/ folders.",
								"Reference",
							);
						},
					}),
				);
				f.appendChild(
					makeMenuRow("Keyboard Shortcuts…", {
						icon: "sliders",
						onClick: () => {
							this.closeTopMenu();
							this.dialogHost.open({ kind: "shortcuts" });
						},
					}),
				);
				f.appendChild(
					makeMenuRow("About Repairman Studio…", {
						icon: "wrench",
						onClick: () => {
							this.closeTopMenu();
							this.dialogHost.open({ kind: "about" });
						},
					}),
				);
			}
		});
	}

	private handleMenuFileNew(kind: "map" | "part" | "mesh" | "asset" | "mission" | "routine"): void {
		this.closeTopMenu();
		if (kind === "asset") {
			this.dialogHost.open({ kind: "asset_wizard" });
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
			this.opts.onBundleImported?.();
			this.assetsWorkspace.getHandle()?.openItem(meshId, "meshes");
			this.openOrFocusTab("assets", meshId, `Meshes/${meshId}`, `Mesh: ${meshId}`);
			this.zipStatus = { text: `Created Mesh asset "${meshId}" in Meshes/.` };
			this.syncSummaryAndMetadata();
			this.syncBannersAndStatusBar();
			return;
		}
		const targetWs: StudioBridgeTypes.StudioWorkspaceId =
			kind === "map"
				? "house"
				: kind === "part"
					? "parts"
					: kind === "mission"
						? "missions"
						: "routines";
		const bridge = this.getBridgeForWorkspace(targetWs);
		bridge?.createNew(kind);
		const st = bridge?.getStatus();
		if (st) {
			this.statusInfo = st;
			this.openOrFocusTab(targetWs, st.itemId, st.categoryPath, `${st.targetKind}: ${st.itemId}`);
		} else {
			this.switchWorkspace(targetWs);
		}
	}

	private handleMenuFileSave(): void {
		this.closeTopMenu();
		const bridge = this.getActiveBridge();
		if (!bridge) return;
		const res = bridge.save();
		if (res.needsSaveAs) {
			const st = bridge.getStatus();
			const expectedCategory = res.category ?? resolveExpectedCategory(this.workspace, st.categoryPath);
			this.dialogHost.open({
				kind: "save_as",
				expectedCategory,
				defaultPath: `${expectedCategory}/${res.defaultName ?? st.itemId ?? "untitled"}`,
				defaultName: res.defaultName ?? st.itemId,
			});
			return;
		}
		if (res.ok) {
			this.zipStatus = { text: res.message ?? `Saved ${res.savedId ?? "item"}.` };
			this.syncSummaryAndMetadata();
		} else {
			this.zipStatus = { text: res.message ?? "Save failed.", isWarn: true };
			DialogViewspaceStore.reportWarning(
				"Save Failed",
				res.message ?? "Could not save item.",
				undefined,
				"Studio",
			);
		}
		this.syncBannersAndStatusBar();
	}

	private handleMenuFileSaveAs(): void {
		this.closeTopMenu();
		const bridge = this.getActiveBridge();
		const st = bridge?.getStatus();
		const expectedCategory = resolveExpectedCategory(this.workspace, st?.categoryPath);
		const fallbackPath =
			st?.categoryPath && st.categoryPath.startsWith(`${expectedCategory}/`)
				? st.categoryPath
				: `${expectedCategory}/${st?.itemId || "new_item"}`;
		this.dialogHost.open({
			kind: "save_as",
			expectedCategory,
			defaultPath: fallbackPath,
			defaultName: st?.itemId,
		});
	}

	private handleMenuFileExport(): void {
		this.closeTopMenu();
		const payload = this.getActiveBridge()?.exportContent();
		if (!payload) {
			this.handleExportZip();
			return;
		}
		this.dialogHost.open({
			kind: "export_file",
			defaultFilename: payload.defaultFilename,
			content: payload.content,
			mimeType: payload.mimeType,
		});
	}

	private handleMenuExit(ev: MouseEvent): void {
		this.closeTopMenu();
		if (ev.shiftKey && this.opts.onExitToTitle) {
			this.opts.onExitToTitle();
			return;
		}
		this.opts.onClose();
	}

	private handleOpenTargetFromDialog(
		targetWs: StudioBridgeTypes.StudioWorkspaceId,
		itemId: string,
		categoryPath: string,
		subCategory?: string,
	): void {
		const bridge = this.getBridgeForWorkspace(targetWs);
		bridge?.openItem(itemId, subCategory);
		const st = bridge?.getStatus();
		if (st) {
			this.statusInfo = st;
		}
		this.openOrFocusTab(targetWs, itemId, categoryPath, categoryPath);
	}

	private handleConfirmSaveAsFromDialog(
		normalizedPath: string,
		displayName: string,
	): { ok: boolean; error?: string } {
		const bridge = this.getActiveBridge();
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
		this.zipStatus = { text: `Saved to ${res.savedPath ?? normalizedPath}.` };
		const st = bridge.getStatus();
		this.statusInfo = st;
		this.syncSummaryAndMetadata();
		this.syncBannersAndStatusBar();
		return { ok: true };
	}

	private triggerZipDownload(bytes: Uint8Array, filename: string): void {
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
	}

	private handleExportZip(): void {
		try {
			const bundle = DeveloperContentStore.loadBundle();
			const summary = DeveloperContentStore.getSummary();
			const bakedObjs = ElectricalCatalog.exportAllBakedObjs();
			const bytes = ZipArchiveCodec.exportBundleToZipBytes(bundle, bakedObjs, {
				packageType: this.exportMode,
			});
			this.triggerZipDownload(
				bytes,
				`grandma-studio-${this.exportMode}-${new Date().toISOString().slice(0, 10)}.zip`,
			);
			this.zipStatus = {
				text: `Exported [${this.exportMode}] ZIP (${Object.keys(bakedObjs).length} baked OBJs, ${summary.partCount} parts, ${summary.houseCount} maps, ${summary.routineCount} routines).`,
			};
		} catch (err) {
			this.zipStatus = {
				text: `ZIP export failed: ${err instanceof Error ? err.message : "unknown error"}`,
				isWarn: true,
			};
		}
		this.syncBannersAndStatusBar();
	}

	private handleExportCorePackZip(): void {
		try {
			const bundle = DeveloperContentStore.loadBundle();
			const bakedObjs = ElectricalCatalog.exportAllBakedObjs();
			const stats = ElectricalCatalog.getStartupBakeStats();
			const bytes = ZipArchiveCodec.exportCoreBundleToZipBytes(bundle, bakedObjs, {
				packageType: this.exportMode,
			});
			this.triggerZipDownload(
				bytes,
				`grandma-core-pack-${this.exportMode}-${new Date().toISOString().slice(0, 10)}.zip`,
			);
			this.zipStatus = {
				text: `Exported Full Core Asset Pack [${this.exportMode}] ZIP (${stats.length} parts, builtins + custom assets, overrides & baked OBJs).`,
			};
		} catch (err) {
			this.zipStatus = {
				text: `Core Pack ZIP export failed: ${err instanceof Error ? err.message : "unknown error"}`,
				isWarn: true,
			};
		}
		this.syncBannersAndStatusBar();
	}

	private async handleImportZipFile(file: File | null): Promise<void> {
		if (!file) return;
		try {
			const buffer = await file.arrayBuffer();
			const res = ZipArchiveCodec.importBundleFromZipBytes(
				new Uint8Array(buffer),
				DeveloperContentStore.loadBundle(),
			);
			if (!res.ok) {
				this.zipStatus = {
					text: `ZIP import failed: ${res.warnings.join("; ") || "invalid archive"}`,
					isWarn: true,
				};
				this.syncBannersAndStatusBar();
				return;
			}
			DeveloperContentStore.saveBundle(res.bundle);
			ElectricalCatalog.reloadRegistry();
			this.mountWorkspaces(this.lastSyncedGameHouseId);
			this.syncWorkspaceVisibilityAndActiveState();
			this.opts.onBundleImported?.();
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
			this.zipStatus = {
				text: `Imported ZIP: ${res.importedParts} parts, ${res.importedHouses} maps, ${res.importedMissions} missions, ${res.importedRoutines} routines, ${importedAssetsCount} assets, ${res.importedBakedObjs} OBJs.${crcNote}${replaceNote}`,
				isWarn: Boolean((res.checksumMismatches && res.checksumMismatches > 0) || res.warnings.length > 0),
			};
		} catch (err) {
			this.zipStatus = {
				text: `ZIP import error: ${err instanceof Error ? err.message : "read error"}`,
				isWarn: true,
			};
		} finally {
			this.zipInput.value = "";
			this.syncAllUi();
		}
	}

	private handleResetCustomContent(): void {
		this.opts.onClearCustomContent();
		this.lastSyncedGameHouseId = "house0";
		this.mountWorkspaces("house0");
		this.syncWorkspaceVisibilityAndActiveState();
		this.zipStatus = { text: "Cleared custom IndexedDB/local content and mod overrides." };
		this.syncAllUi();
	}

	private syncAllUi(): void {
		this.syncMenuButtons();
		this.syncWorkspaceTabs();
		this.syncDocTabs();
		this.syncHistoryUi();
		this.syncSettingsUi();
		this.syncToolStrip();
		this.syncSummaryAndMetadata();
		this.syncBannersAndStatusBar();
	}

	private syncMenuButtons(): void {
		for (const [id, btn] of this.menuButtons) {
			btn.classList.toggle("is-active", this.openMenu === id);
		}
	}

	private syncWorkspaceTabs(): void {
		for (const [id, btn] of this.wsTabButtons) {
			btn.classList.toggle("is-active", this.workspace === id);
		}
	}

	private syncDocTabs(): void {
		DomBuilder.replaceWithFragment(this.docTabsEl, (f) => {
			for (const dt of this.documentTabs) {
				const isCurrent = dt.id === this.activeTabId && this.workspace === dt.workspace;
				const titleBtn = DomBuilder.el("button", {
					type: "button",
					title: dt.categoryPath,
					text: dt.title,
					className: "max-w-[110px] truncate font-mono",
					onClick: () => {
						this.activeTabId = dt.id;
						this.switchWorkspace(dt.workspace);
					},
				});
				const closeBtn =
					this.documentTabs.length > 1
						? DomBuilder.el(
								"button",
								{
									type: "button",
									title: "Close tab",
									className: "opacity-75 hover:opacity-100",
									onClick: () => this.handleCloseDocumentTab(dt.id),
								},
								AquaIcons.create("close", "h-2.5 w-2.5"),
							)
						: null;
				f.appendChild(
					DomBuilder.el(
						"div",
						{
							testId: `studio-doc-tab-${dt.id}`,
							className: `studio-doc-tab ${isCurrent ? "is-active" : ""}`.trim(),
						},
						titleBtn,
						closeBtn,
					),
				);
			}
		});
	}

	private syncHistoryUi(): void {
		const snap = this.historySnapshot;
		this.undoBtn.disabled = !snap.canUndo;
		this.undoBtn.title = snap.undoLabel ? `Undo: ${snap.undoLabel} (Ctrl+Z)` : "Nothing to undo";
		this.redoBtn.disabled = !snap.canRedo;
		this.redoBtn.title = snap.redoLabel ? `Redo: ${snap.redoLabel} (Ctrl+Shift+Z)` : "Nothing to redo";
		DomBuilder.setText(this.historyStackTextEl, `${snap.undoCount}/${snap.redoCount}`);
		this.historyStackBtn.classList.toggle("is-active", this.showHistoryStack);
		this.historyPopoverEl.hidden = !this.showHistoryStack;

		if (this.showHistoryStack) {
			DomBuilder.replaceWithFragment(this.historyListEl, (f) => {
				if (snap.undoStack.length === 0 && snap.redoStack.length === 0) {
					f.appendChild(
						DomBuilder.el("div", {
							className: "py-1 text-center text-[10px] text-[#6b7280]",
							text: "No actions recorded yet.",
						}),
					);
					return;
				}
				for (const item of snap.redoStack.slice().reverse()) {
					f.appendChild(
						DomBuilder.el(
							"div",
							{ className: "studio-row cursor-default opacity-55 line-through" },
							DomBuilder.el("span", { className: "truncate", text: item.label }),
							DomBuilder.el("span", { className: "studio-chip", text: item.tab }),
						),
					);
				}
				snap.undoStack.forEach((item, idx) => {
					f.appendChild(
						DomBuilder.el(
							"div",
							{
								className: `studio-row cursor-default ${idx === 0 ? "is-active" : ""}`.trim(),
							},
							DomBuilder.el("span", { className: "truncate", text: item.label }),
							DomBuilder.el("span", { className: "studio-chip", text: item.tab }),
						),
					);
				});
			});
		}
	}

	private syncSettingsUi(): void {
		const s = this.editorSettings;
		if (s.useBitmapPixelFont) {
			BitmapPixelFont.ensureInstalled();
		}
		this.root.classList.toggle("studio-bitmap-font", s.useBitmapPixelFont);
		this.root.style.setProperty("--studio-ui-scale", String(s.uiScale));
		this.root.style.zoom = String(s.uiScale);

		this.settingsBtn.classList.toggle("is-active", this.showEditorSettings);
		this.settingsPopoverEl.hidden = !this.showEditorSettings;

		this.prefDropdownPreviewsCb.checked = s.showDropdownPreviews;
		this.prefGridVisibleCb.checked = s.gridVisible;
		this.prefSnapEnabledCb.checked = s.defaultSnapEnabled;
		this.prefRotSnapInput.value = String(s.defaultRotSnapDeg);
		this.prefObjAxisSelect.value = s.preferredObjUpAxis;
		this.prefObjScaleInput.value = String(s.preferredObjScale);
		this.prefPixelFontCb.checked = s.useBitmapPixelFont;
		DomBuilder.setText(this.prefUiScaleLabel, `UI Scale (${Math.round(s.uiScale * 100)}%)`);
		this.prefUiScaleRange.value = String(s.uiScale);
	}

	private syncToolStrip(): void {
		const show = WORKSPACES_WITH_TOOLBAR.has(this.workspace);
		this.toolStripEl.hidden = !show;
		if (!show) return;

		DomBuilder.replaceWithFragment(this.toolButtonsHost, (f) => {
			for (const tool of GLOBAL_STUDIO_TOOLS) {
				if (!tool.availableIn.includes(this.workspace)) continue;
				const active = this.activeStudioTool === tool.id;
				f.appendChild(
					DomBuilder.el(
						"button",
						{
							type: "button",
							testId: `studio-tool-${tool.id}`,
							title: `Activate ${tool.label}`,
							className: `aqua-seg-btn aqua-btn-xs font-semibold ${active ? "is-active" : ""}`.trim(),
							onClick: () => this.handleTriggerGlobalTool(tool),
						},
						AquaIcons.create(tool.icon, "h-3 w-3"),
						DomBuilder.el("span", { text: tool.label }),
					),
				);
			}
		});

		const s = this.editorSettings;
		DomBuilder.setText(
			this.toolSnapReadoutEl,
			`Snap: ${s.defaultSnapEnabled ? `${s.defaultSnapStep}m` : "OFF"} / ${s.defaultRotSnapDeg}°`,
		);
		DomBuilder.setText(this.toolKeybindReadoutEl, this.activeKeybindGroup);
	}

	private syncSummaryAndMetadata(): void {
		const summary = DeveloperContentStore.getSummary();
		const activeMeta = DeveloperContentStore.loadBundle().packageMeta;
		const assetTotal =
			(summary.textureAssetCount ?? 0) +
			(summary.materialAssetCount ?? 0) +
			(summary.meshAssetCount ?? 0) +
			(summary.soundAssetCount ?? 0);

		DomBuilder.setText(
			this.menuBarCountsEl,
			`· ${summary.houseCount}M·${summary.partCount}P·${summary.missionCount}Q·${summary.routineCount}R·${assetTotal}A`,
		);

		const hasCustom =
			summary.houseCount > 0 ||
			summary.partCount > 0 ||
			summary.missionCount > 0 ||
			summary.routineCount > 0 ||
			assetTotal > 0 ||
			(summary.bakedObjCount ?? 0) > 0 ||
			Boolean(activeMeta);
		this.resetBtn.hidden = !hasCustom;

		if (activeMeta?.replaceBaseAssets) {
			this.replaceWarningBannerEl.hidden = false;
			this.replaceWarningTextEl.replaceChildren(
				DomBuilder.el("strong", { text: `REPLACE MOD ACTIVE (${activeMeta.id}): ` }),
				DomBuilder.el("span", {
					text: "Base game textures, materials, meshes, and audio are shadowed by package contents.",
				}),
			);
			DomBuilder.setText(
				this.replaceWarningMetaEl,
				`type="replace" · CRC32 mismatches: ${activeMeta.checksumMismatches}`,
			);
		} else {
			this.replaceWarningBannerEl.hidden = true;
		}
	}

	private syncBannersAndStatusBar(): void {
		if (this.zipStatus) {
			this.zipStatusBannerEl.hidden = false;
			this.zipStatusBannerEl.className = this.zipStatus.isWarn
				? "flex items-center justify-between border-b border-[#d69614] bg-[#fef3c7] px-2 py-0.5 text-[10px] text-[#78350f]"
				: "flex items-center justify-between border-b border-[#9ab4e8] bg-[#eef4fc] px-2 py-0.5 text-[10px] text-[#1e3a8a]";
			DomBuilder.setText(this.zipStatusBannerTextEl, this.zipStatus.text);
			this.statusZipEl.hidden = false;
			this.statusZipEl.className = this.zipStatus.isWarn ? "text-[#b45309]" : "text-[#1d5fd1]";
			DomBuilder.setText(this.statusZipEl, this.zipStatus.text);
		} else {
			this.zipStatusBannerEl.hidden = true;
			this.statusZipEl.hidden = true;
		}

		const st = this.statusInfo;
		DomBuilder.setText(this.statusCategoryEl, st.categoryPath || this.workspace);
		DomBuilder.setText(this.statusTargetEl, `Target: ${st.targetKind}`);
		DomBuilder.setText(this.statusSelEl, `Sel: ${st.selectionCount}`);

		if (st.coords) {
			this.statusCoordsSepEl.hidden = false;
			this.statusCoordsEl.hidden = false;
			DomBuilder.setText(
				this.statusCoordsEl,
				`Pos [${st.coords[0].toFixed(2)}, ${st.coords[1].toFixed(2)}, ${st.coords[2].toFixed(2)}]`,
			);
		} else {
			this.statusCoordsSepEl.hidden = true;
			this.statusCoordsEl.hidden = true;
		}

		if (st.angles) {
			this.statusAnglesSepEl.hidden = false;
			this.statusAnglesEl.hidden = false;
			DomBuilder.setText(
				this.statusAnglesEl,
				`Rot [${st.angles[0].toFixed(1)}°, ${st.angles[1].toFixed(1)}°, ${st.angles[2].toFixed(1)}°]`,
			);
		} else {
			this.statusAnglesSepEl.hidden = true;
			this.statusAnglesEl.hidden = true;
		}

		if (st.progressText) {
			this.statusProgressSepEl.hidden = false;
			this.statusProgressEl.hidden = false;
			DomBuilder.setText(this.statusProgressEl, st.progressText);
		} else {
			this.statusProgressSepEl.hidden = true;
			this.statusProgressEl.hidden = true;
		}

		const allocMb = (this.allocStats.totalBytes / (1024 * 1024)).toFixed(2);
		DomBuilder.setText(
			this.statusMemoryEl,
			`Mem ${allocMb} MB (${this.allocStats.activeCount} allocs)`,
		);

		const kbStored = (this.idbStatus.storageBytesApprox / 1024).toFixed(1);
		DomBuilder.setText(
			this.statusIdbEl,
			this.idbStatus.supported
				? this.idbStatus.hydrated
					? `IDB ${kbStored}KB`
					: "IDB…"
				: "Mem/LS",
		);
	}

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.isOpen = false;
		window.removeEventListener("mousedown", this.onWindowMouseDown);
		window.removeEventListener("keydown", this.onWindowKeyDown, true);
		for (const u of this.unsubs) {
			u();
		}
		this.unsubs.length = 0;
		this.houseWorkspace.dispose();
		this.partsWorkspace.dispose();
		this.assetsWorkspace.dispose();
		this.missionsWorkspace.dispose();
		this.routinesWorkspace.dispose();
		this.baseGameWorkspace.dispose();
		this.root.remove();
	}
}
