import * as THREE from "three";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { EditorLayerUtils } from "../../editor/EditorLayerUtils";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { StudioUiTypes } from "./StudioUiTypes";

export namespace HouseGeometryHelpersTypes {
	export type ElementCategory =
		| "walls"
		| "ceilingsAndFloors"
		| "furnishings"
		| "props"
		| "windows"
		| "upperRailing"
		| "colliders"
		| "recommendedSlots"
		| "rooms"
		| "terrains"
		| "vegetations"
		| "trees"
		| "buildingMeshes"
		| "skybox";

	export type ParsedItemKey = {
		category: ElementCategory;
		idx: number;
	};
}

export const HouseGeometryHelpers = {
	clampNum(v: number, fallback = 0): number {
		return Number.isFinite(v) ? Number(v.toFixed(3)) : fallback;
	},

	makeItemKey(cat: HouseGeometryHelpersTypes.ElementCategory, idx: number): string {
		return `${cat}:${idx}`;
	},

	parseItemKey(key: string): HouseGeometryHelpersTypes.ParsedItemKey | null {
		const parts = key.split(":");
		if (parts.length !== 2) return null;
		const idx = Number(parts[1]);
		if (!Number.isInteger(idx) || idx < 0) return null;
		return { category: parts[0] as HouseGeometryHelpersTypes.ElementCategory, idx };
	},

	getItemLayerId(
		bundle: HouseLoaderTypes.LoadedHouseBundle,
		cat: HouseGeometryHelpersTypes.ElementCategory,
		idx: number,
		layers: EditorCoreTypes.EditorLayerDef[],
	): string {
		const fallback =
			cat === "terrains" || cat === "buildingMeshes" || cat === "skybox"
				? "structure"
				: cat === "vegetations" || cat === "trees"
					? "furnishings"
					: EditorLayerUtils.defaultHouseLayerForCategory(cat);
		let rawLayer: string | undefined;
		if (cat === "rooms") rawLayer = bundle.meta.rooms[idx]?.layerId;
		else if (cat === "recommendedSlots") rawLayer = bundle.meta.recommendedSlots[idx]?.layerId;
		else if (cat === "colliders") rawLayer = bundle.geometry.colliders[idx]?.layerId;
		else if (cat === "windows") rawLayer = bundle.geometry.windows[idx]?.layerId;
		else if (cat === "props") rawLayer = bundle.geometry.props?.[idx]?.layerId;
		else if (cat === "terrains") rawLayer = bundle.geometry.terrains?.[idx]?.layerId;
		else if (cat === "vegetations") rawLayer = bundle.geometry.vegetations?.[idx]?.layerId;
		else if (cat === "trees") rawLayer = bundle.geometry.trees?.[idx]?.layerId;
		else if (cat === "buildingMeshes") rawLayer = bundle.geometry.buildingMeshes?.[idx]?.layerId;
		else if (cat === "skybox") rawLayer = "structure";
		else rawLayer = bundle.geometry[cat][idx]?.layerId;
		return EditorLayerUtils.resolveEffectiveLayerId(rawLayer, fallback, layers);
	},

	getItemWorldCenter(
		bundle: HouseLoaderTypes.LoadedHouseBundle,
		cat: HouseGeometryHelpersTypes.ElementCategory,
		idx: number,
	): THREE.Vector3 {
		if (cat === "colliders") {
			const c = bundle.geometry.colliders[idx];
			if (!c) return new THREE.Vector3();
			return new THREE.Vector3((c.minX + c.maxX) * 0.5, (c.minY + c.maxY) * 0.5, (c.minZ + c.maxZ) * 0.5);
		}
		if (cat === "recommendedSlots") {
			const s = bundle.meta.recommendedSlots[idx];
			return s ? new THREE.Vector3(s.position.x, s.position.y, s.position.z) : new THREE.Vector3();
		}
		if (cat === "rooms") {
			const r = bundle.meta.rooms[idx];
			if (!r) return new THREE.Vector3();
			return new THREE.Vector3((r.minX + r.maxX) * 0.5, (r.minY + r.maxY) * 0.5, (r.minZ + r.maxZ) * 0.5);
		}
		if (cat === "windows") {
			const w = bundle.geometry.windows[idx];
			return w ? new THREE.Vector3(w.pos[0], w.pos[1], w.pos[2]) : new THREE.Vector3();
		}
		if (cat === "props") {
			const p = bundle.geometry.props?.[idx];
			return p ? new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]) : new THREE.Vector3();
		}
		if (cat === "terrains") {
			const t = bundle.geometry.terrains?.[idx];
			return t ? new THREE.Vector3(t.pos[0], t.pos[1], t.pos[2]) : new THREE.Vector3();
		}
		if (cat === "vegetations") {
			const v = bundle.geometry.vegetations?.[idx];
			return v ? new THREE.Vector3(v.pos[0], v.pos[1], v.pos[2]) : new THREE.Vector3();
		}
		if (cat === "trees") {
			const tr = bundle.geometry.trees?.[idx];
			return tr ? new THREE.Vector3(tr.pos[0], tr.pos[1], tr.pos[2]) : new THREE.Vector3();
		}
		if (cat === "buildingMeshes") {
			const bm = bundle.geometry.buildingMeshes?.[idx];
			return bm ? new THREE.Vector3(bm.pos[0], bm.pos[1], bm.pos[2]) : new THREE.Vector3();
		}
		if (cat === "skybox") {
			const sb = bundle.geometry.skybox;
			return sb?.pos ? new THREE.Vector3(sb.pos[0], sb.pos[1], sb.pos[2]) : new THREE.Vector3(0, 14, 0);
		}
		const item = bundle.geometry[cat][idx];
		return item ? new THREE.Vector3(item.pos[0], item.pos[1], item.pos[2]) : new THREE.Vector3();
	},

	buildHierarchyItems(
		bundle: HouseLoaderTypes.LoadedHouseBundle,
		layers: EditorCoreTypes.EditorLayerDef[],
	): StudioUiTypes.HierarchyItem[] {
		const out: StudioUiTypes.HierarchyItem[] = [];
		const cats: Array<[HouseGeometryHelpersTypes.ElementCategory, string]> = [
			["terrains", "Terrain"],
			["vegetations", "Vegetation"],
			["trees", "Tree"],
			["buildingMeshes", "Building"],
			["walls", "Wall"],
			["ceilingsAndFloors", "Floor/Slab"],
			["windows", "Window"],
			["upperRailing", "Railing"],
			["furnishings", "Furniture"],
			["props", "3D Prop"],
			["colliders", "Collider"],
			["recommendedSlots", "Slot"],
			["rooms", "Room"],
			["skybox", "Skybox"],
		];
		for (const [cat, tLbl] of cats) {
			const count =
				cat === "rooms"
					? bundle.meta.rooms.length
					: cat === "recommendedSlots"
						? bundle.meta.recommendedSlots.length
						: cat === "props"
							? (bundle.geometry.props ?? []).length
							: cat === "terrains"
								? (bundle.geometry.terrains ?? []).length
								: cat === "vegetations"
									? (bundle.geometry.vegetations ?? []).length
									: cat === "trees"
										? (bundle.geometry.trees ?? []).length
										: cat === "buildingMeshes"
											? (bundle.geometry.buildingMeshes ?? []).length
											: cat === "skybox"
												? bundle.geometry.skybox
													? 1
													: 0
												: bundle.geometry[cat].length;
			for (let i = 0; i < count; i++) {
				const key = HouseGeometryHelpers.makeItemKey(cat, i);
				const layerId = HouseGeometryHelpers.getItemLayerId(bundle, cat, i, layers);
				const propList = bundle.geometry.props ?? [];
				const label =
					cat === "rooms"
						? bundle.meta.rooms[i].label ?? bundle.meta.rooms[i].id
						: cat === "recommendedSlots"
							? bundle.meta.recommendedSlots[i].label
							: cat === "windows"
								? bundle.geometry.windows[i].label ?? bundle.geometry.windows[i].id ?? `Window #${i + 1}`
								: cat === "props"
									? propList[i]?.label ?? propList[i]?.id ?? `${propList[i]?.partId ?? "Prop"} #${i + 1}`
									: cat === "terrains"
										? bundle.geometry.terrains?.[i]?.label ??
											bundle.geometry.terrains?.[i]?.id ??
											`Terrain #${i + 1}`
										: cat === "vegetations"
											? `${bundle.geometry.vegetations?.[i]?.label ?? `Veg #${i + 1}`} [${
													bundle.geometry.vegetations?.[i]?.mode
												}]`
											: cat === "trees"
												? `${bundle.geometry.trees?.[i]?.label ?? `Tree #${i + 1}`} [${
														bundle.geometry.trees?.[i]?.mode
													}]`
												: cat === "buildingMeshes"
													? `${bundle.geometry.buildingMeshes?.[i]?.label ?? `Bldg #${i + 1}`} [${
															bundle.geometry.buildingMeshes?.[i]?.meshClass
														}]`
													: cat === "skybox"
														? `Skybox (${bundle.geometry.skybox?.enabled ? "ON" : "OFF"})`
														: cat === "colliders"
															? `${bundle.geometry.colliders[i].label ?? `Collider #${i + 1}`}${
																	bundle.geometry.colliders[i].enabled === false ? " (OFF)" : ""
																}`
															: bundle.geometry[cat][i].label ??
																bundle.geometry[cat][i].id ??
																`${tLbl} #${i + 1}`;
				out.push({ key, label, typeLabel: tLbl, layerId });
			}
		}
		return out;
	},

	migrateBundleLayerIds(
		draft: HouseLoaderTypes.LoadedHouseBundle,
		oldId: string,
		newId: string,
	): void {
		const cats: Array<"walls" | "ceilingsAndFloors" | "furnishings" | "upperRailing"> = [
			"walls",
			"ceilingsAndFloors",
			"furnishings",
			"upperRailing",
		];
		for (const c of cats) {
			for (const el of draft.geometry[c]) {
				if ((el.layerId ?? EditorLayerUtils.defaultHouseLayerForCategory(c)) === oldId) {
					el.layerId = newId;
				}
			}
		}
		for (const p of draft.geometry.props ?? []) {
			if ((p.layerId ?? "furnishings") === oldId) p.layerId = newId;
		}
		for (const t of draft.geometry.terrains ?? []) {
			if ((t.layerId ?? "structure") === oldId) t.layerId = newId;
		}
		for (const v of draft.geometry.vegetations ?? []) {
			if ((v.layerId ?? "furnishings") === oldId) v.layerId = newId;
		}
		for (const tr of draft.geometry.trees ?? []) {
			if ((tr.layerId ?? "furnishings") === oldId) tr.layerId = newId;
		}
		for (const bm of draft.geometry.buildingMeshes ?? []) {
			if ((bm.layerId ?? "structure") === oldId) bm.layerId = newId;
		}
		for (const w of draft.geometry.windows) {
			if ((w.layerId ?? "openings") === oldId) w.layerId = newId;
		}
		for (const col of draft.geometry.colliders) {
			if ((col.layerId ?? "colliders") === oldId) col.layerId = newId;
		}
		for (const slot of draft.meta.recommendedSlots) {
			if ((slot.layerId ?? "slots") === oldId) slot.layerId = newId;
		}
		for (const rm of draft.meta.rooms) {
			if ((rm.layerId ?? "slots") === oldId) rm.layerId = newId;
		}
	},
};

