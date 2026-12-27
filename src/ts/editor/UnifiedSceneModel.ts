import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { UnifiedSceneModelTypes } from "./UnifiedSceneModelTypes";

function round3(v: number): number {
	return Number(v.toFixed(3));
}

function makeTransformComponent(
	pos: [number, number, number],
	rotDeg: [number, number, number],
	scale: [number, number, number] = [1, 1, 1],
): UnifiedSceneModelTypes.UnifiedComponentRecord {
	return {
		type: "Transform",
		props: {
			posX: round3(pos[0]),
			posY: round3(pos[1]),
			posZ: round3(pos[2]),
			rotX: round3(rotDeg[0]),
			rotY: round3(rotDeg[1]),
			rotZ: round3(rotDeg[2]),
			scaleX: round3(scale[0]),
			scaleY: round3(scale[1]),
			scaleZ: round3(scale[2]),
		},
	};
}

function readTransformFromComponents(
	components: UnifiedSceneModelTypes.UnifiedComponentRecord[],
): {
	pos: [number, number, number];
	rotDeg: [number, number, number];
	scale: [number, number, number];
} | null {
	const t = components.find((c) => c.type === "Transform");
	if (!t) return null;
	return {
		pos: [Number(t.props.posX ?? 0), Number(t.props.posY ?? 0), Number(t.props.posZ ?? 0)],
		rotDeg: [Number(t.props.rotX ?? 0), Number(t.props.rotY ?? 0), Number(t.props.rotZ ?? 0)],
		scale: [
			Math.max(0.01, Number(t.props.scaleX ?? 1)),
			Math.max(0.01, Number(t.props.scaleY ?? 1)),
			Math.max(0.01, Number(t.props.scaleZ ?? 1)),
		],
	};
}

export const UnifiedSceneModel = {
	extractFromMap(bundle: HouseLoaderTypes.LoadedHouseBundle): UnifiedSceneModelTypes.UnifiedEntity[] {
		const out: UnifiedSceneModelTypes.UnifiedEntity[] = [];
		const geo = bundle.geometry;

		const pushBoxCategory = (
			list: HouseLoaderTypes.HouseBoxElement[],
			catPrefix: string,
			kind: UnifiedSceneModelTypes.UnifiedObjectKind,
			defaultLayer: string,
		) => {
			list.forEach((box, idx) => {
				const key = `${catPrefix}:${idx}`;
				const rotDeg = RotationDegreesUtils.resolveEulerDegrees(box.rotDeg, box.rot, box.rotY);
				const components: UnifiedSceneModelTypes.UnifiedComponentRecord[] = [
					makeTransformComponent(box.pos, rotDeg, box.scale ?? [1, 1, 1]),
					{
						type: "Mesh",
						props: {
							shape: "box",
							material: box.material,
							width: round3(box.size[0]),
							height: round3(box.size[1]),
							depth: round3(box.size[2]),
							castShadow: box.castShadow !== false,
						},
					},
				];
				if (box.mount) {
					components.push({ type: "MountSurface", props: { enabled: true } });
				}
				if (box.collider) {
					components.push({
						type: "Collider",
						props: {
							enabled: box.collider.enabled,
							isTrigger: Boolean(box.collider.isTrigger),
							sizeX: round3(box.collider.size?.[0] ?? box.size[0]),
							sizeY: round3(box.collider.size?.[1] ?? box.size[1]),
							sizeZ: round3(box.collider.size?.[2] ?? box.size[2]),
							offsetX: round3(box.collider.offset?.[0] ?? 0),
							offsetY: round3(box.collider.offset?.[1] ?? 0),
							offsetZ: round3(box.collider.offset?.[2] ?? 0),
						},
					});
				}
				if (box.interactable) {
					components.push({
						type: "Interactable",
						props: {
							enabled: box.interactable.enabled,
							label: box.interactable.label ?? "",
							outlineColor: box.interactable.outlineColor ?? "#ffffff",
							routineId: box.interactable.routineId ?? box.routineId ?? "",
						},
					});
				}
				out.push({
					key,
					id: box.id ?? `${catPrefix}_${idx}`,
					label: box.label ?? box.id ?? `${kind} #${idx + 1}`,
					description: `Map ${kind} element`,
					objectKind: kind,
					layerId: box.layerId ?? defaultLayer,
					parentId: null,
					components,
				});
			});
		};

		pushBoxCategory(geo.walls, "walls", "wall", "structure");
		pushBoxCategory(geo.ceilingsAndFloors, "ceilingsAndFloors", "floor", "structure");
		pushBoxCategory(geo.upperRailing, "upperRailing", "railing", "structure");
		pushBoxCategory(geo.furnishings, "furnishings", "furnishing", "furnishings");

		(geo.props ?? []).forEach((prop, idx) => {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(prop.rotDeg);
			const components: UnifiedSceneModelTypes.UnifiedComponentRecord[] = [
				makeTransformComponent(prop.pos, rotDeg, prop.scale ?? [1, 1, 1]),
				{
					type: "Part",
					props: {
						partId: prop.partId,
						castShadow: prop.castShadow !== false,
					},
				},
			];
			if (prop.colliderEnabled !== false) {
				components.push({
					type: "Collider",
					props: {
						enabled: true,
						isTrigger: false,
						sizeX: 1,
						sizeY: 1,
						sizeZ: 1,
						offsetX: 0,
						offsetY: 0,
						offsetZ: 0,
					},
				});
			}
			if (prop.mount) {
				components.push({ type: "MountSurface", props: { enabled: true } });
			}
			if (prop.interactable || prop.routineId) {
				components.push({
					type: "Interactable",
					props: {
						enabled: prop.interactable?.enabled ?? true,
						label: prop.interactable?.label ?? prop.label ?? prop.id,
						outlineColor: prop.interactable?.outlineColor ?? "#ffffff",
						routineId: prop.interactable?.routineId ?? prop.routineId ?? "",
					},
				});
			}
			out.push({
				key: `props:${idx}`,
				id: prop.id,
				label: prop.label ?? prop.id,
				description: `Placed part "${prop.partId}"`,
				objectKind: "prop",
				layerId: prop.layerId ?? "props",
				parentId: null,
				components,
			});
		});

		(geo.windows ?? []).forEach((win, idx) => {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(win.rotDeg, win.rot, win.rotY);
			const components: UnifiedSceneModelTypes.UnifiedComponentRecord[] = [
				makeTransformComponent(win.pos, rotDeg, win.scale ?? [1, 1, 1]),
				{
					type: "Mesh",
					props: {
						shape: "window_frame",
						material: "windowGlass",
						width: round3(win.width ?? 1.36),
						height: round3(win.height ?? 1.36),
						depth: 0.2,
						castShadow: true,
					},
				},
			];
			if (win.interactable) {
				components.push({
					type: "Interactable",
					props: {
						enabled: win.interactable.enabled,
						label: win.interactable.label ?? "",
						outlineColor: win.interactable.outlineColor ?? "#ffffff",
						routineId: win.interactable.routineId ?? "",
					},
				});
			}
			out.push({
				key: `windows:${idx}`,
				id: win.id ?? `window_${idx}`,
				label: win.label ?? win.id ?? `Window #${idx + 1}`,
				description: "Map window frame",
				objectKind: "window",
				layerId: win.layerId ?? "structure",
				parentId: null,
				components,
			});
		});

		(geo.terrains ?? []).forEach((terr, idx) => {
			out.push({
				key: `terrains:${idx}`,
				id: terr.id,
				label: terr.label ?? terr.id,
				description: "Deformable terrain heightfield",
				objectKind: "terrain",
				layerId: terr.layerId ?? "structure",
				parentId: null,
				components: [
					makeTransformComponent(terr.pos, [0, 0, 0], [1, 1, 1]),
					{
						type: "Terrain",
						props: {
							width: terr.width,
							depth: terr.depth,
							resolutionX: terr.resolutionX,
							resolutionZ: terr.resolutionZ,
							textureId: terr.paintBaseTextureId,
							wrapMode: terr.wrapMode,
						},
					},
					...(terr.mount ? [{ type: "MountSurface" as const, props: { enabled: true } }] : []),
				],
			});
		});

		(geo.trees ?? []).forEach((tree, idx) => {
			out.push({
				key: `trees:${idx}`,
				id: tree.id,
				label: tree.label ?? tree.id,
				description: `Tree (${tree.mode})`,
				objectKind: "tree",
				layerId: tree.layerId ?? "props",
				parentId: null,
				components: [
					makeTransformComponent(tree.pos, tree.rotDeg ?? [0, 0, 0], tree.scale ?? [1, 1, 1]),
					{
						type: "Tree",
						props: {
							mode: tree.mode,
							trunkHeight: tree.trunkHeight,
							trunkRadius: tree.trunkRadius,
							canopyRadius: tree.canopyRadius,
						},
					},
				],
			});
		});

		(geo.vegetations ?? []).forEach((veg, idx) => {
			out.push({
				key: `vegetations:${idx}`,
				id: veg.id,
				label: veg.label ?? veg.id,
				description: `Vegetation (${veg.mode})`,
				objectKind: "vegetation",
				layerId: veg.layerId ?? "furnishings",
				parentId: null,
				components: [
					makeTransformComponent(veg.pos, [0, 0, 0], [1, 1, 1]),
					{
						type: "Vegetation",
						props: {
							preset: veg.mode,
							count: veg.count,
						},
					},
				],
			});
		});

		(geo.buildingMeshes ?? []).forEach((bm, idx) => {
			out.push({
				key: `buildingMeshes:${idx}`,
				id: bm.id,
				label: bm.label ?? bm.id,
				description: `Building Mesh (${bm.meshClass})`,
				objectKind: "buildingMesh",
				layerId: bm.layerId ?? "structure",
				parentId: null,
				components: [
					makeTransformComponent(bm.pos, bm.rotDeg ?? [0, 0, 0], bm.scale ?? [1, 1, 1]),
					{
						type: "Mesh",
						props: {
							shape: bm.meshClass,
							material: bm.materialId ?? "plaster",
							width: 1,
							height: 1,
							depth: 1,
							castShadow: true,
						},
					},
				],
			});
		});

		(geo.colliders ?? []).forEach((col, idx) => {
			const cx = (col.minX + col.maxX) * 0.5;
			const cy = (col.minY + col.maxY) * 0.5;
			const cz = (col.minZ + col.maxZ) * 0.5;
			const sx = Math.max(0.05, col.maxX - col.minX);
			const sy = Math.max(0.05, col.maxY - col.minY);
			const sz = Math.max(0.05, col.maxZ - col.minZ);
			const colId = col.id ?? `collider_${idx}`;
			out.push({
				key: `colliders:${idx}`,
				id: colId,
				label: col.label ?? colId,
				description: "Standalone map collider volume",
				objectKind: "collider",
				layerId: col.layerId ?? "colliders",
				parentId: null,
				components: [
					makeTransformComponent([cx, cy, cz], col.rotDeg ?? [0, 0, 0], [1, 1, 1]),
					{
						type: "Collider",
						props: {
							enabled: col.enabled !== false,
							isTrigger: false,
							sizeX: round3(sx),
							sizeY: round3(sy),
							sizeZ: round3(sz),
							offsetX: 0,
							offsetY: 0,
							offsetZ: 0,
						},
					},
				],
			});
		});

		if (geo.skybox) {
			out.push({
				key: "skybox:0",
				id: "skybox",
				label: "Map Skybox",
				description: "Resizable environment skybox",
				objectKind: "skybox",
				layerId: "structure",
				parentId: null,
				components: [
					makeTransformComponent(geo.skybox.pos ?? [0, 0, 0], [0, 0, 0], [1, 1, 1]),
					{
						type: "Skybox",
						props: {
							enabled: geo.skybox.enabled,
							sizeX: geo.skybox.size[0],
							sizeY: geo.skybox.size[1],
							sizeZ: geo.skybox.size[2],
							textureId: geo.skybox.textureId ?? "",
							dayTopColor: geo.skybox.dayTopColor,
							nightTopColor: geo.skybox.nightTopColor,
						},
					},
				],
			});
		}

		(bundle.meta.recommendedSlots ?? []).forEach((slot, idx) => {
			out.push({
				key: `recommendedSlots:${idx}`,
				id: slot.id,
				label: slot.label,
				description: `Mount slot (${slot.kind}) in ${slot.room}`,
				objectKind: "slot",
				layerId: slot.layerId ?? "slots",
				parentId: null,
				components: [
					makeTransformComponent(
						[slot.position.x, slot.position.y, slot.position.z],
						[0, 0, 0],
						[1, 1, 1],
					),
					{
						type: "MountSlot",
						props: {
							kind: slot.kind,
							room: slot.room,
							hintSubType: slot.hintSubType,
						},
					},
				],
			});
		});

		(bundle.meta.rooms ?? []).forEach((rm, idx) => {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(rm.rotDeg, undefined, rm.rotY);
			const cx = (rm.minX + rm.maxX) * 0.5;
			const cy = (rm.minY + rm.maxY) * 0.5;
			const cz = (rm.minZ + rm.maxZ) * 0.5;
			out.push({
				key: `rooms:${idx}`,
				id: rm.id,
				label: rm.label ?? rm.id,
				description: "Room volume bounds",
				objectKind: "room",
				layerId: rm.layerId ?? "rooms",
				parentId: null,
				components: [
					makeTransformComponent([cx, cy, cz], rotDeg, [1, 1, 1]),
					{
						type: "RoomVolume",
						props: {
							sizeX: round3(rm.maxX - rm.minX),
							sizeY: round3(rm.maxY - rm.minY),
							sizeZ: round3(rm.maxZ - rm.minZ),
						},
					},
				],
			});
		});

		return out;
	},

	applyToMap(
		bundle: HouseLoaderTypes.LoadedHouseBundle,
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
	): HouseLoaderTypes.LoadedHouseBundle {
		const next = structuredClone(bundle);
		const byKey = new Map<string, UnifiedSceneModelTypes.UnifiedEntity>();
		for (const ent of entities) {
			byKey.set(ent.key, ent);
		}

		const applyBoxList = (list: HouseLoaderTypes.HouseBoxElement[], prefix: string) => {
			list.forEach((box, idx) => {
				const ent = byKey.get(`${prefix}:${idx}`);
				if (!ent) return;
				box.id = ent.id;
				box.label = ent.label;
				box.layerId = ent.layerId;
				const tr = readTransformFromComponents(ent.components);
				if (tr) {
					box.pos = tr.pos;
					box.rotDeg = tr.rotDeg;
					box.rotY = RotationDegreesUtils.degToRad(tr.rotDeg[1]);
					box.scale = tr.scale;
				}
				const meshComp = ent.components.find((c) => c.type === "Mesh");
				if (meshComp) {
					box.material = String(meshComp.props.material ?? box.material);
					box.size = [
						Math.max(0.05, Number(meshComp.props.width ?? box.size[0])),
						Math.max(0.05, Number(meshComp.props.height ?? box.size[1])),
						Math.max(0.05, Number(meshComp.props.depth ?? box.size[2])),
					];
					box.castShadow = Boolean(meshComp.props.castShadow ?? true);
				}
				const mountComp = ent.components.find((c) => c.type === "MountSurface");
				box.mount = mountComp ? Boolean(mountComp.props.enabled ?? true) : false;

				const colComp = ent.components.find((c) => c.type === "Collider");
				if (colComp) {
					box.collider = {
						enabled: Boolean(colComp.props.enabled ?? true),
						isTrigger: Boolean(colComp.props.isTrigger ?? false),
						size: [
							Math.max(0.02, Number(colComp.props.sizeX ?? box.size[0])),
							Math.max(0.02, Number(colComp.props.sizeY ?? box.size[1])),
							Math.max(0.02, Number(colComp.props.sizeZ ?? box.size[2])),
						],
						offset: [
							Number(colComp.props.offsetX ?? 0),
							Number(colComp.props.offsetY ?? 0),
							Number(colComp.props.offsetZ ?? 0),
						],
					};
				} else {
					delete box.collider;
				}

				const intComp = ent.components.find((c) => c.type === "Interactable");
				if (intComp) {
					box.interactable = {
						enabled: Boolean(intComp.props.enabled ?? true),
						label: String(intComp.props.label ?? ""),
						outlineColor: String(intComp.props.outlineColor ?? "#ffffff"),
						routineId: String(intComp.props.routineId ?? ""),
					};
				} else {
					delete box.interactable;
				}
			});
		};

		applyBoxList(next.geometry.walls, "walls");
		applyBoxList(next.geometry.ceilingsAndFloors, "ceilingsAndFloors");
		applyBoxList(next.geometry.upperRailing, "upperRailing");
		applyBoxList(next.geometry.furnishings, "furnishings");

		(next.geometry.props ?? []).forEach((prop, idx) => {
			const ent = byKey.get(`props:${idx}`);
			if (!ent) return;
			prop.id = ent.id;
			prop.label = ent.label;
			prop.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				prop.pos = tr.pos;
				prop.rotDeg = tr.rotDeg;
				prop.scale = tr.scale;
			}
			const partComp = ent.components.find((c) => c.type === "Part");
			if (partComp) {
				prop.partId = String(partComp.props.partId ?? prop.partId);
				prop.castShadow = Boolean(partComp.props.castShadow ?? true);
			}
			const colComp = ent.components.find((c) => c.type === "Collider");
			prop.colliderEnabled = colComp ? Boolean(colComp.props.enabled ?? true) : false;
			const mountComp = ent.components.find((c) => c.type === "MountSurface");
			prop.mount = mountComp ? Boolean(mountComp.props.enabled ?? true) : false;
			const intComp = ent.components.find((c) => c.type === "Interactable");
			if (intComp) {
				prop.interactable = {
					enabled: Boolean(intComp.props.enabled ?? true),
					label: String(intComp.props.label ?? ""),
					outlineColor: String(intComp.props.outlineColor ?? "#ffffff"),
					routineId: String(intComp.props.routineId ?? ""),
				};
				prop.routineId = String(intComp.props.routineId ?? "");
			} else {
				delete prop.interactable;
				delete prop.routineId;
			}
		});

		(next.geometry.windows ?? []).forEach((win, idx) => {
			const ent = byKey.get(`windows:${idx}`);
			if (!ent) return;
			win.id = ent.id;
			win.label = ent.label;
			win.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				win.pos = tr.pos;
				win.rotDeg = tr.rotDeg;
				win.rotY = RotationDegreesUtils.degToRad(tr.rotDeg[1]);
				win.scale = tr.scale;
			}
			const intComp = ent.components.find((c) => c.type === "Interactable");
			if (intComp) {
				win.interactable = {
					enabled: Boolean(intComp.props.enabled ?? true),
					label: String(intComp.props.label ?? ""),
					outlineColor: String(intComp.props.outlineColor ?? "#ffffff"),
					routineId: String(intComp.props.routineId ?? ""),
				};
			} else {
				delete win.interactable;
			}
		});

		(next.geometry.terrains ?? []).forEach((terr, idx) => {
			const ent = byKey.get(`terrains:${idx}`);
			if (!ent) return;
			terr.id = ent.id;
			terr.label = ent.label;
			terr.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) terr.pos = tr.pos;
			const tComp = ent.components.find((c) => c.type === "Terrain");
			if (tComp) {
				terr.width = Math.max(2, Number(tComp.props.width ?? terr.width));
				terr.depth = Math.max(2, Number(tComp.props.depth ?? terr.depth));
				terr.paintBaseTextureId = String(tComp.props.textureId ?? terr.paintBaseTextureId);
				terr.wrapMode = String(tComp.props.wrapMode ?? terr.wrapMode) as "tile_uniform" | "stretch";
			}
			const mountComp = ent.components.find((c) => c.type === "MountSurface");
			terr.mount = mountComp ? Boolean(mountComp.props.enabled ?? true) : false;
		});

		(next.geometry.trees ?? []).forEach((tree, idx) => {
			const ent = byKey.get(`trees:${idx}`);
			if (!ent) return;
			tree.id = ent.id;
			tree.label = ent.label;
			tree.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				tree.pos = tr.pos;
				tree.rotDeg = tr.rotDeg;
				tree.scale = tr.scale;
			}
			const treeComp = ent.components.find((c) => c.type === "Tree");
			if (treeComp) {
				const rawMode = String(treeComp.props.mode ?? tree.mode);
				tree.mode = (rawMode === "distant_crossed" || rawMode === "crossed_planes" ? "distant_crossed" : "local_mesh");
				tree.trunkHeight = Math.max(0.5, Number(treeComp.props.trunkHeight ?? tree.trunkHeight));
				tree.trunkRadius = Math.max(0.05, Number(treeComp.props.trunkRadius ?? tree.trunkRadius));
				tree.canopyRadius = Math.max(0.2, Number(treeComp.props.canopyRadius ?? tree.canopyRadius));
			}
		});

		(next.geometry.vegetations ?? []).forEach((veg, idx) => {
			const ent = byKey.get(`vegetations:${idx}`);
			if (!ent) return;
			veg.id = ent.id;
			veg.label = ent.label;
			veg.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) veg.pos = tr.pos;
			const vegComp = ent.components.find((c) => c.type === "Vegetation");
			if (vegComp) {
				const m = String(vegComp.props.preset ?? veg.mode);
				veg.mode = m === "billboard" ? "billboard" : "crossed_planes";
				veg.count = Math.max(1, Math.round(Number(vegComp.props.count ?? veg.count)));
			}
		});

		(next.geometry.buildingMeshes ?? []).forEach((bm, idx) => {
			const ent = byKey.get(`buildingMeshes:${idx}`);
			if (!ent) return;
			bm.id = ent.id;
			bm.label = ent.label;
			bm.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				bm.pos = tr.pos;
				bm.rotDeg = tr.rotDeg;
				bm.scale = tr.scale;
			}
			const meshComp = ent.components.find((c) => c.type === "Mesh");
			if (meshComp) {
				bm.materialId = String(meshComp.props.material ?? bm.materialId);
			}
		});

		(next.geometry.colliders ?? []).forEach((col, idx) => {
			const ent = byKey.get(`colliders:${idx}`);
			if (!ent) return;
			col.id = ent.id;
			col.label = ent.label;
			col.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			const colComp = ent.components.find((c) => c.type === "Collider");
			const sx = Math.max(0.05, Number(colComp?.props.sizeX ?? col.maxX - col.minX));
			const sy = Math.max(0.05, Number(colComp?.props.sizeY ?? col.maxY - col.minY));
			const sz = Math.max(0.05, Number(colComp?.props.sizeZ ?? col.maxZ - col.minZ));
			const cx = tr ? tr.pos[0] : (col.minX + col.maxX) * 0.5;
			const cy = tr ? tr.pos[1] : (col.minY + col.maxY) * 0.5;
			const cz = tr ? tr.pos[2] : (col.minZ + col.maxZ) * 0.5;
			col.minX = round3(cx - sx * 0.5);
			col.maxX = round3(cx + sx * 0.5);
			col.minY = round3(cy - sy * 0.5);
			col.maxY = round3(cy + sy * 0.5);
			col.minZ = round3(cz - sz * 0.5);
			col.maxZ = round3(cz + sz * 0.5);
			if (tr) {
				col.rotDeg = tr.rotDeg;
				col.rotY = RotationDegreesUtils.degToRad(tr.rotDeg[1]);
			}
			if (colComp) {
				col.enabled = Boolean(colComp.props.enabled ?? true);
			}
		});

		if (next.geometry.skybox) {
			const ent = byKey.get("skybox:0");
			if (ent) {
				const tr = readTransformFromComponents(ent.components);
				if (tr) next.geometry.skybox.pos = tr.pos;
				const sbComp = ent.components.find((c) => c.type === "Skybox");
				if (sbComp) {
					next.geometry.skybox.enabled = Boolean(sbComp.props.enabled ?? true);
					next.geometry.skybox.size = [
						Math.max(20, Number(sbComp.props.sizeX ?? next.geometry.skybox.size[0])),
						Math.max(20, Number(sbComp.props.sizeY ?? next.geometry.skybox.size[1])),
						Math.max(20, Number(sbComp.props.sizeZ ?? next.geometry.skybox.size[2])),
					];
					next.geometry.skybox.textureId = String(sbComp.props.textureId ?? "");
				}
			}
		}

		(next.meta.rooms ?? []).forEach((rm, idx) => {
			const ent = byKey.get(`rooms:${idx}`);
			if (!ent) return;
			rm.id = ent.id;
			rm.label = ent.label;
			rm.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			const rmComp = ent.components.find((c) => c.type === "RoomVolume");
			const sx = Math.max(0.2, Number(rmComp?.props.sizeX ?? rm.maxX - rm.minX));
			const sy = Math.max(0.2, Number(rmComp?.props.sizeY ?? rm.maxY - rm.minY));
			const sz = Math.max(0.2, Number(rmComp?.props.sizeZ ?? rm.maxZ - rm.minZ));
			const cx = tr ? tr.pos[0] : (rm.minX + rm.maxX) * 0.5;
			const cy = tr ? tr.pos[1] : (rm.minY + rm.maxY) * 0.5;
			const cz = tr ? tr.pos[2] : (rm.minZ + rm.maxZ) * 0.5;
			rm.minX = round3(cx - sx * 0.5);
			rm.maxX = round3(cx + sx * 0.5);
			rm.minY = round3(cy - sy * 0.5);
			rm.maxY = round3(cy + sy * 0.5);
			rm.minZ = round3(cz - sz * 0.5);
			rm.maxZ = round3(cz + sz * 0.5);
			if (tr) rm.rotDeg = tr.rotDeg;
		});

		(next.meta.recommendedSlots ?? []).forEach((slot, idx) => {
			const ent = byKey.get(`recommendedSlots:${idx}`);
			if (!ent) return;
			slot.id = ent.id;
			slot.label = ent.label;
			slot.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				slot.position = { x: tr.pos[0], y: tr.pos[1], z: tr.pos[2] };
			}
			const msComp = ent.components.find((c) => c.type === "MountSlot");
			if (msComp) {
				slot.kind = String(msComp.props.kind ?? slot.kind) as typeof slot.kind;
				slot.room = String(msComp.props.room ?? slot.room);
				slot.hintSubType = String(msComp.props.hintSubType ?? slot.hintSubType);
			}
		});

		return next;
	},

	extractFromPart(
		meta: PartCatalogLoaderTypes.PartMetadataFile,
		geo: PartCatalogLoaderTypes.FixtureGeometryDefinition,
	): UnifiedSceneModelTypes.UnifiedEntity[] {
		const out: UnifiedSceneModelTypes.UnifiedEntity[] = [];
		geo.elements.forEach((el, idx) => {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(el.rotDeg, el.rot);
			const size = el.size ?? [el.radius ?? 0.1, el.height ?? el.radius ?? 0.1, el.radius ?? 0.1];
			out.push({
				key: `elements:${idx}`,
				id: el.id ?? `element_${idx}`,
				label: el.label ?? el.id ?? `Element #${idx + 1}`,
				description: `Part primitive (${el.shape})`,
				objectKind: "partElement",
				layerId: el.layerId ?? "geometry",
				parentId: meta.id,
				components: [
					makeTransformComponent(el.pos ?? [0, 0, 0], rotDeg, el.scale ?? [1, 1, 1]),
					{
						type: "Mesh",
						props: {
							shape: el.shape,
							material: el.material,
							width: round3(size[0]),
							height: round3(size[1]),
							depth: round3(size[2]),
							castShadow: el.castShadow !== false,
						},
					},
				],
			});
		});

		(geo.subparts ?? []).forEach((sub, idx) => {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(sub.rotDeg, sub.rot);
			const comps: UnifiedSceneModelTypes.UnifiedComponentRecord[] = [
				makeTransformComponent(sub.pos ?? [0, 0, 0], rotDeg, sub.scale ?? [1, 1, 1]),
				{
					type: "Subpart",
					props: {
						template: sub.template,
						signalBindingIn: sub.signalBindingIn ?? "",
						signalBindingOut: sub.signalBindingOut ?? "",
					},
				},
			];
			if (sub.template === "light_source") {
				comps.push({
					type: "Light",
					props: {
						lightType: String(sub.templateArgs?.lightType ?? "point"),
						color: String(sub.templateArgs?.lightColor ?? "#ffcb80"),
						intensity: Number(sub.templateArgs?.intensity ?? 2.0),
						distance: Number(sub.templateArgs?.distance ?? 8.0),
						watts: Number(sub.templateArgs?.watts ?? 60),
					},
				});
			}
			if (sub.interactable) {
				comps.push({
					type: "Interactable",
					props: {
						enabled: sub.interactable.enabled,
						label: sub.interactable.label ?? "",
						outlineColor: sub.interactable.outlineColor ?? "#ffffff",
						routineId: sub.interactable.routineId ?? "",
					},
				});
			}
			const subId = sub.id ?? `subpart_${idx}`;
			out.push({
				key: `subparts:${idx}`,
				id: subId,
				label: sub.label ?? subId,
				description: `Subpart (${sub.template})`,
				objectKind: "subpart",
				layerId: sub.layerId ?? "subparts",
				parentId: meta.id,
				components: comps,
			});
		});

		(geo.colliders ?? []).forEach((col, idx) => {
			const colId = col.id ?? `part_collider_${idx}`;
			out.push({
				key: `partColliders:${idx}`,
				id: colId,
				label: col.label ?? colId,
				description: "Part local collider",
				objectKind: "collider",
				layerId: "colliders",
				parentId: meta.id,
				components: [
					makeTransformComponent(col.pos ?? [0, 0, 0], col.rotDeg ?? [0, 0, 0], [1, 1, 1]),
					{
						type: "Collider",
						props: {
							enabled: col.enabled !== false,
							isTrigger: false,
							sizeX: round3(col.size[0]),
							sizeY: round3(col.size[1]),
							sizeZ: round3(col.size[2]),
							offsetX: 0,
							offsetY: 0,
							offsetZ: 0,
						},
					},
				],
			});
		});

		return out;
	},

	applyToPart(
		meta: PartCatalogLoaderTypes.PartMetadataFile,
		geo: PartCatalogLoaderTypes.FixtureGeometryDefinition,
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
	): {
		meta: PartCatalogLoaderTypes.PartMetadataFile;
		geometry: PartCatalogLoaderTypes.FixtureGeometryDefinition;
	} {
		const nextMeta = structuredClone(meta);
		const nextGeo = structuredClone(geo);
		const byKey = new Map<string, UnifiedSceneModelTypes.UnifiedEntity>();
		for (const ent of entities) {
			byKey.set(ent.key, ent);
		}

		nextGeo.elements.forEach((el, idx) => {
			const ent = byKey.get(`elements:${idx}`);
			if (!ent) return;
			el.id = ent.id;
			el.label = ent.label;
			el.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				el.pos = tr.pos;
				el.rotDeg = tr.rotDeg;
				el.scale = tr.scale;
			}
			const meshComp = ent.components.find((c) => c.type === "Mesh");
			if (meshComp) {
				el.material = String(meshComp.props.material ?? el.material);
				el.castShadow = Boolean(meshComp.props.castShadow ?? true);
				if (el.size) {
					el.size = [
						Math.max(0.01, Number(meshComp.props.width ?? el.size[0])),
						Math.max(0.01, Number(meshComp.props.height ?? el.size[1])),
						Math.max(0.01, Number(meshComp.props.depth ?? el.size[2])),
					];
				}
			}
		});

		(nextGeo.subparts ?? []).forEach((sub, idx) => {
			const ent = byKey.get(`subparts:${idx}`);
			if (!ent) return;
			sub.id = ent.id;
			sub.label = ent.label;
			sub.layerId = ent.layerId;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				sub.pos = tr.pos;
				sub.rotDeg = tr.rotDeg;
				sub.scale = tr.scale;
			}
			const subComp = ent.components.find((c) => c.type === "Subpart");
			if (subComp) {
				sub.signalBindingIn = String(subComp.props.signalBindingIn ?? sub.signalBindingIn ?? "");
				sub.signalBindingOut = String(subComp.props.signalBindingOut ?? sub.signalBindingOut ?? "");
			}
			const lightComp = ent.components.find((c) => c.type === "Light");
			if (lightComp && sub.template === "light_source") {
				sub.templateArgs = {
					...(sub.templateArgs ?? {}),
					lightType: String(lightComp.props.lightType ?? "point") as PartCatalogLoaderTypes.LightEmitterKind,
					lightColor: String(lightComp.props.color ?? "#ffcb80"),
					intensity: Number(lightComp.props.intensity ?? 2.0),
					distance: Number(lightComp.props.distance ?? 8.0),
					watts: Number(lightComp.props.watts ?? 60),
				};
			}
			const intComp = ent.components.find((c) => c.type === "Interactable");
			if (intComp) {
				sub.interactable = {
					enabled: Boolean(intComp.props.enabled ?? true),
					label: String(intComp.props.label ?? ""),
					outlineColor: String(intComp.props.outlineColor ?? "#ffffff"),
					routineId: String(intComp.props.routineId ?? ""),
				};
			}
		});

		(nextGeo.colliders ?? []).forEach((col, idx) => {
			const ent = byKey.get(`partColliders:${idx}`);
			if (!ent) return;
			col.id = ent.id;
			col.label = ent.label;
			const tr = readTransformFromComponents(ent.components);
			if (tr) {
				col.pos = tr.pos;
				col.rotDeg = tr.rotDeg;
			}
			const colComp = ent.components.find((c) => c.type === "Collider");
			if (colComp) {
				col.enabled = Boolean(colComp.props.enabled ?? true);
				col.size = [
					Math.max(0.02, Number(colComp.props.sizeX ?? col.size[0])),
					Math.max(0.02, Number(colComp.props.sizeY ?? col.size[1])),
					Math.max(0.02, Number(colComp.props.sizeZ ?? col.size[2])),
				];
			}
		});

		return { meta: nextMeta, geometry: nextGeo };
	},

	extractFromMeshAsset(mesh: AssetLibraryTypes.MeshAssetDef): UnifiedSceneModelTypes.UnifiedEntity[] {
		const vCount = mesh.editableMesh?.vertices.length ?? 0;
		const fCount = mesh.editableMesh?.faces.length ?? 0;
		return [
			{
				key: `mesh:${mesh.id}`,
				id: mesh.id,
				label: mesh.name,
				description: `3D Mesh (${mesh.meshClass}, ${vCount}v / ${fCount}f)`,
				objectKind: "meshRoot",
				layerId: "geometry",
				parentId: null,
				components: [
					makeTransformComponent([0, 0, 0], [0, 0, 0], [1, 1, 1]),
					{
						type: "Mesh",
						props: {
							shape: mesh.meshClass,
							material: mesh.defaultMaterialId ?? "mat_plaster_interior",
							width: 1,
							height: 1,
							depth: 1,
							castShadow: true,
						},
					},
				],
			},
		];
	},
};
