import { KeybindManager } from "../../input/KeybindManager";
import { KeybindManagerTypes } from "../../input/KeybindManagerTypes";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { GraphicsSettings } from "../../simulation/GraphicsSettings";
import { GraphicsSettingsTypes } from "../../simulation/GraphicsSettingsTypes";
import { WireColorConventions } from "../../simulation/WireColorConventions";
import { DomBuilder } from "../core/DomBuilder";

export interface SettingsPanelOptions {
	wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
	onChangeWireColorConvention: (id: ElectricalCatalogTypes.WireColorConventionId) => void;
	graphicsSettings: GraphicsSettingsTypes.GraphicsSettings;
	onChangeGraphicsSettings: (next: GraphicsSettingsTypes.GraphicsSettings) => void;
	onClose: () => void;
}

type SettingsTab = "wiring" | "graphics" | "keybinds";

export class SettingsPanel {
	public readonly root: HTMLElement;
	private activeTab: SettingsTab = "wiring";
	private previewGroupId: KeybindManagerTypes.KeybindGroupId = "gameplay";
	private listeningBindingId: string | null = null;
	private wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
	private graphicsSettings: GraphicsSettingsTypes.GraphicsSettings;

	private tabButtons = new Map<SettingsTab, HTMLButtonElement>();
	private contentEl: HTMLElement;
	private unsubKeybinds: () => void;
	private captureListener: ((e: KeyboardEvent) => void) | null = null;
	private unbindBackdrop: () => void;
	private readonly opts: SettingsPanelOptions;

	constructor(opts: SettingsPanelOptions) {
		this.opts = opts;
		this.wireColorConvention = opts.wireColorConvention;
		this.graphicsSettings = opts.graphicsSettings;

		const win = DomBuilder.createAquaWindow({
			title: "Preferences",
			icon: "settings",
			testId: "settings-modal-window",
			onClose: opts.onClose,
			closeTestId: "settings-close-btn",
			width: "min(820px, calc(100vw - 32px))",
			height: "min(600px, calc(100vh - 32px))",
			statusText: "Configure wiring standards, rendering quality, and shortcuts",
		});

		const tabs: Array<{ id: SettingsTab; label: string; testId: string }> = [
			{ id: "wiring", label: "Wiring & Colors", testId: "settings-tab-wiring" },
			{ id: "graphics", label: "Lighting, Bloom & Performance", testId: "settings-tab-graphics" },
			{ id: "keybinds", label: "Keybinds (Groups & Layers)", testId: "settings-tab-keybinds" },
		];
		win.toolbarEl.classList.remove("hidden");
		const tbFrag = document.createDocumentFragment();
		for (const t of tabs) {
			const btn = DomBuilder.createAquaButton({
				label: t.label,
				variant: "segmented",
				size: "sm",
				testId: t.testId,
				onClick: () => {
					this.activeTab = t.id;
					this.syncTabs();
					this.renderActiveTab();
				},
			});
			this.tabButtons.set(t.id, btn);
			tbFrag.appendChild(btn);
		}
		win.toolbarEl.replaceChildren(tbFrag);

		this.contentEl = DomBuilder.el("div", { className: "aqua-panel min-h-full p-4 space-y-4" });
		win.bodyEl.className = "aqua-window-body aqua-scroll";
		win.bodyEl.appendChild(this.contentEl);

		this.root = DomBuilder.el(
			"div",
			{
				className: "aqua-overlay-backdrop",
				role: "dialog",
				ariaLabel: "Preferences",
				attrs: { "aria-modal": "true" },
			},
			win.root,
		);
		this.unbindBackdrop = DomBuilder.bindBackdropClose(this.root, opts.onClose);

		this.unsubKeybinds = KeybindManager.subscribe(() => {
			if (this.activeTab === "keybinds") {
				this.renderActiveTab();
			}
		});

		this.syncTabs();
		this.renderActiveTab();
	}

	public update(params: {
		wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
		graphicsSettings: GraphicsSettingsTypes.GraphicsSettings;
	}): void {
		this.wireColorConvention = params.wireColorConvention;
		this.graphicsSettings = params.graphicsSettings;
		this.renderActiveTab();
	}

	private syncTabs(): void {
		for (const [id, btn] of this.tabButtons) {
			btn.classList.toggle("is-active", id === this.activeTab);
		}
	}

	private stopListening(): void {
		this.listeningBindingId = null;
		if (this.captureListener) {
			window.removeEventListener("keydown", this.captureListener, true);
			this.captureListener = null;
		}
	}

	private startListening(bindingId: string): void {
		this.stopListening();
		this.listeningBindingId = bindingId;
		this.captureListener = (e: KeyboardEvent) => {
			if (
				e.code === "ShiftLeft" ||
				e.code === "ShiftRight" ||
				e.code === "ControlLeft" ||
				e.code === "ControlRight" ||
				e.code === "AltLeft" ||
				e.code === "AltRight" ||
				e.code === "MetaLeft" ||
				e.code === "MetaRight"
			) {
				return;
			}
			e.preventDefault();
			e.stopImmediatePropagation();
			const targetId = this.listeningBindingId;
			this.stopListening();
			if (e.code !== "Escape" && targetId) {
				KeybindManager.rebindAction(targetId, e.code, {
					shift: e.shiftKey,
					ctrl: e.ctrlKey || e.metaKey,
					alt: e.altKey,
				});
			}
			this.renderActiveTab();
		};
		window.addEventListener("keydown", this.captureListener, true);
		this.renderActiveTab();
	}

	private renderActiveTab(): void {
		const f = document.createDocumentFragment();
		if (this.activeTab === "wiring") {
			f.appendChild(this.buildWiringTab());
		} else if (this.activeTab === "graphics") {
			f.appendChild(this.buildGraphicsTab());
		} else {
			f.appendChild(this.buildKeybindsTab());
		}
		this.contentEl.replaceChildren(f);
	}

	private buildWiringTab(): DocumentFragment {
		const f = document.createDocumentFragment();
		f.appendChild(
			DomBuilder.el("div", {
				className: "aqua-text-sectionHeader px-0",
				text: "Wire Color Convention (L1 · L2 · L3 · N · E)",
			}),
		);

		const list = DomBuilder.el("div", { className: "space-y-2" });
		for (const preset of WireColorConventions.getPresets()) {
			const selected = preset.id === this.wireColorConvention;
			const row = DomBuilder.el("button", {
				type: "button",
				className: `w-full text-left p-3 rounded border transition-colors ${
					selected
						? "border-[#2468df] bg-[#edf4ff]"
						: "border-[#cfd5df] bg-[#f7f8fa] hover:border-[#8fa3c2]"
				}`,
				attrs: { "data-convention-id": preset.id },
				onClick: () => {
					this.wireColorConvention = preset.id;
					this.opts.onChangeWireColorConvention(preset.id);
					this.renderActiveTab();
				},
			});

			const top = DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between gap-2" },
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "text-[13px] font-bold text-[#14171c]", text: preset.name }),
					DomBuilder.el("div", { className: "font-mono text-[10.5px] text-[#586270]", text: preset.summary }),
				),
				selected
					? DomBuilder.el("span", {
							className: "aqua-text-badge is-active",
							text: "Active",
						})
					: null,
			);
			row.appendChild(top);

			const swatchGrid = DomBuilder.el("div", { className: "grid grid-cols-5 gap-1.5 mt-2" });
			for (const role of WireColorConventions.ALL_ROLES) {
				const sw = preset.slots[role];
				const swatchBox = DomBuilder.el("span", {
					className: "w-3.5 h-3.5 shrink-0 rounded-sm border border-black/25",
					style: sw.stripeHex
						? {
								backgroundImage: `repeating-linear-gradient(45deg, ${sw.primaryHex}, ${sw.primaryHex} 4px, ${sw.stripeHex} 4px, ${sw.stripeHex} 8px)`,
							}
						: { backgroundColor: sw.primaryHex },
				});
				swatchGrid.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1.5 rounded border border-[#d6dce6] bg-white px-2 py-1" },
						swatchBox,
						DomBuilder.el(
							"div",
							{ className: "min-w-0" },
							DomBuilder.el("div", { className: "font-mono text-[10px] font-bold text-[#1e242d]", text: role }),
							DomBuilder.el("div", { className: "text-[10px] text-[#5f6b7a] truncate", text: sw.label }),
						),
					),
				);
			}
			row.appendChild(swatchGrid);
			list.appendChild(row);
		}
		f.appendChild(list);

		const controlsCard = DomBuilder.el(
			"div",
			{ className: "aqua-inset p-3 space-y-1.5" },
			DomBuilder.el("div", { className: "aqua-text-sectionHeader px-0", text: "Quick Controls Summary" }),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-x-6 gap-y-1 text-[11.5px] text-[#28303b]" },
				DomBuilder.el("div", { text: "WASD — Move through house" }),
				DomBuilder.el("div", { text: "Hold Alt — Unlock cursor temporarily" }),
				DomBuilder.el("div", { text: "Q / E — Cycle inventory item" }),
				DomBuilder.el("div", { text: "Scroll / 1-6 — Cycle tools" }),
				DomBuilder.el("div", { text: "F / T — Headlamp / Day-Night" }),
				DomBuilder.el("div", { text: "B / F10 / O — Shop / Dev Studio / Settings" }),
			),
		);
		f.appendChild(controlsCard);
		return f;
	}

	private buildGraphicsTab(): DocumentFragment {
		const f = document.createDocumentFragment();
		const gs = this.graphicsSettings;
		const emit = (next: GraphicsSettingsTypes.GraphicsSettings) => {
			this.graphicsSettings = next;
			this.opts.onChangeGraphicsSettings(next);
		};

		f.appendChild(
			DomBuilder.el("div", {
				className: "aqua-text-sectionHeader px-0",
				text: "Performance Quality Preset",
			}),
		);

		const presetRow = DomBuilder.el("div", { className: "grid grid-cols-3 gap-2" });
		const presetDescs: Record<"low" | "medium" | "high", string> = {
			low: "No bloom/flares, shadows off, 3 lights",
			medium: "Subtle bloom + flares, 512px shadows, 5 lights",
			high: "Full bloom + flares, 1024px shadows, 8 lights",
		};
		for (const presetKey of ["low", "medium", "high"] as const) {
			const active = gs.preset === presetKey;
			presetRow.appendChild(
				DomBuilder.el(
					"button",
					{
						type: "button",
						className: `text-left p-3 rounded border capitalize transition-colors ${
							active
								? "border-[#2468df] bg-[#edf4ff]"
								: "border-[#cfd5df] bg-[#f7f8fa] hover:border-[#8fa3c2]"
						}`,
						attrs: { "data-quality-preset": presetKey },
						onClick: () => {
							emit(GraphicsSettings.fromPreset(presetKey));
							this.renderActiveTab();
						},
					},
					DomBuilder.el("div", { className: "text-[13px] font-bold text-[#14171c]", text: `${presetKey} Quality` }),
					DomBuilder.el("div", { className: "text-[10.5px] text-[#586270] mt-0.5", text: presetDescs[presetKey] }),
				),
			);
		}
		f.appendChild(presetRow);

		const slidersGrid = DomBuilder.el("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5" });

		// Bloom card
		const bloomValLabel = DomBuilder.el("span", { text: gs.bloomStrength.toFixed(2) });
		const bloomRange = DomBuilder.el("input", {
			type: "range",
			value: String(gs.bloomStrength),
			disabled: !gs.bloomEnabled,
			attrs: { min: 0, max: 0.65, step: 0.02 },
			className: "w-full accent-[#2468df]",
			onInput: (ev) => {
				const v = Number((ev.target as HTMLInputElement).value);
				DomBuilder.setText(bloomValLabel, v.toFixed(2));
				emit({ ...this.graphicsSettings, bloomStrength: v });
			},
		});
		const bloomCheck = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			checked: gs.bloomEnabled,
			testId: "toggle-bloom",
			onChange: (ev) => {
				const checked = (ev.target as HTMLInputElement).checked;
				bloomRange.disabled = !checked;
				emit({ ...this.graphicsSettings, bloomEnabled: checked });
			},
		});
		slidersGrid.appendChild(
			DomBuilder.el(
				"div",
				{ className: "aqua-inset p-3 space-y-2" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "text-[12px] font-bold text-[#14171c]", text: "Weak Optical Bloom" }),
						DomBuilder.el("div", { className: "text-[10.5px] text-[#586270]", text: "Soft filament glow on lit bulbs" }),
					),
					bloomCheck,
				),
				DomBuilder.el(
					"div",
					{ className: "flex justify-between font-mono text-[10.5px] text-[#374151]" },
					DomBuilder.el("span", { text: "Bloom Strength" }),
					bloomValLabel,
				),
				bloomRange,
			),
		);

		// Flares card
		const flareValLabel = DomBuilder.el("span", { text: `${Math.round(gs.flareIntensity * 100)}%` });
		const flareRange = DomBuilder.el("input", {
			type: "range",
			value: String(gs.flareIntensity),
			disabled: !gs.flaresEnabled,
			attrs: { min: 0, max: 1, step: 0.05 },
			className: "w-full accent-[#2468df]",
			onInput: (ev) => {
				const v = Number((ev.target as HTMLInputElement).value);
				DomBuilder.setText(flareValLabel, `${Math.round(v * 100)}%`);
				emit({ ...this.graphicsSettings, flareIntensity: v });
			},
		});
		const flareCheck = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			checked: gs.flaresEnabled,
			testId: "toggle-flares",
			onChange: (ev) => {
				const checked = (ev.target as HTMLInputElement).checked;
				flareRange.disabled = !checked;
				emit({ ...this.graphicsSettings, flaresEnabled: checked });
			},
		});
		slidersGrid.appendChild(
			DomBuilder.el(
				"div",
				{ className: "aqua-inset p-3 space-y-2" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "text-[12px] font-bold text-[#14171c]", text: "Lamp Lens Flares" }),
						DomBuilder.el("div", { className: "text-[10.5px] text-[#586270]", text: "Subtle starburst halo around emitters" }),
					),
					flareCheck,
				),
				DomBuilder.el(
					"div",
					{ className: "flex justify-between font-mono text-[10.5px] text-[#374151]" },
					DomBuilder.el("span", { text: "Flare Intensity" }),
					flareValLabel,
				),
				flareRange,
			),
		);
		f.appendChild(slidersGrid);

		// Shadows & Indirect Lighting card
		const allShadowsCheck = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			checked: gs.allLightsCastShadows,
			disabled: !gs.shadowsEnabled,
			testId: "toggle-all-shadows",
			onChange: (ev) => emit({ ...this.graphicsSettings, allLightsCastShadows: (ev.target as HTMLInputElement).checked }),
		});
		const shadowsCheck = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			checked: gs.shadowsEnabled,
			testId: "toggle-shadows",
			onChange: (ev) => {
				const checked = (ev.target as HTMLInputElement).checked;
				allShadowsCheck.disabled = !checked;
				emit({ ...this.graphicsSettings, shadowsEnabled: checked });
			},
		});

		const indirectSel = DomBuilder.el("select", {
			className: "aqua-select w-full mt-1",
			testId: "select-indirect-lighting",
			onChange: (ev) =>
				emit({
					...this.graphicsSettings,
					indirectLightingMode: (ev.target as HTMLSelectElement).value as "off" | "simple" | "complex",
				}),
		});
		indirectSel.appendChild(DomBuilder.el("option", { value: "off", text: "Off (Direct Lights Only)" }));
		indirectSel.appendChild(DomBuilder.el("option", { value: "simple", text: "Simple (Room-Aware Ambient Fill)" }));
		indirectSel.appendChild(DomBuilder.el("option", { value: "complex", text: "Complex (Multi-Bounce Fill Nodes)" }));
		indirectSel.value = gs.indirectLightingMode;

		const shadowSizeSel = DomBuilder.el("select", {
			className: "aqua-select w-full mt-1",
			onChange: (ev) =>
				emit({
					...this.graphicsSettings,
					shadowMapSize: Number((ev.target as HTMLSelectElement).value) as 512 | 1024 | 2048,
				}),
		});
		shadowSizeSel.appendChild(DomBuilder.el("option", { value: "512", text: "512 px (Fast)" }));
		shadowSizeSel.appendChild(DomBuilder.el("option", { value: "1024", text: "1024 px (Balanced)" }));
		shadowSizeSel.appendChild(DomBuilder.el("option", { value: "2048", text: "2048 px (Crisp)" }));
		shadowSizeSel.value = String(gs.shadowMapSize);

		const ratioSel = DomBuilder.el("select", {
			className: "aqua-select w-full mt-1",
			onChange: (ev) =>
				emit({
					...this.graphicsSettings,
					pixelRatioScale: Number((ev.target as HTMLSelectElement).value) as 0.75 | 1.0 | 1.5 | 2.0,
				}),
		});
		ratioSel.appendChild(DomBuilder.el("option", { value: "0.75", text: "0.75x (Performance)" }));
		ratioSel.appendChild(DomBuilder.el("option", { value: "1", text: "1.0x (Native)" }));
		ratioSel.appendChild(DomBuilder.el("option", { value: "1.5", text: "1.5x (Sharp)" }));
		ratioSel.appendChild(DomBuilder.el("option", { value: "2", text: "2.0x (Ultra)" }));
		ratioSel.value = String(gs.pixelRatioScale);

		const maxLightsVal = DomBuilder.el("span", { text: String(gs.maxActiveLights) });
		const maxLightsRange = DomBuilder.el("input", {
			type: "range",
			value: String(gs.maxActiveLights),
			attrs: { min: 1, max: 16, step: 1 },
			className: "w-full accent-[#2468df] mt-2",
			onInput: (ev) => {
				const v = Number((ev.target as HTMLInputElement).value);
				DomBuilder.setText(maxLightsVal, String(v));
				emit({ ...this.graphicsSettings, maxActiveLights: v });
			},
		});

		f.appendChild(
			DomBuilder.el(
				"div",
				{ className: "aqua-inset p-3 grid grid-cols-1 sm:grid-cols-2 gap-3" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between border-b border-[#d5dbe4] pb-2" },
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "text-[12px] font-bold text-[#14171c]", text: "Dynamic Real-Time Shadows" }),
						DomBuilder.el("div", { className: "text-[10.5px] text-[#586270]", text: "Opaque & translucent shadow maps" }),
					),
					shadowsCheck,
				),
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between border-b border-[#d5dbe4] pb-2" },
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "text-[12px] font-bold text-[#14171c]", text: "All Lights Cast Shadows" }),
						DomBuilder.el("div", { className: "text-[10.5px] text-[#586270]", text: "Lamps, streetlights & indicator pools" }),
					),
					allShadowsCheck,
				),
				DomBuilder.el(
					"label",
					{ className: "text-[11.5px] font-semibold text-[#232a35]" },
					"Indirect Lighting Mode",
					indirectSel,
				),
				DomBuilder.el(
					"label",
					{ className: "text-[11.5px] font-semibold text-[#232a35]" },
					"Shadow Map Resolution",
					shadowSizeSel,
				),
				DomBuilder.el(
					"label",
					{ className: "text-[11.5px] font-semibold text-[#232a35]" },
					"Resolution Scale",
					ratioSel,
				),
				DomBuilder.el(
					"label",
					{ className: "text-[11.5px] font-semibold text-[#232a35]" },
					DomBuilder.el(
						"div",
						{ className: "flex justify-between font-mono text-[10.5px]" },
						DomBuilder.el("span", { text: "Max Active Lights" }),
						maxLightsVal,
					),
					maxLightsRange,
				),
			),
		);
		return f;
	}

	private buildKeybindsTab(): DocumentFragment {
		const f = document.createDocumentFragment();
		const selectedGroup = KeybindManager.getGroup(this.previewGroupId);
		const groups = KeybindManager.getGroups();
		const allLayers = KeybindManager.getLayers();
		const groupLayers = allLayers
			.filter((l) => selectedGroup.layerIds.includes(l.id) || l.groupIds.includes(this.previewGroupId))
			.sort((a, b) => b.priority - a.priority);

		f.appendChild(
			DomBuilder.el(
				"div",
				{ className: "aqua-inset flex flex-wrap items-center justify-between gap-2 p-3" },
				DomBuilder.el(
					"div",
					{ className: "min-w-0 flex-1" },
					DomBuilder.el("div", {
						className: "text-[12px] font-bold text-[#14171c]",
						text: "Single Active Group · Priority-Ordered Multi-Layer Stack",
					}),
					DomBuilder.el("p", {
						className: "text-[10.5px] text-[#586270]",
						text: `Only ONE keybind group runs at a time (${selectedGroup.label}). Higher priority numbers precede lower ones.`,
					}),
				),
				DomBuilder.createAquaButton({
					label: "Reset All Defaults",
					variant: "danger",
					size: "sm",
					testId: "btn-reset-keybinds",
					onClick: () => KeybindManager.resetAllDefaults(),
				}),
			),
		);

		const grpRow = DomBuilder.el("div", { className: "flex flex-wrap gap-1.5" });
		for (const grp of groups) {
			const isSelected = grp.id === this.previewGroupId;
			const isLive = grp.id === KeybindManager.getActiveGroupId();
			const btn = DomBuilder.createAquaButton({
				label: isLive ? `${grp.label} [LIVE]` : grp.label,
				variant: "segmented",
				size: "sm",
				onClick: () => {
					this.previewGroupId = grp.id;
					this.renderActiveTab();
				},
			});
			btn.dataset.keybindGroup = grp.id;
			btn.classList.toggle("is-active", isSelected);
			grpRow.appendChild(btn);
		}
		f.appendChild(
			DomBuilder.el(
				"div",
				{},
				DomBuilder.el("div", { className: "aqua-text-sectionHeader px-0 mb-1", text: "Inspect Group (Exclusive Contexts)" }),
				grpRow,
			),
		);

		const layersWrap = DomBuilder.el("div", { className: "space-y-2.5" });
		for (const layer of groupLayers) {
			const enabled = KeybindManager.isLayerEnabled(layer.id);
			const layerCard = DomBuilder.el("div", {
				className: `aqua-inset p-3 ${enabled ? "" : "opacity-65"}`.trim(),
				attrs: { "data-keybind-layer": layer.id },
			});

			const chk = DomBuilder.el("input", {
				type: "checkbox",
				className: "aqua-checkbox",
				checked: enabled,
				disabled: !layer.toggleable,
				testId: `toggle-layer-${layer.id}`,
				onChange: (ev) => KeybindManager.setLayerEnabled(layer.id, (ev.target as HTMLInputElement).checked),
			});

			layerCard.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center justify-between gap-2 border-b border-[#d4dae3] pb-2" },
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el(
							"div",
							{ className: "flex items-center gap-1.5" },
							DomBuilder.el("span", { className: "aqua-text-badge", text: `Priority ${layer.priority}` }),
							DomBuilder.el("span", { className: "text-[12px] font-bold text-[#14171c]", text: layer.label }),
							DomBuilder.el("span", { className: "font-mono text-[10px] text-[#6b7280]", text: `(${layer.id})` }),
						),
						DomBuilder.el("p", { className: "text-[10.5px] text-[#586270] mt-0.5", text: layer.description }),
					),
					DomBuilder.el(
						"label",
						{ className: "aqua-checkbox-row text-[11px]" },
						chk,
						DomBuilder.el("span", { text: layer.toggleable ? (enabled ? "Active" : "Disabled") : "Locked On" }),
					),
				),
			);

			const bGrid = DomBuilder.el("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2" });
			for (const b of layer.bindings) {
				const isListening = this.listeningBindingId === b.id;
				const keyBtn = DomBuilder.createAquaButton({
					label: isListening ? "Press Key..." : KeybindManager.formatBinding(b),
					variant: isListening ? "primary" : "silver",
					size: "xs",
					onClick: () => {
						if (isListening) {
							this.stopListening();
							this.renderActiveTab();
						} else {
							this.startListening(b.id);
						}
					},
				});
				keyBtn.dataset.rebindId = b.id;
				keyBtn.classList.add("font-mono", "min-w-[74px]");

				const resetBtn = DomBuilder.createAquaButton({
					label: "↺",
					variant: "silver",
					size: "xs",
					title: "Reset this shortcut",
					onClick: () => KeybindManager.resetBinding(b.id),
				});

				bGrid.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between gap-2 rounded border border-[#d6dce5] bg-white px-2.5 py-1 text-[11.5px]" },
						DomBuilder.el("span", { className: "truncate text-[#1f242c]", text: b.label }),
						DomBuilder.el("div", { className: "flex items-center gap-1 shrink-0" }, keyBtn, resetBtn),
					),
				);
			}
			layerCard.appendChild(bGrid);
			layersWrap.appendChild(layerCard);
		}
		f.appendChild(layersWrap);
		return f;
	}

	public dispose(): void {
		this.stopListening();
		this.unbindBackdrop();
		this.unsubKeybinds();
		this.root.remove();
	}
}
