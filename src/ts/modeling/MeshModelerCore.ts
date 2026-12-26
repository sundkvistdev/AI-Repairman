import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { MeshModelerTypes } from "./MeshModelerTypes";

function degToRad(deg: number): number {
	return (deg * Math.PI) / 180;
}

function rotateAndTranslateVec3(
	v: MeshModelerTypes.Vec3Tuple,
	scale: MeshModelerTypes.Vec3Tuple,
	rotDeg: MeshModelerTypes.Vec3Tuple,
	pos: MeshModelerTypes.Vec3Tuple,
): MeshModelerTypes.Vec3Tuple {
	let x = v[0] * scale[0];
	let y = v[1] * scale[1];
	let z = v[2] * scale[2];

	const rx = degToRad(rotDeg[0]);
	const ry = degToRad(rotDeg[1]);
	const rz = degToRad(rotDeg[2]);

	if (rx !== 0) {
		const c = Math.cos(rx);
		const s = Math.sin(rx);
		const ny = y * c - z * s;
		const nz = y * s + z * c;
		y = ny;
		z = nz;
	}
	if (ry !== 0) {
		const c = Math.cos(ry);
		const s = Math.sin(ry);
		const nx = x * c + z * s;
		const nz = -x * s + z * c;
		x = nx;
		z = nz;
	}
	if (rz !== 0) {
		const c = Math.cos(rz);
		const s = Math.sin(rz);
		const nx = x * c - y * s;
		const ny = x * s + y * c;
		x = nx;
		y = ny;
	}

	return [x + pos[0], y + pos[1], z + pos[2]];
}

function computePolygonNormal(
	mesh: MeshModelerTypes.EditableMeshData,
	face: MeshModelerTypes.MeshFace,
): MeshModelerTypes.Vec3Tuple {
	if (face.indices.length < 3) return [0, 1, 0];
	const a = mesh.vertices[face.indices[0]] ?? [0, 0, 0];
	const b = mesh.vertices[face.indices[1]] ?? [0, 0, 0];
	const c = mesh.vertices[face.indices[2]] ?? [0, 0, 0];
	const ax = b[0] - a[0];
	const ay = b[1] - a[1];
	const az = b[2] - a[2];
	const bx = c[0] - a[0];
	const by = c[1] - a[1];
	const bz = c[2] - a[2];
	const nx = ay * bz - az * by;
	const ny = az * bx - ax * bz;
	const nz = ax * by - ay * bx;
	const len = Math.hypot(nx, ny, nz) || 1;
	return [nx / len, ny / len, nz / len];
}

function computeVertexNormals(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.Vec3Tuple[] {
	const accum: MeshModelerTypes.Vec3Tuple[] = mesh.vertices.map(() => [0, 0, 0]);
	for (const f of mesh.faces) {
		if (f.indices.length < 3) continue;
		const fn = computePolygonNormal(mesh, f);
		for (const vi of f.indices) {
			if (vi >= 0 && vi < accum.length) {
				accum[vi][0] += fn[0];
				accum[vi][1] += fn[1];
				accum[vi][2] += fn[2];
			}
		}
	}
	return accum.map((n) => {
		const len = Math.hypot(n[0], n[1], n[2]);
		if (len <= 1e-6) return [0, 1, 0];
		return [n[0] / len, n[1] / len, n[2] / len];
	});
}

function getMeshBounds(mesh: MeshModelerTypes.EditableMeshData): {
	min: MeshModelerTypes.Vec3Tuple;
	max: MeshModelerTypes.Vec3Tuple;
	center: MeshModelerTypes.Vec3Tuple;
	size: MeshModelerTypes.Vec3Tuple;
} {
	if (mesh.vertices.length === 0) {
		return { min: [0, 0, 0], max: [1, 1, 1], center: [0, 0, 0], size: [1, 1, 1] };
	}
	const min: MeshModelerTypes.Vec3Tuple = [Infinity, Infinity, Infinity];
	const max: MeshModelerTypes.Vec3Tuple = [-Infinity, -Infinity, -Infinity];
	for (const v of mesh.vertices) {
		if (v[0] < min[0]) min[0] = v[0];
		if (v[1] < min[1]) min[1] = v[1];
		if (v[2] < min[2]) min[2] = v[2];
		if (v[0] > max[0]) max[0] = v[0];
		if (v[1] > max[1]) max[1] = v[1];
		if (v[2] > max[2]) max[2] = v[2];
	}
	return {
		min,
		max,
		center: [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5],
		size: [Math.max(1e-4, max[0] - min[0]), Math.max(1e-4, max[1] - min[1]), Math.max(1e-4, max[2] - min[2])],
	};
}

function applyUvTransform(
	u: number,
	v: number,
	scale: MeshModelerTypes.Vec2Tuple,
	offset: MeshModelerTypes.Vec2Tuple,
	rotationDeg: number,
): MeshModelerTypes.Vec2Tuple {
	const rad = degToRad(rotationDeg);
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	const cu = u - 0.5;
	const cv = v - 0.5;
	const ru = cu * cos - cv * sin + 0.5;
	const rv = cu * sin + cv * cos + 0.5;
	return [ru * scale[0] + offset[0], rv * scale[1] + offset[1]];
}

function makeEdgeKey(a: number, b: number): string {
	return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function compactUnusedVertices(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.EditableMeshData {
	const used = new Set<number>();
	for (const f of mesh.faces) {
		for (const vi of f.indices) {
			used.add(vi);
		}
	}
	const remap = new Map<number, number>();
	const nextVerts: MeshModelerTypes.Vec3Tuple[] = [];
	const nextUvs: MeshModelerTypes.Vec2Tuple[] | undefined = mesh.uvs ? [] : undefined;
	mesh.vertices.forEach((v, idx) => {
		if (!used.has(idx)) return;
		remap.set(idx, nextVerts.length);
		nextVerts.push([v[0], v[1], v[2]]);
		if (nextUvs && mesh.uvs?.[idx]) {
			nextUvs.push([mesh.uvs[idx][0], mesh.uvs[idx][1]]);
		}
	});
	return {
		...mesh,
		vertices: nextVerts,
		uvs: nextUvs,
		faces: mesh.faces
			.map((f) => ({
				...f,
				indices: f.indices.map((vi) => remap.get(vi) ?? vi),
			}))
			.filter((f) => f.indices.length >= 3),
	};
}

export const MeshModelerCore = {
	cloneMesh(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.EditableMeshData {
		return {
			name: mesh.name,
			meshClass: mesh.meshClass,
			materialSlots: mesh.materialSlots ? [...mesh.materialSlots] : undefined,
			vertices: mesh.vertices.map((v) => [v[0], v[1], v[2]]),
			uvs: mesh.uvs ? mesh.uvs.map((u) => [u[0], u[1]]) : undefined,
			faces: mesh.faces.map((f) => ({
				indices: [...f.indices],
				materialIndex: f.materialIndex,
				groupName: f.groupName,
				uvs: f.uvs ? f.uvs.map((u) => [u[0], u[1]]) : undefined,
			})),
		};
	},

	transformMesh(
		mesh: MeshModelerTypes.EditableMeshData,
		pos: MeshModelerTypes.Vec3Tuple = [0, 0, 0],
		rotDeg: MeshModelerTypes.Vec3Tuple = [0, 0, 0],
		scale: MeshModelerTypes.Vec3Tuple = [1, 1, 1],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		out.vertices = out.vertices.map((v) => rotateAndTranslateVec3(v, scale, rotDeg, pos));
		return out;
	},

	createPrimitive(params: MeshModelerTypes.PrimitiveBuildParams): MeshModelerTypes.EditableMeshData {
		const pos = params.pos ?? [0, 0, 0];
		const rotDeg = params.rotDeg ?? [0, 0, 0];
		const scale = params.scale ?? [1, 1, 1];
		const vertices: MeshModelerTypes.Vec3Tuple[] = [];
		const faces: MeshModelerTypes.MeshFace[] = [];

		if (params.kind === "triangle") {
			const tri = params.triPoints ?? [
				[-0.1, 0, 0],
				[0.1, 0, 0],
				[0, 0.18, 0],
			];
			vertices.push([...tri[0]], [...tri[1]], [...tri[2]]);
			faces.push({
				indices: [0, 1, 2],
				uvs: [
					[0, 0],
					[1, 0],
					[0.5, 1],
				],
			});
		} else if (params.kind === "plane") {
			const w = params.size?.[0] ?? 0.5;
			const d = params.size?.[2] ?? params.size?.[1] ?? 0.5;
			const hx = w * 0.5;
			const hz = d * 0.5;
			vertices.push([-hx, 0, hz], [hx, 0, hz], [hx, 0, -hz], [-hx, 0, -hz]);
			faces.push({
				indices: [0, 1, 2, 3],
				uvs: [
					[0, 0],
					[1, 0],
					[1, 1],
					[0, 1],
				],
			});
		} else if (params.kind === "crossed_planes") {
			const w = params.size?.[0] ?? 0.6;
			const h = params.size?.[1] ?? 0.7;
			const planeCount = Math.max(2, Math.min(4, Math.round(params.segments ?? 2)));
			const hw = w * 0.5;
			const hh = h * 0.5;
			for (let p = 0; p < planeCount; p++) {
				const angle = (p / planeCount) * Math.PI;
				const ca = Math.cos(angle);
				const sa = Math.sin(angle);
				const base = vertices.length;
				vertices.push(
					[-hw * ca, -hh, -hw * sa],
					[hw * ca, -hh, hw * sa],
					[hw * ca, hh, hw * sa],
					[-hw * ca, hh, -hw * sa],
				);
				faces.push({
					indices: [base, base + 1, base + 2, base + 3],
					uvs: [
						[0, 0],
						[1, 0],
						[1, 1],
						[0, 1],
					],
				});
			}
		} else if (params.kind === "box") {
			const [w, h, d] = params.size ?? [0.2, 0.2, 0.2];
			const hx = w * 0.5;
			const hy = h * 0.5;
			const hz = d * 0.5;
			vertices.push(
				[-hx, -hy, hz],
				[hx, -hy, hz],
				[hx, hy, hz],
				[-hx, hy, hz],
				[-hx, -hy, -hz],
				[hx, -hy, -hz],
				[hx, hy, -hz],
				[-hx, hy, -hz],
			);
			const quadUv: MeshModelerTypes.Vec2Tuple[] = [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			];
			faces.push(
				{ indices: [0, 1, 2, 3], uvs: quadUv.map((u) => [...u]) }, // +Z
				{ indices: [5, 4, 7, 6], uvs: quadUv.map((u) => [...u]) }, // -Z
				{ indices: [1, 5, 6, 2], uvs: quadUv.map((u) => [...u]) }, // +X
				{ indices: [4, 0, 3, 7], uvs: quadUv.map((u) => [...u]) }, // -X
				{ indices: [3, 2, 6, 7], uvs: quadUv.map((u) => [...u]) }, // +Y
				{ indices: [4, 5, 1, 0], uvs: quadUv.map((u) => [...u]) }, // -Y
			);
		} else if (params.kind === "wedge") {
			const [w, h, d] = params.size ?? [0.24, 0.2, 0.24];
			const hx = w * 0.5;
			const hy = h * 0.5;
			const hz = d * 0.5;
			vertices.push(
				[-hx, -hy, hz],
				[hx, -hy, hz],
				[hx, -hy, -hz],
				[-hx, -hy, -hz],
				[-hx, hy, -hz],
				[hx, hy, -hz],
			);
			faces.push(
				{ indices: [0, 3, 2, 1] }, // bottom (-Y)
				{ indices: [2, 3, 4, 5] }, // back (-Z)
				{ indices: [0, 1, 5, 4] }, // sloped top
				{ indices: [0, 4, 3] }, // left tri (-X)
				{ indices: [1, 2, 5] }, // right tri (+X)
			);
		} else if (params.kind === "cylinder" || params.kind === "cone") {
			const segs = Math.max(5, Math.min(32, Math.round(params.segments ?? 12)));
			const h = params.height ?? 0.3;
			const hy = h * 0.5;
			const rTop = params.kind === "cone" ? 0 : (params.radiusTop ?? 0.1);
			const rBot = params.radiusBottom ?? 0.1;

			if (rTop <= 1e-5) {
				// Cone: apex + bottom ring
				const apexIdx = 0;
				vertices.push([0, hy, 0]);
				for (let i = 0; i < segs; i++) {
					const a = (i / segs) * Math.PI * 2;
					vertices.push([Math.cos(a) * rBot, -hy, Math.sin(a) * rBot]);
				}
				const botCenterIdx = vertices.length;
				vertices.push([0, -hy, 0]);
				for (let i = 0; i < segs; i++) {
					const next = (i + 1) % segs;
					faces.push({ indices: [apexIdx, 1 + next, 1 + i] });
					faces.push({ indices: [botCenterIdx, 1 + i, 1 + next] });
				}
			} else {
				for (let i = 0; i < segs; i++) {
					const a = (i / segs) * Math.PI * 2;
					vertices.push([Math.cos(a) * rBot, -hy, Math.sin(a) * rBot]);
				}
				for (let i = 0; i < segs; i++) {
					const a = (i / segs) * Math.PI * 2;
					vertices.push([Math.cos(a) * rTop, hy, Math.sin(a) * rTop]);
				}
				const botCenter = vertices.length;
				vertices.push([0, -hy, 0]);
				const topCenter = vertices.length;
				vertices.push([0, hy, 0]);

				for (let i = 0; i < segs; i++) {
					const next = (i + 1) % segs;
					const b0 = i;
					const b1 = next;
					const t0 = segs + i;
					const t1 = segs + next;
					faces.push({ indices: [b0, t0, t1, b1] });
					faces.push({ indices: [botCenter, b0, b1] });
					faces.push({ indices: [topCenter, t1, t0] });
				}
			}
		} else {
			// UV Sphere
			const radius = params.radiusTop ?? params.radiusBottom ?? 0.14;
			const rings = Math.max(4, Math.min(16, Math.round((params.segments ?? 12) * 0.75)));
			const sectors = Math.max(6, Math.min(24, Math.round(params.segments ?? 12)));

			const northPole = 0;
			vertices.push([0, radius, 0]);
			for (let r = 1; r < rings; r++) {
				const phi = (r / rings) * Math.PI;
				const y = Math.cos(phi) * radius;
				const rr = Math.sin(phi) * radius;
				for (let s = 0; s < sectors; s++) {
					const theta = (s / sectors) * Math.PI * 2;
					vertices.push([Math.cos(theta) * rr, y, Math.sin(theta) * rr]);
				}
			}
			const southPole = vertices.length;
			vertices.push([0, -radius, 0]);

			for (let s = 0; s < sectors; s++) {
				const next = (s + 1) % sectors;
				faces.push({ indices: [northPole, 1 + next, 1 + s] });
			}
			for (let r = 0; r < rings - 2; r++) {
				const rowA = 1 + r * sectors;
				const rowB = 1 + (r + 1) * sectors;
				for (let s = 0; s < sectors; s++) {
					const next = (s + 1) % sectors;
					faces.push({ indices: [rowA + s, rowA + next, rowB + next, rowB + s] });
				}
			}
			const lastRow = 1 + (rings - 2) * sectors;
			for (let s = 0; s < sectors; s++) {
				const next = (s + 1) % sectors;
				faces.push({ indices: [southPole, lastRow + s, lastRow + next] });
			}
		}

		const mesh: MeshModelerTypes.EditableMeshData = {
			name: `prim_${params.kind}`,
			meshClass: "standard",
			vertices,
			faces,
		};
		return MeshModelerCore.transformMesh(mesh, pos, rotDeg, scale);
	},

	addTriangle(
		mesh: MeshModelerTypes.EditableMeshData,
		p0: MeshModelerTypes.Vec3Tuple,
		p1: MeshModelerTypes.Vec3Tuple,
		p2: MeshModelerTypes.Vec3Tuple,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const i0 = out.vertices.length;
		out.vertices.push([p0[0], p0[1], p0[2]], [p1[0], p1[1], p1[2]], [p2[0], p2[1], p2[2]]);
		out.faces.push({ indices: [i0, i0 + 1, i0 + 2] });
		return out;
	},

	addFaceFromVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		vertexIndices: number[],
	): MeshModelerTypes.EditableMeshData {
		if (vertexIndices.length < 3) return mesh;
		const out = MeshModelerCore.cloneMesh(mesh);
		const valid = vertexIndices.filter((vi) => vi >= 0 && vi < out.vertices.length);
		if (valid.length >= 3) {
			out.faces.push({ indices: valid });
		}
		return out;
	},

	listUniqueEdges(mesh: MeshModelerTypes.EditableMeshData): Array<[number, number]> {
		const seen = new Set<string>();
		const edges: Array<[number, number]> = [];
		for (const f of mesh.faces) {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const a = f.indices[i];
				const b = f.indices[(i + 1) % n];
				if (a === b) continue;
				const lo = Math.min(a, b);
				const hi = Math.max(a, b);
				const key = `${lo}:${hi}`;
				if (!seen.has(key)) {
					seen.add(key);
					edges.push([lo, hi]);
				}
			}
		}
		return edges;
	},

	computeVertexNormals,

	translateVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		vertexIndices: number[],
		delta: MeshModelerTypes.Vec3Tuple,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const unique = new Set(vertexIndices);
		for (const vi of unique) {
			if (vi < 0 || vi >= out.vertices.length) continue;
			out.vertices[vi][0] += delta[0];
			out.vertices[vi][1] += delta[1];
			out.vertices[vi][2] += delta[2];
		}
		return out;
	},

	translateEdges(
		mesh: MeshModelerTypes.EditableMeshData,
		edgePairs: Array<[number, number]>,
		delta: MeshModelerTypes.Vec3Tuple,
	): MeshModelerTypes.EditableMeshData {
		const verts: number[] = [];
		for (const [a, b] of edgePairs) {
			verts.push(a, b);
		}
		return MeshModelerCore.translateVertices(mesh, verts, delta);
	},

	translateFaces(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices: number[],
		delta: MeshModelerTypes.Vec3Tuple,
	): MeshModelerTypes.EditableMeshData {
		const verts: number[] = [];
		for (const fi of faceIndices) {
			const f = mesh.faces[fi];
			if (!f) continue;
			verts.push(...f.indices);
		}
		return MeshModelerCore.translateVertices(mesh, verts, delta);
	},

	collectSubObjectVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		mode: MeshModelerTypes.MeshEditSelectionMode,
		indices: number[],
		edgePairs: Array<[number, number]> = [],
	): number[] {
		const set = new Set<number>();
		if (mode === "vertex" && indices.length > 0) {
			for (const vi of indices) {
				if (vi >= 0 && vi < mesh.vertices.length) set.add(vi);
			}
		} else if (mode === "edge" && edgePairs.length > 0) {
			for (const [a, b] of edgePairs) {
				if (a >= 0 && a < mesh.vertices.length) set.add(a);
				if (b >= 0 && b < mesh.vertices.length) set.add(b);
			}
		} else if (mode === "face" && indices.length > 0) {
			for (const fi of indices) {
				const f = mesh.faces[fi];
				if (f) {
					for (const vi of f.indices) set.add(vi);
				}
			}
		} else {
			for (let i = 0; i < mesh.vertices.length; i++) set.add(i);
		}
		return Array.from(set);
	},

	rotateSubObjects(
		mesh: MeshModelerTypes.EditableMeshData,
		mode: MeshModelerTypes.MeshEditSelectionMode,
		indices: number[],
		rotDeg: MeshModelerTypes.Vec3Tuple,
		edgePairs: Array<[number, number]> = [],
	): MeshModelerTypes.EditableMeshData {
		const targetVerts = MeshModelerCore.collectSubObjectVertices(mesh, mode, indices, edgePairs);
		if (targetVerts.length === 0) return mesh;
		const out = MeshModelerCore.cloneMesh(mesh);

		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (const vi of targetVerts) {
			cx += out.vertices[vi][0];
			cy += out.vertices[vi][1];
			cz += out.vertices[vi][2];
		}
		cx /= targetVerts.length;
		cy /= targetVerts.length;
		cz /= targetVerts.length;

		for (const vi of targetVerts) {
			const v = out.vertices[vi];
			const rel: MeshModelerTypes.Vec3Tuple = [v[0] - cx, v[1] - cy, v[2] - cz];
			const transformed = rotateAndTranslateVec3(rel, [1, 1, 1], rotDeg, [cx, cy, cz]);
			out.vertices[vi] = transformed;
		}
		return out;
	},

	scaleSubObjects(
		mesh: MeshModelerTypes.EditableMeshData,
		mode: MeshModelerTypes.MeshEditSelectionMode,
		indices: number[],
		scale: MeshModelerTypes.Vec3Tuple,
		edgePairs: Array<[number, number]> = [],
	): MeshModelerTypes.EditableMeshData {
		const targetVerts = MeshModelerCore.collectSubObjectVertices(mesh, mode, indices, edgePairs);
		if (targetVerts.length === 0) return mesh;
		const out = MeshModelerCore.cloneMesh(mesh);

		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (const vi of targetVerts) {
			cx += out.vertices[vi][0];
			cy += out.vertices[vi][1];
			cz += out.vertices[vi][2];
		}
		cx /= targetVerts.length;
		cy /= targetVerts.length;
		cz /= targetVerts.length;

		for (const vi of targetVerts) {
			const v = out.vertices[vi];
			out.vertices[vi] = [
				cx + (v[0] - cx) * scale[0],
				cy + (v[1] - cy) * scale[1],
				cz + (v[2] - cz) * scale[2],
			];
		}
		return out;
	},

	decimateMesh(
		mesh: MeshModelerTypes.EditableMeshData,
		targetRatio = 0.5,
	): MeshModelerTypes.EditableMeshData {
		const triMesh = MeshModelerCore.triangulate(mesh);
		const triCount = triMesh.faces.length;
		if (triCount <= 4 || triMesh.vertices.length <= 4) return triMesh;

		const ratio = Math.max(0.05, Math.min(0.98, targetRatio));
		const targetFaces = Math.max(4, Math.floor(triCount * ratio));
		const bounds = getMeshBounds(triMesh);
		const maxExtent = Math.max(bounds.size[0], bounds.size[1], bounds.size[2], 0.01);

		// Binary search spatial clustering grid size to approach targetFaces cleanly
		let bestMesh = triMesh;
		let lo = maxExtent * 0.002;
		let hi = maxExtent * 0.65;

		const clusterAtGrid = (grid: number): MeshModelerTypes.EditableMeshData => {
			const buckets = new Map<string, number[]>();
			triMesh.vertices.forEach((v, idx) => {
				const kx = Math.round((v[0] - bounds.min[0]) / grid);
				const ky = Math.round((v[1] - bounds.min[1]) / grid);
				const kz = Math.round((v[2] - bounds.min[2]) / grid);
				const key = `${kx}:${ky}:${kz}`;
				const arr = buckets.get(key) ?? [];
				arr.push(idx);
				buckets.set(key, arr);
			});

			const newVerts: MeshModelerTypes.Vec3Tuple[] = [];
			const oldToNew = new Array<number>(triMesh.vertices.length);
			for (const arr of buckets.values()) {
				const newIdx = newVerts.length;
				let ax = 0;
				let ay = 0;
				let az = 0;
				for (const oi of arr) {
					ax += triMesh.vertices[oi][0];
					ay += triMesh.vertices[oi][1];
					az += triMesh.vertices[oi][2];
					oldToNew[oi] = newIdx;
				}
				newVerts.push([ax / arr.length, ay / arr.length, az / arr.length]);
			}

			const seenFaces = new Set<string>();
			const newFaces: MeshModelerTypes.MeshFace[] = [];
			for (const f of triMesh.faces) {
				const mapped = f.indices.map((i) => oldToNew[i]);
				const dedup: number[] = [];
				for (const m of mapped) {
					if (dedup[dedup.length - 1] !== m) dedup.push(m);
				}
				if (dedup.length > 1 && dedup[0] === dedup[dedup.length - 1]) dedup.pop();
				if (dedup.length < 3) continue;
				const unique = new Set(dedup);
				if (unique.size < 3) continue;
				const sortedKey = [...dedup].sort((a, b) => a - b).join(":");
				if (seenFaces.has(sortedKey)) continue;
				seenFaces.add(sortedKey);
				newFaces.push({
					indices: dedup,
					materialIndex: f.materialIndex,
					groupName: f.groupName,
				});
			}

			return compactUnusedVertices({
				name: triMesh.name,
				meshClass: triMesh.meshClass,
				materialSlots: triMesh.materialSlots ? [...triMesh.materialSlots] : undefined,
				vertices: newVerts,
				faces: newFaces,
			});
		};

		for (let iter = 0; iter < 12; iter++) {
			const mid = (lo + hi) * 0.5;
			const cand = clusterAtGrid(mid);
			if (cand.faces.length >= 4 && Math.abs(cand.faces.length - targetFaces) < Math.abs(bestMesh.faces.length - targetFaces)) {
				bestMesh = cand;
			}
			if (cand.faces.length > targetFaces) {
				lo = mid;
			} else {
				hi = mid;
			}
		}

		return bestMesh.faces.length >= 3 ? bestMesh : triMesh;
	},


	translateAlongNormals(
		mesh: MeshModelerTypes.EditableMeshData,
		mode: MeshModelerTypes.MeshEditSelectionMode,
		indices: number[],
		distance: number,
		edgePairs: Array<[number, number]> = [],
	): MeshModelerTypes.EditableMeshData {
		if (Math.abs(distance) <= 1e-8) return mesh;
		const out = MeshModelerCore.cloneMesh(mesh);
		const vertNormals = computeVertexNormals(out);
		const targetVerts = new Set<number>();

		if (mode === "vertex") {
			for (const vi of indices) {
				if (vi >= 0 && vi < out.vertices.length) targetVerts.add(vi);
			}
		} else if (mode === "edge") {
			for (const [a, b] of edgePairs) {
				if (a >= 0 && a < out.vertices.length) targetVerts.add(a);
				if (b >= 0 && b < out.vertices.length) targetVerts.add(b);
			}
		} else if (mode === "face") {
			const faceVertAccum = new Map<number, [number, number, number]>();
			for (const fi of indices) {
				const f = out.faces[fi];
				if (!f) continue;
				const fn = computePolygonNormal(out, f);
				for (const vi of f.indices) {
					const cur = faceVertAccum.get(vi) ?? [0, 0, 0];
					faceVertAccum.set(vi, [cur[0] + fn[0], cur[1] + fn[1], cur[2] + fn[2]]);
				}
			}
			for (const [vi, acc] of faceVertAccum) {
				const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
				out.vertices[vi][0] += (acc[0] / len) * distance;
				out.vertices[vi][1] += (acc[1] / len) * distance;
				out.vertices[vi][2] += (acc[2] / len) * distance;
			}
			return out;
		} else {
			for (let i = 0; i < out.vertices.length; i++) targetVerts.add(i);
		}

		for (const vi of targetVerts) {
			const n = vertNormals[vi] ?? [0, 1, 0];
			out.vertices[vi][0] += n[0] * distance;
			out.vertices[vi][1] += n[1] * distance;
			out.vertices[vi][2] += n[2] * distance;
		}
		return out;
	},

	extrudeFaces(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices: number[],
		distance = 0.08,
		inset = 0,
	): { mesh: MeshModelerTypes.EditableMeshData; newFaceIndices: number[] } {
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetFaces = new Set(faceIndices.filter((i) => i >= 0 && i < out.faces.length));
		if (targetFaces.size === 0) {
			return { mesh: out, newFaceIndices: [] };
		}

		const newFaceIndices: number[] = [];
		for (const fi of Array.from(targetFaces)) {
			const f = out.faces[fi];
			if (!f || f.indices.length < 3) continue;
			const normal = computePolygonNormal(out, f);
			let cx = 0;
			let cy = 0;
			let cz = 0;
			for (const vi of f.indices) {
				const v = out.vertices[vi];
				cx += v[0];
				cy += v[1];
				cz += v[2];
			}
			const count = f.indices.length;
			cx /= count;
			cy /= count;
			cz /= count;

			const oldIndices = [...f.indices];
			const oldUvs = f.uvs ? f.uvs.map((u) => [u[0], u[1]] as MeshModelerTypes.Vec2Tuple) : null;
			const extrudedIndices: number[] = [];
			const clampInset = Math.max(-0.5, Math.min(0.85, inset));

			for (const vi of oldIndices) {
				const v = out.vertices[vi];
				const ix = v[0] + (cx - v[0]) * clampInset;
				const iy = v[1] + (cy - v[1]) * clampInset;
				const iz = v[2] + (cz - v[2]) * clampInset;
				const newIdx = out.vertices.length;
				out.vertices.push([
					ix + normal[0] * distance,
					iy + normal[1] * distance,
					iz + normal[2] * distance,
				]);
				extrudedIndices.push(newIdx);
			}

			f.indices = extrudedIndices;
			newFaceIndices.push(fi);

			for (let i = 0; i < count; i++) {
				const next = (i + 1) % count;
				out.faces.push({
					indices: [oldIndices[i], oldIndices[next], extrudedIndices[next], extrudedIndices[i]],
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: oldUvs
						? [
								[oldUvs[i][0], 0],
								[oldUvs[next][0], 0],
								[oldUvs[next][0], 1],
								[oldUvs[i][0], 1],
						  ]
						: undefined,
				});
			}
		}

		return { mesh: out, newFaceIndices };
	},

	extrudeEdges(
		mesh: MeshModelerTypes.EditableMeshData,
		edgePairs: Array<[number, number]>,
		delta: MeshModelerTypes.Vec3Tuple,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const remap = new Map<number, number>();
		const getDuplicatedVertex = (vi: number): number => {
			const existing = remap.get(vi);
			if (existing !== undefined) return existing;
			const v = out.vertices[vi];
			const idx = out.vertices.length;
			out.vertices.push([v[0] + delta[0], v[1] + delta[1], v[2] + delta[2]]);
			remap.set(vi, idx);
			return idx;
		};

		for (const [a, b] of edgePairs) {
			if (a < 0 || a >= out.vertices.length || b < 0 || b >= out.vertices.length) continue;
			const a2 = getDuplicatedVertex(a);
			const b2 = getDuplicatedVertex(b);
			out.faces.push({
				indices: [a, b, b2, a2],
				uvs: [
					[0, 0],
					[1, 0],
					[1, 1],
					[0, 1],
				],
			});
		}
		return out;
	},

	loopCutEdgeRing(
		mesh: MeshModelerTypes.EditableMeshData,
		seedEdgePair: [number, number],
		t = 0.5,
	): { mesh: MeshModelerTypes.EditableMeshData; newVertexIndices: number[] } {
		const out = MeshModelerCore.cloneMesh(mesh);
		const clampedT = Math.max(0.05, Math.min(0.95, t));
		const [sa, sb] = seedEdgePair;
		if (
			sa < 0 ||
			sa >= out.vertices.length ||
			sb < 0 ||
			sb >= out.vertices.length ||
			sa === sb
		) {
			return { mesh: out, newVertexIndices: [] };
		}

		// Map each undirected edge -> incident face indices
		const edgeToFaces = new Map<string, number[]>();
		out.faces.forEach((f, fi) => {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const a = f.indices[i];
				const b = f.indices[(i + 1) % n];
				const key = makeEdgeKey(a, b);
				const list = edgeToFaces.get(key) ?? [];
				list.push(fi);
				edgeToFaces.set(key, list);
			}
		});

		const findQuadEdgePos = (faceIdx: number, edgeKey: string): number => {
			const f = out.faces[faceIdx];
			if (!f || f.indices.length !== 4) return -1;
			for (let i = 0; i < 4; i++) {
				if (makeEdgeKey(f.indices[i], f.indices[(i + 1) % 4]) === edgeKey) return i;
			}
			return -1;
		};

		// Collect oriented ring edges `[edgeKey -> canonical (a, b, splitRatio)]` so t aligns cleanly
		const ringEdges = new Map<string, { a: number; b: number; ratio: number }>();
		const traversedQuads = new Map<number, { aKey: string; bKey: string; aPos: number }>();

		const seedKey = makeEdgeKey(sa, sb);
		ringEdges.set(seedKey, { a: sa, b: sb, ratio: clampedT });

		const walkDirection = (startFace: number, incomingKey: string, incomingA: number, incomingRatio: number) => {
			let currFace = startFace;
			let currKey = incomingKey;
			let currA = incomingA;
			let currRatio = incomingRatio;

			for (let guard = 0; guard < out.faces.length + 2; guard++) {
				if (traversedQuads.has(currFace)) break;
				const edgePos = findQuadEdgePos(currFace, currKey);
				if (edgePos < 0) break;

				const f = out.faces[currFace];
				const oppPos = (edgePos + 2) % 4;
				const oa = f.indices[oppPos];
				const ob = f.indices[(oppPos + 1) % 4];
				const oppKey = makeEdgeKey(oa, ob);

				// Keep consistent cut direction across quad opposite edges:
				// In quad [v0, v1, v2, v3], edge0 is v0->v1, edge2 is v2->v3 (opposite direction!).
				const vStart = f.indices[edgePos];
				const nextA = currA === vStart ? ob : oa;
				const nextB = currA === vStart ? oa : ob;

				traversedQuads.set(currFace, { aKey: currKey, bKey: oppKey, aPos: edgePos });
				if (!ringEdges.has(oppKey)) {
					ringEdges.set(oppKey, { a: nextA, b: nextB, ratio: currRatio });
				}

				const adj = (edgeToFaces.get(oppKey) ?? []).filter((fi) => fi !== currFace);
				if (adj.length === 0) break;
				currFace = adj[0];
				currKey = oppKey;
				currA = nextA;
				currRatio = currRatio;
			}
		};

		const seedAdj = edgeToFaces.get(seedKey) ?? [];
		if (seedAdj.length >= 1) {
			walkDirection(seedAdj[0], seedKey, sa, clampedT);
		}
		if (seedAdj.length >= 2) {
			walkDirection(seedAdj[1], seedKey, sa, clampedT);
		}

		// Create split vertices for every ring edge
		const edgeSplitVert = new Map<string, number>();
		const newVertexIndices: number[] = [];
		for (const [key, info] of ringEdges) {
			const va = out.vertices[info.a];
			const vb = out.vertices[info.b];
			if (!va || !vb) continue;
			const vi = out.vertices.length;
			out.vertices.push([
				va[0] + (vb[0] - va[0]) * info.ratio,
				va[1] + (vb[1] - va[1]) * info.ratio,
				va[2] + (vb[2] - va[2]) * info.ratio,
			]);
			edgeSplitVert.set(key, vi);
			newVertexIndices.push(vi);
		}

		// Split each traversed quad, and also split any non-quad faces adjacent to ring edges (triangles/ngons)
		const nextFaces: MeshModelerTypes.MeshFace[] = [];
		out.faces.forEach((f, fi) => {
			const quadInfo = traversedQuads.get(fi);
			if (quadInfo && f.indices.length === 4) {
				const p = quadInfo.aPos;
				const v0 = f.indices[p];
				const v1 = f.indices[(p + 1) % 4];
				const v2 = f.indices[(p + 2) % 4];
				const v3 = f.indices[(p + 3) % 4];
				const s01 = edgeSplitVert.get(makeEdgeKey(v0, v1));
				const s23 = edgeSplitVert.get(makeEdgeKey(v2, v3));
				if (s01 !== undefined && s23 !== undefined) {
					const uv0 = f.uvs?.[p];
					const uv1 = f.uvs?.[(p + 1) % 4];
					const uv2 = f.uvs?.[(p + 2) % 4];
					const uv3 = f.uvs?.[(p + 3) % 4];
					const lerpUv = (
						ua: MeshModelerTypes.Vec2Tuple | undefined,
						ub: MeshModelerTypes.Vec2Tuple | undefined,
						vaIdx: number,
						vbIdx: number,
						splitIdx: number,
					): MeshModelerTypes.Vec2Tuple | undefined => {
						if (!ua || !ub) return undefined;
						const vaPos = out.vertices[vaIdx];
						const vbPos = out.vertices[vbIdx];
						const spPos = out.vertices[splitIdx];
						const fullDist = Math.hypot(vbPos[0] - vaPos[0], vbPos[1] - vaPos[1], vbPos[2] - vaPos[2]) || 1;
						const partDist = Math.hypot(spPos[0] - vaPos[0], spPos[1] - vaPos[1], spPos[2] - vaPos[2]);
						const fRatio = Math.max(0, Math.min(1, partDist / fullDist));
						return [ua[0] + (ub[0] - ua[0]) * fRatio, ua[1] + (ub[1] - ua[1]) * fRatio];
					};
					const suv01 = lerpUv(uv0, uv1, v0, v1, s01);
					const suv23 = lerpUv(uv2, uv3, v2, v3, s23);
					nextFaces.push({
						indices: [v0, s01, s23, v3],
						materialIndex: f.materialIndex,
						groupName: f.groupName,
						uvs: uv0 && suv01 && suv23 && uv3 ? [uv0, suv01, suv23, uv3] : undefined,
					});
					nextFaces.push({
						indices: [s01, v1, v2, s23],
						materialIndex: f.materialIndex,
						groupName: f.groupName,
						uvs: suv01 && uv1 && uv2 && suv23 ? [suv01, uv1, uv2, suv23] : undefined,
					});
					return;
				}
			}

			// If this face isn't a traversed quad (e.g. cap triangle/ngon sharing a cut edge), insert split vertex into boundary
			const expandedIndices: number[] = [];
			const expandedUvs: MeshModelerTypes.Vec2Tuple[] = [];
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const a = f.indices[i];
				const b = f.indices[(i + 1) % n];
				expandedIndices.push(a);
				if (f.uvs?.[i]) expandedUvs.push(f.uvs[i]);
				const sv = edgeSplitVert.get(makeEdgeKey(a, b));
				if (sv !== undefined) {
					expandedIndices.push(sv);
					if (f.uvs?.[i] && f.uvs?.[(i + 1) % n]) {
						const ua = f.uvs[i];
						const ub = f.uvs[(i + 1) % n];
						expandedUvs.push([(ua[0] + ub[0]) * 0.5, (ua[1] + ub[1]) * 0.5]);
					}
				}
			}
			nextFaces.push({
				...f,
				indices: expandedIndices,
				uvs: expandedUvs.length === expandedIndices.length ? expandedUvs : f.uvs,
			});
		});

		out.faces = nextFaces;
		return { mesh: out, newVertexIndices };
	},

	dissolveEdge(
		mesh: MeshModelerTypes.EditableMeshData,
		edgePair: [number, number],
	): MeshModelerTypes.EditableMeshData {
		const [a, b] = edgePair;
		const targetKey = makeEdgeKey(a, b);
		const out = MeshModelerCore.cloneMesh(mesh);

		const incidentIndices: number[] = [];
		out.faces.forEach((f, fi) => {
			for (let i = 0; i < f.indices.length; i++) {
				if (makeEdgeKey(f.indices[i], f.indices[(i + 1) % f.indices.length]) === targetKey) {
					incidentIndices.push(fi);
					break;
				}
			}
		});

		if (incidentIndices.length !== 2) {
			return out;
		}

		const f1 = out.faces[incidentIndices[0]];
		const f2 = out.faces[incidentIndices[1]];
		const f1EdgeIdx = f1.indices.findIndex(
			(vi, idx) => makeEdgeKey(vi, f1.indices[(idx + 1) % f1.indices.length]) === targetKey,
		);
		const f2EdgeIdx = f2.indices.findIndex(
			(vi, idx) => makeEdgeKey(vi, f2.indices[(idx + 1) % f2.indices.length]) === targetKey,
		);
		if (f1EdgeIdx < 0 || f2EdgeIdx < 0) return out;

		// Walk f1 from f1.indices[f1EdgeIdx + 1] around back to f1.indices[f1EdgeIdx],
		// then walk f2 from f2.indices[f2EdgeIdx + 1] around back to f2.indices[f2EdgeIdx]
		const mergedIndices: number[] = [];
		const mergedUvs: MeshModelerTypes.Vec2Tuple[] = [];
		const hasUvs = Boolean(f1.uvs && f2.uvs);

		for (let k = 1; k < f1.indices.length; k++) {
			const idx = (f1EdgeIdx + k) % f1.indices.length;
			mergedIndices.push(f1.indices[idx]);
			if (hasUvs && f1.uvs?.[idx]) mergedUvs.push(f1.uvs[idx]);
		}
		for (let k = 1; k < f2.indices.length; k++) {
			const idx = (f2EdgeIdx + k) % f2.indices.length;
			const vi = f2.indices[idx];
			if (mergedIndices[mergedIndices.length - 1] !== vi) {
				mergedIndices.push(vi);
				if (hasUvs && f2.uvs?.[idx]) mergedUvs.push(f2.uvs[idx]);
			}
		}

		// Strip any consecutive duplicates or wrap duplicate
		const cleanIndices: number[] = [];
		const cleanUvs: MeshModelerTypes.Vec2Tuple[] = [];
		for (let i = 0; i < mergedIndices.length; i++) {
			const vi = mergedIndices[i];
			if (cleanIndices.length === 0 || cleanIndices[cleanIndices.length - 1] !== vi) {
				cleanIndices.push(vi);
				if (mergedUvs[i]) cleanUvs.push(mergedUvs[i]);
			}
		}
		if (cleanIndices.length > 1 && cleanIndices[0] === cleanIndices[cleanIndices.length - 1]) {
			cleanIndices.pop();
			cleanUvs.pop();
		}
		if (cleanIndices.length < 3) return out;

		const dropSet = new Set(incidentIndices);
		const nextFaces: MeshModelerTypes.MeshFace[] = [];
		out.faces.forEach((f, idx) => {
			if (idx === incidentIndices[0]) {
				nextFaces.push({
					indices: cleanIndices,
					materialIndex: f1.materialIndex,
					groupName: f1.groupName,
					uvs: cleanUvs.length === cleanIndices.length ? cleanUvs : undefined,
				});
			} else if (!dropSet.has(idx)) {
				nextFaces.push(f);
			}
		});
		out.faces = nextFaces;
		return compactUnusedVertices(out);
	},

	dissolveVertex(
		mesh: MeshModelerTypes.EditableMeshData,
		vertexIndex: number,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const incident: number[] = [];
		out.faces.forEach((f, fi) => {
			if (f.indices.includes(vertexIndex)) incident.push(fi);
		});
		if (incident.length === 0) return out;
		if (incident.length === 1) {
			// Single face: omit vertex if polygon still has >= 3 verts
			const f = out.faces[incident[0]];
			const nextIndices = f.indices.filter((vi) => vi !== vertexIndex);
			if (nextIndices.length >= 3) {
				f.indices = nextIndices;
				f.uvs = undefined;
				return compactUnusedVertices(out);
			}
			return out;
		}

		// Collect oriented boundary edges of the fan of incident faces (edges NOT containing vertexIndex)
		const directedEdges = new Map<number, number>();
		let materialIndex: number | undefined;
		let groupName: string | undefined;
		for (const fi of incident) {
			const f = out.faces[fi];
			if (materialIndex === undefined) materialIndex = f.materialIndex;
			if (groupName === undefined) groupName = f.groupName;
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const u = f.indices[i];
				const v = f.indices[(i + 1) % n];
				if (u === vertexIndex || v === vertexIndex) continue;
				directedEdges.set(u, v);
			}
		}

		if (directedEdges.size < 3) return out;
		const start = directedEdges.keys().next().value as number;
		const loop: number[] = [];
		let curr: number | undefined = start;
		for (let step = 0; step <= directedEdges.size + 1; step++) {
			if (curr === undefined) break;
			if (loop.length > 0 && curr === start) break;
			if (loop.includes(curr)) break;
			loop.push(curr);
			curr = directedEdges.get(curr);
		}
		if (loop.length < 3 || curr !== start) {
			return out;
		}

		const incidentSet = new Set(incident);
		const nextFaces: MeshModelerTypes.MeshFace[] = [];
		let inserted = false;
		out.faces.forEach((f, fi) => {
			if (incidentSet.has(fi)) {
				if (!inserted) {
					nextFaces.push({ indices: loop, materialIndex, groupName });
					inserted = true;
				}
			} else {
				nextFaces.push(f);
			}
		});
		out.faces = nextFaces;
		return compactUnusedVertices(out);
	},

	projectUVs(
		mesh: MeshModelerTypes.EditableMeshData,
		kind: MeshModelerTypes.UvProjectionKind,
		scale: MeshModelerTypes.Vec2Tuple = [1, 1],
		offset: MeshModelerTypes.Vec2Tuple = [0, 0],
		rotationDeg = 0,
		faceIndices?: number[],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const bounds = getMeshBounds(out);
		const targetSet = faceIndices ? new Set(faceIndices) : null;

		out.faces.forEach((f, fi) => {
			if (targetSet && !targetSet.has(fi)) return;
			const fn = computePolygonNormal(out, f);
			const absX = Math.abs(fn[0]);
			const absY = Math.abs(fn[1]);
			const absZ = Math.abs(fn[2]);

			f.uvs = f.indices.map((vi) => {
				const v = out.vertices[vi] ?? [0, 0, 0];
				const nx = (v[0] - bounds.min[0]) / bounds.size[0];
				const ny = (v[1] - bounds.min[1]) / bounds.size[1];
				const nz = (v[2] - bounds.min[2]) / bounds.size[2];
				let u = 0;
				let vv = 0;

				if (kind === "planar_xy") {
					u = nx;
					vv = ny;
				} else if (kind === "planar_xz") {
					u = nx;
					vv = nz;
				} else if (kind === "planar_yz") {
					u = nz;
					vv = ny;
				} else if (kind === "spherical") {
					const dx = v[0] - bounds.center[0];
					const dy = v[1] - bounds.center[1];
					const dz = v[2] - bounds.center[2];
					const r = Math.hypot(dx, dy, dz) || 1;
					u = 0.5 + Math.atan2(dz, dx) / (2 * Math.PI);
					vv = 0.5 + Math.asin(Math.max(-1, Math.min(1, dy / r))) / Math.PI;
				} else {
					// box projection
					if (absY >= absX && absY >= absZ) {
						u = nx;
						vv = nz;
					} else if (absX >= absY && absX >= absZ) {
						u = nz;
						vv = ny;
					} else {
						u = nx;
						vv = ny;
					}
				}
				return applyUvTransform(u, vv, scale, offset, rotationDeg);
			});
		});

		return out;
	},

	transformUVs(
		mesh: MeshModelerTypes.EditableMeshData,
		scale: MeshModelerTypes.Vec2Tuple,
		offset: MeshModelerTypes.Vec2Tuple,
		rotationDeg = 0,
		faceIndices?: number[],
	): MeshModelerTypes.EditableMeshData {
		let out = MeshModelerCore.cloneMesh(mesh);
		const targetSet = faceIndices ? new Set(faceIndices) : null;
		const needsInit = out.faces.some((f, fi) => (!targetSet || targetSet.has(fi)) && !f.uvs);
		if (needsInit) {
			out = MeshModelerCore.projectUVs(out, "box", [1, 1], [0, 0], 0, faceIndices);
		}
		out.faces.forEach((f, fi) => {
			if (targetSet && !targetSet.has(fi)) return;
			if (!f.uvs) return;
			f.uvs = f.uvs.map(([u, v]) => applyUvTransform(u, v, scale, offset, rotationDeg));
		});
		return out;
	},

	setFaceMaterialSlot(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices: number[],
		materialIndex: number,
		materialSlots?: string[],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		if (materialSlots) {
			out.materialSlots = [...materialSlots];
		}
		const targetSet = new Set(faceIndices);
		out.faces.forEach((f, fi) => {
			if (targetSet.size === 0 || targetSet.has(fi)) {
				f.materialIndex = Math.max(0, Math.round(materialIndex));
			}
		});
		return out;
	},

	setMeshBuildingClass(
		mesh: MeshModelerTypes.EditableMeshData,
		meshClass: MeshModelerTypes.MeshBuildingClass,
		autoOrientInterior = true,
	): MeshModelerTypes.EditableMeshData {
		const prev = mesh.meshClass ?? "standard";
		let out = MeshModelerCore.cloneMesh(mesh);
		if (autoOrientInterior && ((meshClass === "interior" && prev !== "interior") || (prev === "interior" && meshClass === "exterior"))) {
			out = MeshModelerCore.flipNormals(out);
		}
		out.meshClass = meshClass;
		return out;
	},

	createExteriorInteriorShellPair(
		sourceMesh: MeshModelerTypes.EditableMeshData,
		gapPadding = 0.12,
	): {
		exterior: MeshModelerTypes.EditableMeshData;
		interior: MeshModelerTypes.EditableMeshData;
	} {
		const pad = Math.max(0.01, gapPadding);
		const interior = MeshModelerCore.flipNormals({
			...MeshModelerCore.cloneMesh(sourceMesh),
			name: `${sourceMesh.name}_interior`,
			meshClass: "interior",
		});
		const normals = computeVertexNormals(sourceMesh);
		const exterior = MeshModelerCore.cloneMesh(sourceMesh);
		exterior.name = `${sourceMesh.name}_exterior`;
		exterior.meshClass = "exterior";
		exterior.vertices = exterior.vertices.map((v, vi) => {
			const n = normals[vi] ?? [0, 1, 0];
			return [v[0] + n[0] * pad, v[1] + n[1] * pad, v[2] + n[2] * pad];
		});
		return { exterior, interior };
	},

	subdivideFaces(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices?: number[],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetSet = faceIndices ? new Set(faceIndices) : null;
		const nextFaces: MeshModelerTypes.MeshFace[] = [];

		out.faces.forEach((f, idx) => {
			if ((targetSet && !targetSet.has(idx)) || f.indices.length < 3) {
				nextFaces.push(f);
				return;
			}
			let cx = 0;
			let cy = 0;
			let cz = 0;
			for (const vi of f.indices) {
				const v = out.vertices[vi];
				cx += v[0];
				cy += v[1];
				cz += v[2];
			}
			const n = f.indices.length;
			const centerIdx = out.vertices.length;
			out.vertices.push([cx / n, cy / n, cz / n]);
			let cuv: MeshModelerTypes.Vec2Tuple | undefined;
			if (f.uvs && f.uvs.length === n) {
				let cu = 0;
				let cv = 0;
				for (const u of f.uvs) {
					cu += u[0];
					cv += u[1];
				}
				cuv = [cu / n, cv / n];
			}
			for (let i = 0; i < n; i++) {
				const nextIdx = (i + 1) % n;
				const a = f.indices[i];
				const b = f.indices[nextIdx];
				nextFaces.push({
					indices: [a, b, centerIdx],
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: f.uvs && cuv ? [f.uvs[i], f.uvs[nextIdx], cuv] : undefined,
				});
			}
		});

		out.faces = nextFaces;
		return out;
	},

	triangulate(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const tris: MeshModelerTypes.MeshFace[] = [];
		for (const f of out.faces) {
			if (f.indices.length < 3) continue;
			if (f.indices.length === 3) {
				tris.push(f);
				continue;
			}
			for (let i = 1; i < f.indices.length - 1; i++) {
				tris.push({
					indices: [f.indices[0], f.indices[i], f.indices[i + 1]],
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: f.uvs ? [f.uvs[0], f.uvs[i], f.uvs[i + 1]] : undefined,
				});
			}
		}
		out.faces = tris;
		return out;
	},

	flipNormals(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices?: number[],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetSet = faceIndices ? new Set(faceIndices) : null;
		out.faces.forEach((f, idx) => {
			if (!targetSet || targetSet.has(idx)) {
				f.indices.reverse();
				if (f.uvs) f.uvs.reverse();
			}
		});
		return out;
	},

	weldVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		epsilon = 1e-4,
	): MeshModelerTypes.EditableMeshData {
		const grid = Math.max(1e-6, epsilon);
		const keyToNewIdx = new Map<string, number>();
		const oldToNew = new Array<number>(mesh.vertices.length);
		const newVerts: MeshModelerTypes.Vec3Tuple[] = [];

		mesh.vertices.forEach((v, i) => {
			const kx = Math.round(v[0] / grid);
			const ky = Math.round(v[1] / grid);
			const kz = Math.round(v[2] / grid);
			const key = `${kx}:${ky}:${kz}`;
			let mapped = keyToNewIdx.get(key);
			if (mapped === undefined) {
				mapped = newVerts.length;
				newVerts.push([v[0], v[1], v[2]]);
				keyToNewIdx.set(key, mapped);
			}
			oldToNew[i] = mapped;
		});

		const newFaces: MeshModelerTypes.MeshFace[] = [];
		for (const f of mesh.faces) {
			const mappedIndices: number[] = [];
			const mappedUvs: MeshModelerTypes.Vec2Tuple[] = [];
			for (let k = 0; k < f.indices.length; k++) {
				const oldIdx = f.indices[k];
				const ni = oldToNew[oldIdx];
				if (mappedIndices.length === 0 || mappedIndices[mappedIndices.length - 1] !== ni) {
					mappedIndices.push(ni);
					if (f.uvs?.[k]) mappedUvs.push(f.uvs[k]);
				}
			}
			if (mappedIndices.length > 1 && mappedIndices[0] === mappedIndices[mappedIndices.length - 1]) {
				mappedIndices.pop();
				mappedUvs.pop();
			}
			if (mappedIndices.length >= 3) {
				newFaces.push({
					indices: mappedIndices,
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: mappedUvs.length === mappedIndices.length ? mappedUvs : undefined,
				});
			}
		}

		return {
			name: mesh.name,
			meshClass: mesh.meshClass,
			materialSlots: mesh.materialSlots ? [...mesh.materialSlots] : undefined,
			vertices: newVerts,
			faces: newFaces,
		};
	},

	mergeMeshes(
		meshes: MeshModelerTypes.EditableMeshData[],
		name = "MergedMesh",
	): MeshModelerTypes.EditableMeshData {
		const vertices: MeshModelerTypes.Vec3Tuple[] = [];
		const faces: MeshModelerTypes.MeshFace[] = [];
		const materialSlots: string[] = [];

		for (const m of meshes) {
			const offset = vertices.length;
			const slotOffset = materialSlots.length;
			if (m.materialSlots) {
				materialSlots.push(...m.materialSlots);
			}
			for (const v of m.vertices) {
				vertices.push([v[0], v[1], v[2]]);
			}
			for (const f of m.faces) {
				faces.push({
					indices: f.indices.map((i) => i + offset),
					materialIndex:
						f.materialIndex !== undefined && m.materialSlots
							? slotOffset + f.materialIndex
							: f.materialIndex,
					groupName: f.groupName,
					uvs: f.uvs ? f.uvs.map((u) => [u[0], u[1]]) : undefined,
				});
			}
		}
		return {
			name,
			meshClass: meshes[0]?.meshClass,
			materialSlots: materialSlots.length > 0 ? materialSlots : undefined,
			vertices,
			faces,
		};
	},

	fromRotRadians(
		pos?: MeshModelerTypes.Vec3Tuple,
		rotDeg?: MeshModelerTypes.Vec3Tuple,
		rotRad?: MeshModelerTypes.Vec3Tuple,
	): { pos: MeshModelerTypes.Vec3Tuple; rotDeg: MeshModelerTypes.Vec3Tuple } {
		return {
			pos: pos ?? [0, 0, 0],
			rotDeg: RotationDegreesUtils.resolveEulerDegrees(rotDeg, rotRad),
		};
	},
};
