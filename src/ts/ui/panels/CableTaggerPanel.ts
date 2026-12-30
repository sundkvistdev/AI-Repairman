import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { DomBuilder } from "../core/DomBuilder";

export interface CableTaggerPanelOptions {
	cables: ElectricalCatalogTypes.PlacedCable[];
	fixtures: ElectricalCatalogTypes.PlacedFixture[];
	initialCableId: string | null;
	fixtureId: string | null;
	onSaveTag: (cableId: string, tag: string) => void;
	onClose: () => void;
}

const QUICK_TAG_PRESETS = [
	"Main Supply",
	"Switch Feed",
	"Switch Return",
	"Neutral Bus",
	"Traveler Pair",
	"Brass Dome Drop",
];

function getFixtureLabel(fx: ElectricalCatalogTypes.PlacedFixture | undefined): string {
	if (!fx) return "Fixture";
	if (fx.kind === "breaker") return "Main Breaker";
	if (fx.kind === "switch") {
		return ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId]?.codeName ?? fx.subType;
	}
	return ElectricalCatalog.LAMP_BASES[fx.subType as ElectricalCatalogTypes.LampBaseTypeId]?.name ?? fx.subType;
}

export class CableTaggerPanel {
	public readonly root: HTMLElement;
	private selectedCableId: string | null;
	private candidateCables: ElectricalCatalogTypes.PlacedCable[];
	private unbindBackdrop: () => void;

	constructor(opts: CableTaggerPanelOptions) {
		this.candidateCables = opts.fixtureId
			? opts.cables.filter((c) => c.start.fixtureId === opts.fixtureId || c.end.fixtureId === opts.fixtureId)
			: opts.cables.filter((c) => c.id === opts.initialCableId);

		this.selectedCableId =
			this.candidateCables.find((c) => c.id === opts.initialCableId)?.id ??
			this.candidateCables[0]?.id ??
			null;

		const win = DomBuilder.createAquaWindow({
			title: "Label Cable Run",
			icon: "wrench",
			testId: "tagger-modal-window",
			onClose: opts.onClose,
			closeTestId: "tagger-close-btn",
			maxWidth: "460px",
			statusText: "Assign descriptive cable harness names for CAD schematic mode",
		});

		const body = DomBuilder.el("div", { className: "aqua-panel p-4 space-y-3" });
		const activeCable =
			this.candidateCables.find((c) => c.id === this.selectedCableId) ?? this.candidateCables[0] ?? null;

		if (this.candidateCables.length === 0 || !activeCable) {
			body.appendChild(
				DomBuilder.el("p", {
					className: "aqua-text-caption",
					text: "No cables attached to this fixture yet.",
				}),
			);
		} else {
			const input = DomBuilder.el("input", {
				id: "cable-tag-input",
				type: "text",
				className: "aqua-input w-full",
				value: activeCable.tag ?? "",
				placeholder: "e.g. Vestibule Switch Feed",
				attrs: { maxlength: 32 },
			});

			if (this.candidateCables.length > 1) {
				const listTitle = DomBuilder.el("div", {
					className: "aqua-text-sectionHeader px-0 mb-1",
					text: `Select Cable (${this.candidateCables.length} attached)`,
				});
				const listWrap = DomBuilder.el("div", { className: "space-y-1 max-h-36 overflow-y-auto aqua-scroll" });
				const rowBtns: Array<{ id: string; el: HTMLButtonElement }> = [];

				const syncRows = () => {
					for (const item of rowBtns) {
						item.el.classList.toggle("is-active", item.id === this.selectedCableId);
					}
				};

				this.candidateCables.forEach((cab, idx) => {
					const startFx = opts.fixtures.find((f) => f.id === cab.start.fixtureId);
					const endFx = opts.fixtures.find((f) => f.id === cab.end.fixtureId);
					const row = DomBuilder.el(
						"button",
						{
							type: "button",
							className: "aqua-list-row aqua-inset w-full",
							onClick: () => {
								this.selectedCableId = cab.id;
								input.value = cab.tag ?? "";
								syncRows();
							},
						},
						DomBuilder.el(
							"span",
							{ className: "aqua-list-col" },
							DomBuilder.el("span", {
								className: "aqua-list-title",
								text: cab.tag ? cab.tag : `Untagged Cable #${idx + 1}`,
							}),
							DomBuilder.el("span", {
								className: "aqua-list-subtitle",
								text: `${getFixtureLabel(startFx)} ↔ ${getFixtureLabel(endFx)} · ${cab.lengthMeters.toFixed(1)}m`,
							}),
						),
					);
					rowBtns.push({ id: cab.id, el: row });
					listWrap.appendChild(row);
				});
				syncRows();
				body.appendChild(listTitle);
				body.appendChild(listWrap);
			}

			const form = DomBuilder.el("form", { className: "space-y-3" });
			form.addEventListener("submit", (ev) => {
				ev.preventDefault();
				if (!this.selectedCableId) return;
				opts.onSaveTag(this.selectedCableId, input.value.trim());
				opts.onClose();
			});

			form.appendChild(
				DomBuilder.el(
					"div",
					{ className: "space-y-1" },
					DomBuilder.el("label", {
						className: "block text-[11.5px] font-semibold text-[#1f242c]",
						attrs: { for: "cable-tag-input" },
						text: "Cable Label (shown as core group in Wiring Mode)",
					}),
					input,
				),
			);

			const presetWrap = DomBuilder.el("div", { className: "space-y-1" });
			presetWrap.appendChild(
				DomBuilder.el("div", { className: "aqua-text-sectionHeader px-0", text: "Quick Labels" }),
			);
			const chipRow = DomBuilder.el("div", { className: "flex flex-wrap gap-1.5" });
			for (const preset of QUICK_TAG_PRESETS) {
				chipRow.appendChild(
					DomBuilder.createAquaButton({
						label: preset,
						variant: "silver",
						size: "xs",
						onClick: () => {
							input.value = preset;
						},
					}),
				);
			}
			presetWrap.appendChild(chipRow);
			form.appendChild(presetWrap);

			const actions = DomBuilder.el(
				"div",
				{ className: "flex justify-end gap-2 pt-1" },
				DomBuilder.createAquaButton({
					label: "Cancel",
					variant: "silver",
					size: "sm",
					onClick: opts.onClose,
				}),
				DomBuilder.el(
					"button",
					{
						type: "submit",
						className: "aqua-btn-primary",
					},
					"Save Label",
				),
			);
			form.appendChild(actions);
			body.appendChild(form);
			window.setTimeout(() => input.focus(), 10);
		}

		win.bodyEl.appendChild(body);
		this.root = DomBuilder.el(
			"div",
			{
				className: "aqua-overlay-backdrop",
				role: "dialog",
				ariaLabel: "Cable Tagger",
				attrs: { "aria-modal": "true" },
			},
			win.root,
		);
		this.unbindBackdrop = DomBuilder.bindBackdropClose(this.root, opts.onClose);
	}

	public dispose(): void {
		this.unbindBackdrop();
		this.root.remove();
	}
}
