import React, { useMemo, useState } from "react";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { RotationDegreesUtils } from "../../simulation/RotationDegreesUtils";
import {
	Box,
	ChevronDown,
	ChevronRight,
	Component,
	Copy,
	Crosshair,
	EyeOff,
	Lock,
	Search,
	Shield,
	Trash2,
	Zap,
} from "lucide-react";
import { EditorHierarchyItem } from "./EditorHierarchyPanel";

export interface MapSceneHierarchyPanelProps {
	bundle: HouseLoaderTypes.LoadedHouseBundle;
	layers: EditorCoreTypes.EditorLayerDef[];
	activeLayerId: string;
	limitSelectionToActiveLayer: boolean;
	items: EditorHierarchyItem[];
	selectedKeys: string[];
	primaryKey: string;
	onSelectItem: (key: string, modifiers: { shift: boolean; ctrl: boolean }) => void;
	onOpenInspector: () => void;
	onSelectAll: () => void;
	onInvertSelection: () => void;
	onDeselectAll: () => void;
	onDuplicateSelected: () => void;
	onDeleteSelected: () => void;
	onFocusSelected: () => void;
}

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

export const MapSceneHierarchyPanel: React.FC<MapSceneHierarchyPanelProps> = ({
	bundle,
	layers,
	activeLayerId,
	limitSelectionToActiveLayer,
	items,
	selectedKeys,
	primaryKey,
	onSelectItem,
	onOpenInspector,
	onSelectAll,
	onInvertSelection,
	onDeselectAll,
	onDuplicateSelected,
	onDeleteSelected,
	onFocusSelected,
}) => {
	const [search, setSearch] = useState("");
	const [filterLayerId, setFilterLayerId] = useState<string>("__all__");
	const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set([primaryKey]));

	const layerMap = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
	const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return items.filter((it) => {
			if (filterLayerId !== "__all__" && it.layerId !== filterLayerId) return false;
			if (!q) return true;
			return (
				it.label.toLowerCase().includes(q) ||
				it.typeLabel.toLowerCase().includes(q) ||
				it.layerId.toLowerCase().includes(q)
			);
		});
	}, [items, search, filterLayerId]);

	const toggleExpanded = (key: string) => {
		setExpandedKeys((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	};

	return (
		<div
			data-testid="map-scene-hierarchy-panel"
			className="flex flex-col gap-1 border border-stone-700 bg-stone-950/60 p-1 text-[10px]"
		>
			<div className="flex items-center justify-between gap-1">
				<span className="font-bold uppercase tracking-wider text-sky-300">
					Map Hierarchy · Objects ({filtered.length}/{items.length})
				</span>
				<span className="font-mono text-[9px] text-amber-300">{selectedKeys.length} sel</span>
			</div>

			{/* Selection Tools */}
			<div className="grid grid-cols-6 gap-0.5">
				<button
					type="button"
					onClick={onSelectAll}
					className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
				>
					All
				</button>
				<button
					type="button"
					onClick={onInvertSelection}
					className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
				>
					Inv
				</button>
				<button
					type="button"
					onClick={onDeselectAll}
					className="bg-stone-800 px-1 py-0.5 text-[9px] font-semibold text-stone-200 hover:bg-stone-700"
				>
					None
				</button>
				<button
					type="button"
					onClick={onDuplicateSelected}
					disabled={selectedKeys.length === 0}
					className="inline-flex items-center justify-center bg-sky-900/70 px-1 py-0.5 text-[9px] font-semibold text-sky-200 hover:bg-sky-800 disabled:opacity-40"
					title="Duplicate"
				>
					<Copy className="h-3 w-3" />
				</button>
				<button
					type="button"
					onClick={onFocusSelected}
					disabled={selectedKeys.length === 0}
					className="inline-flex items-center justify-center bg-emerald-900/70 px-1 py-0.5 text-[9px] font-semibold text-emerald-200 hover:bg-emerald-800 disabled:opacity-40"
					title="Focus"
				>
					<Crosshair className="h-3 w-3" />
				</button>
				<button
					type="button"
					onClick={onDeleteSelected}
					disabled={selectedKeys.length === 0}
					className="inline-flex items-center justify-center bg-rose-900/70 px-1 py-0.5 text-[9px] font-semibold text-rose-200 hover:bg-rose-800 disabled:opacity-40"
					title="Delete"
				>
					<Trash2 className="h-3 w-3" />
				</button>
			</div>

			{/* Search + Layer Filter */}
			<div className="flex gap-1">
				<div className="relative flex-1">
					<Search className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3 text-stone-500" />
					<input
						type="text"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Filter objects / components..."
						className="w-full border border-stone-700 bg-stone-900 py-0.5 pl-5 pr-1 text-[10px] text-stone-100"
					/>
				</div>
				<select
					value={filterLayerId}
					onChange={(e) => setFilterLayerId(e.target.value)}
					className="border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-200"
				>
					<option value="__all__">All Layers</option>
					{layers.map((l) => (
						<option key={l.id} value={l.id}>
							{l.label}
						</option>
					))}
				</select>
			</div>

			{/* Rigid Object -> Component Tree */}
			<div className="max-h-72 space-y-0.5 overflow-y-auto pr-0.5">
				{filtered.map((item) => {
					const isSel = selectedSet.has(item.key);
					const isPrimary = primaryKey === item.key;
					const isExpanded = expandedKeys.has(item.key) || isPrimary;
					const layer = layerMap.get(item.layerId);
					const selectable = EditorLayerUtils.isItemSelectable(
						item.layerId,
						layers,
						activeLayerId,
						limitSelectionToActiveLayer,
					);
					const components = isExpanded ? resolveObjectComponents(bundle, item.key) : [];

					return (
						<div key={item.key} className="border border-stone-800/80 bg-stone-900/40">
							<div
								className={`flex items-center gap-1 px-1 py-0.5 ${
									isPrimary
										? "bg-amber-500/20 text-amber-100"
										: isSel
											? "bg-sky-500/15 text-sky-100"
											: "text-stone-300"
								} ${!selectable ? "opacity-45" : ""}`}
							>
								<button
									type="button"
									onClick={() => toggleExpanded(item.key)}
									className="shrink-0 text-stone-400 hover:text-amber-300"
									title={isExpanded ? "Collapse Components" : "Expand Components"}
								>
									{isExpanded ? (
										<ChevronDown className="h-3 w-3" />
									) : (
										<ChevronRight className="h-3 w-3" />
									)}
								</button>

								<button
									type="button"
									onClick={(e) => {
										if (!selectable) return;
										onSelectItem(item.key, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey });
										setExpandedKeys((prev) => new Set(prev).add(item.key));
									}}
									className="flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
								>
									<div className="flex min-w-0 items-center gap-1">
										<Box className="h-2.5 w-2.5 shrink-0 text-amber-400" />
										<span className="truncate font-semibold">{item.label}</span>
									</div>
									<div className="flex shrink-0 items-center gap-1">
										<span className="bg-stone-800 px-1 py-0 text-[8px] uppercase text-stone-400">
											{item.typeLabel}
										</span>
										{layer && (
											<span
												className="inline-flex items-center gap-0.5 px-1 py-0 font-mono text-[8px] text-stone-950"
												style={{ backgroundColor: layer.color }}
											>
												{!layer.visible && <EyeOff className="h-2 w-2" />}
												{layer.locked && <Lock className="h-2 w-2" />}
												{layer.id}
											</span>
										)}
									</div>
								</button>
							</div>

							{isExpanded && components.length > 0 && (
								<div className="space-y-0.5 border-t border-stone-800/80 bg-[#0b0e14] py-0.5 pl-4 pr-1">
									{components.map((c, cIdx) => {
										const Icon =
											c.kind === "Collider"
												? Shield
												: c.kind === "Interactable / Routine"
													? Zap
													: Component;
										return (
											<button
												key={`${item.key}:comp:${cIdx}`}
												type="button"
												onClick={() => {
													if (selectable) {
														onSelectItem(item.key, { shift: false, ctrl: false });
														onOpenInspector();
													}
												}}
												className="flex w-full items-start gap-1 px-1 py-0.5 text-left hover:bg-stone-800/60"
											>
												<Icon className="mt-0.5 h-2.5 w-2.5 shrink-0 text-cyan-400" />
												<div className="min-w-0 flex-1">
													<div className="font-mono text-[8px] font-bold uppercase text-cyan-300">
														{c.kind}
													</div>
													<div className="truncate font-mono text-[8px] text-stone-400">
														{c.summary}
													</div>
												</div>
											</button>
										);
									})}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
};
