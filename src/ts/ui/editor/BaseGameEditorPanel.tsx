import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { BaseGameOverrides } from "../../simulation/BaseGameOverrides";
import { BaseGameOverridesTypes } from "../../simulation/BaseGameOverridesTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { ComboAutocomplete, CompactSection } from "./EditorUiPrimitives";
import { Download, RotateCcw, Save, Sliders, Upload } from "lucide-react";

export interface BaseGameEditorPanelProps {
	isActive?: boolean;
	history?: EditorHistoryManager;
	bridgeRef?: React.MutableRefObject<StudioBridgeTypes.StudioWorkspaceHandle | null>;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onOverridesSaved?: () => void;
}

export const BaseGameEditorPanel: React.FC<BaseGameEditorPanelProps> = ({
	isActive = true,
	history,
	bridgeRef,
	onStatusChange,
	onOverridesSaved,
}) => {
	const [draft, setDraftRaw] = useState<BaseGameOverridesTypes.BaseGameOverrideConfig>(() =>
		DeveloperContentStore.getEffectiveBaseGameOverrides(),
	);
	const draftRef = useRef(draft);
	draftRef.current = draft;
	const historyRef = useRef(history);
	historyRef.current = history;
	const setDraft = useCallback(
		(updater: React.SetStateAction<BaseGameOverridesTypes.BaseGameOverrideConfig>) => {
			const prev = draftRef.current;
			const next = typeof updater === "function" ? updater(prev) : updater;
			if (next === prev) return;
			draftRef.current = next;
			setDraftRaw(next);
			const h = historyRef.current;
			if (h && !h.isReplaying()) {
				const before = prev;
				const after = next;
				h.push({
					tab: "baseGameEditor",
					label: "Edit Base Game Override",
					mergeKey: "baseGameEditor:draft",
					undo: () => {
						draftRef.current = before;
						setDraftRaw(before);
					},
					redo: () => {
						draftRef.current = after;
						setDraftRaw(after);
					},
				});
			}
		},
		[],
	);
	const [statusMsg, setStatusMsg] = useState<string>(
		"Override base-game starting economy, mains voltage, lighting/skybox defaults, materials, and audio refs.",
	);
	const jsonInputRef = useRef<HTMLInputElement | null>(null);

	const materialOptions = useMemo(() => EditorCatalogOptions.getMaterialOptions(true), []);
	const soundOptions = useMemo(() => EditorCatalogOptions.getSoundOptions(), []);

	const packageMeta = useMemo(() => DeveloperContentStore.loadBundle().packageMeta, []);

	const updateField = <K extends keyof BaseGameOverridesTypes.BaseGameOverrideConfig>(
		key: K,
		value: BaseGameOverridesTypes.BaseGameOverrideConfig[K],
	) => {
		setDraft((prev) => ({ ...prev, [key]: value }));
	};

	const handleSave = () => {
		const normalized = BaseGameOverrides.normalize(draft);
		DeveloperContentStore.saveBaseGameOverrides(normalized);
		setDraft(normalized);
		onOverridesSaved?.();
		setStatusMsg("Saved Base Game Overrides to IndexedDB & Studio Bundle (on demand).");
	};

	const handleReset = () => {
		const defaults = BaseGameOverrides.reset();
		const bundle = DeveloperContentStore.loadBundle();
		delete bundle.baseGameOverrides;
		DeveloperContentStore.saveBundle(bundle);
		setDraft(defaults);
		onOverridesSaved?.();
		setStatusMsg("Reset all Base Game Overrides back to factory defaults.");
	};

	const handleExportJson = () => {
		const normalized = BaseGameOverrides.normalize(draft);
		const blob = new Blob([JSON.stringify(normalized, null, "\t")], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "base-game-overrides.json";
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		setStatusMsg("Exported base-game-overrides.json.");
	};

	const handleImportJson = async (file: File | null) => {
		if (!file) return;
		try {
			const text = await file.text();
			const parsed = JSON.parse(text) as Partial<BaseGameOverridesTypes.BaseGameOverrideConfig>;
			const normalized = BaseGameOverrides.normalize(parsed);
			setDraft(normalized);
			DeveloperContentStore.saveBaseGameOverrides(normalized);
			onOverridesSaved?.();
			setStatusMsg(`Imported and saved Base Game Overrides from "${file.name}".`);
		} catch (err) {
			setStatusMsg(`Import failed: ${err instanceof Error ? err.message : "Invalid JSON"}`);
		} finally {
			if (jsonInputRef.current) jsonInputRef.current.value = "";
		}
	};

	const statusInfo = useMemo<StudioBridgeTypes.StudioStatusInfo>(
		() => ({
			selectionCount: 0,
			targetKind: "BaseGameOverrides",
			categoryPath: "Other/base_game_overrides.json",
			itemId: "base_game_overrides",
			progressText: statusMsg,
		}),
		[statusMsg],
	);

	const onStatusChangeRef = useRef(onStatusChange);
	onStatusChangeRef.current = onStatusChange;
	useEffect(() => {
		if (!isActive) return;
		onStatusChangeRef.current?.(statusInfo);
	}, [isActive, statusInfo]);

	useEffect(() => {
		if (!bridgeRef) return;
		bridgeRef.current = {
			createNew: () => handleReset(),
			openItem: () => {},
			save: () => {
				handleSave();
				return { ok: true, savedId: "base_game_overrides", message: "Saved Base Game Overrides" };
			},
			saveAsPath: (categoryPath) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Other", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const normalized = BaseGameOverrides.normalize(draftRef.current);
				DeveloperContentStore.saveBaseGameOverrides(normalized);
				const jsonText = JSON.stringify(normalized, null, "\t");
				const jsonBytes = new TextEncoder().encode(jsonText);
				let bin = "";
				for (let i = 0; i < jsonBytes.length; i++) bin += String.fromCharCode(jsonBytes[i]);
				DeveloperContentStore.saveOtherFile({
					path: val.normalizedPath,
					name: val.normalizedPath.split("/").pop() || "base-game-overrides.json",
					mimeType: "application/json",
					dataB64: btoa(bin),
					sizeBytes: jsonBytes.byteLength,
				});
				onOverridesSaved?.();
				setStatusMsg(`Saved Base Game Overrides as ${val.normalizedPath}.`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: "base-game-overrides.json",
				content: JSON.stringify(BaseGameOverrides.normalize(draftRef.current), null, "\t"),
				mimeType: "application/json",
			}),
			hasSelection: () => false,
			getSelectionLabel: () => "",
			copySelection: () => null,
			cutSelection: () => null,
			pasteClipboard: () => false,
			duplicateSelection: () => {},
			deleteSelection: () => {},
			getViewOptions: () => [],
			toggleViewOption: () => {},
			getStatus: () => statusInfo,
		};
	}, [bridgeRef, statusInfo, onOverridesSaved]);

	return (
		<div
			data-testid="base-game-editor-panel"
			className="flex h-full min-h-0 flex-col gap-1 border border-stone-700 bg-[#11151d] p-1"
		>
			{/* Header Strip */}
			<div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-800 pb-1">
				<div className="flex items-center gap-1.5">
					<Sliders className="h-3.5 w-3.5 text-amber-400" />
					<h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
						Base Game Editor Overrides
					</h3>
					{packageMeta && (
						<span
							className={`px-1 py-0 font-mono text-[9px] font-bold ${
								packageMeta.replaceBaseAssets
									? "border border-rose-500/60 bg-rose-950/70 text-rose-200"
									: "border border-sky-500/40 bg-sky-950/50 text-sky-200"
							}`}
						>
							Mod: {packageMeta.id} ({packageMeta.type.toUpperCase()})
						</span>
					)}
				</div>

				<div className="flex flex-wrap items-center gap-1">
					<button
						type="button"
						data-testid="base-game-save-btn"
						onClick={handleSave}
						className="inline-flex items-center gap-1 bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
					>
						<Save className="h-3 w-3" />
						<span>Save Overrides</span>
					</button>
					<button
						type="button"
						data-testid="base-game-export-json-btn"
						onClick={handleExportJson}
						className="inline-flex items-center gap-1 border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-700"
					>
						<Download className="h-3 w-3" />
						<span>Export JSON</span>
					</button>
					<input
						ref={jsonInputRef}
						type="file"
						accept=".json,application/json"
						className="hidden"
						onChange={(e) => void handleImportJson(e.target.files?.[0] ?? null)}
					/>
					<button
						type="button"
						onClick={() => jsonInputRef.current?.click()}
						className="inline-flex items-center gap-1 border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-700"
					>
						<Upload className="h-3 w-3" />
						<span>Import JSON</span>
					</button>
					<button
						type="button"
						data-testid="base-game-reset-btn"
						onClick={handleReset}
						className="inline-flex items-center gap-1 border border-rose-500/50 bg-rose-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-900"
					>
						<RotateCcw className="h-3 w-3" />
						<span>Reset Defaults</span>
					</button>
				</div>
			</div>

			<div className="border border-stone-800 bg-stone-950/70 px-1.5 py-0.5 text-[10px] text-amber-200/90">
				{statusMsg}
			</div>

			{/* 3-Column Grid Editor */}
			<div className="grid min-h-0 flex-1 grid-cols-1 gap-1 overflow-y-auto md:grid-cols-3">
				<CompactSection title="Gameplay, Grid & World Lighting">
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[9px] text-stone-400">
							Starting Cash ($)
							<input
								type="number"
								data-testid="base-game-starting-cash"
								value={draft.startingCash}
								onChange={(e) => updateField("startingCash", Number(e.target.value) || 0)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[9px] text-stone-400">
							Mains Voltage (V)
							<input
								type="number"
								value={draft.mainsVoltageV}
								onChange={(e) => updateField("mainsVoltageV", Math.max(12, Number(e.target.value) || 230))}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>

					<div className="grid grid-cols-2 gap-1">
						<label className="text-[9px] text-stone-400">
							Ambient Hum Vol (0-1)
							<input
								type="number"
								step={0.05}
								min={0}
								max={1}
								value={draft.defaultAmbientHumVolume}
								onChange={(e) =>
									updateField(
										"defaultAmbientHumVolume",
										Math.max(0, Math.min(1, Number(e.target.value) || 0)),
									)
								}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="mt-3.5 inline-flex items-center gap-1 border border-stone-800 bg-stone-950 px-1.5 py-0.5 text-[10px] text-stone-200">
							<input
								type="checkbox"
								checked={draft.streetLightOnByDefault}
								onChange={(e) => updateField("streetLightOnByDefault", e.target.checked)}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Streetlight ON at Start</span>
						</label>
					</div>

					<div className="grid grid-cols-2 gap-1 border-t border-stone-800 pt-1">
						{(
							[
								["defaultSkyboxDayTop", "Day Sky Top"],
								["defaultSkyboxDayHorizon", "Day Horizon"],
								["defaultSkyboxNightTop", "Night Sky Top"],
								["defaultSkyboxNightHorizon", "Night Horizon"],
							] as const
						).map(([key, label]) => (
							<label key={key} className="text-[9px] text-stone-400">
								{label}
								<div className="mt-0.5 flex items-center gap-1">
									<input
										type="color"
										value={draft[key]}
										onChange={(e) => updateField(key, e.target.value)}
										className="h-5 w-6 cursor-pointer border border-stone-700 bg-stone-950 p-0"
									/>
									<input
										type="text"
										value={draft[key]}
										onChange={(e) => updateField(key, e.target.value)}
										className="min-w-0 flex-1 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[9px] text-stone-100"
									/>
								</div>
							</label>
						))}
					</div>
				</CompactSection>

				<CompactSection title="Base Game Material Refs">
					{(
						[
							["defaultLampMaterialId", "Default Fixture Lamp Material"],
							["defaultWallMaterialKey", "Default Interior Wall Material"],
							["defaultFloorMaterialKey", "Default Wood Floor Material"],
							["defaultBasementFloorKey", "Default Basement Slab Material"],
							["defaultGlassMaterialKey", "Default Window Glass Material"],
						] as const
					).map(([fieldKey, label]) => (
						<div key={fieldKey}>
							<span className="block text-[9px] text-stone-400">{label}</span>
							<ComboAutocomplete
								value={draft[fieldKey]}
								options={materialOptions}
								onChange={(val) => updateField(fieldKey, val)}
								placeholder="Select material..."
							/>
						</div>
					))}
				</CompactSection>

				<CompactSection title="Base Sound Asset Refs & Notes">
					{(
						[
							["defaultSwitchClickSoundId", "Default Rocker Switch Sound"],
							["defaultBreakerTripSoundId", "Default Breaker Trip / Zap Sound"],
							["defaultDoorOpenSoundId", "Default Door Swing Sound"],
						] as const
					).map(([fieldKey, label]) => (
						<div key={fieldKey}>
							<span className="block text-[9px] text-stone-400">{label}</span>
							<ComboAutocomplete
								value={draft[fieldKey]}
								options={soundOptions}
								onChange={(val) => updateField(fieldKey, val)}
								placeholder="Select sound ID..."
							/>
						</div>
					))}

					<label className="block pt-1 text-[9px] text-stone-400">
						Modder / Base Game Notes
						<textarea
							rows={4}
							value={draft.customNotes ?? ""}
							onChange={(e) => updateField("customNotes", e.target.value)}
							placeholder="Notes saved inside Studio ZIP export..."
							className="mt-0.5 w-full border border-stone-700 bg-stone-950 p-1 font-mono text-[10px] text-stone-200"
						/>
					</label>
				</CompactSection>
			</div>
		</div>
	);
};
