import { PropertySystem } from "../../editor/PropertySystem";
import { UnifiedSceneModelTypes } from "../../editor/UnifiedSceneModelTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";

export interface ComponentInspectorState {
	entities: UnifiedSceneModelTypes.UnifiedEntity[];
	selectedKeys: string[];
	targetKind: UnifiedSceneModelTypes.EditorTargetKind;
}

export class ComponentInspectorView {
	public readonly root: HTMLElement;
	private state: ComponentInspectorState;
	private readonly onUpdateEntities: (
		next: UnifiedSceneModelTypes.UnifiedEntity[],
		actionLabel: string,
	) => void;
	private readonly collapsed = new Set<string>();
	private addType = "";

	private readonly countEl: HTMLSpanElement;
	private readonly kindEl: HTMLSpanElement;
	private readonly bodyEl: HTMLElement;

	constructor(
		initial: ComponentInspectorState,
		onUpdateEntities: (next: UnifiedSceneModelTypes.UnifiedEntity[], actionLabel: string) => void,
	) {
		this.state = initial;
		this.onUpdateEntities = onUpdateEntities;

		this.countEl = DomBuilder.el("span", { className: "font-bold uppercase text-[#1b50b5]", text: "Inspector (0)" });
		this.kindEl = DomBuilder.el("span", { className: "font-mono text-[9.5px] text-[#555f6e]", text: "" });
		this.bodyEl = DomBuilder.el("div", { className: "min-h-0 flex-1 space-y-1 overflow-y-auto p-1" });

		this.root = DomBuilder.el(
			"aside",
			{
				testId: "studio-property-inspector",
				ariaLabel: "Property Inspector",
				className:
					"flex h-full w-64 shrink-0 flex-col border-l border-[#b8c0cd] bg-[#f4f6fa] text-[10px] text-[#181c22]",
			},
			DomBuilder.el("div", { className: "studio-pane-header" }, this.countEl, this.kindEl),
			this.bodyEl,
		);

		this.update(initial);
	}

	public update(next: ComponentInspectorState): void {
		this.state = next;
		const selSet = new Set(next.selectedKeys);
		const selectedEntities = next.entities.filter((e) => selSet.has(e.key));
		const view = PropertySystem.buildInspectorView(selectedEntities, next.targetKind);

		if (!view.visible) {
			this.root.hidden = true;
			return;
		}
		this.root.hidden = false;
		DomBuilder.setText(this.countEl, `Inspector (${view.selectionCount})`);
		DomBuilder.setText(this.kindEl, view.selectionCount === 1 ? selectedEntities[0].objectKind : "multi-select");

		DomBuilder.replaceWithFragment(this.bodyEl, (f) => {
			// Identity box
			const idBox = DomBuilder.el("div", { className: "studio-card space-y-1" });
			if (view.singleIdVisible) {
				const idIn = DomBuilder.el("input", {
					type: "text",
					testId: "inspector-identity-id",
					value: view.singleIdValue,
					className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
					onChange: () =>
						this.onUpdateEntities(
							PropertySystem.applyIdentityFieldChange(this.state.entities, selSet, "id", idIn.value),
							"Rename entity ID",
						),
				});
				idBox.appendChild(
					DomBuilder.el("label", { className: "block" }, DomBuilder.el("span", { className: "text-[9px] font-semibold uppercase text-[#4b5563]", text: "ID (unique)" }), idIn),
				);
			}

			const lblIn = DomBuilder.el("input", {
				type: "text",
				testId: "inspector-identity-label",
				value: view.labelState === "mixed" ? "" : view.labelValue,
				placeholder: view.labelState === "mixed" ? "Mixed" : "",
				className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () =>
					this.onUpdateEntities(
						PropertySystem.applyIdentityFieldChange(this.state.entities, selSet, "label", lblIn.value),
						"Update label",
					),
			});
			const descIn = DomBuilder.el("input", {
				type: "text",
				value: view.descriptionState === "mixed" ? "" : view.descriptionValue,
				placeholder: view.descriptionState === "mixed" ? "Mixed" : "",
				className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () =>
					this.onUpdateEntities(
						PropertySystem.applyIdentityFieldChange(this.state.entities, selSet, "description", descIn.value),
						"Update description",
					),
			});
			const layerIn = DomBuilder.el("input", {
				type: "text",
				value: view.layerState === "mixed" ? "" : view.layerValue,
				placeholder: view.layerState === "mixed" ? "Mixed" : "",
				className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
				onChange: () =>
					this.onUpdateEntities(
						PropertySystem.applyIdentityFieldChange(this.state.entities, selSet, "layerId", layerIn.value),
						"Change layer",
					),
			});

			idBox.append(
				DomBuilder.el("label", { className: "block" }, DomBuilder.el("span", { className: "text-[9px] font-semibold uppercase text-[#4b5563]", text: "Label" }), lblIn),
				DomBuilder.el("label", { className: "block" }, DomBuilder.el("span", { className: "text-[9px] font-semibold uppercase text-[#4b5563]", text: "Description" }), descIn),
				DomBuilder.el("label", { className: "block" }, DomBuilder.el("span", { className: "text-[9px] font-semibold uppercase text-[#4b5563]", text: "Layer" }), layerIn),
			);
			f.appendChild(idBox);

			// Components
			for (const comp of view.components) {
				const isCollapsed = this.collapsed.has(comp.type);
				const header = DomBuilder.el(
					"div",
					{ className: "studio-section-head" },
					DomBuilder.el(
						"button",
						{
							type: "button",
							className: "flex flex-1 items-center gap-1 text-left font-bold text-[#181c22]",
							onClick: () => {
								if (this.collapsed.has(comp.type)) this.collapsed.delete(comp.type);
								else this.collapsed.add(comp.type);
								this.update(this.state);
							},
						},
						AquaIcons.create(isCollapsed ? "chevron-right" : "chevron-down", "h-3 w-3"),
						DomBuilder.el("span", { text: comp.type }),
					),
					comp.removable
						? DomBuilder.el(
								"button",
								{
									type: "button",
									ariaLabel: `Remove ${comp.type}`,
									className: "text-[#c72f28] hover:opacity-80",
									onClick: () =>
										this.onUpdateEntities(
											PropertySystem.removeComponentFromSelection(this.state.entities, selSet, comp.type),
											`Remove ${comp.type}`,
										),
								},
								AquaIcons.create("trash", "h-3 w-3"),
							)
						: null,
				);

				const sec = DomBuilder.el("div", { className: "studio-section" }, header);
				if (!isCollapsed) {
					const body = DomBuilder.el("div", { className: "studio-section-body" });
					for (const field of comp.fields) {
						let control: HTMLElement;
						if (field.kind === "boolean") {
							const cb = DomBuilder.el("input", {
								type: "checkbox",
								checked: field.state === "uniform" && Boolean(field.value),
								className: "aqua-checkbox",
								onChange: () =>
									this.onUpdateEntities(
										PropertySystem.applyComponentPropChange(
											this.state.entities,
											selSet,
											comp.type,
											field.key,
											cb.checked,
										),
										`Edit ${comp.type}.${field.key}`,
									),
							});
							cb.indeterminate = field.state === "mixed";
							control = cb;
						} else if (field.kind === "select") {
							const sel = DomBuilder.el("select", {
								className: "aqua-select w-28 py-0.5 text-[10px]",
								onChange: () => {
									if (!sel.value) return;
									this.onUpdateEntities(
										PropertySystem.applyComponentPropChange(
											this.state.entities,
											selSet,
											comp.type,
											field.key,
											sel.value,
										),
										`Edit ${comp.type}.${field.key}`,
									);
								},
							});
							if (field.state === "mixed") {
								sel.appendChild(DomBuilder.el("option", { value: "", text: "Mixed" }));
							}
							for (const opt of field.options ?? []) {
								sel.appendChild(DomBuilder.el("option", { value: opt, text: opt }));
							}
							sel.value = field.state === "mixed" ? "" : String(field.value ?? "");
							control = sel;
						} else if (field.kind === "color") {
							const col = DomBuilder.el("input", {
								type: "color",
								value: field.state === "mixed" ? "#888888" : String(field.value ?? "#ffffff"),
								className: "h-5 w-14 rounded border border-[#aeb4bf] bg-white",
								onChange: () =>
									this.onUpdateEntities(
										PropertySystem.applyComponentPropChange(
											this.state.entities,
											selSet,
											comp.type,
											field.key,
											col.value,
										),
										`Edit ${comp.type}.${field.key}`,
									),
							});
							control = col;
						} else if (field.kind === "number") {
							const num = DomBuilder.el("input", {
								type: "number",
								value: field.state === "mixed" ? "" : String(field.value ?? ""),
								placeholder: field.state === "mixed" ? "Mixed" : "",
								attrs: {
									step: String(field.step ?? 0.05),
									min: field.min !== undefined ? String(field.min) : undefined,
									max: field.max !== undefined ? String(field.max) : undefined,
								},
								className: "aqua-input w-24 py-0.5 text-right font-mono text-[10px]",
								onChange: () => {
									const v = Number(num.value);
									if (!Number.isFinite(v)) return;
									this.onUpdateEntities(
										PropertySystem.applyComponentPropChange(
											this.state.entities,
											selSet,
											comp.type,
											field.key,
											v,
										),
										`Edit ${comp.type}.${field.key}`,
									);
								},
							});
							control = num;
						} else {
							const txt = DomBuilder.el("input", {
								type: "text",
								value: field.state === "mixed" ? "" : String(field.value ?? ""),
								placeholder: field.state === "mixed" ? "Mixed" : "",
								className: "aqua-input w-28 py-0.5 text-[10px]",
								onChange: () =>
									this.onUpdateEntities(
										PropertySystem.applyComponentPropChange(
											this.state.entities,
											selSet,
											comp.type,
											field.key,
											txt.value,
										),
										`Edit ${comp.type}.${field.key}`,
									),
							});
							control = txt;
						}
						body.appendChild(
							DomBuilder.el(
								"div",
								{ className: "flex items-center justify-between gap-1.5" },
								DomBuilder.el("span", { className: "shrink-0 text-[9.5px] text-[#4b5563]", text: field.label }),
								control,
							),
						);
					}
					sec.appendChild(body);
				}
				f.appendChild(sec);
			}

			// Add component bar
			if (view.addableComponents.length > 0) {
				if (!this.addType || !view.addableComponents.includes(this.addType as UnifiedSceneModelTypes.UnifiedComponentType)) {
					this.addType = view.addableComponents[0];
				}
				const addSel = DomBuilder.el("select", {
					testId: "inspector-add-component-select",
					className: "aqua-select min-w-0 flex-1 py-0.5 text-[10px]",
					onChange: () => {
						this.addType = addSel.value;
					},
				});
				for (const ct of view.addableComponents) {
					addSel.appendChild(DomBuilder.el("option", { value: ct, text: ct }));
				}
				addSel.value = this.addType;

				const addBtn = DomBuilder.createAquaButton({
					label: "Add",
					icon: "plus",
					variant: "primary",
					size: "xs",
					testId: "inspector-add-component-btn",
					onClick: () => {
						const chosen = (this.addType || view.addableComponents[0]) as UnifiedSceneModelTypes.UnifiedComponentType;
						if (!chosen) return;
						this.onUpdateEntities(
							PropertySystem.addComponentToSelection(this.state.entities, selSet, chosen),
							`Add ${chosen}`,
						);
					},
				});
				f.appendChild(DomBuilder.el("div", { className: "studio-card flex items-center gap-1" }, addSel, addBtn));
			}
		});
	}
}
