import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

export interface EditorHierarchyTreeState {
	layers: EditorCoreTypes.EditorLayerDef[];
	activeLayerId: string;
	limitSelectionToActiveLayer: boolean;
	items: StudioUiTypes.HierarchyItem[];
	selectedKeys: string[];
	primaryKey: string | null;
}

export interface EditorHierarchyTreeCallbacks {
	onSelectItem: (key: string, mods: StudioUiTypes.LayerSelectModifiers) => void;
	onToggleExpandItem?: (key: string) => void;
	onSelectAll: () => void;
	onInvertSelection: () => void;
	onDeselectAll: () => void;
	onDuplicateSelected: () => void;
	onDeleteSelected: () => void;
	onFocusSelected: () => void;
}

export class EditorHierarchyTreeView {
	public readonly root: HTMLElement;
	private state: EditorHierarchyTreeState;
	private readonly cb: EditorHierarchyTreeCallbacks;
	private query = "";
	private readonly collapsedLayers = new Set<string>();

	private readonly searchInput: HTMLInputElement;
	private readonly focusBtn: HTMLButtonElement;
	private readonly dupBtn: HTMLButtonElement;
	private readonly delBtn: HTMLButtonElement;
	private readonly treeHost: HTMLElement;

	constructor(initial: EditorHierarchyTreeState, callbacks: EditorHierarchyTreeCallbacks) {
		this.state = initial;
		this.cb = callbacks;

		this.searchInput = DomBuilder.el("input", {
			type: "text",
			placeholder: "Filter hierarchy...",
			className: "aqua-input min-w-[90px] flex-1 py-0.5 text-[10px]",
			onInput: () => {
				this.query = this.searchInput.value;
				this.renderTree();
			},
		});

		const allBtn = DomBuilder.createAquaButton({ label: "All", size: "xs", onClick: () => this.cb.onSelectAll() });
		const invBtn = DomBuilder.createAquaButton({ label: "Inv", size: "xs", onClick: () => this.cb.onInvertSelection() });
		const noneBtn = DomBuilder.createAquaButton({ label: "None", size: "xs", onClick: () => this.cb.onDeselectAll() });

		this.focusBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Focus camera on selection [F]",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => this.cb.onFocusSelected(),
			},
			AquaIcons.create("crosshair", "h-3 w-3"),
		);
		this.dupBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Duplicate selected [Shift+D]",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => this.cb.onDuplicateSelected(),
			},
			AquaIcons.create("copy", "h-3 w-3"),
		);
		this.delBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Delete selected [Del]",
				className: "aqua-btn aqua-btn-xs p-0.5 text-[#c72f28]",
				onClick: () => this.cb.onDeleteSelected(),
			},
			AquaIcons.create("trash", "h-3 w-3"),
		);

		this.treeHost = DomBuilder.el("div", {
			className: "min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded border border-[#c3c9d4] bg-[#f4f6fa] p-0.5",
		});

		this.root = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col gap-1 text-[10px]" },
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-0.5" },
				this.searchInput,
				allBtn,
				invBtn,
				noneBtn,
				this.focusBtn,
				this.dupBtn,
				this.delBtn,
			),
			this.treeHost,
		);

		this.update(initial);
	}

	public update(next: EditorHierarchyTreeState): void {
		this.state = next;
		const noneSel = next.selectedKeys.length === 0;
		this.focusBtn.disabled = noneSel;
		this.dupBtn.disabled = noneSel;
		this.delBtn.disabled = noneSel;
		this.renderTree();
	}

	private renderTree(): void {
		const q = this.query.trim().toLowerCase();
		const filtered = q
			? this.state.items.filter(
					(it) =>
						it.label.toLowerCase().includes(q) ||
						it.typeLabel.toLowerCase().includes(q) ||
						it.layerId.toLowerCase().includes(q),
				)
			: this.state.items;

		const grouped = new Map<string, StudioUiTypes.HierarchyItem[]>();
		for (const l of this.state.layers) grouped.set(l.id, []);
		for (const it of filtered) {
			const bucket = grouped.get(it.layerId) ?? grouped.get(this.state.layers[0]?.id ?? "");
			if (bucket) bucket.push(it);
		}
		const selSet = new Set(this.state.selectedKeys);

		DomBuilder.replaceWithFragment(this.treeHost, (f) => {
			for (const layer of this.state.layers) {
				const layerItems = grouped.get(layer.id) ?? [];
				const isCollapsed = this.collapsedLayers.has(layer.id);
				const blocked = this.state.limitSelectionToActiveLayer && layer.id !== this.state.activeLayerId;

				const layerHeader = DomBuilder.el(
					"button",
					{
						type: "button",
						className:
							"flex w-full items-center gap-1 bg-[#e8edf5] px-1 py-0.5 text-left text-[10px] font-bold text-[#1d2430] hover:bg-[#dce4f0]",
						onClick: () => {
							if (this.collapsedLayers.has(layer.id)) this.collapsedLayers.delete(layer.id);
							else this.collapsedLayers.add(layer.id);
							this.renderTree();
						},
					},
					AquaIcons.create(isCollapsed ? "chevron-right" : "chevron-down", "h-3 w-3"),
					DomBuilder.el("span", {
						className: "inline-block h-2 w-2 shrink-0 rounded-sm border border-[#7c8798]",
						style: { backgroundColor: layer.color },
					}),
					DomBuilder.el("span", { className: "truncate", text: layer.label }),
					DomBuilder.el(
						"span",
						{ className: "ml-auto flex items-center gap-1 font-mono text-[9px] text-[#555f6e]" },
						!layer.visible ? AquaIcons.create("eye-off", "h-2.5 w-2.5") : null,
						layer.locked ? AquaIcons.create("lock", "h-2.5 w-2.5 text-[#c72f28]") : null,
						blocked ? DomBuilder.el("span", { text: "FILTER" }) : null,
						DomBuilder.el("span", { text: `(${layerItems.length})` }),
					),
				);

				const box = DomBuilder.el("div", { className: "overflow-hidden rounded border border-[#cfd5df] bg-white" }, layerHeader);

				if (!isCollapsed) {
					const inner = DomBuilder.el("div", { className: "space-y-0.5 p-0.5" });
					if (layerItems.length === 0) {
						inner.appendChild(
							DomBuilder.el("div", { className: "px-2 py-0.5 text-[9.5px] italic text-[#6b7280]", text: "Empty" }),
						);
					} else {
						for (const it of layerItems) {
							const isSel = selSet.has(it.key);
							const isPrimary = it.key === this.state.primaryKey;
							const indentPx = (it.depth ?? 0) * 10;
							const row = DomBuilder.el(
								"div",
								{
									className: `studio-row ${isPrimary || isSel ? "is-active" : ""} ${
										layer.locked || !layer.visible || blocked ? "opacity-55" : ""
									}`.trim(),
									style: { paddingLeft: `${4 + indentPx}px` },
									attrs: { "data-hierarchy-key": it.key },
									onClick: (ev) =>
										this.cb.onSelectItem(it.key, {
											ctrl: ev.ctrlKey || ev.metaKey,
											shift: ev.shiftKey,
										}),
								},
								DomBuilder.el(
									"div",
									{ className: "flex min-w-0 items-center gap-1" },
									it.hasChildren && this.cb.onToggleExpandItem
										? DomBuilder.el(
												"button",
												{
													type: "button",
													className: "shrink-0",
													onClick: (ev) => {
														ev.stopPropagation();
														this.cb.onToggleExpandItem?.(it.key);
													},
												},
												AquaIcons.create(it.isExpanded ? "chevron-down" : "chevron-right", "h-3 w-3"),
											)
										: null,
									DomBuilder.el("span", { className: "truncate font-medium", text: it.label }),
								),
								DomBuilder.el("span", { className: "studio-chip", text: it.typeLabel }),
							);
							inner.appendChild(row);
						}
					}
					box.appendChild(inner);
				}
				f.appendChild(box);
			}
		});
	}
}
