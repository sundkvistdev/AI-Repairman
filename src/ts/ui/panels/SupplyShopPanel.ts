import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { DomBuilder } from "../core/DomBuilder";

export interface SupplyShopPanelOptions {
	cash: number;
	onBuySwitch: (id: ElectricalCatalogTypes.SwitchTypeId) => void;
	onBuyLampBase: (id: ElectricalCatalogTypes.LampBaseTypeId) => void;
	onBuyBulb: (id: ElectricalCatalogTypes.BulbTypeId) => void;
	onBuyOutlet: (id: ElectricalCatalogTypes.OutletTypeId) => void;
	onBuyAppliance: (id: ElectricalCatalogTypes.ApplianceTypeId) => void;
	onBuyCable: (spec: ElectricalCatalogTypes.CableSpec, meters: number) => void;
	onClose: () => void;
}

type ShopTab = "switches" | "lamps" | "bulbs" | "outlets" | "appliances" | "cables";

export class SupplyShopPanel {
	public readonly root: HTMLElement;
	private currentCash: number;
	private activeTab: ShopTab = "switches";
	private budgetBadge: HTMLElement;
	private contentEl: HTMLElement;
	private tabButtons = new Map<ShopTab, HTMLButtonElement>();
	private buyButtons: Array<{ price: number; btn: HTMLButtonElement }> = [];

	private customCores: 2 | 3 | 4 | 5 = 3;
	private customArea = 1.5;
	private customInsul = 0.8;
	private customMat: ElectricalCatalogTypes.ConductorMaterialId = "copper";
	private customMeters = 12;
	private customStatsEl: HTMLElement | null = null;
	private customBuyBtn: HTMLButtonElement | null = null;

	private unbindBackdrop: () => void;
	private readonly opts: SupplyShopPanelOptions;

	constructor(opts: SupplyShopPanelOptions) {
		this.opts = opts;
		this.currentCash = opts.cash;

		const win = DomBuilder.createAquaWindow({
			title: "Electrical Supply Catalog",
			icon: "shop",
			testId: "shop-modal-window",
			onClose: opts.onClose,
			closeTestId: "shop-close-btn",
			width: "min(880px, calc(100vw - 32px))",
			height: "min(620px, calc(100vh - 32px))",
			statusText: "Hardware, Fixtures & Cable Spool Catalog",
		});

		this.budgetBadge = DomBuilder.el("span", {
			className: "aqua-text-badge ml-auto",
			testId: "shop-budget-label",
			text: `Budget: $${this.currentCash.toFixed(2)}`,
		});

		const tabs: Array<{ id: ShopTab; label: string }> = [
			{ id: "switches", label: "Switches" },
			{ id: "lamps", label: "Lamp Bases" },
			{ id: "bulbs", label: "Bulbs" },
			{ id: "outlets", label: "Outlets" },
			{ id: "appliances", label: "Heaters & Boilers" },
			{ id: "cables", label: "Cables" },
		];

		win.toolbarEl.classList.remove("hidden");
		const tbFrag = document.createDocumentFragment();
		for (const t of tabs) {
			const btn = DomBuilder.createAquaButton({
				label: t.label,
				variant: "segmented",
				size: "sm",
				testId: `shop-tab-${t.id}`,
				onClick: () => {
					this.activeTab = t.id;
					this.syncTabs();
					this.renderActiveTab();
				},
			});
			this.tabButtons.set(t.id, btn);
			tbFrag.appendChild(btn);
		}
		tbFrag.appendChild(this.budgetBadge);
		win.toolbarEl.replaceChildren(tbFrag);

		this.contentEl = DomBuilder.el("div", { className: "aqua-panel min-h-full p-4" });
		win.bodyEl.className = "aqua-window-body aqua-scroll";
		win.bodyEl.appendChild(this.contentEl);

		this.root = DomBuilder.el(
			"div",
			{
				className: "aqua-overlay-backdrop",
				role: "dialog",
				ariaLabel: "Electrical Supply Catalog",
				attrs: { "aria-modal": "true" },
			},
			win.root,
		);
		this.unbindBackdrop = DomBuilder.bindBackdropClose(this.root, opts.onClose);

		this.syncTabs();
		this.renderActiveTab();
	}

	public setCash(cash: number): void {
		this.currentCash = cash;
		DomBuilder.setText(this.budgetBadge, `Budget: $${this.currentCash.toFixed(2)}`);
		for (const entry of this.buyButtons) {
			entry.btn.disabled = this.currentCash < entry.price;
		}
		this.syncCustomCableReadout();
	}

	private syncTabs(): void {
		for (const [id, btn] of this.tabButtons) {
			btn.classList.toggle("is-active", id === this.activeTab);
		}
	}

	private renderActiveTab(): void {
		this.buyButtons = [];
		this.customStatsEl = null;
		this.customBuyBtn = null;

		const f = document.createDocumentFragment();

		if (this.activeTab === "cables") {
			const cfgCard = DomBuilder.el("div", { className: "aqua-inset p-3 mb-3" });
			cfgCard.appendChild(
				DomBuilder.el("div", { className: "text-[13px] font-bold text-[#14171c]", text: "Custom Cable Spool Configurator" }),
			);
			cfgCard.appendChild(
				DomBuilder.el("div", {
					className: "aqua-text-caption mt-0.5",
					text: "Configure conductor material, core count, cross-section, and insulation thickness with load in mind.",
				}),
			);

			const grid = DomBuilder.el("div", { className: "grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3" });

			const addField = (label: string, control: HTMLElement) => {
				const wrap = DomBuilder.el(
					"label",
					{ className: "flex flex-col gap-1 text-[11px] font-semibold text-[#2e3540]" },
					DomBuilder.el("span", { text: label }),
					control,
				);
				grid.appendChild(wrap);
			};

			const coresSel = DomBuilder.el("select", {
				className: "aqua-select",
				onChange: (ev) => {
					this.customCores = Number((ev.target as HTMLSelectElement).value) as 2 | 3 | 4 | 5;
					this.syncCustomCableReadout();
				},
			});
			for (const n of [2, 3, 4, 5]) {
				coresSel.appendChild(DomBuilder.el("option", { value: String(n), text: `${n} cores` }));
			}
			coresSel.value = String(this.customCores);
			addField("Cores (n)", coresSel);

			const areaSel = DomBuilder.el("select", {
				className: "aqua-select",
				onChange: (ev) => {
					this.customArea = Number((ev.target as HTMLSelectElement).value);
					this.syncCustomCableReadout();
				},
			});
			for (const a of [0.5, 0.75, 1.5, 2.5]) {
				areaSel.appendChild(DomBuilder.el("option", { value: String(a), text: `${a} mm²` }));
			}
			areaSel.value = String(this.customArea);
			addField("Section (mm²)", areaSel);

			const insulSel = DomBuilder.el("select", {
				className: "aqua-select",
				onChange: (ev) => {
					this.customInsul = Number((ev.target as HTMLSelectElement).value);
					this.syncCustomCableReadout();
				},
			});
			for (const ins of [0.4, 0.8, 1.2]) {
				insulSel.appendChild(DomBuilder.el("option", { value: String(ins), text: `${ins} mm` }));
			}
			insulSel.value = String(this.customInsul);
			addField("Insulation (mm)", insulSel);

			const matSel = DomBuilder.el("select", {
				className: "aqua-select",
				onChange: (ev) => {
					this.customMat = (ev.target as HTMLSelectElement).value as ElectricalCatalogTypes.ConductorMaterialId;
					this.syncCustomCableReadout();
				},
			});
			matSel.appendChild(DomBuilder.el("option", { value: "copper", text: "Copper (0.0172)" }));
			matSel.appendChild(DomBuilder.el("option", { value: "aluminum", text: "Aluminum (0.0282)" }));
			matSel.appendChild(DomBuilder.el("option", { value: "tinned_alloy", text: "Alloy (0.0680)" }));
			matSel.value = this.customMat;
			addField("Material", matSel);

			const lenInput = DomBuilder.el("input", {
				type: "number",
				className: "aqua-input font-mono",
				value: String(this.customMeters),
				attrs: { min: 2, max: 50 },
				onInput: (ev) => {
					this.customMeters = Math.max(2, Math.min(50, Number((ev.target as HTMLInputElement).value) || 2));
					this.syncCustomCableReadout();
				},
			});
			addField("Length (m)", lenInput);

			cfgCard.appendChild(grid);

			this.customStatsEl = DomBuilder.el("div", { className: "aqua-text-mono text-[11px]" });
			this.customBuyBtn = DomBuilder.createAquaButton({
				label: "Buy Custom Spool",
				icon: "shop",
				variant: "primary",
				size: "sm",
				onClick: () => {
					const spec = this.buildCustomSpec();
					this.opts.onBuyCable(spec, this.customMeters);
				},
			});

			const footer = DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-[#d2d8e2]" },
				this.customStatsEl,
				this.customBuyBtn,
			);
			cfgCard.appendChild(footer);
			f.appendChild(cfgCard);

			const gridPresets = DomBuilder.el("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-2.5" });
			for (const spec of ElectricalCatalog.getPresetCables()) {
				const bundleMeters = 10;
				const price = Number((spec.pricePerMeter * bundleMeters).toFixed(2));
				gridPresets.appendChild(
					this.buildCatalogCard({
						name: spec.name,
						priceLabel: `$${price.toFixed(2)}`,
						price,
						description: `${spec.coreCount} cores · ${spec.crossSectionMm2} mm² · ρ ${spec.resistivityOhmMm2PerM}`,
						meta: `Max safe load ${spec.maxSafeCurrentA} A`,
						buttonLabel: `Buy ${bundleMeters}m Reel`,
						onBuy: () => this.opts.onBuyCable(spec, bundleMeters),
					}),
				);
			}
			f.appendChild(gridPresets);
			this.contentEl.replaceChildren(f);
			this.syncCustomCableReadout();
			return;
		}

		const grid = DomBuilder.el("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-2.5" });
		if (this.activeTab === "switches") {
			for (const sw of Object.values(ElectricalCatalog.SWITCHES)) {
				grid.appendChild(
					this.buildCatalogCard({
						name: sw.name,
						priceLabel: `$${sw.price}`,
						price: sw.price,
						description: sw.description,
						meta: `Terminals: ${sw.terminals.map((t) => t.id).join(" / ")}`,
						buttonLabel: "Buy Switch",
						onBuy: () => this.opts.onBuySwitch(sw.id),
					}),
				);
			}
		} else if (this.activeTab === "lamps") {
			for (const lamp of Object.values(ElectricalCatalog.LAMP_BASES)) {
				grid.appendChild(
					this.buildCatalogCard({
						name: lamp.name,
						priceLabel: `$${lamp.price}`,
						price: lamp.price,
						description: lamp.description,
						meta: `${lamp.isConductiveChassis ? "Metal Chassis (PE Earth Req.)" : "Insulated Body"} · ${lamp.terminals.map((t) => t.id).join(" / ")}`,
						buttonLabel: "Buy Lamp Base",
						onBuy: () => this.opts.onBuyLampBase(lamp.id),
					}),
				);
			}
		} else if (this.activeTab === "bulbs") {
			for (const bulb of Object.values(ElectricalCatalog.BULBS)) {
				grid.appendChild(
					this.buildCatalogCard({
						name: bulb.name,
						priceLabel: `$${bulb.price}`,
						price: bulb.price,
						description: bulb.description,
						meta: `Class: ${bulb.category} · ${bulb.watts} W · ${(bulb.watts / 230).toFixed(2)} A @ 230V`,
						buttonLabel: "Buy Bulb",
						onBuy: () => this.opts.onBuyBulb(bulb.id),
					}),
				);
			}
		} else if (this.activeTab === "outlets") {
			for (const outlet of Object.values(ElectricalCatalog.OUTLETS)) {
				grid.appendChild(
					this.buildCatalogCard({
						name: outlet.name,
						priceLabel: `$${outlet.price}`,
						price: outlet.price,
						description: outlet.description,
						meta: `Terminals: ${outlet.terminals.map((t) => t.id).join(" / ")} · 16A 230V`,
						buttonLabel: "Buy Outlet",
						onBuy: () => this.opts.onBuyOutlet(outlet.id),
					}),
				);
			}
		} else if (this.activeTab === "appliances") {
			for (const app of Object.values(ElectricalCatalog.APPLIANCES)) {
				grid.appendChild(
					this.buildCatalogCard({
						name: app.name,
						priceLabel: `$${app.price}`,
						price: app.price,
						description: app.description,
						meta: `Load: ${app.watts} W · ${(app.watts / 230).toFixed(1)} A @ 230V · PE Earth Required`,
						buttonLabel: "Buy Appliance",
						onBuy: () => this.opts.onBuyAppliance(app.id),
					}),
				);
			}
		}
		f.appendChild(grid);
		this.contentEl.replaceChildren(f);
	}

	private buildCustomSpec(): ElectricalCatalogTypes.CableSpec {
		return ElectricalCatalog.buildCableSpec({
			coreCount: this.customCores,
			insulationThicknessMm: this.customInsul,
			crossSectionMm2: this.customArea,
			material: this.customMat,
		});
	}

	private syncCustomCableReadout(): void {
		if (!this.customStatsEl || !this.customBuyBtn) return;
		const spec = this.buildCustomSpec();
		const totalCost = Number((spec.pricePerMeter * this.customMeters).toFixed(2));
		const res = ElectricalCatalog.computeCoreResistanceOhm(spec, this.customMeters);
		DomBuilder.setText(
			this.customStatsEl,
			`ρ = ${spec.resistivityOhmMm2PerM} Ω·mm²/m · Max ${spec.maxSafeCurrentA} A · ${res.toFixed(3)} Ω/core @ ${this.customMeters}m`,
		);
		const labelSpan = this.customBuyBtn.querySelector("span");
		if (labelSpan) {
			DomBuilder.setText(labelSpan, `Buy ${this.customMeters}m ($${totalCost.toFixed(2)})`);
		}
		this.customBuyBtn.disabled = this.currentCash < totalCost;
	}

	private buildCatalogCard(cfg: {
		name: string;
		priceLabel: string;
		price: number;
		description: string;
		meta: string;
		buttonLabel: string;
		onBuy: () => void;
	}): HTMLElement {
		const btn = DomBuilder.createAquaButton({
			label: cfg.buttonLabel,
			icon: "shop",
			variant: "primary",
			size: "sm",
			disabled: this.currentCash < cfg.price,
			onClick: cfg.onBuy,
		});
		this.buyButtons.push({ price: cfg.price, btn });

		return DomBuilder.el(
			"div",
			{ className: "aqua-inset flex flex-col justify-between gap-2.5 p-3" },
			DomBuilder.el(
				"div",
				{},
				DomBuilder.el(
					"div",
					{ className: "flex items-baseline justify-between gap-2" },
					DomBuilder.el("h3", { className: "text-[13px] font-bold text-[#14171c]", text: cfg.name }),
					DomBuilder.el("span", { className: "aqua-text-badge", text: cfg.priceLabel }),
				),
				DomBuilder.el("p", { className: "mt-1 text-[11.5px] text-[#39414d]", text: cfg.description }),
				DomBuilder.el("p", { className: "mt-1.5 font-mono text-[10.5px] text-[#596475]", text: cfg.meta }),
			),
			btn,
		);
	}

	public dispose(): void {
		this.unbindBackdrop();
		this.root.remove();
	}
}
