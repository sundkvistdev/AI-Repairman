import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { AdvancedModelingOps } from "../../modeling/AdvancedModelingOps";
import { AdvancedModelingOpsTypes } from "../../modeling/AdvancedModelingOpsTypes";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { AquaCompactSection } from "./AquaCompactSection";
import { StudioUiTypes } from "./StudioUiTypes";

const PROFILE_PRESETS: Record<
	string,
	{ label: string; lathe: MeshModelerTypes.Vec2Tuple[]; extrude2d: MeshModelerTypes.Vec2Tuple[] }
> = {
	insulator: {
		label: "Insulator Sheds",
		lathe: [
			[0.01, -0.18],
			[0.14, -0.18],
			[0.06, -0.12],
			[0.16, -0.05],
			[0.06, 0.02],
			[0.15, 0.09],
			[0.07, 0.16],
			[0.01, 0.18],
		],
		extrude2d: [
			[-0.14, -0.14],
			[0.14, -0.14],
			[0.14, 0.04],
			[0.04, 0.04],
			[0.04, 0.14],
			[-0.14, 0.14],
		],
	},
	knob: {
		label: "Rotary Dial / Knob",
		lathe: [
			[0.01, -0.06],
			[0.16, -0.06],
			[0.15, 0.03],
			[0.11, 0.08],
			[0.01, 0.08],
		],
		extrude2d: [
			[-0.12, -0.12],
			[0.12, -0.12],
			[0.16, 0],
			[0.12, 0.12],
			[-0.12, 0.12],
			[-0.16, 0],
		],
	},
	shade: {
		label: "Lamp Bell Shade",
		lathe: [
			[0.24, -0.16],
			[0.22, -0.1],
			[0.12, 0.08],
			[0.06, 0.16],
			[0.01, 0.16],
		],
		extrude2d: [
			[0, -0.18],
			[0.16, -0.08],
			[0.16, 0.08],
			[0, 0.18],
			[-0.16, 0.08],
			[-0.16, -0.08],
		],
	},
	flange: {
		label: "Conduit Flange / Bracket",
		lathe: [
			[0.05, -0.08],
			[0.2, -0.08],
			[0.2, -0.04],
			[0.09, -0.04],
			[0.09, 0.12],
			[0.05, 0.12],
		],
		extrude2d: [
			[-0.18, -0.16],
			[0.18, -0.16],
			[0.18, -0.06],
			[-0.08, -0.06],
			[-0.08, 0.16],
			[-0.18, 0.16],
		],
	},
};

export class PartModelerView {
	public readonly root: HTMLElement;
	private state: StudioUiTypes.PartModelerState;
	private readonly cb: StudioUiTypes.PartModelerCallbacks;

	private spawnKind: MeshModelerTypes.PrimitivePresetKind = "box";
	private spawnMaterial: string;
	private spawnPos: [number, number, number] = [0, 0.25, 0];
	private spawnSize: [number, number, number] = [0.3, 0.3, 0.3];
	private spawnScale: [number, number, number] = [1, 1, 1];
	private spawnRadius = 0.18;
	private spawnHeight = 0.4;

	private triP0: [number, number, number] = [-0.15, 0, 0];
	private triP1: [number, number, number] = [0.15, 0, 0];
	private triP2: [number, number, number] = [0, 0.26, 0];

	private moveDelta: [number, number, number] = [0, 0.05, 0];
	private subRotDeg: [number, number, number] = [0, 15, 0];
	private subScaleVec: [number, number, number] = [1.1, 1.1, 1.1];
	private decimateRatio = 0.5;
	private normalMoveMode = false;
	private normalDist = 0.04;
	private extrudeDist = 0.08;
	private extrudeInset = 0.1;
	private loopCutT = 0.5;

	private uvKind: MeshModelerTypes.UvProjectionKind = "box";
	private uvScale: [number, number] = [1, 1];
	private uvOffset: [number, number] = [0, 0];
	private uvRotDeg = 0;
	private assignMatId = "mat_metal_brushed";
	private shellGapPadding = 0.12;

	private bevelWidth = 0.025;
	private bevelSegs = 2;
	private insetRatio = 0.22;
	private insetDepth = 0.02;
	private bisectAxis: AdvancedModelingOpsTypes.SymmetryAxis = "y";
	private bisectOffset = 0;
	private bisectClear: AdvancedModelingOpsTypes.BisectClearSide = "positive";
	private bisectCap = true;
	private smoothFactor = 0.45;
	private arrayCount = 3;
	private arrayOffset: [number, number, number] = [0.25, 0, 0];
	private profilePreset = "insulator";
	private latheSegs = 16;
	private latheAngleDeg = 360;
	private extrude2dDepth = 0.14;

	private csgOp: MeshModelerTypes.CsgBooleanOp = "subtract";
	private csgSourceMode: "primitive" | "element" = "primitive";
	private csgPrimKind: MeshModelerTypes.PrimitivePresetKind = "box";
	private csgPrimPos: [number, number, number] = [0, 0, 0];
	private csgPrimRotDeg: [number, number, number] = [0, 0, 0];
	private csgPrimSize: [number, number, number] = [0.16, 0.16, 0.4];
	private csgPrimScale: [number, number, number] = [1, 1, 1];
	private csgPrimRadius = 0.12;
	private csgPrimHeight = 0.36;
	private csgTargetElIndex = 0;
	private csgDeleteTargetEl = true;

	private readonly combos: AquaComboAutocomplete[] = [];

	constructor(
		initial: StudioUiTypes.PartModelerState,
		callbacks: StudioUiTypes.PartModelerCallbacks,
	) {
		this.state = initial;
		this.cb = callbacks;
		this.spawnMaterial = initial.materialsList[0] ?? "steelBrushed";

		this.root = DomBuilder.el("div", { className: "space-y-1 text-[10px]" });
		this.render();
	}

	public update(next: StudioUiTypes.PartModelerState): void {
		this.state = next;
		this.render();
	}

	private clearCombos(): void {
		for (const c of this.combos) c.dispose();
		this.combos.length = 0;
	}

	private toggleInList(list: number[], val: number): number[] {
		return list.includes(val) ? list.filter((x) => x !== val) : [...list, val];
	}

	private getActiveVertIndicesForMove(mesh: MeshModelerTypes.EditableMeshData): number[] {
		const { meshEditMode, selectedVerts, selectedEdges, selectedFaces, currentEdges } = this.state;
		if (meshEditMode === "vertex" && selectedVerts.length > 0) return selectedVerts;
		if (meshEditMode === "edge" && selectedEdges.length > 0) {
			const set = new Set<number>();
			for (const ei of selectedEdges) {
				const pair = currentEdges[ei];
				if (pair) {
					set.add(pair[0]);
					set.add(pair[1]);
				}
			}
			return Array.from(set);
		}
		const faceTargets = selectedFaces.length > 0 ? selectedFaces : mesh.faces.map((_, idx) => idx);
		const set = new Set<number>();
		for (const fi of faceTargets) {
			const f = mesh.faces[fi];
			if (f) {
				for (const vi of f.indices) set.add(vi);
			}
		}
		return Array.from(set);
	}

	private render(): void {
		this.clearCombos();
		const {
			meta,
			geo,
			primaryKey,
			currentElement,
			currentSubpart,
			currentEditableMesh,
			currentEdges,
			meshEditMode,
			selectedVerts,
			selectedEdges,
			selectedFaces,
		} = this.state;
		const materialOptions = EditorCatalogOptions.getMaterialOptions(true);
		const selectedElIdx = primaryKey?.startsWith("el:") ? Number(primaryKey.slice(3)) : -1;
		const editingTargetLabel = currentElement
			? `Element: ${currentElement.label ?? currentElement.id ?? primaryKey}`
			: currentSubpart
				? `Subpart (${currentSubpart.template}): ${currentSubpart.label ?? currentSubpart.id ?? primaryKey}`
				: "None";

		const nodes: HTMLElement[] = [];

		// 1. Sub-Object Edit Mode Switcher
		const modeGrid = DomBuilder.el("div", { className: "grid grid-cols-4 gap-0.5" });
		for (const [m, lbl] of [
			["object", "Object"],
			["vertex", "Vertex"],
			["edge", "Edge"],
			["face", "Face"],
		] as const) {
			const b = DomBuilder.el("button", {
				type: "button",
				testId: `mesh-mode-${m}`,
				text: lbl,
				className: `aqua-seg-btn aqua-btn-xs font-bold ${meshEditMode === m ? "is-active" : ""}`.trim(),
				onClick: () => this.cb.onChangeMeshEditMode(m),
			});
			modeGrid.appendChild(b);
		}
		nodes.push(
			DomBuilder.el(
				"div",
				{ className: "studio-card space-y-1" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("span", { className: "font-bold text-[#1b50b5]", text: "Sub-Object Mode" }),
					currentEditableMesh
						? DomBuilder.el("span", {
								className: "font-mono text-[9.5px] text-[#555f6e]",
								text: `V:${currentEditableMesh.vertices.length}·E:${currentEdges.length}·F:${currentEditableMesh.faces.length}`,
							})
						: null,
				),
				modeGrid,
			),
		);

		// 2. Mesh Topology Editor
		if (currentEditableMesh) {
			const topoSection = new AquaCompactSection({
				title: editingTargetLabel,
				icon: "cube",
				rightBadge: currentEditableMesh.meshClass ?? "standard",
				defaultOpen: true,
			});

			if (meshEditMode !== "object") {
				const chipsWrap = DomBuilder.el("div", { className: "flex max-h-20 flex-wrap gap-0.5 overflow-y-auto" });
				if (meshEditMode === "vertex") {
					currentEditableMesh.vertices.slice(0, 96).forEach((v, vi) => {
						chipsWrap.appendChild(
							DomBuilder.el("button", {
								type: "button",
								text: `v${vi}`,
								title: `[${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)}]`,
								className: `aqua-btn aqua-btn-xs font-mono ${selectedVerts.includes(vi) ? "is-active" : ""}`.trim(),
								onClick: () => this.cb.onChangeSelectedVerts(this.toggleInList(selectedVerts, vi)),
							}),
						);
					});
				} else if (meshEditMode === "edge") {
					currentEdges.slice(0, 96).forEach(([a, b], ei) => {
						chipsWrap.appendChild(
							DomBuilder.el("button", {
								type: "button",
								text: `e${ei}(${a}-${b})`,
								className: `aqua-btn aqua-btn-xs font-mono ${selectedEdges.includes(ei) ? "is-active" : ""}`.trim(),
								onClick: () => this.cb.onChangeSelectedEdges(this.toggleInList(selectedEdges, ei)),
							}),
						);
					});
				} else {
					currentEditableMesh.faces.slice(0, 96).forEach((f, fi) => {
						chipsWrap.appendChild(
							DomBuilder.el("button", {
								type: "button",
								testId: `btn-select-face-${fi}`,
								text: `f${fi}(${f.indices.length})`,
								className: `aqua-btn aqua-btn-xs font-mono ${selectedFaces.includes(fi) ? "is-active" : ""}`.trim(),
								onClick: () => this.cb.onChangeSelectedFaces(this.toggleInList(selectedFaces, fi)),
							}),
						);
					});
				}

				const countText =
					meshEditMode === "vertex"
						? `Verts (${selectedVerts.length}/${currentEditableMesh.vertices.length})`
						: meshEditMode === "edge"
							? `Edges (${selectedEdges.length}/${currentEdges.length})`
							: `Faces (${selectedFaces.length}/${currentEditableMesh.faces.length})`;

				topoSection.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "space-y-1 rounded border border-[#cfd5df] bg-[#f4f6fa] p-1" },
						DomBuilder.el(
							"div",
							{ className: "flex items-center justify-between text-[9.5px]" },
							DomBuilder.el("span", { className: "font-bold text-[#181c22]", text: countText }),
							DomBuilder.el(
								"div",
								{ className: "flex items-center gap-0.5" },
								DomBuilder.createAquaButton({
									label: "All",
									size: "xs",
									onClick: () => {
										if (meshEditMode === "vertex") {
											this.cb.onChangeSelectedVerts(currentEditableMesh.vertices.map((_, i) => i));
										} else if (meshEditMode === "edge") {
											this.cb.onChangeSelectedEdges(currentEdges.map((_, i) => i));
										} else {
											this.cb.onChangeSelectedFaces(currentEditableMesh.faces.map((_, i) => i));
										}
									},
								}),
								DomBuilder.createAquaButton({
									label: "Clear",
									size: "xs",
									onClick: () => {
										if (meshEditMode === "vertex") this.cb.onChangeSelectedVerts([]);
										else if (meshEditMode === "edge") this.cb.onChangeSelectedEdges([]);
										else this.cb.onChangeSelectedFaces([]);
									},
								}),
							),
						),
						chipsWrap,
					),
				);
			}

			// Move Selection (with Normal Move toggle)
			const normToggle = DomBuilder.el("input", {
				type: "checkbox",
				testId: "toggle-normal-move",
				checked: this.normalMoveMode,
				className: "aqua-checkbox",
				onChange: () => {
					this.normalMoveMode = normToggle.checked;
					this.render();
				},
			});

			let moveRow: HTMLElement;
			if (this.normalMoveMode) {
				const distIn = DomBuilder.el("input", {
					type: "number",
					testId: "input-normal-move-dist",
					value: String(this.normalDist),
					attrs: { step: "0.01" },
					className: "min-w-0 flex-1 bg-transparent text-right font-mono text-[10px] text-[#181c22] outline-none",
					onChange: () => {
						this.normalDist = Number(distIn.value) || 0;
					},
				});
				moveRow = DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					DomBuilder.el(
						"label",
						{ className: "col-span-2 flex items-center gap-1 rounded border border-[#aeb4bf] bg-white px-1 py-0.5 text-[9.5px] text-[#4b5563]" },
						"Along Normal (m)",
						distIn,
					),
					DomBuilder.createAquaButton({
						label: "Normal Move",
						variant: "primary",
						size: "xs",
						testId: "btn-modeler-move-normal",
						onClick: () => {
							this.cb.onApplyMeshEdit((mesh) => {
								if (meshEditMode === "edge") {
									const edgePairs = selectedEdges
										.map((ei) => currentEdges[ei])
										.filter((p): p is [number, number] => Boolean(p));
									return MeshModelerCore.translateAlongNormals(mesh, "edge", [], this.normalDist, edgePairs);
								}
								if (meshEditMode === "face") {
									return MeshModelerCore.translateAlongNormals(mesh, "face", selectedFaces, this.normalDist);
								}
								if (meshEditMode === "vertex") {
									return MeshModelerCore.translateAlongNormals(mesh, "vertex", selectedVerts, this.normalDist);
								}
								return MeshModelerCore.translateAlongNormals(mesh, "vertex", this.getActiveVertIndicesForMove(mesh), this.normalDist);
							}, `Moved ${meshEditMode}(s) along normals by ${this.normalDist}m`);
						},
					}),
				);
			} else {
				moveRow = this.mkVec3ApplyRow(
					["dX", "dY", "dZ"],
					this.moveDelta,
					0.01,
					(v) => {
						this.moveDelta = v;
					},
					"Move",
					"btn-modeler-move-sub",
					() => {
						this.cb.onApplyMeshEdit((mesh) => {
							if (meshEditMode === "vertex" && selectedVerts.length > 0) {
								return MeshModelerCore.translateVertices(mesh, selectedVerts, this.moveDelta);
							}
							if (meshEditMode === "edge" && selectedEdges.length > 0) {
								const pairs = selectedEdges
									.map((ei) => currentEdges[ei])
									.filter((p): p is [number, number] => Boolean(p));
								return MeshModelerCore.translateEdges(mesh, pairs, this.moveDelta);
							}
							const faces = selectedFaces.length > 0 ? selectedFaces : mesh.faces.map((_, idx) => idx);
							return MeshModelerCore.translateFaces(mesh, faces, this.moveDelta);
						}, `Moved selected ${meshEditMode}s by [${this.moveDelta.join(", ")}]`);
					},
				);
			}

			const rotRow = this.mkVec3ApplyRow(
				["rX°", "rY°", "rZ°"],
				this.subRotDeg,
				5,
				(v) => {
					this.subRotDeg = v;
				},
				"Rotate",
				"btn-modeler-rotate-sub",
				() => {
					const indices = meshEditMode === "vertex" ? selectedVerts : meshEditMode === "face" ? selectedFaces : [];
					const pairs =
						meshEditMode === "edge"
							? selectedEdges.map((ei) => currentEdges[ei]).filter((p): p is [number, number] => Boolean(p))
							: [];
					this.cb.onApplyMeshEdit(
						(mesh) => MeshModelerCore.rotateSubObjects(mesh, meshEditMode, indices, this.subRotDeg, pairs),
						`Rotated selected ${meshEditMode}(s) by [${this.subRotDeg.join("°, ")}°]`,
					);
				},
			);
			const scaleRow = this.mkVec3ApplyRow(
				["sX", "sY", "sZ"],
				this.subScaleVec,
				0.05,
				(v) => {
					this.subScaleVec = v;
				},
				"Scale",
				"btn-modeler-scale-sub",
				() => {
					const indices = meshEditMode === "vertex" ? selectedVerts : meshEditMode === "face" ? selectedFaces : [];
					const pairs =
						meshEditMode === "edge"
							? selectedEdges.map((ei) => currentEdges[ei]).filter((p): p is [number, number] => Boolean(p))
							: [];
					this.cb.onApplyMeshEdit(
						(mesh) => MeshModelerCore.scaleSubObjects(mesh, meshEditMode, indices, this.subScaleVec, pairs),
						`Scaled selected ${meshEditMode}(s) by [${this.subScaleVec.join(", ")}]`,
					);
				},
			);

			// Extrude + Loop Cut + Topology
			const exDistIn = this.mkNumInput(this.extrudeDist, 0.02, (v) => {
				this.extrudeDist = v;
			});
			const exInsetIn = this.mkNumInput(this.extrudeInset, 0.05, (v) => {
				this.extrudeInset = v;
			}, -0.3, 0.8);
			const loopTIn = DomBuilder.el("input", {
				type: "number",
				value: String(this.loopCutT),
				attrs: { min: "0.1", max: "0.9", step: "0.1" },
				className: "w-10 bg-transparent font-mono text-[10px] text-[#181c22] outline-none",
				onChange: () => {
					this.loopCutT = Math.max(0.05, Math.min(0.95, Number(loopTIn.value) || 0.5));
				},
			});
			const decimateIn = DomBuilder.el("input", {
				type: "number",
				testId: "input-decimate-ratio",
				value: String(this.decimateRatio),
				attrs: { min: "0.1", max: "0.95", step: "0.1" },
				className: "w-11 bg-transparent font-mono text-[10px] text-[#181c22] outline-none",
				onChange: () => {
					this.decimateRatio = Math.max(0.1, Math.min(0.95, Number(decimateIn.value) || 0.5));
				},
			});

			topoSection.bodyEl.append(
				DomBuilder.el(
					"div",
					{ className: "space-y-0.5" },
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between text-[9.5px]" },
						DomBuilder.el("span", { className: "font-bold text-[#181c22]", text: "Move Selection" }),
						DomBuilder.el("label", { className: "aqua-checkbox-row text-[9.5px]" }, normToggle, "Normal Mode"),
					),
					moveRow,
					rotRow,
					scaleRow,
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Extrude Dist", exDistIn),
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Inset (-0.3..0.8)", exInsetIn),
					DomBuilder.createAquaButton({
						label: "Extrude Face",
						icon: "layers",
						variant: "primary",
						size: "xs",
						testId: "btn-extrude-face",
						onClick: () => {
							const targets = selectedFaces.length > 0 ? selectedFaces : [0];
							this.cb.onApplyMeshEdit((mesh) => {
								const res = MeshModelerCore.extrudeFaces(mesh, targets, this.extrudeDist, this.extrudeInset);
								this.cb.onChangeSelectedFaces(res.newFaceIndices);
								return res.mesh;
							}, `Extruded face(s) [${targets.join(",")}] by ${this.extrudeDist}m`);
						},
					}),
					DomBuilder.createAquaButton({
						label: "Extrude Edge",
						icon: "check",
						size: "xs",
						testId: "btn-extrude-edge",
						onClick: () => {
							const pairs = (selectedEdges.length > 0 ? selectedEdges : [0])
								.map((ei) => currentEdges[ei])
								.filter((p): p is [number, number] => Boolean(p));
							this.cb.onApplyMeshEdit(
								(mesh) => MeshModelerCore.extrudeEdges(mesh, pairs, this.moveDelta),
								`Extruded ${pairs.length} edge(s)`,
							);
						},
					}),
				),
				DomBuilder.el(
					"div",
					{ className: "space-y-1 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1" },
						DomBuilder.el("label", { className: "flex items-center gap-1 rounded border border-[#aeb4bf] bg-white px-1 py-0.5 text-[9.5px] text-[#4b5563]" }, "Loop t:", loopTIn),
						DomBuilder.createAquaButton({
							label: "Loop Cut",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-loop-cut",
							disabled: currentEdges.length === 0,
							onClick: () => {
								const seedPair = currentEdges[selectedEdges[0] ?? 0];
								if (!seedPair) return;
								this.cb.onApplyMeshEdit((mesh) => {
									const res = MeshModelerCore.loopCutEdgeRing(mesh, seedPair, this.loopCutT);
									this.cb.onChangeSelectedVerts(res.newVertexIndices);
									return res.mesh;
								}, `Loop cut across ring from edge ${seedPair[0]}-${seedPair[1]} (t=${this.loopCutT})`);
							},
						}),
						DomBuilder.createAquaButton({
							label: "Dissolve Edge",
							size: "xs",
							testId: "btn-modeler-dissolve-edge",
							disabled: selectedEdges.length === 0,
							onClick: () => {
								const targetPairs = selectedEdges
									.map((ei) => currentEdges[ei])
									.filter((p): p is [number, number] => Boolean(p));
								if (targetPairs.length === 0) return;
								this.cb.onApplyMeshEdit((mesh) => {
									let cur = mesh;
									for (const pair of targetPairs) cur = MeshModelerCore.dissolveEdge(cur, pair);
									this.cb.onChangeSelectedEdges([]);
									return cur;
								}, `Dissolved ${targetPairs.length} edge(s)`);
							},
						}),
						DomBuilder.createAquaButton({
							label: "Dissolve Vert",
							variant: "danger",
							size: "xs",
							testId: "btn-modeler-dissolve-vert",
							disabled: selectedVerts.length === 0,
							onClick: () => {
								const sortedDesc = [...selectedVerts].sort((a, b) => b - a);
								this.cb.onApplyMeshEdit((mesh) => {
									let cur = mesh;
									for (const vi of sortedDesc) cur = MeshModelerCore.dissolveVertex(cur, vi);
									this.cb.onChangeSelectedVerts([]);
									return cur;
								}, `Dissolved ${sortedDesc.length} vertex(es)`);
							},
						}),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-4 gap-0.5" },
						DomBuilder.createAquaButton({
							label: "Subdivide",
							size: "xs",
							testId: "btn-modeler-subdivide",
							onClick: () =>
								this.cb.onApplyMeshEdit(
									(mesh) => MeshModelerCore.subdivideFaces(mesh, selectedFaces.length > 0 ? selectedFaces : undefined),
									"Subdivided faces",
								),
						}),
						DomBuilder.createAquaButton({
							label: "Triangulate",
							size: "xs",
							onClick: () => this.cb.onApplyMeshEdit((mesh) => MeshModelerCore.triangulate(mesh), "Triangulated mesh"),
						}),
						DomBuilder.createAquaButton({
							label: "Flip Norm",
							size: "xs",
							onClick: () =>
								this.cb.onApplyMeshEdit(
									(mesh) => MeshModelerCore.flipNormals(mesh, selectedFaces.length > 0 ? selectedFaces : undefined),
									"Flipped normals",
								),
						}),
						DomBuilder.createAquaButton({
							label: "Weld",
							size: "xs",
							onClick: () => this.cb.onApplyMeshEdit((mesh) => MeshModelerCore.weldVertices(mesh), "Welded vertices"),
						}),
					),
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1 pt-0.5" },
						DomBuilder.el("label", { className: "flex items-center gap-1 rounded border border-[#aeb4bf] bg-white px-1 py-0.5 text-[9.5px] text-[#4b5563]" }, "Tri Ratio:", decimateIn),
						DomBuilder.createAquaButton({
							label: "Optimize / Reduce Tri Count",
							size: "xs",
							testId: "btn-modeler-decimate",
							onClick: () =>
								this.cb.onApplyMeshEdit(
									(mesh) => MeshModelerCore.decimateMesh(mesh, this.decimateRatio),
									`Decimated mesh to ~${Math.round(this.decimateRatio * 100)}% tris`,
								),
						}),
					),
				),
			);

			nodes.push(topoSection.root);

			// 3. Advanced Ops Section
			const advSection = new AquaCompactSection({
				title: "Advanced Ops: Bevel, Inset, Knife, Mirror, Lathe",
				icon: "scissors",
				defaultOpen: true,
			});

			const bwIn = this.mkNumInput(this.bevelWidth, 0.005, (v) => {
				this.bevelWidth = Math.max(0.002, v);
			}, 0.002);
			const bsIn = this.mkNumInput(this.bevelSegs, 1, (v) => {
				this.bevelSegs = Math.max(1, Math.min(4, Math.round(v) || 1));
			}, 1, 4);
			const inRatioIn = this.mkNumInput(this.insetRatio, 0.04, (v) => {
				this.insetRatio = Math.max(0.02, Math.min(0.85, v));
			}, 0.02, 0.85);
			const inDepthIn = this.mkNumInput(this.insetDepth, 0.01, (v) => {
				this.insetDepth = v;
			});

			const bisectAxisSel = DomBuilder.el(
				"select",
				{
					testId: "bisect-axis-select",
					className: "aqua-select py-0.5 font-mono text-[10px]",
					onChange: () => {
						this.bisectAxis = bisectAxisSel.value as AdvancedModelingOpsTypes.SymmetryAxis;
					},
				},
				DomBuilder.el("option", { value: "x", text: "Plane X" }),
				DomBuilder.el("option", { value: "y", text: "Plane Y" }),
				DomBuilder.el("option", { value: "z", text: "Plane Z" }),
			);
			bisectAxisSel.value = this.bisectAxis;

			const bisectOffIn = this.mkNumInput(this.bisectOffset, 0.05, (v) => {
				this.bisectOffset = v;
			});
			const bisectClearSel = DomBuilder.el(
				"select",
				{
					className: "aqua-select py-0.5 text-[9.5px]",
					onChange: () => {
						this.bisectClear = bisectClearSel.value as AdvancedModelingOpsTypes.BisectClearSide;
					},
				},
				DomBuilder.el("option", { value: "none", text: "Keep Both" }),
				DomBuilder.el("option", { value: "positive", text: "Clip +" }),
				DomBuilder.el("option", { value: "negative", text: "Clip -" }),
			);
			bisectClearSel.value = this.bisectClear;
			const bisectCapCb = DomBuilder.el("input", {
				type: "checkbox",
				checked: this.bisectCap,
				className: "aqua-checkbox",
				onChange: () => {
					this.bisectCap = bisectCapCb.checked;
				},
			});

			const smoothKIn = this.mkNumInput(this.smoothFactor, 0.1, (v) => {
				this.smoothFactor = Math.max(0.1, Math.min(1, v));
			}, 0.1, 1);

			const arrCountIn = this.mkNumInput(this.arrayCount, 1, (v) => {
				this.arrayCount = Math.max(2, Math.min(16, Math.round(v) || 2));
			}, 2, 16);

			const profileSel = DomBuilder.el("select", {
				className: "aqua-select col-span-2 py-0.5 text-[10px]",
				onChange: () => {
					this.profilePreset = profileSel.value;
				},
			});
			for (const [k, info] of Object.entries(PROFILE_PRESETS)) {
				profileSel.appendChild(DomBuilder.el("option", { value: k, text: info.label }));
			}
			profileSel.value = this.profilePreset;

			const latheSegsIn = this.mkNumInput(this.latheSegs, 2, (v) => {
				this.latheSegs = Math.max(6, Math.min(36, v || 16));
			}, 6, 36);
			const latheDegIn = this.mkNumInput(this.latheAngleDeg, 45, (v) => {
				this.latheAngleDeg = Math.max(45, Math.min(360, v || 360));
			}, 45, 360);
			const ex2dDepthIn = this.mkNumInput(this.extrude2dDepth, 0.02, (v) => {
				this.extrude2dDepth = Math.max(0.02, v || 0.14);
			}, 0.02);

			const arrayGrid = DomBuilder.el(
				"div",
				{ className: "grid grid-cols-5 items-center gap-0.5" },
				DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "×", arrCountIn),
			);
			for (let ax = 0; ax < 3; ax++) {
				const inp = this.mkNumInput(this.arrayOffset[ax], 0.05, (v) => {
					const next: [number, number, number] = [...this.arrayOffset];
					next[ax] = v;
					this.arrayOffset = next;
				});
				arrayGrid.appendChild(inp);
			}
			arrayGrid.appendChild(
				DomBuilder.createAquaButton({
					label: "Array",
					variant: "primary",
					size: "xs",
					testId: "btn-modeler-array",
					onClick: () =>
						this.cb.onApplyMeshEdit(
							(mesh) => AdvancedModelingOps.arrayDuplicate(mesh, this.arrayCount, this.arrayOffset),
							`Array duplicated ×${this.arrayCount}`,
						),
				}),
			);

			advSection.bodyEl.append(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-4 items-center gap-0.5" },
					DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "W", bwIn),
					DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "Seg", bsIn),
					(() => {
						const b = DomBuilder.createAquaButton({
							label: "Bevel Edge(s)",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-bevel",
							disabled: currentEdges.length === 0,
							onClick: () => {
								const targets = (selectedEdges.length > 0 ? selectedEdges : currentEdges.map((_, i) => i))
									.map((ei) => currentEdges[ei])
									.filter((p): p is [number, number] => Boolean(p));
								this.cb.onApplyMeshEdit((mesh) => {
									const res = AdvancedModelingOps.bevelEdges(mesh, targets, this.bevelWidth, this.bevelSegs);
									this.cb.onChangeSelectedFaces(res.bevelFaceIndices);
									return res.mesh;
								}, `Beveled ${targets.length} edge(s)`);
							},
						});
						b.classList.add("col-span-2");
						return b;
					})(),
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-4 items-center gap-0.5" },
					DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "R", inRatioIn),
					DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "D", inDepthIn),
					(() => {
						const b = DomBuilder.createAquaButton({
							label: "Inset Face(s)",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-inset",
							onClick: () => {
								const targets = selectedFaces.length > 0 ? selectedFaces : [0];
								this.cb.onApplyMeshEdit((mesh) => {
									const res = AdvancedModelingOps.insetFaces(mesh, targets, this.insetRatio, this.insetDepth);
									this.cb.onChangeSelectedFaces(res.innerFaceIndices);
									return res.mesh;
								}, `Inset ${targets.length} face(s)`);
							},
						});
						b.classList.add("col-span-2");
						return b;
					})(),
				),
				DomBuilder.el(
					"div",
					{ className: "space-y-0.5 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-4 gap-0.5" },
						bisectAxisSel,
						bisectOffIn,
						bisectClearSel,
						DomBuilder.createAquaButton({
							label: "Knife Cut",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-bisect",
							onClick: () =>
								this.cb.onApplyMeshEdit((mesh) => {
									const res = AdvancedModelingOps.bisectMeshPlane(
										mesh,
										this.bisectAxis,
										this.bisectOffset,
										this.bisectClear,
										this.bisectCap,
									);
									this.cb.onChangeSelectedVerts(res.cutVertexIndices);
									return res.mesh;
								}, `Bisected along ${this.bisectAxis.toUpperCase()}=${this.bisectOffset}`),
						}),
					),
					DomBuilder.el("label", { className: "aqua-checkbox-row text-[9.5px]" }, bisectCapCb, "Fill Cut Cap Polygon"),
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-0.5 border-t border-[#d8dde6] pt-1" },
					...(["x", "y", "z"] as const).map((ax) =>
						DomBuilder.createAquaButton({
							label: `Mirror ${ax.toUpperCase()}`,
							size: "xs",
							testId: `btn-modeler-mirror-${ax}`,
							onClick: () =>
								this.cb.onApplyMeshEdit(
									(mesh) => AdvancedModelingOps.mirrorMesh(mesh, ax, 0.004, true),
									`Mirrored mesh across ${ax.toUpperCase()} axis`,
								),
						}),
					),
					DomBuilder.createAquaButton({
						label: `Smooth (${this.smoothFactor})`,
						size: "xs",
						testId: "btn-modeler-smooth",
						onClick: () =>
							this.cb.onApplyMeshEdit(
								(mesh) =>
									AdvancedModelingOps.smoothVertices(
										mesh,
										selectedVerts.length > 0 ? selectedVerts : undefined,
										this.smoothFactor,
										2,
									),
								`Smoothed vertices (k=${this.smoothFactor})`,
							),
					}),
					DomBuilder.createAquaButton({
						label: "Bridge Edges",
						size: "xs",
						testId: "btn-modeler-bridge",
						disabled: selectedEdges.length < 2,
						onClick: () => {
							const pairs = selectedEdges
								.map((ei) => currentEdges[ei])
								.filter((p): p is [number, number] => Boolean(p));
							const mid = Math.floor(pairs.length / 2);
							this.cb.onApplyMeshEdit(
								(mesh) => AdvancedModelingOps.bridgeEdgeLoops(mesh, pairs.slice(0, mid), pairs.slice(mid)),
								`Bridged ${mid} edge pair(s)`,
							);
						},
					}),
					DomBuilder.createAquaButton({
						label: "Cap Holes",
						size: "xs",
						onClick: () =>
							this.cb.onApplyMeshEdit((mesh) => AdvancedModelingOps.capOpenHoles(mesh), "Capped open boundary holes"),
					}),
				),
				arrayGrid,
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "flex items-center gap-1 text-[9.5px] text-[#4b5563]" }, "Smooth k", smoothKIn),
					DomBuilder.createAquaButton({
						label: "Delete Face(s)",
						variant: "danger",
						size: "xs",
						testId: "btn-modeler-delete-faces",
						disabled: selectedFaces.length === 0,
						onClick: () => {
							this.cb.onApplyMeshEdit(
								(mesh) => AdvancedModelingOps.deleteFaces(mesh, selectedFaces),
								`Deleted ${selectedFaces.length} face(s)`,
							);
							this.cb.onChangeSelectedFaces([]);
						},
					}),
				),
				DomBuilder.el(
					"div",
					{ className: "space-y-1 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-0.5" },
						profileSel,
						DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "Seg", latheSegsIn),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-4 gap-0.5" },
						DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "°", latheDegIn),
						DomBuilder.createAquaButton({
							label: "Lathe Mesh",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-lathe",
							onClick: () => {
								const preset = PROFILE_PRESETS[this.profilePreset] ?? PROFILE_PRESETS.insulator;
								this.cb.onApplyMeshEdit(
									() =>
										AdvancedModelingOps.revolveLatheProfile(
											preset.lathe,
											this.latheSegs,
											this.latheAngleDeg,
											`${meta.id}_${this.profilePreset}_lathe`,
										),
									`Generated Lathe "${preset.label}"`,
								);
							},
						}),
						DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[9px] text-[#4b5563]" }, "D", ex2dDepthIn),
						DomBuilder.createAquaButton({
							label: "2D Extrude",
							variant: "primary",
							size: "xs",
							testId: "btn-modeler-extrude-2d",
							onClick: () => {
								const preset = PROFILE_PRESETS[this.profilePreset] ?? PROFILE_PRESETS.flange;
								this.cb.onApplyMeshEdit(
									() =>
										AdvancedModelingOps.extrudePolygon2d(
											preset.extrude2d,
											this.extrude2dDepth,
											0.05,
											`${meta.id}_${this.profilePreset}_2d`,
										),
									`Extruded 2D profile "${preset.label}"`,
								);
							},
						}),
					),
				),
			);
			nodes.push(advSection.root);

			// 4. UVs, Material Slots & Building Shells
			const uvMatSection = new AquaCompactSection({
				title: "UVs, Material Slots & Building Shells",
				icon: "grid",
				defaultOpen: false,
			});

			const uvKindSel = DomBuilder.el(
				"select",
				{
					className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
					onChange: () => {
						this.uvKind = uvKindSel.value as MeshModelerTypes.UvProjectionKind;
					},
				},
				DomBuilder.el("option", { value: "box", text: "Box (triplanar)" }),
				DomBuilder.el("option", { value: "planar_xy", text: "Planar XY" }),
				DomBuilder.el("option", { value: "planar_xz", text: "Planar XZ" }),
				DomBuilder.el("option", { value: "planar_yz", text: "Planar YZ" }),
				DomBuilder.el("option", { value: "spherical", text: "Spherical" }),
			);
			uvKindSel.value = this.uvKind;

			const uvSU = this.mkNumInput(this.uvScale[0], 0.25, (v) => {
				this.uvScale = [v || 1, this.uvScale[1]];
			});
			const uvSV = this.mkNumInput(this.uvScale[1], 0.25, (v) => {
				this.uvScale = [this.uvScale[0], v || 1];
			});
			const uvRotIn = this.mkNumInput(this.uvRotDeg, 15, (v) => {
				this.uvRotDeg = v;
			});
			const uvOU = this.mkNumInput(this.uvOffset[0], 0.1, (v) => {
				this.uvOffset = [v, this.uvOffset[1]];
			});
			const uvOV = this.mkNumInput(this.uvOffset[1], 0.1, (v) => {
				this.uvOffset = [this.uvOffset[0], v];
			});

			const assignCombo = new AquaComboAutocomplete({
				value: this.assignMatId,
				options: materialOptions,
				placeholder: "Material ID...",
				onChange: (next) => {
					this.assignMatId = next;
				},
			});
			this.combos.push(assignCombo);

			const bldClassSel = DomBuilder.el(
				"select",
				{
					className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
					onChange: () => {
						const cls = bldClassSel.value as MeshModelerTypes.MeshBuildingClass;
						this.cb.onApplyMeshEdit(
							(mesh) => MeshModelerCore.setMeshBuildingClass(mesh, cls, true),
							`Set building class -> ${cls}`,
						);
					},
				},
				DomBuilder.el("option", { value: "standard", text: "standard" }),
				DomBuilder.el("option", { value: "exterior", text: "exterior (unenterable)" }),
				DomBuilder.el("option", { value: "interior", text: "interior (inward normals)" }),
				DomBuilder.el("option", { value: "combined", text: "combined (double-sided)" }),
			);
			bldClassSel.value = currentEditableMesh.meshClass ?? "standard";

			const gapPadIn = this.mkNumInput(this.shellGapPadding, 0.02, (v) => {
				this.shellGapPadding = Math.max(0.02, v || 0.12);
			}, 0.02, 0.8);

			uvMatSection.bodyEl.append(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "UV Projection", uvKindSel),
					DomBuilder.el(
						"label",
						{ className: "text-[9.5px] text-[#4b5563]" },
						"UV Scale U / V / Rot°",
						DomBuilder.el("div", { className: "mt-0.5 grid grid-cols-3 gap-0.5" }, uvSU, uvSV, uvRotIn),
					),
				),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-0.5" },
					uvOU,
					uvOV,
					DomBuilder.createAquaButton({
						label: "Project UVs",
						variant: "primary",
						size: "xs",
						testId: "btn-project-uvs",
						onClick: () =>
							this.cb.onApplyMeshEdit(
								(mesh) =>
									MeshModelerCore.projectUVs(
										mesh,
										this.uvKind,
										this.uvScale,
										this.uvOffset,
										this.uvRotDeg,
										selectedFaces.length > 0 ? selectedFaces : undefined,
									),
								`Projected ${this.uvKind} UVs`,
							),
					}),
				),
				DomBuilder.el(
					"div",
					{ className: "space-y-1 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el("div", {
						className: "text-[9.5px] font-bold text-[#181c22]",
						text: `Face Material Slot (${currentEditableMesh.materialSlots?.length ?? 0} slots)`,
					}),
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1" },
						DomBuilder.el("div", { className: "min-w-0 flex-1" }, assignCombo.root),
						DomBuilder.createAquaButton({
							label: "Assign Face(s)",
							variant: "primary",
							size: "xs",
							testId: "btn-assign-face-material",
							onClick: () => {
								const targetFaces = selectedFaces.length > 0 ? selectedFaces : currentEditableMesh.faces.map((_, i) => i);
								this.cb.onApplyMeshEdit((mesh) => {
									const slots = [...(mesh.materialSlots ?? [])];
									let slotIdx = slots.indexOf(this.assignMatId);
									if (slotIdx < 0) {
										slotIdx = slots.length;
										slots.push(this.assignMatId);
									}
									return MeshModelerCore.setFaceMaterialSlot(mesh, targetFaces, slotIdx, slots);
								}, `Assigned material "${this.assignMatId}" to ${targetFaces.length} face(s)`);
							},
						}),
					),
				),
				DomBuilder.el(
					"div",
					{ className: "space-y-1 border-t border-[#d8dde6] pt-1" },
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Mesh Building Class", bldClassSel),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Shell Gap Padding (m)", gapPadIn),
					),
					DomBuilder.createAquaButton({
						label: "Save Exterior + Interior Shell Pair to Assets",
						variant: "primary",
						size: "xs",
						testId: "btn-modeler-save-shell-pair",
						onClick: () => {
							const pair = MeshModelerCore.createExteriorInteriorShellPair(currentEditableMesh, this.shellGapPadding);
							const baseId = `${meta.id}_${(primaryKey ?? "mesh").replace(/[^a-z0-9_]/gi, "_")}`;
							DeveloperContentStore.saveCustomMeshAsset({
								id: `${baseId}_exterior`,
								name: `${meta.name} Exterior Shell`,
								meshClass: "exterior",
								editableMesh: pair.exterior,
								objText: ObjCodec.serializeToObj(pair.exterior, `${baseId}_exterior`),
								defaultMaterialId: "mat_brick_exterior",
								gapPadding: this.shellGapPadding,
								isCustom: true,
							});
							DeveloperContentStore.saveCustomMeshAsset({
								id: `${baseId}_interior`,
								name: `${meta.name} Interior Shell`,
								meshClass: "interior",
								editableMesh: pair.interior,
								objText: ObjCodec.serializeToObj(pair.interior, `${baseId}_interior`),
								defaultMaterialId: "mat_plaster_interior",
								gapPadding: this.shellGapPadding,
								isCustom: true,
							});
							this.cb.onMeshAssetsSaved?.(
								`Saved "${baseId}_exterior" & "${baseId}_interior" (${this.shellGapPadding}m gap).`,
							);
						},
					}),
				),
			);
			nodes.push(uvMatSection.root);
		} else {
			nodes.push(
				DomBuilder.el("div", {
					className: "studio-card text-[10px] text-[#4b5563]",
					text: "Select a mesh element (el:0) or mesh subpart (sub:0) to edit vertices, edges, faces, UVs, and materials.",
				}),
			);
		}

		// 5. Scaled Primitive Spawner
		const spawnSection = new AquaCompactSection({
			title: "Spawn Scaled Primitive",
			icon: "box",
			defaultOpen: false,
		});
		const spawnShapeSel = DomBuilder.el(
			"select",
			{
				testId: "modeler-spawn-shape",
				className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => {
					this.spawnKind = spawnShapeSel.value as MeshModelerTypes.PrimitivePresetKind;
					this.render();
				},
			},
			...["box", "cylinder", "cone", "sphere", "wedge", "plane", "crossed_planes", "triangle"].map((v) =>
				DomBuilder.el("option", { value: v, text: v === "triangle" ? "triangle (single tri)" : v }),
			),
		);
		spawnShapeSel.value = this.spawnKind;
		const spawnMatCombo = new AquaComboAutocomplete({
			value: this.spawnMaterial,
			options: materialOptions,
			placeholder: "Material ID...",
			onChange: (next) => {
				this.spawnMaterial = next;
			},
		});
		this.combos.push(spawnMatCombo);

		DomBuilder.appendChildren(spawnSection.bodyEl, [
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1" },
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Shape", spawnShapeSel),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Material / PBR Asset", spawnMatCombo.root),
			),
			this.mkVec3LabelRow(["Pos X", "Pos Y", "Pos Z"], this.spawnPos, 0.05, (v) => {
				this.spawnPos = v;
			}),
			this.mkVec3LabelRow(["Scale X", "Scale Y", "Scale Z"], this.spawnScale, 0.1, (v) => {
				this.spawnScale = [Math.max(0.05, v[0]), Math.max(0.05, v[1]), Math.max(0.05, v[2])];
			}),
			this.spawnKind === "box" || this.spawnKind === "wedge" || this.spawnKind === "plane" || this.spawnKind === "crossed_planes"
				? this.mkVec3LabelRow(["Size W", "Size H", "Size D"], this.spawnSize, 0.05, (v) => {
						this.spawnSize = [Math.max(0.02, v[0]), Math.max(0.02, v[1]), Math.max(0.02, v[2])];
					})
				: null,
			this.spawnKind === "cylinder" || this.spawnKind === "cone" || this.spawnKind === "sphere"
				? DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1" },
						DomBuilder.el(
							"label",
							{ className: "text-[9.5px] text-[#4b5563]" },
							"Radius",
							this.mkNumInput(this.spawnRadius, 0.02, (v) => {
								this.spawnRadius = Math.max(0.02, v);
							}, 0.02),
						),
						this.spawnKind !== "sphere"
							? DomBuilder.el(
									"label",
									{ className: "text-[9.5px] text-[#4b5563]" },
									"Height",
									this.mkNumInput(this.spawnHeight, 0.05, (v) => {
										this.spawnHeight = Math.max(0.02, v);
									}, 0.02),
								)
							: null,
					)
				: null,
			DomBuilder.createAquaButton({
				label: `Add Scaled ${this.spawnKind}`,
				icon: "plus",
				variant: "primary",
				size: "xs",
				testId: "btn-modeler-spawn-primitive",
				onClick: () =>
					this.cb.onSpawnPrimitiveElement(
						{
							kind: this.spawnKind,
							pos: this.spawnPos,
							scale: this.spawnScale,
							size: this.spawnSize,
							radiusTop: this.spawnRadius,
							radiusBottom: this.spawnRadius,
							height: this.spawnHeight,
							segments: 12,
						},
						this.spawnMaterial,
						`Primitive ${this.spawnKind}`,
					),
			}),
		]);
		nodes.push(spawnSection.root);

		// 6. Append Triangle
		if (currentEditableMesh) {
			const triSec = new AquaCompactSection({ title: "Append Triangle", icon: "plus", defaultOpen: false });
			triSec.bodyEl.append(
				this.mkVec3LabelRow(["P0 X", "P0 Y", "P0 Z"], this.triP0, 0.02, (v) => {
					this.triP0 = v;
				}),
				this.mkVec3LabelRow(["P1 X", "P1 Y", "P1 Z"], this.triP1, 0.02, (v) => {
					this.triP1 = v;
				}),
				this.mkVec3LabelRow(["P2 X", "P2 Y", "P2 Z"], this.triP2, 0.02, (v) => {
					this.triP2 = v;
				}),
				DomBuilder.createAquaButton({
					label: "Add Triangle",
					icon: "plus",
					variant: "primary",
					size: "xs",
					testId: "btn-modeler-add-tri",
					onClick: () =>
						this.cb.onApplyMeshEdit(
							(mesh) => MeshModelerCore.addTriangle(mesh, this.triP0, this.triP1, this.triP2),
							"Appended custom triangle face",
						),
				}),
			);
			nodes.push(triSec.root);
		}

		// 7. BSP CSG Boolean
		if (currentElement) {
			const csgSec = new AquaCompactSection({ title: "BSP CSG Boolean", icon: "scissors", defaultOpen: false });
			const opSel = DomBuilder.el(
				"select",
				{
					testId: "csg-op-select",
					className: "aqua-select mt-0.5 w-full py-0.5 text-[10px] font-bold",
					onChange: () => {
						this.csgOp = opSel.value as MeshModelerTypes.CsgBooleanOp;
					},
				},
				DomBuilder.el("option", { value: "subtract", text: "subtract (carve)" }),
				DomBuilder.el("option", { value: "union", text: "union (merge)" }),
				DomBuilder.el("option", { value: "intersect", text: "intersect" }),
				DomBuilder.el("option", { value: "xor", text: "xor" }),
			);
			opSel.value = this.csgOp;

			const srcSel = DomBuilder.el(
				"select",
				{
					testId: "csg-source-select",
					className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
					onChange: () => {
						this.csgSourceMode = srcSel.value as "primitive" | "element";
						this.render();
					},
				},
				DomBuilder.el("option", { value: "primitive", text: "Primitive Cutter" }),
				DomBuilder.el("option", { value: "element", text: "Other Element" }),
			);
			srcSel.value = this.csgSourceMode;

			csgSec.bodyEl.append(
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Operation", opSel),
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Operand B", srcSel),
				),
			);

			if (this.csgSourceMode === "element") {
				const elSel = DomBuilder.el("select", {
					className: "aqua-select w-full py-0.5 text-[10px]",
					onChange: () => {
						this.csgTargetElIndex = Number(elSel.value);
					},
				});
				geo.elements.forEach((el, idx) => {
					if (idx !== selectedElIdx) {
						elSel.appendChild(
							DomBuilder.el("option", { value: String(idx), text: `el:${idx} · ${el.label ?? el.id ?? el.shape}` }),
						);
					}
				});
				elSel.value = String(this.csgTargetElIndex);
				const delCb = DomBuilder.el("input", {
					type: "checkbox",
					checked: this.csgDeleteTargetEl,
					className: "aqua-checkbox",
					onChange: () => {
						this.csgDeleteTargetEl = delCb.checked;
					},
				});
				csgSec.bodyEl.append(
					elSel,
					DomBuilder.el("label", { className: "aqua-checkbox-row text-[9.5px]" }, delCb, "Remove Operand B after CSG"),
				);
			} else {
				const primSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select py-0.5 text-[10px]",
						onChange: () => {
							this.csgPrimKind = primSel.value as MeshModelerTypes.PrimitivePresetKind;
							this.render();
						},
					},
					...["box", "cylinder", "cone", "sphere", "wedge"].map((v) => DomBuilder.el("option", { value: v, text: v })),
				);
				primSel.value = this.csgPrimKind;
				const primScaleIn = this.mkNumInput(this.csgPrimScale[0], 0.1, (v) => {
					const s = Math.max(0.05, v || 1);
					this.csgPrimScale = [s, s, s];
				}, 0.05);

				csgSec.bodyEl.append(
					DomBuilder.el("div", { className: "grid grid-cols-2 gap-1" }, primSel, primScaleIn),
					this.mkVec3LabelRow(["X", "Y", "Z"], this.csgPrimPos, 0.02, (v) => {
						this.csgPrimPos = v;
					}),
					this.mkVec3LabelRow(["Rot X°", "Rot Y°", "Rot Z°"], this.csgPrimRotDeg, 15, (v) => {
						this.csgPrimRotDeg = v;
					}),
					this.csgPrimKind === "box" || this.csgPrimKind === "wedge"
						? this.mkVec3LabelRow(["Cut W", "Cut H", "Cut D"], this.csgPrimSize, 0.02, (v) => {
								this.csgPrimSize = [Math.max(0.02, v[0]), Math.max(0.02, v[1]), Math.max(0.02, v[2])];
							})
						: DomBuilder.el(
								"div",
								{ className: "grid grid-cols-2 gap-0.5" },
								this.mkNumInput(this.csgPrimRadius, 0.02, (v) => {
									this.csgPrimRadius = Math.max(0.02, v);
								}, 0.02),
								this.mkNumInput(this.csgPrimHeight, 0.02, (v) => {
									this.csgPrimHeight = Math.max(0.02, v);
								}, 0.02),
							),
				);
			}

			csgSec.bodyEl.appendChild(
				DomBuilder.createAquaButton({
					label: `Execute CSG ${this.csgOp.toUpperCase()}`,
					icon: "scissors",
					variant: "primary",
					size: "xs",
					testId: "btn-run-csg",
					disabled: this.csgSourceMode === "element" && geo.elements.length < 2,
					onClick: () =>
						this.cb.onRunCsgOperation(
							this.csgOp,
							this.csgSourceMode,
							{
								kind: this.csgPrimKind,
								pos: this.csgPrimPos,
								rotDeg: this.csgPrimRotDeg,
								scale: this.csgPrimScale,
								size: this.csgPrimSize,
								radiusTop: this.csgPrimRadius,
								radiusBottom: this.csgPrimRadius,
								height: this.csgPrimHeight,
								segments: 12,
							},
							this.csgTargetElIndex,
							this.csgDeleteTargetEl,
						),
				}),
			);
			nodes.push(csgSec.root);
		}

		// 8. Bake & Cache OBJ
		nodes.push(
			DomBuilder.el(
				"div",
				{ className: "studio-card space-y-1" },
				DomBuilder.el("div", { className: "font-bold text-[#1b50b5]", text: ".OBJ Bake & Cache" }),
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					DomBuilder.createAquaButton({
						label: "Bake Element .OBJ",
						icon: "code",
						variant: "primary",
						size: "xs",
						testId: "btn-bake-element-obj",
						disabled: !currentElement,
						onClick: () => this.cb.onBakeElementObj(),
					}),
					DomBuilder.createAquaButton({
						label: "Export Part .OBJ",
						icon: "code",
						size: "xs",
						testId: "btn-export-part-obj",
						onClick: () => this.cb.onBakeWholePartObj(),
					}),
				),
			),
		);

		this.root.replaceChildren(...nodes);
	}

	private mkNumInput(
		value: number,
		step: number,
		onVal: (v: number) => void,
		min?: number,
		max?: number,
	): HTMLInputElement {
		const inp = DomBuilder.el("input", {
			type: "number",
			value: String(value),
			attrs: {
				step: String(step),
				min: min !== undefined ? String(min) : undefined,
				max: max !== undefined ? String(max) : undefined,
			},
			className: "aqua-input w-full py-0.5 font-mono text-[10px]",
			onChange: () => {
				onVal(Number(inp.value) || 0);
			},
		});
		return inp;
	}

	private mkVec3ApplyRow(
		labels: [string, string, string],
		vec: [number, number, number],
		step: number,
		onUpdate: (next: [number, number, number]) => void,
		btnLabel: string,
		btnTestId: string,
		onApply: () => void,
	): HTMLElement {
		const row = DomBuilder.el("div", { className: "grid grid-cols-4 gap-0.5" });
		for (let i = 0; i < 3; i++) {
			const inp = DomBuilder.el("input", {
				type: "number",
				value: String(vec[i]),
				ariaLabel: labels[i],
				attrs: { step: String(step) },
				className: "min-w-0 flex-1 bg-transparent font-mono text-[10px] text-[#181c22] outline-none",
				onChange: () => {
					const next: [number, number, number] = [...vec];
					next[i] = Number(inp.value) || 0;
					onUpdate(next);
				},
			});
			row.appendChild(
				DomBuilder.el(
					"label",
					{ className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-1 py-0.5 text-[9px] text-[#4b5563]" },
					labels[i].replace(/^[drs]/, ""),
					inp,
				),
			);
		}
		row.appendChild(
			DomBuilder.createAquaButton({
				label: btnLabel,
				variant: "primary",
				size: "xs",
				testId: btnTestId,
				onClick: onApply,
			}),
		);
		return row;
	}

	private mkVec3LabelRow(
		labels: [string, string, string],
		vec: [number, number, number],
		step: number,
		onUpdate: (next: [number, number, number]) => void,
	): HTMLElement {
		const row = DomBuilder.el("div", { className: "grid grid-cols-3 gap-0.5" });
		for (let i = 0; i < 3; i++) {
			const inp = this.mkNumInput(vec[i], step, (val) => {
				const next: [number, number, number] = [...vec];
				next[i] = val;
				onUpdate(next);
			});
			row.appendChild(DomBuilder.el("label", { className: "text-[9px] text-[#4b5563]" }, labels[i], inp));
		}
		return row;
	}

	public dispose(): void {
		this.clearCombos();
	}
}
