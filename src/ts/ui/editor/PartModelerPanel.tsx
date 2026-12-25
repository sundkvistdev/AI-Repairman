import React, { useMemo, useState } from "react";
import {
	Box,
	CheckSquare,
	Combine,
	FileCode2,
	Layers,
	Plus,
	Scissors,
	Sparkles,
	Triangle,
} from "lucide-react";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { PartCatalogLoaderTypes } from "../../simulation/PartCatalogLoaderTypes";
import { ComboAutocomplete, CompactSection } from "./EditorUiPrimitives";

export interface PartModelerPanelProps {
	meta: PartCatalogLoaderTypes.PartMetadataFile;
	geo: PartCatalogLoaderTypes.FixtureGeometryDefinition;
	primaryKey: string | null;
	currentElement: PartCatalogLoaderTypes.PartGeometryElement | null;
	currentSubpart?: PartCatalogLoaderTypes.PartSubpartNode | null;
	currentEditableMesh: MeshModelerTypes.EditableMeshData | null;
	currentEdges: Array<[number, number]>;
	meshEditMode: MeshModelerTypes.MeshEditSelectionMode;
	selectedVerts: number[];
	selectedEdges: number[];
	selectedFaces: number[];
	materialsList: string[];
	onChangeMeshEditMode: (mode: MeshModelerTypes.MeshEditSelectionMode) => void;
	onChangeSelectedVerts: (verts: number[]) => void;
	onChangeSelectedEdges: (edges: number[]) => void;
	onChangeSelectedFaces: (faces: number[]) => void;
	onApplyMeshEdit: (
		mutator: (mesh: MeshModelerTypes.EditableMeshData) => MeshModelerTypes.EditableMeshData,
		summary: string,
	) => void;
	onSpawnPrimitiveElement: (
		params: MeshModelerTypes.PrimitiveBuildParams,
		material: string,
		label: string,
	) => void;
	onRunCsgOperation: (
		op: MeshModelerTypes.CsgBooleanOp,
		sourceMode: "primitive" | "element",
		primParams: MeshModelerTypes.PrimitiveBuildParams,
		targetElIndex: number,
		removeTargetElement: boolean,
	) => void;
	onBakeElementObj: () => void;
	onBakeWholePartObj: () => void;
	onMeshAssetsSaved?: (msg: string) => void;
}

export const PartModelerPanel: React.FC<PartModelerPanelProps> = ({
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
	materialsList,
	onChangeMeshEditMode,
	onChangeSelectedVerts,
	onChangeSelectedEdges,
	onChangeSelectedFaces,
	onApplyMeshEdit,
	onSpawnPrimitiveElement,
	onRunCsgOperation,
	onBakeElementObj,
	onBakeWholePartObj,
	onMeshAssetsSaved,
}) => {
	// Spawn primitive state
	const [spawnKind, setSpawnKind] = useState<MeshModelerTypes.PrimitivePresetKind>("box");
	const [spawnMaterial, setSpawnMaterial] = useState<string>(materialsList[0] ?? "steelBrushed");
	const [spawnPos, setSpawnPos] = useState<[number, number, number]>([0, 0.25, 0]);
	const [spawnSize, setSpawnSize] = useState<[number, number, number]>([0.3, 0.3, 0.3]);
	const [spawnScale, setSpawnScale] = useState<[number, number, number]>([1, 1, 1]);
	const [spawnRadius, setSpawnRadius] = useState<number>(0.18);
	const [spawnHeight, setSpawnHeight] = useState<number>(0.4);

	// Custom triangle builder state
	const [triP0, setTriP0] = useState<[number, number, number]>([-0.15, 0, 0]);
	const [triP1, setTriP1] = useState<[number, number, number]>([0.15, 0, 0]);
	const [triP2, setTriP2] = useState<[number, number, number]>([0, 0.26, 0]);

	// Sub-object transform, normal move, loop cut & extrusion state
	const [moveDelta, setMoveDelta] = useState<[number, number, number]>([0, 0.05, 0]);
	const [normalMoveMode, setNormalMoveMode] = useState<boolean>(false);
	const [normalDist, setNormalDist] = useState<number>(0.04);
	const [extrudeDist, setExtrudeDist] = useState<number>(0.08);
	const [extrudeInset, setExtrudeInset] = useState<number>(0.1);
	const [loopCutT, setLoopCutT] = useState<number>(0.5);

	// UVs & Material slots state
	const [uvKind, setUvKind] = useState<MeshModelerTypes.UvProjectionKind>("box");
	const [uvScale, setUvScale] = useState<[number, number]>([1, 1]);
	const [uvOffset, setUvOffset] = useState<[number, number]>([0, 0]);
	const [uvRotDeg, setUvRotDeg] = useState<number>(0);
	const [assignMatId, setAssignMatId] = useState<string>("mat_metal_brushed");
	const [shellGapPadding, setShellGapPadding] = useState<number>(0.12);

	// CSG Boolean state
	const [csgOp, setCsgOp] = useState<MeshModelerTypes.CsgBooleanOp>("subtract");
	const [csgSourceMode, setCsgSourceMode] = useState<"primitive" | "element">("primitive");
	const [csgPrimKind, setCsgPrimKind] = useState<MeshModelerTypes.PrimitivePresetKind>("box");
	const [csgPrimPos, setCsgPrimPos] = useState<[number, number, number]>([0, 0, 0]);
	const [csgPrimRotDeg, setCsgPrimRotDeg] = useState<[number, number, number]>([0, 0, 0]);
	const [csgPrimSize, setCsgPrimSize] = useState<[number, number, number]>([0.16, 0.16, 0.4]);
	const [csgPrimScale, setCsgPrimScale] = useState<[number, number, number]>([1, 1, 1]);
	const [csgPrimRadius, setCsgPrimRadius] = useState<number>(0.12);
	const [csgPrimHeight, setCsgPrimHeight] = useState<number>(0.36);
	const [csgTargetElIndex, setCsgTargetElIndex] = useState<number>(0);
	const [csgDeleteTargetEl, setCsgDeleteTargetEl] = useState<boolean>(true);

	const materialOptions = useMemo(() => EditorCatalogOptions.getMaterialOptions(true), []);

	const selectedElIdx = primaryKey?.startsWith("el:") ? Number(primaryKey.slice(3)) : -1;
	const editingTargetLabel = currentElement
		? `Element: ${currentElement.label ?? currentElement.id ?? primaryKey}`
		: currentSubpart
			? `Subpart (${currentSubpart.template}): ${currentSubpart.label ?? currentSubpart.id ?? primaryKey}`
			: "None";

	const toggleInList = (list: number[], val: number): number[] =>
		list.includes(val) ? list.filter((x) => x !== val) : [...list, val];

	const getActiveVertIndicesForMove = (mesh: MeshModelerTypes.EditableMeshData): number[] => {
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
		const faceTargets =
			selectedFaces.length > 0 ? selectedFaces : mesh.faces.map((_, idx) => idx);
		const set = new Set<number>();
		for (const fi of faceTargets) {
			const f = mesh.faces[fi];
			if (f) {
				for (const vi of f.indices) set.add(vi);
			}
		}
		return Array.from(set);
	};

	return (
		<div className="space-y-1 text-[10px]">
			{/* Sub-Object Edit Mode Switcher */}
			<div className="rounded-none border border-amber-500/40 bg-[#0b0e14] p-1">
				<div className="mb-1 flex items-center justify-between">
					<span className="text-[10px] font-bold text-amber-300">Sub-Object Mode</span>
					{currentEditableMesh && (
						<span className="font-mono text-[9px] text-stone-400">
							V:{currentEditableMesh.vertices.length}·E:{currentEdges.length}·F:
							{currentEditableMesh.faces.length}
						</span>
					)}
				</div>
				<div className="grid grid-cols-4 gap-0.5">
					{(
						[
							["object", "Object"],
							["vertex", "Vertex"],
							["edge", "Edge"],
							["face", "Face"],
						] as const
					).map(([m, lbl]) => (
						<button
							key={m}
							type="button"
							data-testid={`mesh-mode-${m}`}
							onClick={() => onChangeMeshEditMode(m)}
							className={`rounded-none px-1 py-0.5 text-[10px] font-bold ${
								meshEditMode === m
									? "bg-amber-500 text-stone-950"
									: "bg-stone-900 text-stone-300 hover:bg-stone-800"
							}`}
						>
							{lbl}
						</button>
					))}
				</div>
			</div>

			{/* Mesh Topology / Vertex-Edge-Face / Loop Cut / Dissolve / Extrude */}
			{currentEditableMesh ? (
				<CompactSection
					title={editingTargetLabel}
					accentClass="text-emerald-300"
					rightBadge={currentEditableMesh.meshClass ?? "standard"}
				>
					{/* Sub-object index picker */}
					{meshEditMode !== "object" && (
						<div className="space-y-1 border border-stone-800 bg-stone-950/90 p-1">
							<div className="flex items-center justify-between text-[9px]">
								<span className="font-bold text-amber-200">
									{meshEditMode === "vertex"
										? `Verts (${selectedVerts.length}/${currentEditableMesh.vertices.length})`
										: meshEditMode === "edge"
											? `Edges (${selectedEdges.length}/${currentEdges.length})`
											: `Faces (${selectedFaces.length}/${currentEditableMesh.faces.length})`}
								</span>
								<div className="flex items-center gap-0.5">
									<button
										type="button"
										onClick={() => {
											if (meshEditMode === "vertex") {
												onChangeSelectedVerts(currentEditableMesh.vertices.map((_, i) => i));
											} else if (meshEditMode === "edge") {
												onChangeSelectedEdges(currentEdges.map((_, i) => i));
											} else {
												onChangeSelectedFaces(currentEditableMesh.faces.map((_, i) => i));
											}
										}}
										className="bg-stone-800 px-1 py-0.5 text-[9px] text-stone-200 hover:bg-stone-700"
									>
										All
									</button>
									<button
										type="button"
										onClick={() => {
											if (meshEditMode === "vertex") onChangeSelectedVerts([]);
											else if (meshEditMode === "edge") onChangeSelectedEdges([]);
											else onChangeSelectedFaces([]);
										}}
										className="bg-stone-800 px-1 py-0.5 text-[9px] text-stone-300 hover:bg-stone-700"
									>
										Clear
									</button>
								</div>
							</div>

							<div className="flex max-h-20 flex-wrap gap-0.5 overflow-y-auto">
								{meshEditMode === "vertex" &&
									currentEditableMesh.vertices.slice(0, 96).map((v, vi) => (
										<button
											key={vi}
											type="button"
											onClick={() => onChangeSelectedVerts(toggleInList(selectedVerts, vi))}
											className={`px-1 py-0.2 font-mono text-[9px] ${
												selectedVerts.includes(vi)
													? "bg-amber-500 font-bold text-stone-950"
													: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
											title={`[${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)}]`}
										>
											v{vi}
										</button>
									))}

								{meshEditMode === "edge" &&
									currentEdges.slice(0, 96).map(([a, b], ei) => (
										<button
											key={ei}
											type="button"
											onClick={() => onChangeSelectedEdges(toggleInList(selectedEdges, ei))}
											className={`px-1 py-0.2 font-mono text-[9px] ${
												selectedEdges.includes(ei)
													? "bg-amber-500 font-bold text-stone-950"
													: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
										>
											e{ei}({a}-{b})
										</button>
									))}

								{meshEditMode === "face" &&
									currentEditableMesh.faces.slice(0, 96).map((f, fi) => (
										<button
											key={fi}
											type="button"
											data-testid={`btn-select-face-${fi}`}
											onClick={() => onChangeSelectedFaces(toggleInList(selectedFaces, fi))}
											className={`px-1 py-0.2 font-mono text-[9px] ${
												selectedFaces.includes(fi)
													? "bg-amber-500 font-bold text-stone-950"
													: "bg-stone-800 text-stone-300 hover:bg-stone-700"
											}`}
										>
											f{fi}({f.indices.length})
										</button>
									))}
							</div>
						</div>
					)}

					{/* Move Selected Sub-Objects (with Normal Move Toggle) */}
					<div className="space-y-0.5">
						<div className="flex items-center justify-between text-[9px]">
							<span className="font-bold text-stone-300">Move Selection</span>
							<label className="flex cursor-pointer items-center gap-1 text-sky-300">
								<input
									type="checkbox"
									data-testid="toggle-normal-move"
									checked={normalMoveMode}
									onChange={(e) => setNormalMoveMode(e.target.checked)}
									className="h-3 w-3 accent-sky-500"
								/>
								<span>Normal Mode</span>
							</label>
						</div>

						{normalMoveMode ? (
							<div className="grid grid-cols-3 gap-1">
								<label className="col-span-2 flex items-center gap-1 border border-stone-700 bg-stone-950 px-1 py-0.5 text-[9px] text-stone-400">
									<span>Along Normal (m)</span>
									<input
										type="number"
										step={0.01}
										data-testid="input-normal-move-dist"
										value={normalDist}
										onChange={(e) => setNormalDist(Number(e.target.value) || 0)}
										className="min-w-0 flex-1 bg-transparent text-right font-mono text-[10px] text-stone-100"
									/>
								</label>
								<button
									type="button"
									data-testid="btn-modeler-move-normal"
									onClick={() => {
										onApplyMeshEdit((mesh) => {
											if (meshEditMode === "edge") {
												const edgePairs = selectedEdges
													.map((ei) => currentEdges[ei])
													.filter((p): p is [number, number] => Boolean(p));
												return MeshModelerCore.translateAlongNormals(mesh, "edge", [], normalDist, edgePairs);
											}
											if (meshEditMode === "face") {
												return MeshModelerCore.translateAlongNormals(mesh, "face", selectedFaces, normalDist);
											}
											if (meshEditMode === "vertex") {
												return MeshModelerCore.translateAlongNormals(mesh, "vertex", selectedVerts, normalDist);
											}
											const verts = getActiveVertIndicesForMove(mesh);
											return MeshModelerCore.translateAlongNormals(mesh, "vertex", verts, normalDist);
										}, `Moved ${meshEditMode}(s) along normals by ${normalDist}m`);
									}}
									className="bg-sky-600 px-1 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
								>
									Normal Move
								</button>
							</div>
						) : (
							<div className="grid grid-cols-4 gap-0.5">
								{(["dX", "dY", "dZ"] as const).map((lbl, i) => (
									<input
										key={lbl}
										type="number"
										step={0.01}
										value={moveDelta[i]}
										onChange={(e) => {
											const next: [number, number, number] = [...moveDelta];
											next[i] = Number(e.target.value) || 0;
											setMoveDelta(next);
										}}
										aria-label={lbl}
										className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								))}
								<button
									type="button"
									data-testid="btn-modeler-move-sub"
									onClick={() => {
										onApplyMeshEdit(
											(mesh) => {
												if (meshEditMode === "vertex" && selectedVerts.length > 0) {
													return MeshModelerCore.translateVertices(mesh, selectedVerts, moveDelta);
												}
												if (meshEditMode === "edge" && selectedEdges.length > 0) {
													const pairs = selectedEdges
														.map((ei) => currentEdges[ei])
														.filter((p): p is [number, number] => Boolean(p));
													return MeshModelerCore.translateEdges(mesh, pairs, moveDelta);
												}
												const faces =
													selectedFaces.length > 0
														? selectedFaces
														: mesh.faces.map((_, idx) => idx);
												return MeshModelerCore.translateFaces(mesh, faces, moveDelta);
											},
											`Moved selected ${meshEditMode}s by [${moveDelta.join(", ")}]`,
										);
									}}
									className="bg-amber-600 px-1 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-500"
								>
									Move
								</button>
							</div>
						)}
					</div>

					{/* Extrude Faces & Extrude Edges */}
					<div className="grid grid-cols-2 gap-1 border-t border-stone-800 pt-1">
						<label className="text-[9px] text-stone-400">
							Extrude Dist
							<input
								type="number"
								step={0.02}
								value={extrudeDist}
								onChange={(e) => setExtrudeDist(Number(e.target.value) || 0)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[9px] text-stone-400">
							Inset (-0.3..0.8)
							<input
								type="number"
								step={0.05}
								min={-0.3}
								max={0.8}
								value={extrudeInset}
								onChange={(e) => setExtrudeInset(Number(e.target.value) || 0)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<button
							type="button"
							data-testid="btn-extrude-face"
							onClick={() => {
								const targets = selectedFaces.length > 0 ? selectedFaces : [0];
								onApplyMeshEdit((mesh) => {
									const res = MeshModelerCore.extrudeFaces(mesh, targets, extrudeDist, extrudeInset);
									onChangeSelectedFaces(res.newFaceIndices);
									return res.mesh;
								}, `Extruded face(s) [${targets.join(",")}] by ${extrudeDist}m`);
							}}
							className="inline-flex items-center justify-center gap-1 bg-emerald-700 px-1 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-600"
						>
							<Layers className="h-3 w-3" />
							<span>Extrude Face</span>
						</button>
						<button
							type="button"
							data-testid="btn-extrude-edge"
							onClick={() => {
								const pairs = (selectedEdges.length > 0 ? selectedEdges : [0])
									.map((ei) => currentEdges[ei])
									.filter((p): p is [number, number] => Boolean(p));
								onApplyMeshEdit(
									(mesh) => MeshModelerCore.extrudeEdges(mesh, pairs, moveDelta),
									`Extruded ${pairs.length} edge(s)`,
								);
							}}
							className="inline-flex items-center justify-center gap-1 bg-teal-700 px-1 py-0.5 text-[10px] font-bold text-white hover:bg-teal-600"
						>
							<CheckSquare className="h-3 w-3" />
							<span>Extrude Edge</span>
						</button>
					</div>

					{/* Loop Cut & Dissolve & Topology */}
					<div className="space-y-1 border-t border-stone-800 pt-1">
						<div className="flex items-center gap-1">
							<label className="flex items-center gap-1 border border-stone-700 bg-stone-950 px-1 py-0.5 text-[9px] text-stone-400">
								<span>Loop t:</span>
								<input
									type="number"
									min={0.1}
									max={0.9}
									step={0.1}
									value={loopCutT}
									onChange={(e) => setLoopCutT(Math.max(0.05, Math.min(0.95, Number(e.target.value) || 0.5)))}
									className="w-10 bg-transparent font-mono text-[10px] text-stone-100"
								/>
							</label>
							<button
								type="button"
								data-testid="btn-modeler-loop-cut"
								disabled={currentEdges.length === 0}
								onClick={() => {
									const seedIdx = selectedEdges[0] ?? 0;
									const seedPair = currentEdges[seedIdx];
									if (!seedPair) return;
									onApplyMeshEdit((mesh) => {
										const res = MeshModelerCore.loopCutEdgeRing(mesh, seedPair, loopCutT);
										onChangeSelectedVerts(res.newVertexIndices);
										return res.mesh;
									}, `Loop cut across ring from edge ${seedPair[0]}-${seedPair[1]} (t=${loopCutT})`);
								}}
								className="flex-1 bg-indigo-700 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-indigo-600 disabled:opacity-40"
							>
								Loop Cut
							</button>
							<button
								type="button"
								data-testid="btn-modeler-dissolve-edge"
								disabled={selectedEdges.length === 0}
								onClick={() => {
									const targetPairs = selectedEdges
										.map((ei) => currentEdges[ei])
										.filter((p): p is [number, number] => Boolean(p));
									if (targetPairs.length === 0) return;
									onApplyMeshEdit((mesh) => {
										let cur = mesh;
										for (const pair of targetPairs) {
											cur = MeshModelerCore.dissolveEdge(cur, pair);
										}
										onChangeSelectedEdges([]);
										return cur;
									}, `Dissolved ${targetPairs.length} edge(s)`);
								}}
								className="border border-amber-600/60 bg-amber-950/60 px-1 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-amber-900 disabled:opacity-35"
							>
								Dissolve Edge
							</button>
							<button
								type="button"
								data-testid="btn-modeler-dissolve-vert"
								disabled={selectedVerts.length === 0}
								onClick={() => {
									const sortedDesc = [...selectedVerts].sort((a, b) => b - a);
									onApplyMeshEdit((mesh) => {
										let cur = mesh;
										for (const vi of sortedDesc) {
											cur = MeshModelerCore.dissolveVertex(cur, vi);
										}
										onChangeSelectedVerts([]);
										return cur;
									}, `Dissolved ${sortedDesc.length} vertex(es)`);
								}}
								className="border border-rose-600/60 bg-rose-950/60 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-900 disabled:opacity-35"
							>
								Dissolve Vert
							</button>
						</div>

						<div className="grid grid-cols-4 gap-0.5">
							<button
								type="button"
								data-testid="btn-modeler-subdivide"
								onClick={() =>
									onApplyMeshEdit(
										(mesh) =>
											MeshModelerCore.subdivideFaces(
												mesh,
												selectedFaces.length > 0 ? selectedFaces : undefined,
											),
										"Subdivided faces",
									)
								}
								className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
							>
								Subdivide
							</button>
							<button
								type="button"
								onClick={() =>
									onApplyMeshEdit((mesh) => MeshModelerCore.triangulate(mesh), "Triangulated mesh")
								}
								className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
							>
								Triangulate
							</button>
							<button
								type="button"
								onClick={() =>
									onApplyMeshEdit(
										(mesh) =>
											MeshModelerCore.flipNormals(
												mesh,
												selectedFaces.length > 0 ? selectedFaces : undefined,
											),
										"Flipped normals",
									)
								}
								className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
							>
								Flip Norm
							</button>
							<button
								type="button"
								onClick={() =>
									onApplyMeshEdit((mesh) => MeshModelerCore.weldVertices(mesh), "Welded vertices")
								}
								className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
							>
								Weld
							</button>
						</div>
					</div>
				</CompactSection>
			) : (
				<div className="border border-stone-800 bg-[#0b0e14] p-1 text-[10px] text-stone-400">
					Select a mesh element (<span className="font-mono text-amber-300">el:0</span>) or mesh subpart (<span className="font-mono text-lime-300">sub:0</span>) to edit vertices, edges, faces, UVs, and materials.
				</div>
			)}

			{/* UV Projection, Materials & Building Shell Class */}
			{currentEditableMesh && (
				<CompactSection title="UVs, Material Slots & Building Shells" accentClass="text-amber-300" defaultOpen={false}>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[9px] text-stone-400">
							UV Projection
							<select
								value={uvKind}
								onChange={(e) => setUvKind(e.target.value as MeshModelerTypes.UvProjectionKind)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value="box">Box (triplanar)</option>
								<option value="planar_xy">Planar XY</option>
								<option value="planar_xz">Planar XZ</option>
								<option value="planar_yz">Planar YZ</option>
								<option value="spherical">Spherical</option>
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							UV Scale U / V / Rot°
							<div className="mt-0.5 grid grid-cols-3 gap-0.5">
								<input
									type="number"
									step={0.25}
									value={uvScale[0]}
									onChange={(e) => setUvScale([Number(e.target.value) || 1, uvScale[1]])}
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
								/>
								<input
									type="number"
									step={0.25}
									value={uvScale[1]}
									onChange={(e) => setUvScale([uvScale[0], Number(e.target.value) || 1])}
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
								/>
								<input
									type="number"
									step={15}
									value={uvRotDeg}
									onChange={(e) => setUvRotDeg(Number(e.target.value) || 0)}
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
								/>
							</div>
						</label>
					</div>

					<div className="grid grid-cols-3 gap-0.5">
						<input
							type="number"
							step={0.1}
							value={uvOffset[0]}
							onChange={(e) => setUvOffset([Number(e.target.value) || 0, uvOffset[1]])}
							aria-label="UV Offset U"
							className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
						/>
						<input
							type="number"
							step={0.1}
							value={uvOffset[1]}
							onChange={(e) => setUvOffset([uvOffset[0], Number(e.target.value) || 0])}
							aria-label="UV Offset V"
							className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
						/>
						<button
							type="button"
							data-testid="btn-project-uvs"
							onClick={() =>
								onApplyMeshEdit(
									(mesh) =>
										MeshModelerCore.projectUVs(
											mesh,
											uvKind,
											uvScale,
											uvOffset,
											uvRotDeg,
											selectedFaces.length > 0 ? selectedFaces : undefined,
										),
									`Projected ${uvKind} UVs`,
								)
							}
							className="bg-sky-700 px-1 py-0.5 text-[10px] font-bold text-white hover:bg-sky-600"
						>
							Project UVs
						</button>
					</div>

					<div className="space-y-1 border-t border-stone-800 pt-1">
						<div className="text-[9px] font-bold text-stone-300">
							Face Material Slot ({currentEditableMesh.materialSlots?.length ?? 0} slots)
						</div>
						<div className="flex items-center gap-1">
							<div className="min-w-0 flex-1">
								<ComboAutocomplete
									value={assignMatId}
									onChange={setAssignMatId}
									options={materialOptions}
									placeholder="Material ID..."
								/>
							</div>
							<button
								type="button"
								data-testid="btn-assign-face-material"
								onClick={() => {
									const targetFaces =
										selectedFaces.length > 0
											? selectedFaces
											: currentEditableMesh.faces.map((_, i) => i);
									onApplyMeshEdit((mesh) => {
										const slots = [...(mesh.materialSlots ?? [])];
										let slotIdx = slots.indexOf(assignMatId);
										if (slotIdx < 0) {
											slotIdx = slots.length;
											slots.push(assignMatId);
										}
										return MeshModelerCore.setFaceMaterialSlot(mesh, targetFaces, slotIdx, slots);
									}, `Assigned material "${assignMatId}" to ${targetFaces.length} face(s)`);
								}}
								className="bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-500"
							>
								Assign Face(s)
							</button>
						</div>
					</div>

					<div className="space-y-1 border-t border-stone-800 pt-1">
						<div className="grid grid-cols-2 gap-1">
							<label className="text-[9px] text-stone-400">
								Mesh Building Class
								<select
									value={currentEditableMesh.meshClass ?? "standard"}
									onChange={(e) => {
										const cls = e.target.value as MeshModelerTypes.MeshBuildingClass;
										onApplyMeshEdit(
											(mesh) => MeshModelerCore.setMeshBuildingClass(mesh, cls, true),
											`Set building class -> ${cls}`,
										);
									}}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
								>
									<option value="standard">standard</option>
									<option value="exterior">exterior (unenterable)</option>
									<option value="interior">interior (inward normals)</option>
									<option value="combined">combined (double-sided)</option>
								</select>
							</label>
							<label className="text-[9px] text-stone-400">
								Shell Gap Padding (m)
								<input
									type="number"
									min={0.02}
									max={0.8}
									step={0.02}
									value={shellGapPadding}
									onChange={(e) => setShellGapPadding(Math.max(0.02, Number(e.target.value) || 0.12))}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
								/>
							</label>
						</div>
						<button
							type="button"
							data-testid="btn-modeler-save-shell-pair"
							onClick={() => {
								const pair = MeshModelerCore.createExteriorInteriorShellPair(
									currentEditableMesh,
									shellGapPadding,
								);
								const baseId = `${meta.id}_${(primaryKey ?? "mesh").replace(/[^a-z0-9_]/gi, "_")}`;
								DeveloperContentStore.saveCustomMeshAsset({
									id: `${baseId}_exterior`,
									name: `${meta.name} Exterior Shell`,
									meshClass: "exterior",
									editableMesh: pair.exterior,
									objText: ObjCodec.serializeToObj(pair.exterior, `${baseId}_exterior`),
									defaultMaterialId: "mat_brick_exterior",
									gapPadding: shellGapPadding,
									isCustom: true,
								});
								DeveloperContentStore.saveCustomMeshAsset({
									id: `${baseId}_interior`,
									name: `${meta.name} Interior Shell`,
									meshClass: "interior",
									editableMesh: pair.interior,
									objText: ObjCodec.serializeToObj(pair.interior, `${baseId}_interior`),
									defaultMaterialId: "mat_plaster_interior",
									gapPadding: shellGapPadding,
									isCustom: true,
								});
								onMeshAssetsSaved?.(
									`Saved "${baseId}_exterior" & "${baseId}_interior" to Asset Library (${shellGapPadding}m gap).`,
								);
							}}
							className="w-full bg-indigo-700 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-indigo-600"
						>
							Save Exterior + Interior Shell Pair to Assets
						</button>
					</div>
				</CompactSection>
			)}

			{/* Scaled Primitive Spawner */}
			<CompactSection title="Spawn Scaled Primitive" icon={<Box className="h-3 w-3" />} accentClass="text-sky-300" defaultOpen={false}>
				<div className="grid grid-cols-2 gap-1">
					<label className="text-[9px] text-stone-400">
						Shape
						<select
							data-testid="modeler-spawn-shape"
							value={spawnKind}
							onChange={(e) => setSpawnKind(e.target.value as MeshModelerTypes.PrimitivePresetKind)}
							className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
						>
							<option value="box">box</option>
							<option value="cylinder">cylinder</option>
							<option value="cone">cone</option>
							<option value="sphere">sphere</option>
							<option value="wedge">wedge</option>
							<option value="plane">plane</option>
							<option value="crossed_planes">crossed_planes</option>
							<option value="triangle">triangle (single tri)</option>
						</select>
					</label>
					<label className="text-[9px] text-stone-400">
						Material
						<select
							value={spawnMaterial}
							onChange={(e) => setSpawnMaterial(e.target.value)}
							className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
						>
							{materialsList.map((m) => (
								<option key={m} value={m}>
									{m}
								</option>
							))}
						</select>
					</label>
				</div>

				<div className="grid grid-cols-3 gap-0.5">
					{(["Pos X", "Pos Y", "Pos Z"] as const).map((lbl, i) => (
						<label key={lbl} className="text-[9px] text-stone-400">
							{lbl}
							<input
								type="number"
								step={0.05}
								value={spawnPos[i]}
								onChange={(e) => {
									const next: [number, number, number] = [...spawnPos];
									next[i] = Number(e.target.value) || 0;
									setSpawnPos(next);
								}}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					))}
				</div>

				<div className="grid grid-cols-3 gap-0.5">
					{(["Scale X", "Scale Y", "Scale Z"] as const).map((lbl, i) => (
						<label key={lbl} className="text-[9px] text-stone-400">
							{lbl}
							<input
								type="number"
								step={0.1}
								min={0.05}
								value={spawnScale[i]}
								onChange={(e) => {
									const next: [number, number, number] = [...spawnScale];
									next[i] = Math.max(0.05, Number(e.target.value) || 1);
									setSpawnScale(next);
								}}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					))}
				</div>

				{(spawnKind === "box" || spawnKind === "wedge" || spawnKind === "plane" || spawnKind === "crossed_planes") && (
					<div className="grid grid-cols-3 gap-0.5">
						{(["W", "H", "D"] as const).map((lbl, i) => (
							<label key={lbl} className="text-[9px] text-stone-400">
								Size {lbl}
								<input
									type="number"
									step={0.05}
									min={0.02}
									value={spawnSize[i]}
									onChange={(e) => {
										const next: [number, number, number] = [...spawnSize];
										next[i] = Math.max(0.02, Number(e.target.value) || 0.1);
										setSpawnSize(next);
									}}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
					</div>
				)}

				{(spawnKind === "cylinder" || spawnKind === "cone" || spawnKind === "sphere") && (
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[9px] text-stone-400">
							Radius
							<input
								type="number"
								step={0.02}
								min={0.02}
								value={spawnRadius}
								onChange={(e) => setSpawnRadius(Math.max(0.02, Number(e.target.value) || 0.1))}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						{spawnKind !== "sphere" && (
							<label className="text-[9px] text-stone-400">
								Height
								<input
									type="number"
									step={0.05}
									min={0.02}
									value={spawnHeight}
									onChange={(e) => setSpawnHeight(Math.max(0.02, Number(e.target.value) || 0.2))}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						)}
					</div>
				)}

				<button
					type="button"
					data-testid="btn-modeler-spawn-primitive"
					onClick={() =>
						onSpawnPrimitiveElement(
							{
								kind: spawnKind,
								pos: spawnPos,
								scale: spawnScale,
								size: spawnSize,
								radiusTop: spawnRadius,
								radiusBottom: spawnRadius,
								height: spawnHeight,
								segments: 12,
							},
							spawnMaterial,
							`Primitive ${spawnKind}`,
						)
					}
					className="inline-flex w-full items-center justify-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
				>
					<Plus className="h-3 w-3" />
					<span>Add Scaled {spawnKind}</span>
				</button>
			</CompactSection>

			{/* Append Custom Triangle */}
			{currentEditableMesh && (
				<CompactSection title="Append Triangle" icon={<Triangle className="h-3 w-3" />} accentClass="text-sky-300" defaultOpen={false}>
					{(
						[
							["P0", triP0, setTriP0],
							["P1", triP1, setTriP1],
							["P2", triP2, setTriP2],
						] as const
					).map(([lbl, vec, setter]) => (
						<div key={lbl} className="grid grid-cols-4 items-center gap-0.5">
							<span className="font-mono text-[9px] text-stone-400">{lbl}</span>
							{[0, 1, 2].map((axis) => (
								<input
									key={axis}
									type="number"
									step={0.02}
									value={vec[axis]}
									onChange={(e) => {
										const next: [number, number, number] = [...vec];
										next[axis] = Number(e.target.value) || 0;
										setter(next);
									}}
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							))}
						</div>
					))}
					<button
						type="button"
						data-testid="btn-modeler-add-tri"
						onClick={() =>
							onApplyMeshEdit(
								(mesh) => MeshModelerCore.addTriangle(mesh, triP0, triP1, triP2),
								"Appended custom triangle face",
							)
						}
						className="inline-flex w-full items-center justify-center gap-1 border border-sky-500/40 bg-sky-950/70 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-900"
					>
						<Plus className="h-3 w-3" />
						<span>Add Triangle</span>
					</button>
				</CompactSection>
			)}

			{/* BSP CSG Boolean Carve / Union / Intersect / XOR */}
			{currentElement && (
				<CompactSection title="BSP CSG Boolean" icon={<Scissors className="h-3 w-3" />} accentClass="text-purple-300" defaultOpen={false}>
					<div className="grid grid-cols-2 gap-1">
						<label className="text-[9px] text-stone-400">
							Operation
							<select
								data-testid="csg-op-select"
								value={csgOp}
								onChange={(e) => setCsgOp(e.target.value as MeshModelerTypes.CsgBooleanOp)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] font-bold text-stone-100"
							>
								<option value="subtract">subtract (carve)</option>
								<option value="union">union (merge)</option>
								<option value="intersect">intersect</option>
								<option value="xor">xor</option>
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							Operand B
							<select
								data-testid="csg-source-select"
								value={csgSourceMode}
								onChange={(e) => setCsgSourceMode(e.target.value as "primitive" | "element")}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value="primitive">Primitive Cutter</option>
								<option value="element">Other Element</option>
							</select>
						</label>
					</div>

					{csgSourceMode === "element" ? (
						<div className="space-y-1">
							<select
								value={csgTargetElIndex}
								onChange={(e) => setCsgTargetElIndex(Number(e.target.value))}
								className="w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							>
								{geo.elements.map((el, idx) =>
									idx === selectedElIdx ? null : (
										<option key={idx} value={idx}>
											el:{idx} · {el.label ?? el.id ?? el.shape}
										</option>
									),
								)}
							</select>
							<label className="flex items-center gap-1 text-[9px] text-stone-300">
								<input
									type="checkbox"
									checked={csgDeleteTargetEl}
									onChange={(e) => setCsgDeleteTargetEl(e.target.checked)}
									className="h-3 w-3 accent-purple-500"
								/>
								<span>Remove Operand B after CSG</span>
							</label>
						</div>
					) : (
						<div className="space-y-1">
							<div className="grid grid-cols-2 gap-1">
								<select
									value={csgPrimKind}
									onChange={(e) => setCsgPrimKind(e.target.value as MeshModelerTypes.PrimitivePresetKind)}
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
								>
									<option value="box">box</option>
									<option value="cylinder">cylinder</option>
									<option value="cone">cone</option>
									<option value="sphere">sphere</option>
									<option value="wedge">wedge</option>
								</select>
								<input
									type="number"
									step={0.1}
									min={0.05}
									value={csgPrimScale[0]}
									onChange={(e) => {
										const s = Math.max(0.05, Number(e.target.value) || 1);
										setCsgPrimScale([s, s, s]);
									}}
									aria-label="Cutter Scale"
									className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</div>
							<div className="grid grid-cols-3 gap-0.5">
								{(["X", "Y", "Z"] as const).map((lbl, i) => (
									<input
										key={lbl}
										type="number"
										step={0.02}
										value={csgPrimPos[i]}
										onChange={(e) => {
											const next: [number, number, number] = [...csgPrimPos];
											next[i] = Number(e.target.value) || 0;
											setCsgPrimPos(next);
										}}
										className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								))}
							</div>
							<div className="grid grid-cols-3 gap-0.5">
								{(["Rot X°", "Rot Y°", "Rot Z°"] as const).map((lbl, i) => (
									<input
										key={lbl}
										type="number"
										step={15}
										value={csgPrimRotDeg[i]}
										onChange={(e) => {
											const next: [number, number, number] = [...csgPrimRotDeg];
											next[i] = Number(e.target.value) || 0;
											setCsgPrimRotDeg(next);
										}}
										className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								))}
							</div>
							{csgPrimKind === "box" || csgPrimKind === "wedge" ? (
								<div className="grid grid-cols-3 gap-0.5">
									{(["Cut W", "Cut H", "Cut D"] as const).map((lbl, i) => (
										<input
											key={lbl}
											type="number"
											step={0.02}
											min={0.02}
											value={csgPrimSize[i]}
											onChange={(e) => {
												const next: [number, number, number] = [...csgPrimSize];
												next[i] = Math.max(0.02, Number(e.target.value) || 0.1);
												setCsgPrimSize(next);
											}}
											className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									))}
								</div>
							) : (
								<div className="grid grid-cols-2 gap-0.5">
									<input
										type="number"
										step={0.02}
										min={0.02}
										value={csgPrimRadius}
										onChange={(e) => setCsgPrimRadius(Math.max(0.02, Number(e.target.value) || 0.08))}
										className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
									<input
										type="number"
										step={0.02}
										min={0.02}
										value={csgPrimHeight}
										onChange={(e) => setCsgPrimHeight(Math.max(0.02, Number(e.target.value) || 0.2))}
										className="border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</div>
							)}
						</div>
					)}

					<button
						type="button"
						data-testid="btn-run-csg"
						disabled={csgSourceMode === "element" && geo.elements.length < 2}
						onClick={() =>
							onRunCsgOperation(
								csgOp,
								csgSourceMode,
								{
									kind: csgPrimKind,
									pos: csgPrimPos,
									rotDeg: csgPrimRotDeg,
									scale: csgPrimScale,
									size: csgPrimSize,
									radiusTop: csgPrimRadius,
									radiusBottom: csgPrimRadius,
									height: csgPrimHeight,
									segments: 12,
								},
								csgTargetElIndex,
								csgDeleteTargetEl,
							)
						}
						className="inline-flex w-full items-center justify-center gap-1 bg-purple-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-purple-500 disabled:opacity-40"
					>
						<Combine className="h-3 w-3" />
						<span>Execute CSG {csgOp.toUpperCase()}</span>
					</button>
				</CompactSection>
			)}

			{/* Bake & Save OBJ Section */}
			<div className="space-y-1 border border-emerald-500/40 bg-[#0b0e14] p-1">
				<div className="flex items-center gap-1 text-[10px] font-bold text-emerald-300">
					<Sparkles className="h-3 w-3" />
					<span>.OBJ Bake &amp; Cache</span>
				</div>
				<div className="grid grid-cols-2 gap-1">
					<button
						type="button"
						data-testid="btn-bake-element-obj"
						disabled={!currentElement}
						onClick={onBakeElementObj}
						className="inline-flex items-center justify-center gap-1 bg-emerald-700 px-1 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-600 disabled:opacity-40"
					>
						<FileCode2 className="h-3 w-3" />
						<span>Bake Element .OBJ</span>
					</button>
					<button
						type="button"
						data-testid="btn-export-part-obj"
						onClick={onBakeWholePartObj}
						className="inline-flex items-center justify-center gap-1 border border-emerald-500/50 bg-emerald-950/60 px-1 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-900"
					>
						<FileCode2 className="h-3 w-3" />
						<span>Export Part .OBJ</span>
					</button>
				</div>
			</div>
		</div>
	);
};
