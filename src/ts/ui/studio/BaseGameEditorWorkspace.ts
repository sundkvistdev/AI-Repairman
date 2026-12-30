import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorCatalogOptionsTypes } from "../../editor/EditorCatalogOptionsTypes";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { BaseGameOverrides } from "../../simulation/BaseGameOverrides";
import { BaseGameOverridesTypes } from "../../simulation/BaseGameOverridesTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { AquaCompactSection } from "./AquaCompactSection";
import { StudioUiTypes } from "./StudioUiTypes";

export interface BaseGameEditorWorkspaceOptions {
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onOverridesSaved?: () => void;
}

export class BaseGameEditorWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "baseGameEditor";

	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onOverridesSavedCb?: () => void;

	private draft: BaseGameOverridesTypes.BaseGameOverrideConfig;
	private statusMsg = "Override base-game starting economy, mains voltage, lighting/skybox defaults, materials, and audio refs.";
	private active = false;

	private readonly statusEl: HTMLElement;
	private readonly gridHost: HTMLElement;
	private readonly modBadgeEl: HTMLSpanElement;
	private readonly fileInput: HTMLInputElement;
	private readonly combos: AquaComboAutocomplete[] = [];

	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: BaseGameEditorWorkspaceOptions = {}) {
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onOverridesSavedCb = opts.onOverridesSaved;
		this.draft = DeveloperContentStore.getEffectiveBaseGameOverrides();

		const packageMeta = DeveloperContentStore.loadBundle().packageMeta;
		this.modBadgeEl = DomBuilder.el("span", {
			hidden: !packageMeta,
			className: packageMeta?.replaceBaseAssets
				? "studio-chip border-[#dc3e37] bg-[#fee2e2] text-[#991b1b]"
				: "studio-chip border-[#3b88f2] bg-[#eaf2fe] text-[#1d5fd1]",
			text: packageMeta ? `Mod: ${packageMeta.id} (${packageMeta.type.toUpperCase()})` : "",
		});

		this.fileInput = DomBuilder.el("input", {
			type: "file",
			attrs: { accept: ".json,application/json" },
			className: "hidden",
		});
		this.fileInput.addEventListener("change", () => {
			void this.handleImportJson(this.fileInput.files?.[0] ?? null);
		});

		this.statusEl = DomBuilder.el("div", {
			className: "studio-card text-[10px] text-[#333c4a]",
			text: this.statusMsg,
		});
		this.gridHost = DomBuilder.el("div", {
			className: "grid min-h-0 flex-1 grid-cols-1 gap-1 overflow-y-auto md:grid-cols-3 md:grid-rows-[minmax(0,1fr)]",
		});

		this.root = DomBuilder.el(
			"div",
			{
				testId: "base-game-editor-panel",
				className: "studio-shell flex h-full min-h-0 flex-col gap-1 p-1",
			},
			DomBuilder.el(
				"div",
				{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-1.5" },
					DomBuilder.el("span", {
						className: "text-[11px] font-bold uppercase tracking-wider text-[#1b50b5]",
						text: "Game Configuration & Overrides",
					}),
					this.modBadgeEl,
				),
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-1" },
					DomBuilder.createAquaButton({
						label: "Save Overrides",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "base-game-save-btn",
						onClick: () => this.handleSave(),
					}),
					DomBuilder.createAquaButton({
						label: "Export JSON",
						icon: "download",
						size: "xs",
						testId: "base-game-export-json-btn",
						onClick: () => this.handleExportJson(),
					}),
					this.fileInput,
					DomBuilder.createAquaButton({
						label: "Import JSON",
						icon: "upload",
						size: "xs",
						onClick: () => this.fileInput.click(),
					}),
					DomBuilder.createAquaButton({
						label: "Reset Defaults",
						icon: "rotate-ccw",
						variant: "danger",
						size: "xs",
						testId: "base-game-reset-btn",
						onClick: () => this.handleReset(),
					}),
				),
			),
			this.statusEl,
			this.gridHost,
		);

		this.handle = {
			createNew: () => this.handleReset(),
			openItem: () => {},
			save: () => {
				this.handleSave();
				return { ok: true, savedId: "base_game_overrides", message: "Saved Base Game Overrides" };
			},
			saveAsPath: (categoryPath) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Other", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const normalized = BaseGameOverrides.normalize(this.draft);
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
				this.onOverridesSavedCb?.();
				this.setStatus(`Saved Base Game Overrides as ${val.normalizedPath}.`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: "base-game-overrides.json",
				content: JSON.stringify(BaseGameOverrides.normalize(this.draft), null, "\t"),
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
			getStatus: () => this.buildStatusInfo(),
		};

		this.renderFields();
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (active) {
			this.emitStatus();
		}
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	public refreshFromStore(): void {
		this.draft = DeveloperContentStore.getEffectiveBaseGameOverrides();
		this.renderFields();
	}

	private buildStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		return {
			selectionCount: 0,
			targetKind: "BaseGameOverrides",
			categoryPath: "Other/base_game_overrides.json",
			itemId: "base_game_overrides",
			progressText: this.statusMsg,
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.buildStatusInfo());
	}

	private setStatus(msg: string): void {
		this.statusMsg = msg;
		DomBuilder.setText(this.statusEl, msg);
		this.emitStatus();
	}

	private setDraftWithHistory(next: BaseGameOverridesTypes.BaseGameOverrideConfig, skipRender = false): void {
		const prev = this.draft;
		if (next === prev) return;
		this.draft = next;
		if (this.history && !this.history.isReplaying()) {
			const before = prev;
			const after = next;
			this.history.push({
				tab: "baseGameEditor",
				label: "Edit Base Game Override",
				mergeKey: "baseGameEditor:draft",
				undo: () => {
					this.draft = before;
					this.renderFields();
				},
				redo: () => {
					this.draft = after;
					this.renderFields();
				},
			});
		}
		if (!skipRender) {
			this.renderFields();
		}
	}

	private updateField<K extends keyof BaseGameOverridesTypes.BaseGameOverrideConfig>(
		key: K,
		value: BaseGameOverridesTypes.BaseGameOverrideConfig[K],
		reRender = false,
	): void {
		this.setDraftWithHistory({ ...this.draft, [key]: value }, !reRender);
	}

	private handleSave(): void {
		const normalized = BaseGameOverrides.normalize(this.draft);
		DeveloperContentStore.saveBaseGameOverrides(normalized);
		this.setDraftWithHistory(normalized);
		this.onOverridesSavedCb?.();
		this.setStatus("Saved Base Game Overrides to IndexedDB & Studio Bundle (on demand).");
	}

	private handleReset(): void {
		const defaults = BaseGameOverrides.reset();
		const bundle = DeveloperContentStore.loadBundle();
		delete bundle.baseGameOverrides;
		DeveloperContentStore.saveBundle(bundle);
		this.setDraftWithHistory(defaults);
		this.onOverridesSavedCb?.();
		this.setStatus("Reset all Base Game Overrides back to factory defaults.");
	}

	private handleExportJson(): void {
		const normalized = BaseGameOverrides.normalize(this.draft);
		const blob = new Blob([JSON.stringify(normalized, null, "\t")], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "base-game-overrides.json";
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		this.setStatus("Exported base-game-overrides.json.");
	}

	private async handleImportJson(file: File | null): Promise<void> {
		if (!file) return;
		try {
			const text = await file.text();
			const parsed = JSON.parse(text) as Partial<BaseGameOverridesTypes.BaseGameOverrideConfig>;
			const normalized = BaseGameOverrides.normalize(parsed);
			this.setDraftWithHistory(normalized);
			DeveloperContentStore.saveBaseGameOverrides(normalized);
			this.onOverridesSavedCb?.();
			this.setStatus(`Imported and saved Base Game Overrides from "${file.name}".`);
		} catch (err) {
			this.setStatus(`Import failed: ${err instanceof Error ? err.message : "Invalid JSON"}`);
		} finally {
			this.fileInput.value = "";
		}
	}

	private clearCombos(): void {
		for (const c of this.combos) c.dispose();
		this.combos.length = 0;
	}

	private renderFields(): void {
		this.clearCombos();
		const materialOptions: EditorCatalogOptionsTypes.AutocompleteOption[] = EditorCatalogOptions.getMaterialOptions(true);
		const soundOptions: EditorCatalogOptionsTypes.AutocompleteOption[] = EditorCatalogOptions.getSoundOptions();

		const secGameplay = new AquaCompactSection({ title: "Gameplay, Grid & World Lighting", icon: "sun", defaultOpen: true });
		const cashIn = DomBuilder.el("input", {
			type: "number",
			testId: "base-game-starting-cash",
			value: String(this.draft.startingCash),
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => this.updateField("startingCash", Number(cashIn.value) || 0),
		});
		const voltIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.draft.mainsVoltageV),
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => this.updateField("mainsVoltageV", Math.max(12, Number(voltIn.value) || 230)),
		});
		const humIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.draft.defaultAmbientHumVolume),
			attrs: { step: "0.05", min: "0", max: "1" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () =>
				this.updateField("defaultAmbientHumVolume", Math.max(0, Math.min(1, Number(humIn.value) || 0))),
		});
		const streetCb = DomBuilder.el("input", {
			type: "checkbox",
			checked: this.draft.streetLightOnByDefault,
			className: "aqua-checkbox",
			onChange: () => this.updateField("streetLightOnByDefault", streetCb.checked),
		});

		const skyGrid = DomBuilder.el("div", { className: "grid grid-cols-2 gap-1 border-t border-[#d8dde6] pt-1" });
		for (const [key, label] of [
			["defaultSkyboxDayTop", "Day Sky Top"],
			["defaultSkyboxDayHorizon", "Day Horizon"],
			["defaultSkyboxNightTop", "Night Sky Top"],
			["defaultSkyboxNightHorizon", "Night Horizon"],
		] as const) {
			const txt = DomBuilder.el("input", {
				type: "text",
				value: this.draft[key],
				className: "aqua-input min-w-0 flex-1 py-0.5 font-mono text-[9.5px]",
			});
			const pick = DomBuilder.el("input", {
				type: "color",
				value: this.draft[key],
				className: "h-5 w-6 cursor-pointer rounded border border-[#aeb4bf] bg-white p-0",
			});
			pick.addEventListener("change", () => {
				txt.value = pick.value;
				this.updateField(key, pick.value);
			});
			txt.addEventListener("change", () => {
				if (/^#[0-9a-fA-F]{6}$/.test(txt.value)) pick.value = txt.value;
				this.updateField(key, txt.value);
			});
			skyGrid.appendChild(
				DomBuilder.el(
					"label",
					{ className: "text-[9.5px] text-[#4b5563]" },
					label,
					DomBuilder.el("div", { className: "mt-0.5 flex items-center gap-1" }, pick, txt),
				),
			);
		}

		secGameplay.bodyEl.append(
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1" },
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Starting Cash ($)", cashIn),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Mains Voltage (V)", voltIn),
			),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1 items-end" },
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Ambient Hum Vol (0-1)", humIn),
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row rounded border border-[#cfd5df] bg-[#f4f6fa] px-1.5 py-1 text-[10px]" },
					streetCb,
					"Streetlight ON at Start",
				),
			),
			skyGrid,
		);

		const secMats = new AquaCompactSection({ title: "Base Game Material Refs", icon: "layers", defaultOpen: true });
		for (const [fieldKey, label] of [
			["defaultLampMaterialId", "Default Fixture Lamp Material"],
			["defaultWallMaterialKey", "Default Interior Wall Material"],
			["defaultFloorMaterialKey", "Default Wood Floor Material"],
			["defaultBasementFloorKey", "Default Basement Slab Material"],
			["defaultGlassMaterialKey", "Default Window Glass Material"],
		] as const) {
			const combo = new AquaComboAutocomplete({
				value: this.draft[fieldKey],
				options: materialOptions,
				placeholder: "Select material...",
				onChange: (val) => this.updateField(fieldKey, val),
			});
			this.combos.push(combo);
			secMats.bodyEl.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("span", { className: "mb-0.5 block text-[9.5px] text-[#4b5563]", text: label }),
					combo.root,
				),
			);
		}

		const secAudio = new AquaCompactSection({ title: "Base Sound Asset Refs & Notes", icon: "volume", defaultOpen: true });
		for (const [fieldKey, label] of [
			["defaultSwitchClickSoundId", "Default Rocker Switch Sound"],
			["defaultBreakerTripSoundId", "Default Breaker Trip / Zap Sound"],
			["defaultDoorOpenSoundId", "Default Door Swing Sound"],
		] as const) {
			const combo = new AquaComboAutocomplete({
				value: this.draft[fieldKey],
				options: soundOptions,
				placeholder: "Select sound ID...",
				onChange: (val) => this.updateField(fieldKey, val),
			});
			this.combos.push(combo);
			secAudio.bodyEl.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("span", { className: "mb-0.5 block text-[9.5px] text-[#4b5563]", text: label }),
					combo.root,
				),
			);
		}

		const notesTa = DomBuilder.el("textarea", {
			value: this.draft.customNotes ?? "",
			placeholder: "Notes saved inside Studio ZIP export...",
			attrs: { rows: "4" },
			className: "studio-code-area mt-0.5 w-full",
			onChange: () => this.updateField("customNotes", notesTa.value),
		});
		secAudio.bodyEl.appendChild(
			DomBuilder.el("label", { className: "block pt-1 text-[9.5px] text-[#4b5563]" }, "Modder / Base Game Notes", notesTa),
		);

		this.gridHost.replaceChildren(secGameplay.root, secMats.root, secAudio.root);
	}

	public dispose(): void {
		this.clearCombos();
	}
}
