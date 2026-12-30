import { MissionCatalog } from "../../simulation/MissionCatalog";
import { SaveGameManagerTypes } from "../../simulation/SaveGameManagerTypes";
import { DomBuilder } from "../core/DomBuilder";

export interface SaveLoadPanelOptions {
	canSave: boolean;
	slots: SaveGameManagerTypes.SaveSlotSummary[];
	statusNotice: string | null;
	onSaveSlot: (slotId: SaveGameManagerTypes.SaveSlotId) => void;
	onLoadSlot: (slotId: SaveGameManagerTypes.SaveSlotId) => void;
	onDeleteSlot: (slotId: SaveGameManagerTypes.SaveSlotId) => void;
	onClose: () => void;
}

export class SaveLoadPanel {
	public readonly root: HTMLElement;
	private noticeBanner: HTMLElement;
	private listWrap: HTMLElement;
	private canSave: boolean;
	private unbindBackdrop: () => void;
	private readonly opts: SaveLoadPanelOptions;

	constructor(opts: SaveLoadPanelOptions) {
		this.opts = opts;
		this.canSave = opts.canSave;

		const win = DomBuilder.createAquaWindow({
			title: "Save & Load Shift",
			icon: "save",
			testId: "saves-modal-window",
			onClose: opts.onClose,
			closeTestId: "saves-close-btn",
			width: "min(680px, calc(100vw - 32px))",
			height: "min(540px, calc(100vh - 32px))",
			statusText: "F5 Quick Save (Slot 1) · F9 Quick Load (Slot 1) · Autosave before 3 AM inspection",
		});

		this.noticeBanner = DomBuilder.el("div", {
			className: "aqua-inset mb-3 px-3 py-1.5 text-[11.5px] font-semibold text-[#1d4ed8]",
			testId: "save-status-notice",
			hidden: !opts.statusNotice,
			text: opts.statusNotice ?? "",
		});

		this.listWrap = DomBuilder.el("div", { className: "space-y-2" });
		const body = DomBuilder.el("div", { className: "aqua-panel min-h-full p-4" }, this.noticeBanner, this.listWrap);
		win.bodyEl.className = "aqua-window-body aqua-scroll";
		win.bodyEl.appendChild(body);

		this.root = DomBuilder.el(
			"div",
			{
				className: "aqua-overlay-backdrop",
				role: "dialog",
				ariaLabel: "Save and Load Shift",
				attrs: { "aria-modal": "true" },
			},
			win.root,
		);
		this.unbindBackdrop = DomBuilder.bindBackdropClose(this.root, opts.onClose);

		this.renderSlots(opts.slots);
	}

	public update(params: {
		canSave: boolean;
		slots: SaveGameManagerTypes.SaveSlotSummary[];
		statusNotice: string | null;
	}): void {
		this.canSave = params.canSave;
		if (params.statusNotice) {
			DomBuilder.setText(this.noticeBanner, params.statusNotice);
			this.noticeBanner.hidden = false;
		} else {
			this.noticeBanner.hidden = true;
		}
		this.renderSlots(params.slots);
	}

	private renderSlots(slots: SaveGameManagerTypes.SaveSlotSummary[]): void {
		const f = document.createDocumentFragment();
		for (const slot of slots) {
			const save = slot.save;
			const missionTitle = save ? MissionCatalog.getById(save.missionId).title : null;
			const savedDate = save ? new Date(save.savedAtIso).toLocaleString() : null;

			const infoCol = DomBuilder.el(
				"div",
				{ className: "min-w-0 flex-1" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-2" },
					DomBuilder.el("span", { className: "text-[13px] font-bold text-[#14171c]", text: slot.defaultName }),
					missionTitle ? DomBuilder.el("span", { className: "aqua-text-badge", text: missionTitle }) : null,
				),
				save
					? DomBuilder.el("div", {
							className: "mt-0.5 text-[11px] text-[#454d59]",
							text: `${save.label} · $${save.cash.toFixed(0)} · Room: ${save.playerPose.room} · ${save.fixtures.length} fixtures · ${save.cables.length} cables · ${savedDate ?? ""}`,
						})
					: DomBuilder.el("div", { className: "mt-0.5 text-[11px] text-[#7a828f]", text: "Empty slot" }),
			);

			const actions = DomBuilder.el("div", { className: "flex items-center gap-1.5 shrink-0" });
			if (this.canSave && slot.slotId !== "autosave") {
				actions.appendChild(
					DomBuilder.createAquaButton({
						label: `Save ${slot.defaultName}`,
						variant: "primary",
						size: "sm",
						testId: `save-btn-${slot.slotId}`,
						onClick: () => this.opts.onSaveSlot(slot.slotId),
					}),
				);
			}
			actions.appendChild(
				DomBuilder.createAquaButton({
					label: `Load ${slot.defaultName}`,
					variant: "silver",
					size: "sm",
					disabled: !save,
					testId: `load-btn-${slot.slotId}`,
					onClick: () => this.opts.onLoadSlot(slot.slotId),
				}),
			);
			if (save) {
				actions.appendChild(
					DomBuilder.createAquaButton({
						label: "Delete",
						variant: "danger",
						size: "sm",
						testId: `delete-btn-${slot.slotId}`,
						title: `Delete ${slot.defaultName}`,
						onClick: () => this.opts.onDeleteSlot(slot.slotId),
					}),
				);
			}

			f.appendChild(
				DomBuilder.el(
					"div",
					{
						className: "aqua-inset flex flex-wrap items-center justify-between gap-3 p-3",
						attrs: { "data-save-slot": slot.slotId },
					},
					infoCol,
					actions,
				),
			);
		}
		this.listWrap.replaceChildren(f);
	}

	public dispose(): void {
		this.unbindBackdrop();
		this.root.remove();
	}
}
