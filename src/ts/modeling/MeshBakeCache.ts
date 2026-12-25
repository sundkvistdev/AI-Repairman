import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { CsgBooleanEngine } from "./CsgBooleanEngine";
import { MeshModelerCore } from "./MeshModelerCore";
import { MeshModelerTypes } from "./MeshModelerTypes";
import { ObjCodec } from "./ObjCodec";

export interface CachedBakedElementMesh {
	key: string;
	editableMesh: MeshModelerTypes.EditableMeshData;
	objData: string;
	positions: Float32Array;
	normals: Float32Array;
	uvs: Float32Array;
	triangleCount: number;
	groups: Array<{ start: number; count: number; materialIndex: number }>;
}

const bakedCache = new Map<string, CachedBakedElementMesh>();

function hashString(input: string): string {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(36);
}

function computeElementCacheKey(
	partId: string,
	elIndex: number,
	el: PartCatalogLoaderTypes.PartGeometryElement,
): string {
	if (el.shape === "baked_obj" && el.objData) {
		return `${partId}#${elIndex}#obj_${hashString(el.objData)}`;
	}
	const sig = JSON.stringify({
		shape: el.shape,
		size: el.size,
		radiusTop: el.radiusTop,
		radiusBottom: el.radiusBottom,
		height: el.height,
		segments: el.segments,
		radius: el.radius,
		editableMesh: el.editableMesh,
		csgRecipe: el.csgRecipe,
	});
	return `${partId}#${elIndex}#csg_${hashString(sig)}`;
}

export const MeshBakeCache = {
	clear(): void {
		bakedCache.clear();
	},

	getCachedCount(): number {
		return bakedCache.size;
	},

	buildEditableFromElement(
		el: PartCatalogLoaderTypes.PartGeometryElement,
		applyTransform = false,
	): MeshModelerTypes.EditableMeshData {
		let base: MeshModelerTypes.EditableMeshData;
		if (el.editableMesh) {
			base = MeshModelerCore.cloneMesh(el.editableMesh);
		} else if (el.shape === "baked_obj" && el.objData) {
			base = ObjCodec.parseFromObj(el.objData, el.label ?? el.id ?? "BakedPart");
		} else if (el.shape === "cylinder") {
			base = MeshModelerCore.createPrimitive({
				kind: "cylinder",
				radiusTop: el.radiusTop ?? 0.05,
				radiusBottom: el.radiusBottom ?? 0.05,
				height: el.height ?? 0.2,
				segments: el.segments ?? 12,
			});
		} else if (el.shape === "cone") {
			base = MeshModelerCore.createPrimitive({
				kind: "cone",
				radiusBottom: el.radiusBottom ?? el.radius ?? 0.3,
				height: el.height ?? 0.6,
				segments: el.segments ?? 12,
			});
		} else if (el.shape === "wedge") {
			base = MeshModelerCore.createPrimitive({
				kind: "wedge",
				size: el.size ?? [0.24, 0.2, 0.24],
			});
		} else if (el.shape === "dome") {
			base = MeshModelerCore.createPrimitive({
				kind: "sphere",
				radiusTop: el.radius ?? 0.16,
				segments: el.widthSegments ?? 12,
			});
		} else {
			base = MeshModelerCore.createPrimitive({
				kind: "box",
				size: el.size ?? [0.2, 0.2, 0.2],
			});
		}

		if (el.csgRecipe && el.csgRecipe.length > 0) {
			base = CsgBooleanEngine.applyCsgRecipe(base, el.csgRecipe, (objText, n) =>
				ObjCodec.parseFromObj(objText, n),
			);
		}

		if (applyTransform) {
			const rotDeg = RotationDegreesUtils.resolveEulerDegrees(el.rotDeg, el.rot);
			base = MeshModelerCore.transformMesh(base, el.pos ?? [0, 0, 0], rotDeg, el.scale ?? [1, 1, 1]);
		}

		return base;
	},

	buildEditableFromSubpart(
		node: PartCatalogLoaderTypes.PartSubpartNode,
		meshAssetResolver?: (assetId: string) => MeshModelerTypes.EditableMeshData | undefined,
	): MeshModelerTypes.EditableMeshData {
		const args = node.templateArgs ?? {};
		const directMesh = node.editableMesh ?? args.editableMesh;
		if (directMesh) {
			return MeshModelerCore.cloneMesh(directMesh);
		}
		const assetId = node.meshAssetId ?? args.meshAssetId;
		if (assetId && meshAssetResolver) {
			const resolved = meshAssetResolver(assetId);
			if (resolved) return MeshModelerCore.cloneMesh(resolved);
		}
		const shape = args.shape ?? (node.template === "indicator_bulb" ? "sphere" : "box");
		const size = args.size ?? (node.template === "rocker_switch" ? [0.056, 0.068, 0.022] : [0.16, 0.16, 0.04]);
		const r = args.radius ?? size[0] * 0.5;
		const h = args.height ?? size[1];
		if (shape === "sphere" || shape === "dome") {
			return MeshModelerCore.createPrimitive({
				kind: "sphere",
				radiusTop: r,
				segments: args.segments ?? 12,
			});
		}
		if (shape === "cylinder") {
			return MeshModelerCore.createPrimitive({
				kind: "cylinder",
				radiusTop: r,
				radiusBottom: r,
				height: h,
				segments: args.segments ?? 14,
			});
		}
		if (shape === "cone") {
			return MeshModelerCore.createPrimitive({
				kind: "cone",
				radiusBottom: r,
				height: h,
				segments: args.segments ?? 12,
			});
		}
		if (shape === "wedge") {
			return MeshModelerCore.createPrimitive({ kind: "wedge", size });
		}
		if (shape === "plane") {
			return MeshModelerCore.createPrimitive({ kind: "plane", size });
		}
		if (shape === "crossed_planes") {
			return MeshModelerCore.createPrimitive({ kind: "crossed_planes", size, segments: args.segments ?? 2 });
		}
		return MeshModelerCore.createPrimitive({ kind: "box", size });
	},

	bakeElement(
		partId: string,
		elIndex: number,
		el: PartCatalogLoaderTypes.PartGeometryElement,
	): CachedBakedElementMesh | null {
		const needsBake =
			Boolean(el.editableMesh) ||
			el.shape === "baked_obj" ||
			Boolean(el.csgRecipe && el.csgRecipe.length > 0) ||
			el.shape === "cone" ||
			el.shape === "wedge";
		if (!needsBake) {
			return null;
		}
		const key = computeElementCacheKey(partId, elIndex, el);
		const existing = bakedCache.get(key);
		if (existing) {
			return existing;
		}

		const editableMesh = MeshBakeCache.buildEditableFromElement(el, false);
		const objData = el.shape === "baked_obj" && el.objData ? el.objData : ObjCodec.serializeToObj(editableMesh, el.label ?? el.id ?? `${partId}_${elIndex}`);
		const arrays = ObjCodec.buildNormalizedMeshArrays(editableMesh);

		const entry: CachedBakedElementMesh = {
			key,
			editableMesh,
			objData,
			positions: arrays.positions,
			normals: arrays.normals,
			uvs: arrays.uvs,
			triangleCount: arrays.triangleCount,
			groups: arrays.groups,
		};
		bakedCache.set(key, entry);
		return entry;
	},

	prebakeAllParts(
		geometriesByPartId: Record<string, PartCatalogLoaderTypes.FixtureGeometryDefinition>,
	): MeshModelerTypes.MeshBakeStats[] {
		const stats: MeshModelerTypes.MeshBakeStats[] = [];
		for (const [partId, geo] of Object.entries(geometriesByPartId)) {
			if (!geo?.elements) continue;
			let bakedElementCount = 0;
			let triangleCount = 0;
			let vertexCount = 0;
			geo.elements.forEach((el, idx) => {
				const baked = MeshBakeCache.bakeElement(partId, idx, el);
				if (baked) {
					bakedElementCount++;
					triangleCount += baked.triangleCount;
					vertexCount += baked.editableMesh.vertices.length;
				}
			});
			stats.push({
				partId,
				elementCount: geo.elements.length,
				bakedElementCount,
				triangleCount,
				vertexCount,
			});
		}
		return stats;
	},

	exportBakedObjCollection(
		geometriesByPartId: Record<string, PartCatalogLoaderTypes.FixtureGeometryDefinition>,
	): Record<string, string> {
		const out: Record<string, string> = {};
		for (const [partId, geo] of Object.entries(geometriesByPartId)) {
			if (!geo?.elements) continue;
			geo.elements.forEach((el, idx) => {
				const baked = MeshBakeCache.bakeElement(partId, idx, el);
				if (baked) {
					out[`${partId}__el_${idx}.obj`] = baked.objData;
				}
			});
		}
		return out;
	},
};
