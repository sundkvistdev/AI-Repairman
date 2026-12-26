import React, { useEffect, useMemo, useRef, useState } from "react";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../simulation/ElectricalCatalog";
import { IndexedDbContentStore } from "../storage/IndexedDbContentStore";
import { ZipArchiveCodec } from "../storage/ZipArchiveCodec";
import { KeybindManager } from "../input/KeybindManager";
import { EditorSettings } from "../editor/EditorSettings";
import { EditorSettingsTypes } from "../editor/EditorSettingsTypes";
import { HouseGeometryEditor } from "./editor/HouseGeometryEditor";
import { PartAssetEditor } from "./editor/PartAssetEditor";
import { MissionEditorPanel } from "./editor/MissionEditorPanel";
import { SubroutineEditorPanel } from "./editor/SubroutineEditorPanel";
import { AssetLibraryPanel } from "./editor/AssetLibraryPanel";
import { BaseGameEditorPanel } from "./editor/BaseGameEditorPanel";
import {
	AlertTriangle,
	Archive,
	Box,
	ClipboardList,
	Cpu,
	Database,
	Download,
	FolderOpen,
	Keyboard,
	Map as MapIcon,
	MousePointer,
	Move,
	Mountain,
	Navigation,
	RotateCw,
	Scale,
	Scissors,
	Settings2,
	Sliders,
	Sparkles,
	Trash2,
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
}

type StudioWorkspace =
	| "house"
	| "navmesh"
	| "parts"
	| "assets"
	| "missions"
	| "routines"
	| "baseGameEditor";

interface GlobalStudioToolDef {
	id: string;
	label: string;
	icon: React.FC<{ className?: string }>;
	availableIn: StudioWorkspace[];
	switchToWorkspace?: StudioWorkspace;
}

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
}) => {
	const [workspace, setWorkspace] = useState<StudioWorkspace>("house");
	const [activeStudioTool, setActiveStudioTool] = useState<string>("move");
	const [toolSeq, setToolSeq] = useState<number>(0);
	const [showEditorSettings, setShowEditorSettings] = useState<boolean>(false);
	const [editorSettings, setEditorSettings] = useState<EditorSettingsTypes.EditorSettingsData>(() =>
		EditorSettings.get(),
	);

	const [activeKeybindGroup, setActiveKeybindGroup] = useState(() => KeybindManager.getActiveGroupId());
	const [idbStatus, setIdbStatus] = useState(() => IndexedDbContentStore.getStatus());
	const [revision, setRevision] = useState(0);
	const [resetKey, setResetKey] = useState(0);
	const [zipStatus, setZipStatus] = useState<{ text: string; isWarn?: boolean } | null>(null);
	const zipInputRef = useRef<HTMLInputElement | null>(null);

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

	// F10 toggles Editor Settings overlay inside Studio
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "F10") {
				e.preventDefault();
				e.stopPropagation();
				setShowEditorSettings((v) => !v);
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, []);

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

	const handleTriggerGlobalTool = (tool: GlobalStudioToolDef) => {
		if (!tool.availableIn.includes(workspace)) return;
		if (tool.switchToWorkspace && tool.switchToWorkspace !== workspace) {
			setWorkspace(tool.switchToWorkspace);
		}
		setActiveStudioTool(tool.id);
		setToolSeq((s) => s + 1);
	};

	const handleExportZip = () => {
		try {
			const bundle = DeveloperContentStore.loadBundle();
			const bakedObjs = ElectricalCatalog.exportAllBakedObjs();
			const bytes = ZipArchiveCodec.exportBundleToZipBytes(bundle, bakedObjs);
			const copy = new Uint8Array(bytes.byteLength);
			copy.set(bytes);
			const blob = new Blob([copy], { type: "application/zip" });
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `grandma-studio-bundle-${new Date().toISOString().slice(0, 10)}.zip`;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			window.setTimeout(() => URL.revokeObjectURL(url), 1000);
			setZipStatus({
				text: `Exported ZIP (${Object.keys(bakedObjs).length} baked OBJs, ${summary.partCount} parts, ${summary.houseCount} maps, ${summary.routineCount} routines).`,
			});
		} catch (err) {
			setZipStatus({
				text: `ZIP export failed: ${err instanceof Error ? err.message : "unknown error"}`,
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

	const kbStored = (idbStatus.storageBytesApprox / 1024).toFixed(1);
	const assetCountTotal =
		(summary.textureAssetCount ?? 0) +
		(summary.materialAssetCount ?? 0) +
		(summary.meshAssetCount ?? 0) +
		(summary.soundAssetCount ?? 0);

	return (
		<div
			data-testid="developer-editor-modal"
			className="studio-shell fixed inset-0 z-50 flex flex-col bg-[#0b0e13] text-stone-100"
			role="dialog"
			aria-modal="true"
			aria-label="Developer Editor"
		>
			{/* Primary Header Bar */}
			<div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-700 bg-[#121720] px-1.5 py-0.5">
				<div className="flex flex-wrap items-center gap-1.5">
					<div className="flex items-baseline gap-1.5">
						<h2 className="font-pixel text-[11px] font-bold tracking-tight text-amber-300">
							DEV STUDIO
						</h2>
						<span className="hidden 2xl:inline font-mono text-[9px] text-stone-400">
							{summary.houseCount}M·{summary.partCount}P·{summary.missionCount}Q·{summary.routineCount}R·{assetCountTotal}A·{bakeTotals.bakedElements} OBJ ({bakeTotals.totalTris}t)
						</span>
					</div>

					<div className="flex flex-wrap items-center gap-0.5 border-l border-stone-700 pl-1.5">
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
								onClick={() => setWorkspace(tabId)}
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
				</div>

				<div className="flex flex-wrap items-center gap-1">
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

					<div
						data-testid="dev-idb-status"
						className="inline-flex items-center gap-1 rounded-none border border-emerald-500/40 bg-emerald-950/50 px-1.5 py-0.5 font-mono text-[9px] text-emerald-200"
						title={`IndexedDB (${summary.houseCount} Maps, ${summary.partCount} Parts, ${summary.missionCount} Missions, ${summary.routineCount} Routines, ${assetCountTotal} Assets, ${bakeTotals.bakedElements} Baked Meshes)`}
					>
						<Database className="h-3 w-3 text-emerald-400" />
						<span>
							{idbStatus.supported
								? idbStatus.hydrated
									? `IDB·${kbStored}KB`
									: "IDB..."
								: "Mem/LS"}
						</span>
					</div>

					<button
						type="button"
						data-testid="dev-export-zip-btn"
						onClick={handleExportZip}
						className="inline-flex items-center gap-1 rounded-none border border-indigo-500/50 bg-indigo-950/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200 hover:bg-indigo-900"
						title="Export custom parts, maps, missions, routines, assets, overrides, and baked .obj meshes to ZIP"
					>
						<Archive className="h-3 w-3" />
						<Download className="h-3 w-3" />
						<span>ZIP</span>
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

					<div
						className="hidden 2xl:inline-flex items-center gap-1 rounded-none border border-sky-500/40 bg-sky-950/50 px-1.5 py-0.5 font-mono text-[9px] text-sky-200"
						title="Single active keybind group; open Settings [O] -> Keybinds to inspect layers & rebind"
					>
						<Keyboard className="h-3 w-3 text-sky-400" />
						<span>{activeKeybindGroup}</span>
					</div>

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
						onClick={onClose}
						className="inline-flex items-center gap-1 rounded-none border border-stone-600 bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-stone-100 hover:bg-stone-700"
					>
						<X className="h-3.5 w-3.5" />
						<span>Close [Esc]</span>
					</button>
				</div>
			</div>

			{/* Global Contextual Tool Strip */}
			<div
				data-testid="dev-global-tool-strip"
				className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-800 bg-[#0d1118] px-1.5 py-0.5"
			>
				<div className="flex flex-wrap items-center gap-0.5">
					<span className="mr-1 font-mono text-[9px] font-bold uppercase text-stone-500">
						Tools:
					</span>
					{GLOBAL_STUDIO_TOOLS.map((tool) => {
						const enabled = tool.availableIn.includes(workspace);
						const active = enabled && activeStudioTool === tool.id;
						const Icon = tool.icon;
						return (
							<button
								key={tool.id}
								type="button"
								disabled={!enabled}
								data-testid={`studio-tool-${tool.id}`}
								onClick={() => handleTriggerGlobalTool(tool)}
								title={
									enabled
										? `Activate ${tool.label}`
										: `${tool.label} (unavailable in "${workspace}" view)`
								}
								className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0 text-[9px] font-semibold transition-colors ${
									active
										? "border-amber-400 bg-amber-500/20 text-amber-200"
										: enabled
											? "border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500 hover:text-white"
											: "cursor-not-allowed border-stone-800 bg-stone-950/60 text-stone-600 opacity-45"
								}`}
							>
								<Icon className="h-2.5 w-2.5" />
								<span>{tool.label}</span>
							</button>
						);
					})}
				</div>

				<div className="flex items-center gap-2 font-mono text-[9px] text-stone-400">
					<span>Target: {workspace}</span>
					<span>·</span>
					<span>
						Snap: {editorSettings.defaultSnapEnabled ? `${editorSettings.defaultSnapStep}m` : "OFF"} /{" "}
						{editorSettings.defaultRotSnapDeg}°
					</span>
					<span>·</span>
					<span>Previews: {editorSettings.showDropdownPreviews ? "ON" : "Asset Viewer"}</span>
				</div>
			</div>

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
					</div>
				</div>
			)}

			{/* Active Workspace */}
			<div className="min-h-0 flex-1 p-1">
				{(workspace === "house" || workspace === "navmesh") && (
					<HouseGeometryEditor
						key={`house_${resetKey}`}
						mode={workspace}
						initialHouseId={activeHouseId}
						externalToolCmd={{ tool: activeStudioTool, seq: toolSeq }}
						onHouseSaved={(b) => {
							setRevision((r) => r + 1);
							onHouseSaved(b);
						}}
					/>
				)}
				{workspace === "parts" && (
					<PartAssetEditor
						key={`parts_${resetKey}`}
						externalToolCmd={{ tool: activeStudioTool, seq: toolSeq }}
						onPartSaved={(id) => {
							setRevision((r) => r + 1);
							onPartSaved(id);
						}}
					/>
				)}
				{workspace === "assets" && (
					<AssetLibraryPanel
						key={`assets_${resetKey}`}
						onAssetsChanged={() => {
							setRevision((r) => r + 1);
							onBundleImported?.();
						}}
					/>
				)}
				{workspace === "missions" && (
					<MissionEditorPanel
						key={`missions_${resetKey}`}
						onMissionSaved={(id) => {
							setRevision((r) => r + 1);
							onMissionSaved(id);
						}}
						onPlaytestMission={onPlaytestMission}
					/>
				)}
				{workspace === "routines" && (
					<SubroutineEditorPanel
						key={`routines_${resetKey}`}
						onRoutineSaved={(id) => {
							setRevision((r) => r + 1);
							onRoutineSaved?.(id);
						}}
					/>
				)}
				{workspace === "baseGameEditor" && (
					<BaseGameEditorPanel
						key={`base_game_${resetKey}`}
						onOverridesSaved={() => {
							setRevision((r) => r + 1);
							onBundleImported?.();
						}}
					/>
				)}
			</div>
		</div>
	);
};
