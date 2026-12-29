import { AssetLibrary } from "../../assets/AssetLibrary";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { TerrainCore } from "../../terrain/TerrainCore";
import { TerrainCoreTypes } from "../../terrain/TerrainCoreTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { AquaCompactSection } from "./AquaCompactSection";
import { AquaVec3Row } from "./AquaVec3Row";
import { HouseGeometryHelpers, HouseGeometryHelpersTypes } from "./HouseGeometryHelpers";

export interface HouseDetailsInspectorState {
	mode: "house" | "navmesh";
	bundle: HouseLoaderTypes.LoadedHouseBundle;
	layers: EditorCoreTypes.EditorLayerDef[];
	category: HouseGeometryHelpersTypes.ElementCategory;
	selectedIndex: number;
	terrainToolMode: "object" | "node" | "sculpt" | "paint";
	terrainSculptBrush: TerrainCoreTypes.TerrainBrushTool;
	terrainBrushRadius: number;
	terrainBrushStrength: number;
	terrainBrushTargetHeight: number;
	terrainNodeCol: number;
	terrainNodeRow: number;
	terrainPaintTextureId: string;
	terrainPaintOpacity: number;
	selectedNodeId: string | null;
	connectSourceNodeId: string | null;
}

export interface HouseDetailsInspectorCallbacks {
	onUpdateBundle: (
		mutator: (draft: HouseLoaderTypes.LoadedHouseBundle) => HouseLoaderTypes.LoadedHouseBundle | void,
		label?: string,
		mergeKey?: string,
	) => void;
	onSelectKey: (key: string) => void;
	onStatusMsg: (msg: string) => void;
	onChangeTerrainToolMode: (mode: "object" | "node" | "sculpt" | "paint") => void;
	onChangeTerrainSculptBrush: (brush: TerrainCoreTypes.TerrainBrushTool) => void;
	onChangeTerrainBrushRadius: (r: number) => void;
	onChangeTerrainBrushStrength: (s: number) => void;
	onChangeTerrainBrushTargetHeight: (h: number) => void;
	onChangeTerrainNodeCol: (col: number) => void;
	onChangeTerrainNodeRow: (row: number) => void;
	onChangeTerrainPaintTextureId: (texId: string) => void;
	onChangeTerrainPaintOpacity: (opacity: number) => void;
	onDeleteSelectedNavNode: () => void;
	onToggleConnectSourceNode: (nodeId: string) => void;
}

export class HouseDetailsInspectorView {
	public readonly root: HTMLElement;
	private state: HouseDetailsInspectorState;
	private readonly cb: HouseDetailsInspectorCallbacks;
	private combos: AquaComboAutocomplete[] = [];
	private lastStructureKey = "";
	private valueSyncers: Array<(next: HouseDetailsInspectorState) => void> = [];

	constructor(initial: HouseDetailsInspectorState, callbacks: HouseDetailsInspectorCallbacks) {
		this.state = initial;
		this.cb = callbacks;
		this.root = DomBuilder.el("div", {
			className: "space-y-1.5 text-[10px] text-[#181c22]",
		});
		this.update(initial);
	}

	private disposeCombos(): void {
		for (const c of this.combos) {
			c.dispose();
		}
		this.combos = [];
	}

	private computeStructureKey(st: HouseDetailsInspectorState): string {
		if (st.mode === "navmesh") {
			const node = st.bundle.meta.navMesh?.nodes.find((n) => n.id === st.selectedNodeId);
			return `nav:${st.selectedNodeId ?? "none"}:${st.connectSourceNodeId ?? "none"}:${node ? "1" : "0"}`;
		}
		const cat = st.category;
		const idx = st.selectedIndex;
		let extra = "";
		if (cat === "walls" || cat === "ceilingsAndFloors" || cat === "furnishings" || cat === "upperRailing") {
			const it = st.bundle.geometry[cat][idx];
			extra = it
				? `col=${Boolean(it.collider?.enabled)}:int=${Boolean(it.interactable?.enabled)}`
				: "missing";
		} else if (cat === "props") {
			const pr = st.bundle.geometry.props?.[idx];
			extra = pr ? `int=${Boolean(pr.interactable?.enabled)}` : "missing";
		} else if (cat === "terrains") {
			const tr = st.bundle.geometry.terrains?.[idx];
			extra = tr
				? `mode=${st.terrainToolMode}:brush=${st.terrainSculptBrush}:splat=${Boolean(tr.paintCanvasDataUrl)}:rx=${tr.resolutionX}:rz=${tr.resolutionZ}`
				: "missing";
		}
		const layerSig = st.layers.map((l) => `${l.id}:${l.label}`).join(",");
		return `house:${cat}:${idx}:${extra}:layers=[${layerSig}]`;
	}

	public update(next: HouseDetailsInspectorState): void {
		this.state = next;
		const structKey = this.computeStructureKey(next);
		if (structKey === this.lastStructureKey && this.valueSyncers.length > 0) {
			for (const sync of this.valueSyncers) {
				sync(next);
			}
			return;
		}
		this.lastStructureKey = structKey;
		this.rebuild();
	}

	public forceRebuild(): void {
		this.lastStructureKey = "";
		this.update(this.state);
	}

	private rebuild(): void {
		this.disposeCombos();
		this.valueSyncers = [];
		const st = this.state;

		DomBuilder.replaceWithFragment(this.root, (frag) => {
			if (st.mode === "navmesh") {
				this.buildNavNodeInspector(frag, st);
				return;
			}
			this.buildHouseCategoryInspector(frag, st);
		});
	}

	private buildNavNodeInspector(frag: DocumentFragment, st: HouseDetailsInspectorState): void {
		const node = st.bundle.meta.navMesh?.nodes.find((n) => n.id === st.selectedNodeId) ?? null;
		if (!node) {
			frag.appendChild(
				DomBuilder.el("div", {
					className: "p-1 text-[10px] text-[#555f6e]",
					text: "Select a NavMesh node in 3D or list.",
				}),
			);
			return;
		}

		const delBtn = DomBuilder.createAquaButton({
			label: "Delete",
			icon: "trash",
			variant: "danger",
			size: "xs",
			onClick: () => this.cb.onDeleteSelectedNavNode(),
		});

		frag.appendChild(
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between border-b border-[#d0d5df] pb-1" },
				DomBuilder.el("span", {
					className: "font-mono text-[10px] font-bold text-[#1b50b5]",
					text: `Node ${node.id}`,
				}),
				delBtn,
			),
		);

		const coordGrid = DomBuilder.el("div", { className: "grid grid-cols-3 gap-1" });
		const coordInputs: Partial<Record<"x" | "y" | "z", HTMLInputElement>> = {};
		for (const axis of ["x", "y", "z"] as const) {
			const inp = DomBuilder.el("input", {
				type: "number",
				value: String(node[axis]),
				attrs: { step: "0.15" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const v = HouseGeometryHelpers.clampNum(Number(inp.value));
					const targetId = this.state.selectedNodeId;
					this.cb.onUpdateBundle(
						(draft) => {
							if (!draft.meta.navMesh || !targetId) return;
							for (const n of draft.meta.navMesh.nodes) {
								if (n.id === targetId) {
									n[axis] = v;
								}
							}
						},
						"Move NavMesh Node",
						`nav:node:${node.id}`,
					);
				},
			});
			coordInputs[axis] = inp;
			coordGrid.appendChild(
				DomBuilder.el(
					"label",
					{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
					document.createTextNode(axis.toUpperCase()),
					inp,
				),
			);
		}
		frag.appendChild(coordGrid);

		const floorSel = DomBuilder.el(
			"select",
			{
				className: "aqua-select text-[10px]",
				onChange: () => {
					const tag = floorSel.value as HouseLoaderTypes.HouseNavNodeDef["floorTag"];
					const targetId = this.state.selectedNodeId;
					this.cb.onUpdateBundle(
						(draft) => {
							if (!draft.meta.navMesh || !targetId) return;
							for (const n of draft.meta.navMesh.nodes) {
								if (n.id === targetId) n.floorTag = tag;
							}
						},
						"Change NavMesh Floor Tag",
					);
				},
			},
			...(["ground", "upper", "basement", "stair", "custom"] as const).map((t) =>
				DomBuilder.el("option", { value: t, text: t }),
			),
		);
		floorSel.value = node.floorTag;

		const connectBtn = DomBuilder.createAquaButton({
			label:
				st.connectSourceNodeId === node.id ? "Click Target Node..." : "Connect / Cut Edge",
			variant: st.connectSourceNodeId === node.id ? "danger" : "primary",
			size: "xs",
			onClick: () => this.cb.onToggleConnectSourceNode(node.id),
		});

		frag.appendChild(
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between gap-1 pt-0.5" },
				floorSel,
				connectBtn,
			),
		);

		this.valueSyncers.push((next) => {
			const cur = next.bundle.meta.navMesh?.nodes.find((n) => n.id === next.selectedNodeId);
			if (!cur) return;
			for (const axis of ["x", "y", "z"] as const) {
				const inp = coordInputs[axis];
				if (inp && document.activeElement !== inp) {
					inp.value = String(cur[axis]);
				}
			}
			if (document.activeElement !== floorSel) {
				floorSel.value = cur.floorTag;
			}
		});
	}

	private createLayerSelector(
		currentLayer: string,
		onChangeLayer: (nextId: string) => void,
	): { el: HTMLElement; sync: (nextLayer: string) => void } {
		const sel = DomBuilder.el(
			"select",
			{
				testId: "inspector-item-layer-select",
				className: "aqua-select mt-0.5 w-full font-mono text-[10px]",
				onChange: () => onChangeLayer(sel.value),
			},
			...this.state.layers.map((l) =>
				DomBuilder.el("option", { value: l.id, text: `${l.label} (${l.id})` }),
			),
		);
		sel.value = currentLayer;
		const wrap = DomBuilder.el(
			"label",
			{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
			document.createTextNode("Assigned Layer"),
			sel,
		);
		return {
			el: wrap,
			sync: (nextLayer: string) => {
				if (document.activeElement !== sel) sel.value = nextLayer;
			},
		};
	}

	private registerCombo(combo: AquaComboAutocomplete): AquaComboAutocomplete {
		this.combos.push(combo);
		return combo;
	}

	private buildHouseCategoryInspector(frag: DocumentFragment, st: HouseDetailsInspectorState): void {
		const cat = st.category;
		const idx = st.selectedIndex;
		const currentLayer = HouseGeometryHelpers.getItemLayerId(st.bundle, cat, idx, st.layers);
		const routineOptions = EditorCatalogOptions.getRoutineOptions();
		const materialOptions = EditorCatalogOptions.getMaterialOptions(true);
		const textureOptions = EditorCatalogOptions.getTextureOptions();
		const meshAssetOptions = EditorCatalogOptions.getMeshAssetOptions();
		const propCatalogList = Object.values(ElectricalCatalog.PROPS);

		if (
			cat === "walls" ||
			cat === "ceilingsAndFloors" ||
			cat === "furnishings" ||
			cat === "upperRailing"
		) {
			const item = st.bundle.geometry[cat][idx];
			if (!item) {
				frag.appendChild(
					DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No item selected." }),
				);
				return;
			}
			const updateBox = (patch: Partial<HouseLoaderTypes.HouseBoxElement>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry[cat][idx];
						if (cur) Object.assign(cur, patch);
					},
					`Edit ${cat}`,
					mergeKey,
				);
			};

			const titleEl = DomBuilder.el("span", {
				className: "truncate font-bold text-[#181c22]",
				text: item.label ?? item.id ?? `Item #${idx + 1}`,
			});
			const idBadge = DomBuilder.el("span", {
				className: "font-mono text-[9px] text-[#555f6e]",
				text: item.id ?? "none",
			});
			frag.appendChild(
				DomBuilder.el("div", { className: "flex items-center justify-between gap-1" }, titleEl, idBadge),
			);

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateBox({ layerId }));
			frag.appendChild(layerSel.el);

			const idInp = DomBuilder.el("input", {
				type: "text",
				value: item.id ?? "",
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onInput: () => updateBox({ id: idInp.value }, `box:id:${cat}:${idx}`),
			});
			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: item.label ?? "",
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateBox({ label: lblInp.value }, `box:lbl:${cat}:${idx}`),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("ID (Routine Target)"),
						idInp,
					),
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("Label"),
						lblInp,
					),
				),
			);

			const posRow = new AquaVec3Row({
				label: "Position (m)",
				value: item.pos,
				step: 0.1,
				onChange: (nextPos) =>
					updateBox(
						{
							pos: [
								HouseGeometryHelpers.clampNum(nextPos[0]),
								HouseGeometryHelpers.clampNum(nextPos[1]),
								HouseGeometryHelpers.clampNum(nextPos[2]),
							],
						},
						`box:pos:${cat}:${idx}`,
					),
			});
			frag.appendChild(posRow.root);

			const sizeRow = new AquaVec3Row({
				label: "Size (W / H / D)",
				axes: ["W", "H", "D"],
				value: item.size,
				step: 0.05,
				min: 0.05,
				onChange: (nextSize) =>
					updateBox(
						{
							size: [
								Math.max(0.05, HouseGeometryHelpers.clampNum(nextSize[0], 0.1)),
								Math.max(0.05, HouseGeometryHelpers.clampNum(nextSize[1], 0.1)),
								Math.max(0.05, HouseGeometryHelpers.clampNum(nextSize[2], 0.1)),
							],
						},
						`box:size:${cat}:${idx}`,
					),
			});
			frag.appendChild(sizeRow.root);

			const curRotDeg = RotationDegreesUtils.resolveEulerDegrees(item.rotDeg, item.rot, item.rotY);
			const rotGrid = DomBuilder.el("div", { className: "grid grid-cols-3 gap-1" });
			const rotInputs: HTMLInputElement[] = [];
			(["X°", "Y°", "Z°"] as const).forEach((lbl, i) => {
				const inp = DomBuilder.el("input", {
					type: "number",
					value: String(curRotDeg[i]),
					testId: `house-box-rot-${i}`,
					attrs: { step: "5" },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () => {
						const live = this.state.bundle.geometry[cat][idx];
						const baseDeg = RotationDegreesUtils.resolveEulerDegrees(live?.rotDeg, live?.rot, live?.rotY);
						const nextDeg: [number, number, number] = [...baseDeg] as [number, number, number];
						nextDeg[i] = RotationDegreesUtils.roundDeg(Number(inp.value) || 0);
						updateBox({
							rotDeg: nextDeg,
							rotY: HouseGeometryHelpers.clampNum(RotationDegreesUtils.degToRad(nextDeg[1])),
							rot: undefined,
						});
					},
				});
				rotInputs.push(inp);
				rotGrid.appendChild(
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode(`Rot ${lbl}`),
						inp,
					),
				);
			});
			frag.appendChild(rotGrid);

			const matCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: item.material,
					options: materialOptions,
					placeholder: "Select material...",
					onChange: (m) => updateBox({ material: m }),
				}),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", {
						className: "mb-0.5 text-[9.5px] font-bold uppercase text-[#4b5563]",
						text: "Material",
					}),
					matCombo.root,
				),
			);

			const mountChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: Boolean(item.mount),
				className: "aqua-checkbox",
				onChange: () => updateBox({ mount: mountChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "flex items-center gap-1.5 text-[10px] text-[#181c22]" },
					mountChk,
					DomBuilder.el("span", { text: "Fixture & Cable Mountable Surface" }),
				),
			);

			// Collider Component section
			const colToggle = DomBuilder.el("input", {
				type: "checkbox",
				testId: "house-el-collider-toggle",
				checked: Boolean(item.collider?.enabled),
				className: "aqua-checkbox",
				onChange: () => {
					const live = this.state.bundle.geometry[cat][idx];
					if (!live) return;
					updateBox({
						collider: colToggle.checked
							? {
									enabled: true,
									offset: live.collider?.offset ?? [0, 0, 0],
									size: live.collider?.size ?? [...live.size],
									rotDeg: live.collider?.rotDeg ?? [0, 0, 0],
									isTrigger: live.collider?.isTrigger ?? false,
								}
							: { ...(live.collider ?? {}), enabled: false },
					});
				},
			});
			const colChildren: HTMLElement[] = [
				DomBuilder.el(
					"label",
					{ className: "flex items-center justify-between text-[10px] font-semibold text-[#15803d]" },
					DomBuilder.el("span", { text: "Collider Enabled" }),
					colToggle,
				),
			];
			let colOffRow: AquaVec3Row | null = null;
			let colSizeRow: AquaVec3Row | null = null;
			let colTrigChk: HTMLInputElement | null = null;
			if (item.collider?.enabled) {
				colOffRow = new AquaVec3Row({
					label: "Offset",
					axes: ["OX", "OY", "OZ"],
					value: (item.collider.offset ?? [0, 0, 0]) as [number, number, number],
					step: 0.05,
					onChange: (off) => {
						const live = this.state.bundle.geometry[cat][idx];
						if (!live?.collider) return;
						updateBox({
							collider: {
								...live.collider,
								offset: [
									HouseGeometryHelpers.clampNum(off[0]),
									HouseGeometryHelpers.clampNum(off[1]),
									HouseGeometryHelpers.clampNum(off[2]),
								],
							},
						});
					},
				});
				colSizeRow = new AquaVec3Row({
					label: "Collider Size",
					axes: ["CW", "CH", "CD"],
					value: (item.collider.size ?? item.size) as [number, number, number],
					step: 0.05,
					min: 0.05,
					onChange: (sz) => {
						const live = this.state.bundle.geometry[cat][idx];
						if (!live?.collider) return;
						updateBox({
							collider: {
								...live.collider,
								size: [
									Math.max(0.05, HouseGeometryHelpers.clampNum(sz[0], 0.1)),
									Math.max(0.05, HouseGeometryHelpers.clampNum(sz[1], 0.1)),
									Math.max(0.05, HouseGeometryHelpers.clampNum(sz[2], 0.1)),
								],
							},
						});
					},
				});
				colTrigChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: Boolean(item.collider.isTrigger),
					className: "aqua-checkbox",
					onChange: () => {
						const live = this.state.bundle.geometry[cat][idx];
						if (!live?.collider) return;
						updateBox({ collider: { ...live.collider, isTrigger: colTrigChk!.checked } });
					},
				});
				colChildren.push(
					colOffRow.root,
					colSizeRow.root,
					DomBuilder.el(
						"label",
						{ className: "flex items-center gap-1 text-[10px] text-[#333c4a]" },
						colTrigChk,
						DomBuilder.el("span", { text: "Trigger only (non-blocking)" }),
					),
				);
			}
			const colSection = new AquaCompactSection({
				title: "Collider Component",
				icon: "box",
				defaultOpen: Boolean(item.collider?.enabled),
				children: colChildren,
			});
			frag.appendChild(colSection.root);

			// Interactable Component section
			const intToggle = DomBuilder.el("input", {
				type: "checkbox",
				checked: Boolean(item.interactable?.enabled),
				className: "aqua-checkbox",
				onChange: () => {
					const live = this.state.bundle.geometry[cat][idx];
					if (!live) return;
					updateBox({
						interactable: intToggle.checked
							? {
									enabled: true,
									label: live.interactable?.label ?? live.label ?? "Interact",
									outlineColor: live.interactable?.outlineColor ?? "#ffffff",
									routineId: live.interactable?.routineId ?? "",
								}
							: { ...(live.interactable ?? {}), enabled: false },
					});
				},
			});
			const intChildren: HTMLElement[] = [
				DomBuilder.el(
					"label",
					{ className: "flex items-center justify-between text-[10px] font-semibold text-[#181c22]" },
					DomBuilder.el("span", { text: "Interactable Enabled" }),
					intToggle,
				),
			];
			let intLabelInp: HTMLInputElement | null = null;
			let intRoutineCombo: AquaComboAutocomplete | null = null;
			if (item.interactable?.enabled) {
				intLabelInp = DomBuilder.el("input", {
					type: "text",
					value: item.interactable.label ?? "",
					className: "aqua-input mt-0.5 w-full text-[10px]",
					onInput: () => {
						const live = this.state.bundle.geometry[cat][idx];
						if (!live?.interactable) return;
						updateBox({ interactable: { ...live.interactable, label: intLabelInp!.value } }, `box:intlbl:${cat}:${idx}`);
					},
				});
				intRoutineCombo = this.registerCombo(
					new AquaComboAutocomplete({
						value: item.interactable.routineId ?? "",
						options: routineOptions,
						placeholder: "Select subroutine...",
						onChange: (val) => {
							const live = this.state.bundle.geometry[cat][idx];
							if (!live?.interactable) return;
							updateBox({ interactable: { ...live.interactable, routineId: val } });
						},
					}),
				);
				intChildren.push(
					DomBuilder.el(
						"label",
						{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("Hover Label"),
						intLabelInp,
					),
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Routine ID" }),
						intRoutineCombo.root,
					),
				);
			}
			const intSection = new AquaCompactSection({
				title: "Interactable Component",
				icon: "sliders",
				defaultOpen: Boolean(item.interactable?.enabled),
				children: intChildren,
			});
			frag.appendChild(intSection.root);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry[cat][idx];
				if (!cur) return;
				DomBuilder.setText(titleEl, cur.label ?? cur.id ?? `Item #${idx + 1}`);
				DomBuilder.setText(idBadge, cur.id ?? "none");
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, cat, idx, next.layers));
				if (document.activeElement !== idInp) idInp.value = cur.id ?? "";
				if (document.activeElement !== lblInp) lblInp.value = cur.label ?? "";
				posRow.setValue(cur.pos);
				sizeRow.setValue(cur.size);
				const rDeg = RotationDegreesUtils.resolveEulerDegrees(cur.rotDeg, cur.rot, cur.rotY);
				rotInputs.forEach((inp, i) => {
					if (document.activeElement !== inp) inp.value = String(rDeg[i]);
				});
				mountChk.checked = Boolean(cur.mount);
				colToggle.checked = Boolean(cur.collider?.enabled);
				if (cur.collider?.enabled && colOffRow && colSizeRow && colTrigChk) {
					colOffRow.setValue((cur.collider.offset ?? [0, 0, 0]) as [number, number, number]);
					colSizeRow.setValue((cur.collider.size ?? cur.size) as [number, number, number]);
					colTrigChk.checked = Boolean(cur.collider.isTrigger);
				}
				intToggle.checked = Boolean(cur.interactable?.enabled);
				if (cur.interactable?.enabled && intLabelInp) {
					if (document.activeElement !== intLabelInp) intLabelInp.value = cur.interactable.label ?? "";
				}
			});
			return;
		}

		if (cat === "props") {
			const propItem = st.bundle.geometry.props?.[idx];
			if (!propItem) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No 3D prop selected." }));
				return;
			}
			const updateProp = (patch: Partial<HouseLoaderTypes.HousePropPlacementDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.props?.[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit 3D Prop",
					mergeKey,
				);
			};

			const titleEl = DomBuilder.el("span", {
				className: "truncate font-bold text-[#181c22]",
				text: `Prop: ${propItem.label ?? propItem.id}`,
			});
			const partBadge = DomBuilder.el("span", {
				className: "font-mono text-[9px] text-[#555f6e]",
				text: propItem.partId,
			});
			frag.appendChild(DomBuilder.el("div", { className: "flex items-center justify-between gap-1" }, titleEl, partBadge));

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateProp({ layerId }));
			frag.appendChild(layerSel.el);

			const partSelect = DomBuilder.el(
				"select",
				{
					testId: "house-prop-part-select",
					className: "aqua-select mt-0.5 w-full text-[10px]",
					onChange: () => {
						const nextPartId = partSelect.value;
						const pMeta = ElectricalCatalog.PROPS[nextPartId];
						const live = this.state.bundle.geometry.props?.[idx];
						updateProp({
							partId: nextPartId,
							label: pMeta?.name ?? live?.label,
							interactable: pMeta?.interactable ? structuredClone(pMeta.interactable) : live?.interactable,
						});
					},
				},
				...propCatalogList.map((p) =>
					DomBuilder.el("option", { value: p.id, text: `${p.name} (${p.id})` }),
				),
			);
			partSelect.value = propItem.partId;
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
					document.createTextNode("Part Asset"),
					partSelect,
				),
			);

			const idInp = DomBuilder.el("input", {
				type: "text",
				value: propItem.id,
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onInput: () => updateProp({ id: idInp.value }, `prop:id:${idx}`),
			});
			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: propItem.label ?? "",
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateProp({ label: lblInp.value }, `prop:lbl:${idx}`),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("Prop ID (Target)"),
						idInp,
					),
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("Label"),
						lblInp,
					),
				),
			);

			const posRow = new AquaVec3Row({
				label: "Position (m)",
				value: propItem.pos,
				step: 0.1,
				onChange: (nextPos) =>
					updateProp({
						pos: [
							HouseGeometryHelpers.clampNum(nextPos[0]),
							HouseGeometryHelpers.clampNum(nextPos[1]),
							HouseGeometryHelpers.clampNum(nextPos[2]),
						],
					}),
			});
			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: RotationDegreesUtils.resolveEulerDegrees(propItem.rotDeg),
				step: 5,
				onChange: (deg) =>
					updateProp({
						rotDeg: [
							RotationDegreesUtils.roundDeg(deg[0]),
							RotationDegreesUtils.roundDeg(deg[1]),
							RotationDegreesUtils.roundDeg(deg[2]),
						],
					}),
			});
			const scaleRow = new AquaVec3Row({
				label: "Scale",
				axes: ["SX", "SY", "SZ"],
				value: propItem.scale ?? [1, 1, 1],
				step: 0.1,
				min: 0.1,
				onChange: (sc) =>
					updateProp({
						scale: [
							Math.max(0.1, HouseGeometryHelpers.clampNum(sc[0], 1)),
							Math.max(0.1, HouseGeometryHelpers.clampNum(sc[1], 1)),
							Math.max(0.1, HouseGeometryHelpers.clampNum(sc[2], 1)),
						],
					}),
			});
			frag.appendChild(posRow.root);
			frag.appendChild(rotRow.root);
			frag.appendChild(scaleRow.root);

			const colChk = DomBuilder.el("input", {
				type: "checkbox",
				testId: "house-prop-collider-toggle",
				checked: propItem.colliderEnabled !== false,
				className: "aqua-checkbox",
				onChange: () => updateProp({ colliderEnabled: colChk.checked }),
			});
			const shadowChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: propItem.castShadow !== false,
				className: "aqua-checkbox",
				onChange: () => updateProp({ castShadow: shadowChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-2 pt-0.5" },
					DomBuilder.el(
						"label",
						{ className: "flex items-center gap-1 text-[10px]" },
						colChk,
						DomBuilder.el("span", { text: "Part Colliders" }),
					),
					DomBuilder.el(
						"label",
						{ className: "flex items-center gap-1 text-[10px]" },
						shadowChk,
						DomBuilder.el("span", { text: "Cast Shadow" }),
					),
				),
			);

			const intToggle = DomBuilder.el("input", {
				type: "checkbox",
				checked: Boolean(propItem.interactable?.enabled),
				className: "aqua-checkbox",
				onChange: () => {
					const live = this.state.bundle.geometry.props?.[idx];
					if (!live) return;
					updateProp({
						interactable: intToggle.checked
							? {
									enabled: true,
									label: live.interactable?.label ?? live.label ?? "Inspect Prop",
									outlineColor: live.interactable?.outlineColor ?? "#ffffff",
									routineId: live.interactable?.routineId ?? "",
								}
							: { ...(live.interactable ?? {}), enabled: false },
					});
				},
			});
			const intChildren: HTMLElement[] = [
				DomBuilder.el(
					"label",
					{ className: "flex items-center justify-between text-[10px] font-semibold" },
					DomBuilder.el("span", { text: "Interactable Enabled" }),
					intToggle,
				),
			];
			let intLabelInp: HTMLInputElement | null = null;
			if (propItem.interactable?.enabled) {
				intLabelInp = DomBuilder.el("input", {
					type: "text",
					value: propItem.interactable.label ?? "",
					className: "aqua-input mt-0.5 w-full text-[10px]",
					onInput: () => {
						const live = this.state.bundle.geometry.props?.[idx];
						if (!live?.interactable) return;
						updateProp({ interactable: { ...live.interactable, label: intLabelInp!.value } }, `prop:intlbl:${idx}`);
					},
				});
				const intRoutineCombo = this.registerCombo(
					new AquaComboAutocomplete({
						value: propItem.interactable.routineId ?? "",
						options: routineOptions,
						placeholder: "Select subroutine...",
						onChange: (val) => {
							const live = this.state.bundle.geometry.props?.[idx];
							if (!live?.interactable) return;
							updateProp({ interactable: { ...live.interactable, routineId: val } });
						},
					}),
				);
				intChildren.push(
					DomBuilder.el(
						"label",
						{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
						document.createTextNode("Hover Label"),
						intLabelInp,
					),
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Routine ID" }),
						intRoutineCombo.root,
					),
				);
			}
			const intSection = new AquaCompactSection({
				title: "Interactable Component",
				icon: "sliders",
				defaultOpen: Boolean(propItem.interactable?.enabled),
				children: intChildren,
			});
			frag.appendChild(intSection.root);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.props?.[idx];
				if (!cur) return;
				DomBuilder.setText(titleEl, `Prop: ${cur.label ?? cur.id}`);
				DomBuilder.setText(partBadge, cur.partId);
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "props", idx, next.layers));
				if (document.activeElement !== partSelect) partSelect.value = cur.partId;
				if (document.activeElement !== idInp) idInp.value = cur.id;
				if (document.activeElement !== lblInp) lblInp.value = cur.label ?? "";
				posRow.setValue(cur.pos);
				rotRow.setValue(RotationDegreesUtils.resolveEulerDegrees(cur.rotDeg));
				scaleRow.setValue(cur.scale ?? [1, 1, 1]);
				colChk.checked = cur.colliderEnabled !== false;
				shadowChk.checked = cur.castShadow !== false;
				intToggle.checked = Boolean(cur.interactable?.enabled);
				if (cur.interactable?.enabled && intLabelInp && document.activeElement !== intLabelInp) {
					intLabelInp.value = cur.interactable.label ?? "";
				}
			});
			return;
		}

		if (cat === "terrains") {
			const terr = st.bundle.geometry.terrains?.[idx];
			if (!terr) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No terrain selected." }));
				return;
			}
			const replaceTerrain = (nextTerrain: TerrainCoreTypes.TerrainDef) => {
				this.cb.onUpdateBundle(
					(draft) => {
						if (draft.geometry.terrains?.[idx]) {
							draft.geometry.terrains[idx] = nextTerrain;
						}
					},
					"Edit Terrain",
				);
			};

			const cols = terr.resolutionX + 1;
			const safeCol = Math.max(0, Math.min(terr.resolutionX, st.terrainNodeCol));
			const safeRow = Math.max(0, Math.min(terr.resolutionZ, st.terrainNodeRow));
			const nodeHeight = terr.heights[safeRow * cols + safeCol] ?? 0;

			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#15803d]", text: `Terrain: ${terr.label}` }),
					DomBuilder.el("span", {
						className: "font-mono text-[9px] text-[#555f6e]",
						text: `${terr.resolutionX}x${terr.resolutionZ}`,
					}),
				),
			);

			const layerSel = this.createLayerSelector(currentLayer, (layerId) =>
				replaceTerrain({ ...terr, layerId }),
			);
			frag.appendChild(layerSel.el);

			const modeBar = DomBuilder.el(
				"div",
				{ className: "grid grid-cols-4 gap-0.5 rounded border border-[#b8c0cd] bg-[#e9ecf2] p-0.5" },
				...(
					[
						["object", "Object"],
						["node", "Node H"],
						["sculpt", "Sculpt"],
						["paint", "Paint"],
					] as const
				).map(([mId, mLbl]) => {
					const b = DomBuilder.createAquaButton({
						label: mLbl,
						size: "xs",
						variant: "segmented",
						active: st.terrainToolMode === mId,
						testId: `terrain-tool-${mId}`,
						onClick: () => this.cb.onChangeTerrainToolMode(mId),
					});
					return b;
				}),
			);
			frag.appendChild(modeBar);

			const posRow = new AquaVec3Row({
				label: "Origin Pos (m)",
				value: terr.pos,
				step: 0.5,
				onChange: (pos) =>
					replaceTerrain({
						...this.state.bundle.geometry.terrains![idx],
						pos: [
							HouseGeometryHelpers.clampNum(pos[0]),
							HouseGeometryHelpers.clampNum(pos[1]),
							HouseGeometryHelpers.clampNum(pos[2]),
						],
					}),
			});
			frag.appendChild(posRow.root);

			const wInp = DomBuilder.el("input", {
				type: "number",
				value: String(terr.width),
				attrs: { min: "2", step: "1" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.terrains![idx];
					replaceTerrain({ ...cur, width: Math.max(2, HouseGeometryHelpers.clampNum(Number(wInp.value), 40)) });
				},
			});
			const dInp = DomBuilder.el("input", {
				type: "number",
				value: String(terr.depth),
				attrs: { min: "2", step: "1" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.terrains![idx];
					replaceTerrain({ ...cur, depth: Math.max(2, HouseGeometryHelpers.clampNum(Number(dInp.value), 40)) });
				},
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Width (m)"), wInp),
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Depth (m)"), dInp),
				),
			);

			const rxInp = DomBuilder.el("input", {
				type: "number",
				testId: "terrain-res-x",
				value: String(terr.resolutionX),
				attrs: { min: "2", max: "96" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.terrains![idx];
					replaceTerrain(TerrainCore.setTerrainResolution(cur, Number(rxInp.value) || 8, cur.resolutionZ));
				},
			});
			const rzInp = DomBuilder.el("input", {
				type: "number",
				testId: "terrain-res-z",
				value: String(terr.resolutionZ),
				attrs: { min: "2", max: "96" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.terrains![idx];
					replaceTerrain(TerrainCore.setTerrainResolution(cur, cur.resolutionX, Number(rzInp.value) || 8));
				},
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Grid Res X (2..96)"), rxInp),
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Grid Res Z (2..96)"), rzInp),
				),
			);

			let nodeHInp: HTMLInputElement | null = null;
			let nodeColInp: HTMLInputElement | null = null;
			let nodeRowInp: HTMLInputElement | null = null;
			if (st.terrainToolMode === "node") {
				nodeColInp = DomBuilder.el("input", {
					type: "number",
					value: String(safeCol),
					attrs: { min: "0", max: String(terr.resolutionX) },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () =>
						this.cb.onChangeTerrainNodeCol(Math.max(0, Math.min(terr.resolutionX, Number(nodeColInp!.value) || 0))),
				});
				nodeRowInp = DomBuilder.el("input", {
					type: "number",
					value: String(safeRow),
					attrs: { min: "0", max: String(terr.resolutionZ) },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () =>
						this.cb.onChangeTerrainNodeRow(Math.max(0, Math.min(terr.resolutionZ, Number(nodeRowInp!.value) || 0))),
				});
				nodeHInp = DomBuilder.el("input", {
					type: "number",
					testId: "terrain-node-height",
					value: String(nodeHeight),
					attrs: { step: "0.05" },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () => {
						const cur = this.state.bundle.geometry.terrains![idx];
						const sc = Math.max(0, Math.min(cur.resolutionX, this.state.terrainNodeCol));
						const sr = Math.max(0, Math.min(cur.resolutionZ, this.state.terrainNodeRow));
						replaceTerrain(TerrainCore.setTerrainNodeHeight(cur, sc, sr, Number(nodeHInp!.value) || 0));
					},
				});
				frag.appendChild(
					new AquaCompactSection({
						title: "Node Height Editor (Click 3D)",
						icon: "sliders",
						children: [
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-3 gap-1" },
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode(`Col (0..${terr.resolutionX})`), nodeColInp),
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode(`Row (0..${terr.resolutionZ})`), nodeRowInp),
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Node H (m)"), nodeHInp),
							),
						],
					}).root,
				);
			}

			if (st.terrainToolMode === "sculpt") {
				const brushRow = DomBuilder.el(
					"div",
					{ className: "grid grid-cols-4 gap-0.5" },
					...(["raise", "lower", "smooth", "flatten"] as const).map((bKind) =>
						DomBuilder.createAquaButton({
							label: bKind.toUpperCase(),
							size: "xs",
							variant: "segmented",
							active: st.terrainSculptBrush === bKind,
							onClick: () => this.cb.onChangeTerrainSculptBrush(bKind),
						}),
					),
				);
				const radInp = DomBuilder.el("input", {
					type: "number",
					value: String(st.terrainBrushRadius),
					attrs: { step: "0.25", min: "0.3" },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () => this.cb.onChangeTerrainBrushRadius(Math.max(0.3, Number(radInp.value) || 1)),
				});
				const strInp = DomBuilder.el("input", {
					type: "number",
					value: String(st.terrainBrushStrength),
					attrs: { step: "0.02", min: "0.01", max: "1" },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () =>
						this.cb.onChangeTerrainBrushStrength(Math.max(0.01, Math.min(1, Number(strInp.value) || 0.1))),
				});
				const tgtInp = DomBuilder.el("input", {
					type: "number",
					value: String(st.terrainBrushTargetHeight),
					attrs: { step: "0.05" },
					className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
					onChange: () => this.cb.onChangeTerrainBrushTargetHeight(Number(tgtInp.value) || 0),
				});
				frag.appendChild(
					new AquaCompactSection({
						title: "Sculpt Brush (Drag in 3D)",
						icon: "mountain",
						children: [
							brushRow,
							DomBuilder.el(
								"div",
								{ className: "grid grid-cols-3 gap-1" },
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Radius"), radInp),
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Strength"), strInp),
								DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Target H"), tgtInp),
							),
						],
					}).root,
				);
			}

			const wrapSel = DomBuilder.el(
				"select",
				{
					testId: "terrain-wrap-mode",
					className: "aqua-select mt-0.5 w-full text-[10px]",
					onChange: () => {
						const cur = this.state.bundle.geometry.terrains![idx];
						replaceTerrain({ ...cur, wrapMode: wrapSel.value as TerrainCoreTypes.TerrainWrapMode });
					},
				},
				DomBuilder.el("option", { value: "tile_uniform", text: "Tile Uniform (Hills)" }),
				DomBuilder.el("option", { value: "stretch", text: "Stretch (Flat)" }),
			);
			wrapSel.value = terr.wrapMode;

			const uvInp = DomBuilder.el("input", {
				type: "number",
				value: String(terr.uvScale[0]),
				attrs: { step: "0.05", min: "0.05" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const s = Math.max(0.05, Number(uvInp.value) || 0.25);
					const cur = this.state.bundle.geometry.terrains![idx];
					replaceTerrain({ ...cur, uvScale: [s, s] });
				},
			});
			const baseTexCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: terr.paintBaseTextureId,
					options: textureOptions,
					placeholder: "Base texture...",
					onChange: (id) => {
						const cur = this.state.bundle.geometry.terrains![idx];
						replaceTerrain({ ...cur, paintBaseTextureId: id });
					},
				}),
			);
			const paintResSel = DomBuilder.el(
				"select",
				{
					className: "aqua-select mt-0.5 w-full font-mono text-[10px]",
					onChange: () => {
						const cur = this.state.bundle.geometry.terrains![idx];
						const r = Number(paintResSel.value) || 256;
						replaceTerrain({ ...cur, paintResX: r, paintResZ: r });
					},
				},
				...[64, 128, 256, 512].map((v) =>
					DomBuilder.el("option", { value: String(v), text: `${v}x${v}` }),
				),
			);
			paintResSel.value = String(terr.paintResX);

			const opacityInp = DomBuilder.el("input", {
				type: "number",
				value: String(st.terrainPaintOpacity),
				attrs: { step: "0.1", min: "0.1", max: "1" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () =>
					this.cb.onChangeTerrainPaintOpacity(Math.max(0.1, Math.min(1, Number(opacityInp.value) || 0.8))),
			});

			const brushTexCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: st.terrainPaintTextureId,
					options: textureOptions,
					placeholder: "Brush texture...",
					onChange: (id) => this.cb.onChangeTerrainPaintTextureId(id),
				}),
			);

			const matChildren: HTMLElement[] = [
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Wrap Mode"), wrapSel),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("UV Repeat Scale"), uvInp),
				),
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Base Texture" }),
					baseTexCombo.root,
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Paint Canvas X"), paintResSel),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Paint Opacity"), opacityInp),
				),
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", {
						className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]",
						text: "Paint Brush Texture (Drag in Paint Mode)",
					}),
					brushTexCombo.root,
				),
			];
			if (terr.paintCanvasDataUrl) {
				matChildren.push(
					DomBuilder.createAquaButton({
						label: "Reset Paint Splat Overlay",
						variant: "danger",
						size: "xs",
						className: "w-full",
						onClick: () => {
							const cur = this.state.bundle.geometry.terrains![idx];
							replaceTerrain({ ...cur, paintCanvasDataUrl: undefined });
						},
					}),
				);
			}
			frag.appendChild(
				new AquaCompactSection({
					title: "Terrain Material & Texture Paint",
					icon: "layers",
					defaultOpen: true,
					children: matChildren,
				}).root,
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.terrains?.[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "terrains", idx, next.layers));
				posRow.setValue(cur.pos);
				if (document.activeElement !== wInp) wInp.value = String(cur.width);
				if (document.activeElement !== dInp) dInp.value = String(cur.depth);
				if (nodeColInp && nodeRowInp && nodeHInp) {
					const c = Math.max(0, Math.min(cur.resolutionX, next.terrainNodeCol));
					const r = Math.max(0, Math.min(cur.resolutionZ, next.terrainNodeRow));
					if (document.activeElement !== nodeColInp) nodeColInp.value = String(c);
					if (document.activeElement !== nodeRowInp) nodeRowInp.value = String(r);
					const nh = cur.heights[r * (cur.resolutionX + 1) + c] ?? 0;
					if (document.activeElement !== nodeHInp) nodeHInp.value = String(nh);
				}
			});
			return;
		}

		if (cat === "vegetations") {
			const veg = st.bundle.geometry.vegetations?.[idx];
			if (!veg) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No vegetation selected." }));
				return;
			}
			const updateVeg = (patch: Partial<TerrainCoreTypes.VegetationDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.vegetations?.[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Vegetation",
					mergeKey,
				);
			};

			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#15803d]", text: `Vegetation: ${veg.label}` }),
					DomBuilder.el("span", { className: "font-mono text-[9px] text-[#555f6e]", text: veg.mode }),
				),
			);
			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateVeg({ layerId }));
			frag.appendChild(layerSel.el);

			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: veg.label,
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateVeg({ label: lblInp.value }, `veg:lbl:${idx}`),
			});
			const modeSel = DomBuilder.el(
				"select",
				{
					testId: "veg-mode-select",
					className: "aqua-select mt-0.5 w-full text-[10px]",
					onChange: () => updateVeg({ mode: modeSel.value as TerrainCoreTypes.VegetationMode }),
				},
				DomBuilder.el("option", { value: "crossed_planes", text: "Crossed Planes (Preferred)" }),
				DomBuilder.el("option", { value: "billboard", text: "Camera Billboard" }),
			);
			modeSel.value = veg.mode;
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Label"), lblInp),
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Card Mode"), modeSel),
				),
			);

			const posRow = new AquaVec3Row({
				label: "Patch Center (m)",
				value: veg.pos,
				step: 0.25,
				onChange: (pos) =>
					updateVeg({
						pos: [
							HouseGeometryHelpers.clampNum(pos[0]),
							HouseGeometryHelpers.clampNum(pos[1]),
							HouseGeometryHelpers.clampNum(pos[2]),
						],
					}),
			});
			frag.appendChild(posRow.root);

			const cntInp = DomBuilder.el("input", {
				type: "number",
				value: String(veg.count),
				attrs: { min: "1", max: "120" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateVeg({ count: Math.max(1, Math.min(120, Number(cntInp.value) || 8)) }),
			});
			const awInp = DomBuilder.el("input", {
				type: "number",
				value: String(veg.areaSize[0]),
				attrs: { min: "0.5", step: "0.5" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.vegetations![idx];
					updateVeg({ areaSize: [Math.max(0.5, Number(awInp.value) || 2), cur.areaSize[1]] });
				},
			});
			const adInp = DomBuilder.el("input", {
				type: "number",
				value: String(veg.areaSize[1]),
				attrs: { min: "0.5", step: "0.5" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.geometry.vegetations![idx];
					updateVeg({ areaSize: [cur.areaSize[0], Math.max(0.5, Number(adInp.value) || 2)] });
				},
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Count"), cntInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Area W"), awInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Area D"), adInp),
				),
			);

			const minHInp = DomBuilder.el("input", {
				type: "number",
				value: String(veg.minHeight),
				attrs: { min: "0.1", step: "0.05" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateVeg({ minHeight: Math.max(0.1, Number(minHInp.value) || 0.3) }),
			});
			const maxHInp = DomBuilder.el("input", {
				type: "number",
				value: String(veg.maxHeight),
				attrs: { min: "0.15", step: "0.05" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateVeg({ maxHeight: Math.max(0.15, Number(maxHInp.value) || 0.7) }),
			});
			const tintInp = DomBuilder.el("input", {
				type: "color",
				value: veg.colorTint ?? "#5a8e43",
				className: "mt-0.5 h-5 w-full cursor-pointer rounded border border-[#b8c0cd] bg-white",
				onChange: () => updateVeg({ colorTint: tintInp.value }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Min H"), minHInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Max H"), maxHInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Tint"), tintInp),
				),
			);

			const texCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: veg.textureId,
					options: textureOptions,
					placeholder: "Foliage texture...",
					onChange: (textureId) => updateVeg({ textureId }),
				}),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Foliage Texture" }),
					texCombo.root,
				),
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.vegetations?.[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "vegetations", idx, next.layers));
				if (document.activeElement !== lblInp) lblInp.value = cur.label ?? "";
				if (document.activeElement !== modeSel) modeSel.value = cur.mode;
				posRow.setValue(cur.pos);
			});
			return;
		}

		if (cat === "trees") {
			const tr = st.bundle.geometry.trees?.[idx];
			if (!tr) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No tree selected." }));
				return;
			}
			const updateTree = (patch: Partial<TerrainCoreTypes.TreeDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.trees?.[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Tree",
					mergeKey,
				);
			};

			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#15803d]", text: `Tree: ${tr.label}` }),
					DomBuilder.el("span", { className: "font-mono text-[9px] text-[#555f6e]", text: tr.mode }),
				),
			);
			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateTree({ layerId }));
			frag.appendChild(layerSel.el);

			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: tr.label,
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateTree({ label: lblInp.value }, `tree:lbl:${idx}`),
			});
			const modeSel = DomBuilder.el(
				"select",
				{
					testId: "tree-mode-select",
					className: "aqua-select mt-0.5 w-full text-[10px]",
					onChange: () => updateTree({ mode: modeSel.value as TerrainCoreTypes.TreeMode }),
				},
				DomBuilder.el("option", { value: "local_mesh", text: "Local Mesh (3D + Collider)" }),
				DomBuilder.el("option", { value: "distant_crossed", text: "Distant Crossed Planes" }),
			);
			modeSel.value = tr.mode;
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Label"), lblInp),
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Tree Mode"), modeSel),
				),
			);

			const posRow = new AquaVec3Row({
				label: "Position (m)",
				value: tr.pos,
				step: 0.25,
				onChange: (pos) =>
					updateTree({
						pos: [
							HouseGeometryHelpers.clampNum(pos[0]),
							HouseGeometryHelpers.clampNum(pos[1]),
							HouseGeometryHelpers.clampNum(pos[2]),
						],
					}),
			});
			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: tr.rotDeg ?? [0, 0, 0],
				step: 5,
				onChange: (deg) => updateTree({ rotDeg: deg }),
			});
			const scaleRow = new AquaVec3Row({
				label: "Scale",
				axes: ["SX", "SY", "SZ"],
				value: tr.scale ?? [1, 1, 1],
				step: 0.1,
				min: 0.2,
				onChange: (sc) => updateTree({ scale: [Math.max(0.2, sc[0]), Math.max(0.2, sc[1]), Math.max(0.2, sc[2])] }),
			});
			frag.appendChild(posRow.root);
			frag.appendChild(rotRow.root);
			frag.appendChild(scaleRow.root);

			const thInp = DomBuilder.el("input", {
				type: "number",
				value: String(tr.trunkHeight),
				attrs: { step: "0.2", min: "0.5" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateTree({ trunkHeight: Math.max(0.5, Number(thInp.value) || 2) }),
			});
			const trInp = DomBuilder.el("input", {
				type: "number",
				value: String(tr.trunkRadius),
				attrs: { step: "0.05", min: "0.06" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateTree({ trunkRadius: Math.max(0.06, Number(trInp.value) || 0.2) }),
			});
			const crInp = DomBuilder.el("input", {
				type: "number",
				value: String(tr.canopyRadius),
				attrs: { step: "0.1", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateTree({ canopyRadius: Math.max(0.4, Number(crInp.value) || 1.5) }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Trunk H"), thInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Trunk R"), trInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Canopy R"), crInp),
				),
			);

			const barkCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: tr.trunkMaterialId ?? "mat_tree_bark",
					options: materialOptions,
					onChange: (trunkMaterialId) => updateTree({ trunkMaterialId }),
				}),
			);
			const leafCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: tr.foliageTextureId ?? "tex_foliage_leaf",
					options: textureOptions,
					onChange: (foliageTextureId) => updateTree({ foliageTextureId }),
				}),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Trunk Material" }),
					barkCombo.root,
				),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Foliage Card Texture" }),
					leafCombo.root,
				),
			);

			const colChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: tr.colliderEnabled !== false,
				className: "aqua-checkbox",
				onChange: () => updateTree({ colliderEnabled: colChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "flex items-center gap-1.5 text-[10px]" },
					colChk,
					DomBuilder.el("span", { text: "Trunk Collider Active (Local Mesh mode)" }),
				),
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.trees?.[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "trees", idx, next.layers));
				posRow.setValue(cur.pos);
				rotRow.setValue(cur.rotDeg ?? [0, 0, 0]);
				scaleRow.setValue(cur.scale ?? [1, 1, 1]);
			});
			return;
		}

		if (cat === "buildingMeshes") {
			const bm = st.bundle.geometry.buildingMeshes?.[idx];
			if (!bm) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No building mesh selected." }));
				return;
			}
			const updateBldg = (patch: Partial<TerrainCoreTypes.BuildingMeshDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.buildingMeshes?.[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Building Mesh",
					mergeKey,
				);
			};

			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#181c22]", text: `Building Mesh: ${bm.label}` }),
					DomBuilder.el("span", { className: "font-mono text-[9px] text-[#555f6e]", text: bm.meshClass }),
				),
			);
			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateBldg({ layerId }));
			frag.appendChild(layerSel.el);

			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: bm.label,
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateBldg({ label: lblInp.value }, `bldg:lbl:${idx}`),
			});
			const classSel = DomBuilder.el(
				"select",
				{
					testId: "building-mesh-class",
					className: "aqua-select mt-0.5 w-full text-[10px]",
					onChange: () =>
						updateBldg({ meshClass: classSel.value as TerrainCoreTypes.BuildingMeshDef["meshClass"] }),
				},
				DomBuilder.el("option", { value: "exterior", text: "Exterior (Unenterable)" }),
				DomBuilder.el("option", { value: "interior", text: "Interior (Tunnel/Room)" }),
				DomBuilder.el("option", { value: "combined", text: "Combined (Two-Sided)" }),
			);
			classSel.value = bm.meshClass;
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Label"), lblInp),
					DomBuilder.el("label", { className: "text-[9.5px] font-semibold text-[#4b5563]" }, document.createTextNode("Shell Class"), classSel),
				),
			);

			const meshCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: bm.meshAssetId ?? "",
					options: meshAssetOptions,
					onChange: (meshAssetId) => updateBldg({ meshAssetId }),
				}),
			);
			const matCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: bm.materialId ?? "",
					options: materialOptions,
					onChange: (materialId) => updateBldg({ materialId: materialId || undefined }),
				}),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Mesh Asset ID" }),
					meshCombo.root,
				),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", { className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]", text: "Material Override" }),
					matCombo.root,
				),
			);

			const posRow = new AquaVec3Row({
				label: "Position (m)",
				value: bm.pos,
				step: 0.1,
				onChange: (pos) =>
					updateBldg({
						pos: [
							HouseGeometryHelpers.clampNum(pos[0]),
							HouseGeometryHelpers.clampNum(pos[1]),
							HouseGeometryHelpers.clampNum(pos[2]),
						],
					}),
			});
			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: bm.rotDeg ?? [0, 0, 0],
				step: 5,
				onChange: (rotDeg) => updateBldg({ rotDeg }),
			});
			const scaleRow = new AquaVec3Row({
				label: "Scale",
				axes: ["SX", "SY", "SZ"],
				value: bm.scale ?? [1, 1, 1],
				step: 0.1,
				min: 0.1,
				onChange: (sc) => updateBldg({ scale: [Math.max(0.1, sc[0]), Math.max(0.1, sc[1]), Math.max(0.1, sc[2])] }),
			});
			frag.appendChild(posRow.root);
			frag.appendChild(rotRow.root);
			frag.appendChild(scaleRow.root);

			const gapInp = DomBuilder.el("input", {
				type: "number",
				value: String(bm.gapPadding ?? 0.14),
				attrs: { step: "0.02", min: "0.02" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateBldg({ gapPadding: Math.max(0.02, Number(gapInp.value) || 0.14) }),
			});
			const colChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: bm.colliderEnabled !== false,
				className: "aqua-checkbox",
				onChange: () => updateBldg({ colliderEnabled: colChk.checked }),
			});
			const mountChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: Boolean(bm.mount),
				className: "aqua-checkbox",
				onChange: () => updateBldg({ mount: mountChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Shell Gap Padding (m)"), gapInp),
					DomBuilder.el(
						"div",
						{ className: "flex flex-col justify-end gap-0.5" },
						DomBuilder.el("label", { className: "flex items-center gap-1 text-[10px]" }, colChk, DomBuilder.el("span", { text: "Collider Active" })),
						DomBuilder.el("label", { className: "flex items-center gap-1 text-[10px]" }, mountChk, DomBuilder.el("span", { text: "Mountable" })),
					),
				),
			);

			frag.appendChild(
				DomBuilder.createAquaButton({
					label: "Generate Matching Exterior Shell (Gap Padding)",
					variant: "primary",
					size: "xs",
					testId: "btn-gen-paired-exterior-shell",
					className: "w-full",
					onClick: () => {
						const cur = this.state.bundle.geometry.buildingMeshes?.[idx];
						if (!cur) return;
						const srcAsset = AssetLibrary.getMeshById(cur.meshAssetId, DeveloperContentStore.getAssets());
						const srcMesh =
							AssetLibrary.resolveMeshEditableData(srcAsset) ??
							MeshModelerCore.createPrimitive({ kind: "box", size: [3.2, 2.5, 3.0], pos: [0, 1.25, 0] });
						const gap = Math.max(0.04, cur.gapPadding ?? 0.14);
						const shells = MeshModelerCore.createExteriorInteriorShellPair(srcMesh, gap);
						const extId = `${cur.id}_ext_shell`;
						DeveloperContentStore.saveCustomMeshAsset({
							id: extId,
							name: `${cur.label} Exterior Shell (+${gap}m)`,
							meshClass: "exterior",
							editableMesh: shells.exterior,
							defaultMaterialId: "mat_brick_exterior",
							gapPadding: gap,
						});
						let addedIdx = 0;
						this.cb.onUpdateBundle((draft) => {
							draft.geometry.buildingMeshes = draft.geometry.buildingMeshes ?? [];
							draft.geometry.buildingMeshes.push({
								id: `${cur.id}_ext`,
								label: `${cur.label} Exterior`,
								layerId: cur.layerId,
								meshAssetId: extId,
								materialId: "mat_brick_exterior",
								meshClass: "exterior",
								gapPadding: gap,
								pos: [...cur.pos],
								rotDeg: [...(cur.rotDeg ?? [0, 0, 0])],
								scale: [...(cur.scale ?? [1, 1, 1])],
								colliderEnabled: cur.colliderEnabled,
								mount: cur.mount,
							});
							addedIdx = draft.geometry.buildingMeshes.length - 1;
						}, "Generate Exterior Shell");
						this.cb.onSelectKey(HouseGeometryHelpers.makeItemKey("buildingMeshes", addedIdx));
						this.cb.onStatusMsg(`Generated paired exterior shell (+${gap}m gap) "${extId}".`);
					},
				}),
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.buildingMeshes?.[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "buildingMeshes", idx, next.layers));
				posRow.setValue(cur.pos);
				rotRow.setValue(cur.rotDeg ?? [0, 0, 0]);
				scaleRow.setValue(cur.scale ?? [1, 1, 1]);
			});
			return;
		}

		if (cat === "skybox") {
			const sb = st.bundle.geometry.skybox ?? TerrainCore.createDefaultSkybox();
			const updateSkybox = (patch: Partial<TerrainCoreTypes.SkyboxDef>) => {
				this.cb.onUpdateBundle((draft) => {
					draft.geometry.skybox = {
						...(draft.geometry.skybox ?? TerrainCore.createDefaultSkybox()),
						...patch,
					};
				}, "Edit Skybox");
			};

			const enChk = DomBuilder.el("input", {
				type: "checkbox",
				testId: "skybox-enabled-toggle",
				checked: sb.enabled,
				className: "aqua-checkbox",
				onChange: () => updateSkybox({ enabled: enChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#1b50b5]", text: "Skybox Box Enclosure" }),
					DomBuilder.el(
						"label",
						{ className: "flex items-center gap-1 text-[10px]" },
						enChk,
						DomBuilder.el("span", { text: "Enabled" }),
					),
				),
			);

			const sizeRow = new AquaVec3Row({
				label: "Skybox Size (W / H / D)",
				axes: ["W", "H", "D"],
				value: sb.size,
				step: 5,
				min: 20,
				onChange: (sz) =>
					updateSkybox({ size: [Math.max(20, sz[0]), Math.max(20, sz[1]), Math.max(20, sz[2])] }),
			});
			const posRow = new AquaVec3Row({
				label: "Center Pos",
				value: sb.pos ?? [0, 14, 0],
				step: 1,
				onChange: (pos) => updateSkybox({ pos }),
			});
			frag.appendChild(sizeRow.root);
			frag.appendChild(posRow.root);

			const texCombo = this.registerCombo(
				new AquaComboAutocomplete({
					value: sb.textureId ?? "",
					options: textureOptions,
					placeholder: "Procedural day/night gradient",
					onChange: (val) => updateSkybox({ textureId: val || undefined }),
				}),
			);
			frag.appendChild(
				DomBuilder.el(
					"div",
					{},
					DomBuilder.el("div", {
						className: "mb-0.5 text-[9.5px] font-semibold text-[#4b5563]",
						text: "Custom Skybox Texture (Optional)",
					}),
					texCombo.root,
				),
			);

			const dayCol = DomBuilder.el("input", {
				type: "color",
				value: sb.dayHorizonColor,
				className: "mt-0.5 h-5 w-full cursor-pointer rounded border border-[#b8c0cd] bg-white",
				onChange: () => updateSkybox({ dayHorizonColor: dayCol.value }),
			});
			const nightCol = DomBuilder.el("input", {
				type: "color",
				value: sb.nightHorizonColor,
				className: "mt-0.5 h-5 w-full cursor-pointer rounded border border-[#b8c0cd] bg-white",
				onChange: () => updateSkybox({ nightHorizonColor: nightCol.value }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Day Horizon"), dayCol),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Night Horizon"), nightCol),
				),
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.skybox ?? TerrainCore.createDefaultSkybox();
				enChk.checked = cur.enabled;
				sizeRow.setValue(cur.size);
				posRow.setValue(cur.pos ?? [0, 14, 0]);
			});
			return;
		}

		if (cat === "colliders") {
			const col = st.bundle.geometry.colliders[idx];
			if (!col) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No collider selected." }));
				return;
			}
			const updateCol = (patch: Partial<HouseLoaderTypes.HouseColliderDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.colliders[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Collider",
					mergeKey,
				);
			};

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateCol({ layerId }));
			frag.appendChild(layerSel.el);

			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: col.label ?? col.id ?? "",
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateCol({ label: lblInp.value }, `col:lbl:${idx}`),
			});
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
					document.createTextNode("Collider Label"),
					lblInp,
				),
			);

			const getStats = (cItem: HouseLoaderTypes.HouseColliderDef) => {
				const cx = HouseGeometryHelpers.clampNum((cItem.minX + cItem.maxX) * 0.5);
				const cy = HouseGeometryHelpers.clampNum((cItem.minY + cItem.maxY) * 0.5);
				const cz = HouseGeometryHelpers.clampNum((cItem.minZ + cItem.maxZ) * 0.5);
				const sx = HouseGeometryHelpers.clampNum(cItem.maxX - cItem.minX, 0.2);
				const sy = HouseGeometryHelpers.clampNum(cItem.maxY - cItem.minY, 0.2);
				const sz = HouseGeometryHelpers.clampNum(cItem.maxZ - cItem.minZ, 0.2);
				return { cx, cy, cz, sx, sy, sz };
			};
			const initSt = getStats(col);

			const centerRow = new AquaVec3Row({
				label: "Center (m)",
				value: [initSt.cx, initSt.cy, initSt.cz],
				step: 0.1,
				onChange: (c) => {
					const cur = this.state.bundle.geometry.colliders[idx];
					if (!cur) return;
					const s = getStats(cur);
					updateCol({
						minX: HouseGeometryHelpers.clampNum(c[0] - s.sx * 0.5),
						maxX: HouseGeometryHelpers.clampNum(c[0] + s.sx * 0.5),
						minY: HouseGeometryHelpers.clampNum(c[1] - s.sy * 0.5),
						maxY: HouseGeometryHelpers.clampNum(c[1] + s.sy * 0.5),
						minZ: HouseGeometryHelpers.clampNum(c[2] - s.sz * 0.5),
						maxZ: HouseGeometryHelpers.clampNum(c[2] + s.sz * 0.5),
					});
				},
			});
			const sizeRow = new AquaVec3Row({
				label: "Size (W / H / D)",
				axes: ["W", "H", "D"],
				value: [initSt.sx, initSt.sy, initSt.sz],
				step: 0.1,
				min: 0.1,
				onChange: (s) => {
					const cur = this.state.bundle.geometry.colliders[idx];
					if (!cur) return;
					const cs = getStats(cur);
					const hx = Math.max(0.05, HouseGeometryHelpers.clampNum(s[0]) * 0.5);
					const hy = Math.max(0.05, HouseGeometryHelpers.clampNum(s[1]) * 0.5);
					const hz = Math.max(0.05, HouseGeometryHelpers.clampNum(s[2]) * 0.5);
					updateCol({
						minX: HouseGeometryHelpers.clampNum(cs.cx - hx),
						maxX: HouseGeometryHelpers.clampNum(cs.cx + hx),
						minY: HouseGeometryHelpers.clampNum(cs.cy - hy),
						maxY: HouseGeometryHelpers.clampNum(cs.cy + hy),
						minZ: HouseGeometryHelpers.clampNum(cs.cz - hz),
						maxZ: HouseGeometryHelpers.clampNum(cs.cz + hz),
					});
				},
			});
			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: RotationDegreesUtils.resolveEulerDegrees(col.rotDeg, undefined, col.rotY),
				step: 5,
				onChange: (deg) =>
					updateCol({
						rotDeg: [
							RotationDegreesUtils.roundDeg(deg[0]),
							RotationDegreesUtils.roundDeg(deg[1]),
							RotationDegreesUtils.roundDeg(deg[2]),
						],
						rotY: HouseGeometryHelpers.clampNum(RotationDegreesUtils.degToRad(deg[1])),
					}),
			});
			frag.appendChild(centerRow.root);
			frag.appendChild(sizeRow.root);
			frag.appendChild(rotRow.root);

			const enChk = DomBuilder.el("input", {
				type: "checkbox",
				checked: col.enabled !== false,
				className: "aqua-checkbox",
				onChange: () => updateCol({ enabled: enChk.checked }),
			});
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "flex items-center gap-1.5 text-[10px]" },
					enChk,
					DomBuilder.el("span", { text: "Collider Enabled" }),
				),
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.colliders[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "colliders", idx, next.layers));
				const s = getStats(cur);
				centerRow.setValue([s.cx, s.cy, s.cz]);
				sizeRow.setValue([s.sx, s.sy, s.sz]);
				rotRow.setValue(RotationDegreesUtils.resolveEulerDegrees(cur.rotDeg, undefined, cur.rotY));
				enChk.checked = cur.enabled !== false;
			});
			return;
		}

		if (cat === "windows") {
			const wItem = st.bundle.geometry.windows[idx];
			if (!wItem) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No window selected." }));
				return;
			}
			const updateWin = (patch: Partial<HouseLoaderTypes.HouseWindowDef>) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.geometry.windows[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Window",
				);
			};

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateWin({ layerId }));
			frag.appendChild(layerSel.el);

			const posRow = new AquaVec3Row({
				label: "Position (m)",
				value: wItem.pos,
				step: 0.1,
				onChange: (pos) =>
					updateWin({
						pos: [
							HouseGeometryHelpers.clampNum(pos[0]),
							HouseGeometryHelpers.clampNum(pos[1]),
							HouseGeometryHelpers.clampNum(pos[2]),
						],
					}),
			});
			frag.appendChild(posRow.root);

			const wInp = DomBuilder.el("input", {
				type: "number",
				value: String(wItem.width ?? 1.36),
				attrs: { step: "0.1", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateWin({ width: Math.max(0.4, HouseGeometryHelpers.clampNum(Number(wInp.value), 1.36)) }),
			});
			const hInp = DomBuilder.el("input", {
				type: "number",
				value: String(wItem.height ?? 1.36),
				attrs: { step: "0.1", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => updateWin({ height: Math.max(0.4, HouseGeometryHelpers.clampNum(Number(hInp.value), 1.36)) }),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Width"), wInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Height"), hInp),
				),
			);

			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: RotationDegreesUtils.resolveEulerDegrees(wItem.rotDeg, undefined, wItem.rotY),
				step: 5,
				onChange: (deg) =>
					updateWin({
						rotDeg: [
							RotationDegreesUtils.roundDeg(deg[0]),
							RotationDegreesUtils.roundDeg(deg[1]),
							RotationDegreesUtils.roundDeg(deg[2]),
						],
						rotY: HouseGeometryHelpers.clampNum(RotationDegreesUtils.degToRad(deg[1])),
					}),
			});
			frag.appendChild(rotRow.root);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.geometry.windows[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "windows", idx, next.layers));
				posRow.setValue(cur.pos);
				rotRow.setValue(RotationDegreesUtils.resolveEulerDegrees(cur.rotDeg, undefined, cur.rotY));
			});
			return;
		}

		if (cat === "recommendedSlots") {
			const slot = st.bundle.meta.recommendedSlots[idx];
			if (!slot) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No mount slot selected." }));
				return;
			}
			const updateSlot = (patch: Partial<HouseLoaderTypes.RecommendedMountSlotDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.meta.recommendedSlots[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Mount Slot",
					mergeKey,
				);
			};

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateSlot({ layerId }));
			frag.appendChild(layerSel.el);

			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: slot.label,
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateSlot({ label: lblInp.value }, `slot:lbl:${idx}`),
			});
			frag.appendChild(
				DomBuilder.el(
					"label",
					{ className: "block text-[9.5px] font-semibold text-[#4b5563]" },
					document.createTextNode("Slot Label"),
					lblInp,
				),
			);

			const posRow = new AquaVec3Row({
				label: "Slot Position (m)",
				value: [slot.position.x, slot.position.y, slot.position.z],
				step: 0.1,
				onChange: (p) =>
					updateSlot({
						position: {
							x: HouseGeometryHelpers.clampNum(p[0]),
							y: HouseGeometryHelpers.clampNum(p[1]),
							z: HouseGeometryHelpers.clampNum(p[2]),
						},
					}),
			});
			frag.appendChild(posRow.root);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.meta.recommendedSlots[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "recommendedSlots", idx, next.layers));
				posRow.setValue([cur.position.x, cur.position.y, cur.position.z]);
			});
			return;
		}

		if (cat === "rooms") {
			const rm = st.bundle.meta.rooms[idx];
			if (!rm) {
				frag.appendChild(DomBuilder.el("div", { className: "p-1 text-[#555f6e]", text: "No room selected." }));
				return;
			}
			const updateRoom = (patch: Partial<HouseLoaderTypes.RoomBoundsDef>, mergeKey?: string) => {
				this.cb.onUpdateBundle(
					(draft) => {
						const cur = draft.meta.rooms[idx];
						if (cur) Object.assign(cur, patch);
					},
					"Edit Room",
					mergeKey,
				);
			};

			const getStats = (rItem: HouseLoaderTypes.RoomBoundsDef) => {
				const cx = HouseGeometryHelpers.clampNum((rItem.minX + rItem.maxX) * 0.5);
				const cy = HouseGeometryHelpers.clampNum((rItem.minY + rItem.maxY) * 0.5);
				const cz = HouseGeometryHelpers.clampNum((rItem.minZ + rItem.maxZ) * 0.5);
				const sx = HouseGeometryHelpers.clampNum(Math.max(0.2, rItem.maxX - rItem.minX), 1);
				const sy = HouseGeometryHelpers.clampNum(Math.max(0.2, rItem.maxY - rItem.minY), 1);
				const sz = HouseGeometryHelpers.clampNum(Math.max(0.2, rItem.maxZ - rItem.minZ), 1);
				return { cx, cy, cz, sx, sy, sz };
			};
			const initSt = getStats(rm);

			const layerSel = this.createLayerSelector(currentLayer, (layerId) => updateRoom({ layerId }));
			frag.appendChild(layerSel.el);

			const idInp = DomBuilder.el("input", {
				type: "text",
				value: rm.id,
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onInput: () => updateRoom({ id: idInp.value }, `room:id:${idx}`),
			});
			const lblInp = DomBuilder.el("input", {
				type: "text",
				value: rm.label ?? rm.id,
				className: "aqua-input mt-0.5 w-full text-[10px]",
				onInput: () => updateRoom({ label: lblInp.value }, `room:lbl:${idx}`),
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Room ID"), idInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Label"), lblInp),
				),
			);

			const centerRow = new AquaVec3Row({
				label: "Center (m)",
				value: [initSt.cx, initSt.cy, initSt.cz],
				step: 0.25,
				onChange: (c) => {
					const cur = this.state.bundle.meta.rooms[idx];
					if (!cur) return;
					const s = getStats(cur);
					updateRoom({
						minX: HouseGeometryHelpers.clampNum(c[0] - s.sx * 0.5),
						maxX: HouseGeometryHelpers.clampNum(c[0] + s.sx * 0.5),
						minY: HouseGeometryHelpers.clampNum(c[1] - s.sy * 0.5),
						maxY: HouseGeometryHelpers.clampNum(c[1] + s.sy * 0.5),
						minZ: HouseGeometryHelpers.clampNum(c[2] - s.sz * 0.5),
						maxZ: HouseGeometryHelpers.clampNum(c[2] + s.sz * 0.5),
					});
				},
			});
			frag.appendChild(centerRow.root);

			const swInp = DomBuilder.el("input", {
				type: "number",
				testId: "room-size-w",
				value: String(initSt.sx),
				attrs: { step: "0.25", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.meta.rooms[idx];
					if (!cur) return;
					const s = getStats(cur);
					const h = Math.max(0.2, HouseGeometryHelpers.clampNum(Number(swInp.value)) * 0.5);
					updateRoom({ minX: HouseGeometryHelpers.clampNum(s.cx - h), maxX: HouseGeometryHelpers.clampNum(s.cx + h) });
				},
			});
			const shInp = DomBuilder.el("input", {
				type: "number",
				value: String(initSt.sy),
				attrs: { step: "0.25", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.meta.rooms[idx];
					if (!cur) return;
					const s = getStats(cur);
					const h = Math.max(0.2, HouseGeometryHelpers.clampNum(Number(shInp.value)) * 0.5);
					updateRoom({ minY: HouseGeometryHelpers.clampNum(s.cy - h), maxY: HouseGeometryHelpers.clampNum(s.cy + h) });
				},
			});
			const sdInp = DomBuilder.el("input", {
				type: "number",
				value: String(initSt.sz),
				attrs: { step: "0.25", min: "0.4" },
				className: "aqua-input mt-0.5 w-full font-mono text-[10px]",
				onChange: () => {
					const cur = this.state.bundle.meta.rooms[idx];
					if (!cur) return;
					const s = getStats(cur);
					const h = Math.max(0.2, HouseGeometryHelpers.clampNum(Number(sdInp.value)) * 0.5);
					updateRoom({ minZ: HouseGeometryHelpers.clampNum(s.cz - h), maxZ: HouseGeometryHelpers.clampNum(s.cz + h) });
				},
			});
			frag.appendChild(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Size W"), swInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Size H"), shInp),
					DomBuilder.el("label", { className: "text-[9.5px]" }, document.createTextNode("Size D"), sdInp),
				),
			);

			const rotRow = new AquaVec3Row({
				label: "Rotation (°)",
				axes: ["X°", "Y°", "Z°"],
				value: RotationDegreesUtils.resolveEulerDegrees(rm.rotDeg),
				step: 5,
				onChange: (deg) =>
					updateRoom({
						rotDeg: [
							RotationDegreesUtils.roundDeg(deg[0]),
							RotationDegreesUtils.roundDeg(deg[1]),
							RotationDegreesUtils.roundDeg(deg[2]),
						],
					}),
			});
			frag.appendChild(rotRow.root);

			const rawFields = ["minX", "maxX", "minY", "maxY", "minZ", "maxZ"] as const;
			const rawInputs: Record<string, HTMLInputElement> = {};
			const rawGrid = DomBuilder.el("div", { className: "mt-1 grid grid-cols-2 gap-1" });
			for (const f of rawFields) {
				const inp = DomBuilder.el("input", {
					type: "number",
					value: String(rm[f]),
					attrs: { step: "0.25" },
					className: "aqua-input mt-0.5 w-full font-mono text-[9.5px]",
					onChange: () => updateRoom({ [f]: HouseGeometryHelpers.clampNum(Number(inp.value)) }),
				});
				rawInputs[f] = inp;
				rawGrid.appendChild(
					DomBuilder.el("label", { className: "text-[9px] text-[#4b5563]" }, document.createTextNode(f), inp),
				);
			}
			frag.appendChild(
				new AquaCompactSection({
					title: "Raw Bounds (min/max)",
					defaultOpen: false,
					children: [rawGrid],
				}).root,
			);

			this.valueSyncers.push((next) => {
				const cur = next.bundle.meta.rooms[idx];
				if (!cur) return;
				layerSel.sync(HouseGeometryHelpers.getItemLayerId(next.bundle, "rooms", idx, next.layers));
				const s = getStats(cur);
				centerRow.setValue([s.cx, s.cy, s.cz]);
				if (document.activeElement !== swInp) swInp.value = String(s.sx);
				if (document.activeElement !== shInp) shInp.value = String(s.sy);
				if (document.activeElement !== sdInp) sdInp.value = String(s.sz);
				rotRow.setValue(RotationDegreesUtils.resolveEulerDegrees(cur.rotDeg));
				for (const f of rawFields) {
					if (document.activeElement !== rawInputs[f]) rawInputs[f].value = String(cur[f]);
				}
			});
		}
	}

	public dispose(): void {
		this.disposeCombos();
	}
}

void AquaIcons;
