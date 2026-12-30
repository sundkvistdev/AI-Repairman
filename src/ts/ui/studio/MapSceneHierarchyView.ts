import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

interface RigidComponentNode {
	kind: "Transform" | "Mesh / Geometry" | "Collider" | "Interactable / Routine" | "Volume / Env";
	summary: string;
}

function resolveObjectComponents(
	bundle: HouseLoaderTypes.LoadedHouseBundle,
	key: string,
): RigidComponentNode[] {
	const [cat, idxStr] = key.split(":");
	const idx = Number(idxStr);
	if (!Number.isInteger(idx) || idx < 0) return [];

	const comps: RigidComponentNode[] = [];
	if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
		const el = bundle.geometry[cat]?.[idx];
		if (!el) return [];
		const rot = RotationDegreesUtils.resolveEulerDegrees(el.rotDeg, el.rot, el.rotY);
		comps.push({
			kind: "Transform",
			summary: `pos=[${el.pos.join(", ")}] rot=[${rot.join("°, ")}°] size=[${el.size.join(", ")}]`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `material=${el.material}`,
		});
		if (el.collider?.enabled !== false && el.collider) {
			comps.push({
				kind: "Collider",
				summary: `Attached box collider [${(el.collider.size ?? el.size).join(", ")}]`,
			});
		}
		return comps;
	}

	if (cat === "props") {
		const p = bundle.geometry.props?.[idx];
		if (!p) return [];
		const rot = RotationDegreesUtils.resolveEulerDegrees(p.rotDeg);
		comps.push({
			kind: "Transform",
			summary: `pos=[${p.pos.join(", ")}] rot=[${rot.join("°, ")}°] scale=[${(p.scale ?? [1, 1, 1]).join(", ")}]`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `partRef=${p.partId}`,
		});
		comps.push({
			kind: "Collider",
			summary: p.colliderEnabled === false ? "Collider disabled" : "Part-derived oriented collider(s)",
		});
		if (p.interactable?.enabled || p.routineId || p.interactable?.routineId) {
			comps.push({
				kind: "Interactable / Routine",
				summary: `${p.interactable?.label ?? "Interact"} -> ${p.routineId ?? p.interactable?.routineId ?? "none"}`,
			});
		}
		return comps;
	}

	if (cat === "terrains") {
		const t = bundle.geometry.terrains?.[idx];
		if (!t) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${t.pos.join(", ")}] area=${t.width}m x ${t.depth}m`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `grid=${t.resolutionX}x${t.resolutionZ} wrap=${t.wrapMode} tex=${t.paintBaseTextureId}`,
		});
		comps.push({
			kind: "Collider",
			summary: t.colliderEnabled !== false ? "Heightfield walk/ray collider active" : "Collider OFF",
		});
		return comps;
	}

	if (cat === "buildingMeshes") {
		const bm = bundle.geometry.buildingMeshes?.[idx];
		if (!bm) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${bm.pos.join(", ")}] rot=[${(bm.rotDeg ?? [0, 0, 0]).join("°, ")}°] scale=[${(bm.scale ?? [1, 1, 1]).join(", ")}]`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `class=${bm.meshClass} asset=${bm.meshAssetId || "parametric"}`,
		});
		comps.push({
			kind: "Collider",
			summary: bm.colliderEnabled !== false ? "Shell box collider active" : "Collider OFF",
		});
		return comps;
	}

	if (cat === "vegetations") {
		const v = bundle.geometry.vegetations?.[idx];
		if (!v) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${v.pos.join(", ")}] area=${v.areaSize[0]}x${v.areaSize[1]}m h=${v.minHeight}..${v.maxHeight}m`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `mode=${v.mode} count=${v.count} tex=${v.textureId ?? "procedural"}`,
		});
		return comps;
	}

	if (cat === "trees") {
		const tr = bundle.geometry.trees?.[idx];
		if (!tr) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${tr.pos.join(", ")}] trunkH=${tr.trunkHeight}m`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: `mode=${tr.mode} canopyR=${tr.canopyRadius}m`,
		});
		comps.push({
			kind: "Collider",
			summary: tr.colliderEnabled !== false ? "Trunk cylinder collider active" : "Scenery only",
		});
		return comps;
	}

	if (cat === "colliders") {
		const c = bundle.geometry.colliders[idx];
		if (!c) return [];
		comps.push({
			kind: "Collider",
			summary: `AABB [${c.minX}..${c.maxX}, ${c.minY}..${c.maxY}, ${c.minZ}..${c.maxZ}] ${c.enabled === false ? "(DISABLED)" : "(ACTIVE)"}`,
		});
		return comps;
	}

	if (cat === "windows") {
		const w = bundle.geometry.windows[idx];
		if (!w) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${w.pos.join(", ")}] size=${w.width ?? 1.2}x${w.height ?? 1.2}m`,
		});
		comps.push({
			kind: "Mesh / Geometry",
			summary: "Architectural window cutout / glass pane",
		});
		return comps;
	}

	if (cat === "rooms") {
		const rm = bundle.meta.rooms[idx];
		if (!rm) return [];
		comps.push({
			kind: "Volume / Env",
			summary: `Bounds [${rm.minX}..${rm.maxX}, ${rm.minY}..${rm.maxY}, ${rm.minZ}..${rm.maxZ}] room=${rm.id}`,
		});
		return comps;
	}

	if (cat === "recommendedSlots") {
		const sl = bundle.meta.recommendedSlots[idx];
		if (!sl) return [];
		comps.push({
			kind: "Transform",
			summary: `pos=[${sl.position.x}, ${sl.position.y}, ${sl.position.z}] norm=[${sl.normal.x}, ${sl.normal.y}, ${sl.normal.z}]`,
		});
		comps.push({
			kind: "Volume / Env",
			summary: `kind=${sl.kind} (${sl.hintSubType}) room=${sl.room}`,
		});
		return comps;
	}

	if (cat === "skybox" && bundle.geometry.skybox) {
		const sb = bundle.geometry.skybox;
		comps.push({
			kind: "Volume / Env",
			summary: `size=[${sb.size.join(", ")}] enabled=${sb.enabled}`,
		});
		return comps;
	}

	return comps;
}

export class MapSceneHierarchyView {
	public readonly root: HTMLElement;
	private state: StudioUiTypes.MapSceneHierarchyState;
	private readonly cb: StudioUiTypes.MapSceneHierarchyCallbacks;

	private search = "";
	private filterLayerId = "__all__";
	private readonly expandedKeys = new Set<string>();

	private readonly titleEl: HTMLSpanElement;
	private readonly selCountEl: HTMLSpanElement;
	private readonly dupBtn: HTMLButtonElement;
	private readonly focusBtn: HTMLButtonElement;
	private readonly delBtn: HTMLButtonElement;
	private readonly searchInput: HTMLInputElement;
	private readonly layerFilterSelect: HTMLSelectElement;
	private readonly treeHost: HTMLElement;

	constructor(
		initial: StudioUiTypes.MapSceneHierarchyState,
		callbacks: StudioUiTypes.MapSceneHierarchyCallbacks,
	) {
		this.state = initial;
		this.cb = callbacks;
		if (initial.primaryKey) {
			this.expandedKeys.add(initial.primaryKey);
		}

		this.titleEl = DomBuilder.el("span", {
			className: "font-bold uppercase tracking-wide text-[#1b50b5]",
			text: "Map Hierarchy · Objects (0/0)",
		});
		this.selCountEl = DomBuilder.el("span", {
			className: "font-mono text-[9.5px] font-semibold text-[#1d5fd1]",
			text: "0 sel",
		});

		const allBtn = DomBuilder.createAquaButton({ label: "All", size: "xs", onClick: () => this.cb.onSelectAll() });
		const invBtn = DomBuilder.createAquaButton({ label: "Inv", size: "xs", onClick: () => this.cb.onInvertSelection() });
		const noneBtn = DomBuilder.createAquaButton({ label: "None", size: "xs", onClick: () => this.cb.onDeselectAll() });

		this.dupBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Duplicate",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => this.cb.onDuplicateSelected(),
			},
			AquaIcons.create("copy", "h-3 w-3"),
		);
		this.focusBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Focus",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => this.cb.onFocusSelected(),
			},
			AquaIcons.create("crosshair", "h-3 w-3"),
		);
		this.delBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Delete",
				className: "aqua-btn aqua-btn-xs p-0.5 text-[#c72f28]",
				onClick: () => this.cb.onDeleteSelected(),
			},
			AquaIcons.create("trash", "h-3 w-3"),
		);

		this.searchInput = DomBuilder.el("input", {
			type: "text",
			placeholder: "Filter objects / components...",
			className: "aqua-input min-w-0 flex-1 py-0.5 text-[10px]",
			onInput: () => {
				this.search = this.searchInput.value;
				this.renderTree();
			},
		});

		this.layerFilterSelect = DomBuilder.el("select", {
			className: "aqua-select py-0.5 text-[10px]",
			onChange: () => {
				this.filterLayerId = this.layerFilterSelect.value;
				this.renderTree();
			},
		});

		this.treeHost = DomBuilder.el("div", {
			className: "min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5",
		});

		this.root = DomBuilder.el(
			"div",
			{
				testId: "map-scene-hierarchy-panel",
				className: "studio-card flex min-h-0 flex-1 flex-col gap-1 text-[10px]",
			},
			DomBuilder.el("div", { className: "flex items-center justify-between gap-1" }, this.titleEl, this.selCountEl),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-6 gap-0.5" },
				allBtn,
				invBtn,
				noneBtn,
				this.dupBtn,
				this.focusBtn,
				this.delBtn,
			),
			DomBuilder.el("div", { className: "flex gap-1" }, this.searchInput, this.layerFilterSelect),
			this.treeHost,
		);

		this.update(initial);
	}

	public update(next: StudioUiTypes.MapSceneHierarchyState): void {
		this.state = next;
		const noneSel = next.selectedKeys.length === 0;
		this.dupBtn.disabled = noneSel;
		this.focusBtn.disabled = noneSel;
		this.delBtn.disabled = noneSel;
		DomBuilder.setText(this.selCountEl, `${next.selectedKeys.length} sel`);

		// Sync layer filter options
		const curFilter = this.filterLayerId;
		this.layerFilterSelect.replaceChildren(DomBuilder.el("option", { value: "__all__", text: "All Layers" }));
		for (const l of next.layers) {
			this.layerFilterSelect.appendChild(DomBuilder.el("option", { value: l.id, text: l.label }));
		}
		this.layerFilterSelect.value =
			curFilter === "__all__" || next.layers.some((l) => l.id === curFilter) ? curFilter : "__all__";
		this.filterLayerId = this.layerFilterSelect.value;

		this.renderTree();
	}

	private renderTree(): void {
		const q = this.search.trim().toLowerCase();
		const filtered = this.state.items.filter((it) => {
			if (this.filterLayerId !== "__all__" && it.layerId !== this.filterLayerId) return false;
			if (!q) return true;
			return (
				it.label.toLowerCase().includes(q) ||
				it.typeLabel.toLowerCase().includes(q) ||
				it.layerId.toLowerCase().includes(q)
			);
		});

		DomBuilder.setText(this.titleEl, `Map Hierarchy · Objects (${filtered.length}/${this.state.items.length})`);
		const layerMap = new Map(this.state.layers.map((l) => [l.id, l]));
		const selectedSet = new Set(this.state.selectedKeys);

		DomBuilder.replaceWithFragment(this.treeHost, (f) => {
			for (const item of filtered) {
				const isSel = selectedSet.has(item.key);
				const isPrimary = this.state.primaryKey === item.key;
				const isExpanded = this.expandedKeys.has(item.key) || isPrimary;
				const layer = layerMap.get(item.layerId);
				const selectable = EditorLayerUtils.isItemSelectable(
					item.layerId,
					this.state.layers,
					this.state.activeLayerId,
					this.state.limitSelectionToActiveLayer,
				);
				const components = isExpanded ? resolveObjectComponents(this.state.bundle, item.key) : [];

				const row = DomBuilder.el(
					"div",
					{
						className: `studio-row ${isPrimary || isSel ? "is-active" : ""} ${
							!selectable ? "opacity-50" : ""
						}`.trim(),
					},
					DomBuilder.el(
						"button",
						{
							type: "button",
							title: isExpanded ? "Collapse Components" : "Expand Components",
							className: "shrink-0",
							onClick: () => {
								if (this.expandedKeys.has(item.key)) this.expandedKeys.delete(item.key);
								else this.expandedKeys.add(item.key);
								this.renderTree();
							},
						},
						AquaIcons.create(isExpanded ? "chevron-down" : "chevron-right", "h-3 w-3"),
					),
					DomBuilder.el(
						"button",
						{
							type: "button",
							className: "flex min-w-0 flex-1 items-center justify-between gap-1 text-left",
							onClick: (ev) => {
								if (!selectable) return;
								this.expandedKeys.add(item.key);
								this.cb.onSelectItem(item.key, {
									shift: ev.shiftKey,
									ctrl: ev.ctrlKey || ev.metaKey,
								});
							},
						},
						DomBuilder.el(
							"div",
							{ className: "flex min-w-0 items-center gap-1" },
							AquaIcons.create("cube", "h-3 w-3 shrink-0"),
							DomBuilder.el("span", { className: "truncate font-semibold", text: item.label }),
						),
						DomBuilder.el(
							"div",
							{ className: "flex shrink-0 items-center gap-1" },
							DomBuilder.el("span", { className: "studio-chip uppercase", text: item.typeLabel }),
							layer
								? DomBuilder.el(
										"span",
										{
											className:
												"inline-flex items-center gap-0.5 rounded px-1 font-mono text-[8.5px] font-semibold text-[#181c22] border border-[#969fae]",
											style: { backgroundColor: layer.color },
										},
										!layer.visible ? AquaIcons.create("eye-off", "h-2.5 w-2.5") : null,
										layer.locked ? AquaIcons.create("lock", "h-2.5 w-2.5") : null,
										layer.id,
									)
								: null,
						),
					),
				);

				const box = DomBuilder.el("div", { className: "overflow-hidden rounded border border-[#cfd5df] bg-white" }, row);
				if (isExpanded && components.length > 0) {
					const compList = DomBuilder.el("div", {
						className: "space-y-0.5 border-t border-[#d8dde6] bg-[#f4f6fa] py-0.5 pl-4 pr-1",
					});
					for (const c of components) {
						const iconName =
							c.kind === "Collider"
								? "shield"
								: c.kind === "Interactable / Routine"
									? "zap"
									: "layers";
						compList.appendChild(
							DomBuilder.el(
								"button",
								{
									type: "button",
									className: "flex w-full items-start gap-1 rounded px-1 py-0.5 text-left hover:bg-[#e7eef9]",
									onClick: () => {
										if (selectable) {
											this.cb.onSelectItem(item.key, { shift: false, ctrl: false });
											this.cb.onOpenInspector();
										}
									},
								},
								AquaIcons.create(iconName, "mt-0.5 h-2.5 w-2.5 shrink-0 text-[#2468df]"),
								DomBuilder.el(
									"div",
									{ className: "min-w-0 flex-1" },
									DomBuilder.el("div", {
										className: "font-mono text-[8.5px] font-bold uppercase text-[#1b50b5]",
										text: c.kind,
									}),
									DomBuilder.el("div", {
										className: "truncate font-mono text-[8.5px] text-[#4b5563]",
										text: c.summary,
									}),
								),
							),
						);
					}
					box.appendChild(compList);
				}

				f.appendChild(box);
			}
		});
	}
}
