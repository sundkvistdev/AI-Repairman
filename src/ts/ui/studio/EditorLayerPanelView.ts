import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";

export interface EditorLayerPanelCallbacks {
	onSelectActiveLayer: (layerId: string) => void;
	onToggleLimitToActiveLayer: (limit: boolean) => void;
	onToggleLayerVisible: (layerId: string) => void;
	onToggleLayerLocked: (layerId: string) => void;
	onCreateLayer: (idInput: string, labelInput: string) => void;
	onEditLayer: (
		layerId: string,
		patch: Partial<Pick<EditorCoreTypes.EditorLayerDef, "id" | "label" | "color">>,
	) => { error?: string };
	onDeleteLayer: (layerId: string) => void;
	onAssignSelectedToLayer: (layerId: string) => void;
	onSelectAllInLayer: (layerId: string) => void;
}

export interface EditorLayerPanelState {
	layers: EditorCoreTypes.EditorLayerDef[];
	activeLayerId: string;
	limitSelectionToActiveLayer: boolean;
	itemCountsByLayer: Record<string, number>;
	selectedCount: number;
}

export class EditorLayerPanelView {
	public readonly root: HTMLElement;
	private state: EditorLayerPanelState;
	private readonly cb: EditorLayerPanelCallbacks;

	private editingId: string | null = null;
	private draftId = "";
	private draftLabel = "";
	private draftColor = "#2468df";
	private errorMsg: string | null = null;

	private readonly limitCheckbox: HTMLInputElement;
	private readonly assignBtn: HTMLButtonElement;
	private readonly errorEl: HTMLElement;
	private readonly rowsHost: HTMLElement;
	private readonly newIdInput: HTMLInputElement;
	private readonly newLabelInput: HTMLInputElement;

	constructor(initial: EditorLayerPanelState, callbacks: EditorLayerPanelCallbacks) {
		this.state = initial;
		this.cb = callbacks;

		this.limitCheckbox = DomBuilder.el("input", {
			type: "checkbox",
			testId: "toggle-limit-active-layer",
			checked: initial.limitSelectionToActiveLayer,
			className: "aqua-checkbox",
			onChange: () => this.cb.onToggleLimitToActiveLayer(this.limitCheckbox.checked),
		});

		this.assignBtn = DomBuilder.createAquaButton({
			label: "Move Sel -> Active",
			size: "xs",
			testId: "btn-assign-selected-layer",
			onClick: () => this.cb.onAssignSelectedToLayer(this.state.activeLayerId),
		});

		this.errorEl = DomBuilder.el("div", {
			hidden: true,
			className: "rounded border border-[#dc3e37] bg-[#fee2e2] px-1.5 py-0.5 text-[10px] text-[#991b1b]",
		});

		this.rowsHost = DomBuilder.el("div", { className: "min-h-0 flex-1 space-y-0.5 overflow-y-auto" });

		this.newIdInput = DomBuilder.el("input", {
			type: "text",
			testId: "new-layer-id-input",
			placeholder: "new_layer_id",
			className: "aqua-input w-24 py-0.5 font-mono text-[10px]",
		});
		this.newLabelInput = DomBuilder.el("input", {
			type: "text",
			testId: "new-layer-label-input",
			placeholder: "Layer label...",
			className: "aqua-input min-w-0 flex-1 py-0.5 text-[10px]",
		});
		const createBtn = DomBuilder.createAquaButton({
			label: "Layer",
			icon: "plus",
			variant: "primary",
			size: "xs",
			testId: "btn-create-layer",
			onClick: () => {
				this.cb.onCreateLayer(this.newIdInput.value, this.newLabelInput.value);
				this.newIdInput.value = "";
				this.newLabelInput.value = "";
				this.errorMsg = null;
				this.render();
			},
		});

		this.root = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col gap-1 text-[10px]" },
			DomBuilder.el(
				"div",
				{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
				DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row text-[10px] font-medium" },
					this.limitCheckbox,
					AquaIcons.create("layers", "h-3 w-3 text-[#2468df]"),
					DomBuilder.el("span", { text: "Limit Sel to Active Layer [L]" }),
				),
				this.assignBtn,
			),
			this.errorEl,
			this.rowsHost,
			DomBuilder.el(
				"div",
				{ className: "studio-card flex items-center gap-1" },
				this.newIdInput,
				this.newLabelInput,
				createBtn,
			),
		);

		this.render();
	}

	public update(next: EditorLayerPanelState): void {
		this.state = next;
		this.render();
	}

	private render(): void {
		this.limitCheckbox.checked = this.state.limitSelectionToActiveLayer;
		this.assignBtn.hidden = this.state.selectedCount <= 0;
		const btnSpan = this.assignBtn.querySelector("span");
		if (btnSpan) {
			DomBuilder.setText(btnSpan, `Move ${this.state.selectedCount} Sel -> ${this.state.activeLayerId}`);
		}

		if (this.errorMsg) {
			this.errorEl.hidden = false;
			DomBuilder.setText(this.errorEl, this.errorMsg);
		} else {
			this.errorEl.hidden = true;
		}

		DomBuilder.replaceWithFragment(this.rowsHost, (f) => {
			for (const layer of this.state.layers) {
				const isActive = layer.id === this.state.activeLayerId;
				const isEditing = this.editingId === layer.id;
				const count = this.state.itemCountsByLayer[layer.id] ?? 0;

				const row = DomBuilder.el(
					"div",
					{
						className: isActive
							? "rounded border border-[#2468df] bg-[#eaf2fe] p-1"
							: "rounded border border-[#cfd5df] bg-white p-1",
						attrs: { "data-layer-row": layer.id },
					},
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-0.5" },
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-vis-${layer.id}`,
								title: layer.visible ? "Hide layer in 3D" : "Show layer in 3D",
								className: "aqua-btn aqua-btn-xs p-0.5",
								onClick: () => this.cb.onToggleLayerVisible(layer.id),
							},
							AquaIcons.create(layer.visible ? "eye" : "eye-off", "h-3 w-3"),
						),
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-lock-${layer.id}`,
								title: layer.locked ? "Unlock layer picking" : "Lock layer against picking",
								className: "aqua-btn aqua-btn-xs p-0.5",
								onClick: () => this.cb.onToggleLayerLocked(layer.id),
							},
							AquaIcons.create(layer.locked ? "lock" : "unlock", "h-3 w-3"),
						),
						DomBuilder.el("span", {
							className: "inline-block h-3 w-3 shrink-0 rounded-sm border border-[#7c8798]",
							style: { backgroundColor: layer.color },
						}),
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-select-${layer.id}`,
								title: "Set as Active Layer",
								className: "min-w-0 flex-1 pl-1 text-left",
								onClick: () => this.cb.onSelectActiveLayer(layer.id),
							},
							DomBuilder.el(
								"div",
								{ className: "flex items-center gap-1" },
								DomBuilder.el("span", { className: "truncate text-[10px] font-semibold text-[#181c22]", text: layer.label }),
								DomBuilder.el("span", { className: "studio-chip", text: String(count) }),
							),
							DomBuilder.el("div", {
								className: "truncate font-mono text-[9px] text-[#555f6e]",
								text: `id: ${layer.id}${isActive ? " · ACTIVE" : ""}`,
							}),
						),
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-selall-${layer.id}`,
								title: "Select all items in this layer",
								className: "aqua-btn aqua-btn-xs p-0.5",
								onClick: () => this.cb.onSelectAllInLayer(layer.id),
							},
							AquaIcons.create("crosshair", "h-3 w-3"),
						),
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-edit-${layer.id}`,
								title: "Edit layer ID, label, and color",
								className: "aqua-btn aqua-btn-xs p-0.5",
								onClick: () => {
									if (isEditing) {
										this.editingId = null;
									} else {
										this.editingId = layer.id;
										this.draftId = layer.id;
										this.draftLabel = layer.label;
										this.draftColor = layer.color;
										this.errorMsg = null;
									}
									this.render();
								},
							},
							AquaIcons.create("pencil", "h-3 w-3"),
						),
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `layer-del-${layer.id}`,
								disabled: this.state.layers.length <= 1,
								title: "Delete layer",
								className: "aqua-btn aqua-btn-xs p-0.5 text-[#c72f28]",
								onClick: () => this.cb.onDeleteLayer(layer.id),
							},
							AquaIcons.create("trash", "h-3 w-3"),
						),
					),
				);

				if (isEditing) {
					const idIn = DomBuilder.el("input", {
						type: "text",
						testId: `layer-edit-id-${layer.id}`,
						value: this.draftId,
						className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
						onInput: () => {
							this.draftId = idIn.value;
						},
					});
					const lblIn = DomBuilder.el("input", {
						type: "text",
						testId: `layer-edit-label-${layer.id}`,
						value: this.draftLabel,
						className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
						onInput: () => {
							this.draftLabel = lblIn.value;
						},
					});
					const colIn = DomBuilder.el("input", {
						type: "color",
						value: this.draftColor,
						className: "mt-0.5 h-6 w-full rounded border border-[#aeb4bf] bg-white",
						onChange: () => {
							this.draftColor = colIn.value;
						},
					});
					row.appendChild(
						DomBuilder.el(
							"div",
							{ className: "mt-1 space-y-1 border-t border-[#cfd5df] pt-1" },
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-12 gap-1" },
								DomBuilder.el("label", { className: "col-span-5 text-[9px] text-[#4b5563]" }, "Layer ID", idIn),
								DomBuilder.el("label", { className: "col-span-5 text-[9px] text-[#4b5563]" }, "Label", lblIn),
								DomBuilder.el("label", { className: "col-span-2 text-[9px] text-[#4b5563]" }, "Color", colIn),
							),
							DomBuilder.el(
								"div",
								{ className: "flex justify-end gap-1" },
								DomBuilder.createAquaButton({
									label: "Cancel",
									size: "xs",
									onClick: () => {
										this.editingId = null;
										this.render();
									},
								}),
								DomBuilder.createAquaButton({
									label: "Apply",
									icon: "check",
									variant: "primary",
									size: "xs",
									testId: `layer-save-${layer.id}`,
									onClick: () => {
										const res = this.cb.onEditLayer(layer.id, {
											id: this.draftId,
											label: this.draftLabel.trim() || this.draftId,
											color: this.draftColor,
										});
										if (res.error) {
											this.errorMsg = res.error;
										} else {
											this.editingId = null;
											this.errorMsg = null;
										}
										this.render();
									},
								}),
							),
						),
					);
				}

				f.appendChild(row);
			}
		});
	}
}
