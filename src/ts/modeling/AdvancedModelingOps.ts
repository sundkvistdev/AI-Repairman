import { AdvancedModelingOpsTypes } from "./AdvancedModelingOpsTypes";
import { MeshModelerCore } from "./MeshModelerCore";
import { MeshModelerTypes } from "./MeshModelerTypes";

function makeEdgeKey(a: number, b: number): string {
	return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function sub3(a: MeshModelerTypes.Vec3Tuple, b: MeshModelerTypes.Vec3Tuple): MeshModelerTypes.Vec3Tuple {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: MeshModelerTypes.Vec3Tuple, b: MeshModelerTypes.Vec3Tuple): MeshModelerTypes.Vec3Tuple {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(a: MeshModelerTypes.Vec3Tuple, s: number): MeshModelerTypes.Vec3Tuple {
	return [a[0] * s, a[1] * s, a[2] * s];
}

function cross3(a: MeshModelerTypes.Vec3Tuple, b: MeshModelerTypes.Vec3Tuple): MeshModelerTypes.Vec3Tuple {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
}

function dot3(a: MeshModelerTypes.Vec3Tuple, b: MeshModelerTypes.Vec3Tuple): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: MeshModelerTypes.Vec3Tuple): MeshModelerTypes.Vec3Tuple {
	const len = Math.hypot(v[0], v[1], v[2]);
	if (len <= 1e-8) return [0, 1, 0];
	return [v[0] / len, v[1] / len, v[2] / len];
}

function faceNormal(mesh: MeshModelerTypes.EditableMeshData, face: MeshModelerTypes.MeshFace): MeshModelerTypes.Vec3Tuple {
	if (face.indices.length < 3) return [0, 1, 0];
	const a = mesh.vertices[face.indices[0]] ?? [0, 0, 0];
	const b = mesh.vertices[face.indices[1]] ?? [0, 0, 0];
	const c = mesh.vertices[face.indices[2]] ?? [0, 0, 0];
	return normalize3(cross3(sub3(b, a), sub3(c, a)));
}

function lerp2(a: MeshModelerTypes.Vec2Tuple, b: MeshModelerTypes.Vec2Tuple, t: number): MeshModelerTypes.Vec2Tuple {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function lerp3(a: MeshModelerTypes.Vec3Tuple, b: MeshModelerTypes.Vec3Tuple, t: number): MeshModelerTypes.Vec3Tuple {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function orderBoundaryEdgesIntoLoops(edges: Array<[number, number]>): number[][] {
	const adj = new Map<number, number[]>();
	for (const [u, v] of edges) {
		const list = adj.get(u) ?? [];
		list.push(v);
		adj.set(u, list);
	}
	const used = new Set<string>();
	const loops: number[][] = [];
	for (const [startU, startV] of edges) {
		const k0 = `${startU}->${startV}`;
		if (used.has(k0)) continue;
		const loop: number[] = [startU];
		used.add(k0);
		let cur = startV;
		for (let guard = 0; guard < edges.length + 2; guard++) {
			if (cur === startU) break;
			loop.push(cur);
			const nexts = adj.get(cur) ?? [];
			const nxt = nexts.find((n) => !used.has(`${cur}->${n}`));
			if (nxt === undefined) break;
			used.add(`${cur}->${nxt}`);
			cur = nxt;
		}
		if (loop.length >= 3) {
			loops.push(loop);
		}
	}
	return loops;
}

export const AdvancedModelingOps = {
	insetFaces(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices: number[],
		insetRatio = 0.2,
		depthOffset = 0,
	): { mesh: MeshModelerTypes.EditableMeshData; innerFaceIndices: number[] } {
		const clamped = Math.max(0.02, Math.min(0.88, insetRatio));
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetSet = new Set(
			(faceIndices.length > 0 ? faceIndices : out.faces.map((_, idx) => idx)).filter(
				(i) => i >= 0 && i < out.faces.length,
			),
		);
		const innerFaceIndices: number[] = [];

		for (const fi of Array.from(targetSet)) {
			const f = out.faces[fi];
			if (!f || f.indices.length < 3) continue;
			const n = f.indices.length;
			let cx = 0;
			let cy = 0;
			let cz = 0;
			for (const vi of f.indices) {
				const v = out.vertices[vi];
				cx += v[0];
				cy += v[1];
				cz += v[2];
			}
			const center: MeshModelerTypes.Vec3Tuple = [cx / n, cy / n, cz / n];
			const normal = faceNormal(out, f);

			let cuv: MeshModelerTypes.Vec2Tuple | undefined;
			if (f.uvs && f.uvs.length === n) {
				let cu = 0;
				let cv = 0;
				for (const uv of f.uvs) {
					cu += uv[0];
					cv += uv[1];
				}
				cuv = [cu / n, cv / n];
			}

			const outerIndices = [...f.indices];
			const outerUvs = f.uvs ? f.uvs.map((u) => [u[0], u[1]] as MeshModelerTypes.Vec2Tuple) : null;
			const innerIndices: number[] = [];
			const innerUvs: MeshModelerTypes.Vec2Tuple[] = [];

			for (let i = 0; i < n; i++) {
				const v = out.vertices[outerIndices[i]];
				const p = lerp3(v, center, clamped);
				const shifted: MeshModelerTypes.Vec3Tuple = [
					p[0] + normal[0] * depthOffset,
					p[1] + normal[1] * depthOffset,
					p[2] + normal[2] * depthOffset,
				];
				innerIndices.push(out.vertices.length);
				out.vertices.push(shifted);
				if (outerUvs && cuv) {
					innerUvs.push(lerp2(outerUvs[i], cuv, clamped));
				}
			}

			f.indices = innerIndices;
			f.uvs = outerUvs && innerUvs.length === n ? innerUvs : f.uvs;
			innerFaceIndices.push(fi);

			for (let i = 0; i < n; i++) {
				const next = (i + 1) % n;
				out.faces.push({
					indices: [outerIndices[i], outerIndices[next], innerIndices[next], innerIndices[i]],
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs:
						outerUvs && innerUvs.length === n
							? [outerUvs[i], outerUvs[next], innerUvs[next], innerUvs[i]]
							: undefined,
				});
			}
		}

		return { mesh: out, innerFaceIndices };
	},

	bevelEdges(
		mesh: MeshModelerTypes.EditableMeshData,
		edgePairs: Array<[number, number]>,
		width = 0.025,
		segments = 1,
	): AdvancedModelingOpsTypes.BevelResult {
		if (edgePairs.length === 0 || Math.abs(width) < 1e-6) {
			return { mesh: MeshModelerCore.cloneMesh(mesh), bevelFaceIndices: [] };
		}
		const src = MeshModelerCore.cloneMesh(mesh);
		const d = Math.max(1e-4, Math.abs(width));
		const segCount = Math.max(1, Math.min(4, Math.round(segments)));

		const beveledEdgeSet = new Set<string>();
		const beveledVertSet = new Set<number>();
		for (const [a, b] of edgePairs) {
			if (a === b || a < 0 || b < 0 || a >= src.vertices.length || b >= src.vertices.length) continue;
			beveledEdgeSet.add(makeEdgeKey(a, b));
			beveledVertSet.add(a);
			beveledVertSet.add(b);
		}
		if (beveledEdgeSet.size === 0) {
			return { mesh: src, bevelFaceIndices: [] };
		}

		// Map each vertex -> incident beveled edges and incident faces
		const newVertices: MeshModelerTypes.Vec3Tuple[] = [];
		const copyVertex = (v: MeshModelerTypes.Vec3Tuple): number => {
			const idx = newVertices.length;
			newVertices.push([v[0], v[1], v[2]]);
			return idx;
		};

		// Keep original positions for un-beveled vertices, create per-(vertex, neighborEdge) offset vertices for beveled edges
		const unsplitVertMap = new Map<number, number>();
		src.vertices.forEach((v, vi) => {
			if (!beveledVertSet.has(vi)) {
				unsplitVertMap.set(vi, copyVertex(v));
			}
		});

		// For every face corner that touches a beveled edge, create an inset vertex inside that face
		// Keyed by `${faceIndex}:${cornerIndex}`
		const faceCornerVert = new Map<string, number>();
		const faceCornerUv = new Map<string, MeshModelerTypes.Vec2Tuple>();

		// Also track edge -> list of { faceIdx, aCorner, bCorner, aNew, bNew }
		const edgeSides = new Map<
			string,
			Array<{ faceIdx: number; dirSign: number; aOld: number; bOld: number; aNew: number; bNew: number }>
		>();

		// For corners on faces touching a vertex in beveledVertSet along edges NOT in beveledEdgeSet,
		// record edge-slide offset vertices keyed by `${vertIdx}|${edgeKey}`
		const slideVertMap = new Map<string, number>();
		const getEdgeSlideVert = (vertIdx: number, otherVertIdx: number): number => {
			const ek = makeEdgeKey(vertIdx, otherVertIdx);
			const key = `${vertIdx}|${ek}`;
			const existing = slideVertMap.get(key);
			if (existing !== undefined) return existing;
			const pV = src.vertices[vertIdx];
			const pO = src.vertices[otherVertIdx];
			const delta = sub3(pO, pV);
			const len = Math.hypot(delta[0], delta[1], delta[2]) || 1;
			const step = Math.min(d, len * 0.42);
			const pNew = add3(pV, scale3(delta, step / len));
			const nv = copyVertex(pNew);
			slideVertMap.set(key, nv);
			return nv;
		};

		src.faces.forEach((f, fi) => {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const vCurr = f.indices[i];
				if (!beveledVertSet.has(vCurr)) {
					faceCornerVert.set(`${fi}:${i}`, unsplitVertMap.get(vCurr)!);
					if (f.uvs?.[i]) faceCornerUv.set(`${fi}:${i}`, f.uvs[i]);
					continue;
				}
				const vPrev = f.indices[(i - 1 + n) % n];
				const vNext = f.indices[(i + 1) % n];
				const prevBeveled = beveledEdgeSet.has(makeEdgeKey(vPrev, vCurr));
				const nextBeveled = beveledEdgeSet.has(makeEdgeKey(vCurr, vNext));

				const pCurr = src.vertices[vCurr];
				const pPrev = src.vertices[vPrev];
				const pNext = src.vertices[vNext];
				const vecPrev = sub3(pPrev, pCurr);
				const vecNext = sub3(pNext, pCurr);
				const lenPrev = Math.hypot(vecPrev[0], vecPrev[1], vecPrev[2]) || 1;
				const lenNext = Math.hypot(vecNext[0], vecNext[1], vecNext[2]) || 1;

				let nv: number;
				if (prevBeveled && nextBeveled) {
					const sPrev = Math.min(d, lenPrev * 0.42) / lenPrev;
					const sNext = Math.min(d, lenNext * 0.42) / lenNext;
					const pOut = add3(pCurr, add3(scale3(vecPrev, sPrev), scale3(vecNext, sNext)));
					nv = copyVertex(pOut);
				} else if (prevBeveled && !nextBeveled) {
					nv = getEdgeSlideVert(vCurr, vNext);
				} else if (!prevBeveled && nextBeveled) {
					nv = getEdgeSlideVert(vCurr, vPrev);
				} else {
					// Face touches beveled vertex via non-beveled edges -> expanded in polygon step below
					nv = -1;
				}
				faceCornerVert.set(`${fi}:${i}`, nv);
				if (f.uvs?.[i]) faceCornerUv.set(`${fi}:${i}`, f.uvs[i]);
			}

			for (let i = 0; i < n; i++) {
				const nextI = (i + 1) % n;
				const aOld = f.indices[i];
				const bOld = f.indices[nextI];
				const ek = makeEdgeKey(aOld, bOld);
				if (!beveledEdgeSet.has(ek)) continue;
				const aNew = faceCornerVert.get(`${fi}:${i}`)!;
				const bNew = faceCornerVert.get(`${fi}:${nextI}`)!;
				const list = edgeSides.get(ek) ?? [];
				list.push({
					faceIdx: fi,
					dirSign: aOld < bOld ? 1 : -1,
					aOld,
					bOld,
					aNew,
					bNew,
				});
				edgeSides.set(ek, list);
			}
		});

		const nextFaces: MeshModelerTypes.MeshFace[] = [];
		const bevelFaceIndices: number[] = [];

		// 1. Rebuild original faces (expanding vertices where 2 non-beveled edges meet a beveled vertex)
		src.faces.forEach((f, fi) => {
			const n = f.indices.length;
			const rebuiltIdx: number[] = [];
			const rebuiltUvs: MeshModelerTypes.Vec2Tuple[] = [];
			const hasUvs = Boolean(f.uvs && f.uvs.length === n);

			for (let i = 0; i < n; i++) {
				const vCurr = f.indices[i];
				const mapped = faceCornerVert.get(`${fi}:${i}`) ?? -1;
				if (mapped >= 0) {
					rebuiltIdx.push(mapped);
					if (hasUvs && f.uvs?.[i]) rebuiltUvs.push(f.uvs[i]);
				} else {
					const vPrev = f.indices[(i - 1 + n) % n];
					const vNext = f.indices[(i + 1) % n];
					const sPrev = getEdgeSlideVert(vCurr, vPrev);
					const sNext = getEdgeSlideVert(vCurr, vNext);
					if (sPrev === sNext) {
						rebuiltIdx.push(sPrev);
						if (hasUvs && f.uvs?.[i]) rebuiltUvs.push(f.uvs[i]);
					} else {
						rebuiltIdx.push(sPrev, sNext);
						if (hasUvs && f.uvs?.[i]) {
							rebuiltUvs.push(f.uvs[i], f.uvs[i]);
						}
					}
				}
			}

			if (rebuiltIdx.length >= 3) {
				nextFaces.push({
					indices: rebuiltIdx,
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: hasUvs && rebuiltUvs.length === rebuiltIdx.length ? rebuiltUvs : undefined,
				});
			}
		});

		// 2. Build bevel strip faces across each beveled edge (with optional multi-segment arc)
		const vertNormals = MeshModelerCore.computeVertexNormals(src);
		for (const [, sides] of edgeSides) {
			if (sides.length !== 2) continue;
			const s0 = sides[0];
			const s1 = sides[1];
			// Align s0 (a0->b0) with s1 (where s1 runs opposite b1->a1 if manifold)
			const sameDir = s0.aOld === s1.aOld;
			const a0 = s0.aNew;
			const b0 = s0.bNew;
			const a1 = sameDir ? s1.aNew : s1.bNew;
			const b1 = sameDir ? s1.bNew : s1.aNew;
			const baseMatIdx = src.faces[s0.faceIdx]?.materialIndex;

			if (segCount === 1) {
				bevelFaceIndices.push(nextFaces.length);
				nextFaces.push({
					indices: [b0, a0, a1, b1],
					materialIndex: baseMatIdx,
					uvs: [
						[1, 0],
						[0, 0],
						[0, 1],
						[1, 1],
					],
				});
			} else {
				const nA = vertNormals[s0.aOld] ?? [0, 1, 0];
				const nB = vertNormals[s0.bOld] ?? [0, 1, 0];
				const pA0 = newVertices[a0];
				const pA1 = newVertices[a1];
				const pB0 = newVertices[b0];
				const pB1 = newVertices[b1];
				const archOffset = d * 0.18;

				const rowA: number[] = [a0];
				const rowB: number[] = [b0];
				for (let k = 1; k < segCount; k++) {
					const t = k / segCount;
					const bulge = Math.sin(t * Math.PI) * archOffset;
					const pa = add3(lerp3(pA0, pA1, t), scale3(nA, bulge));
					const pb = add3(lerp3(pB0, pB1, t), scale3(nB, bulge));
					rowA.push(copyVertex(pa));
					rowB.push(copyVertex(pb));
				}
				rowA.push(a1);
				rowB.push(b1);

				for (let k = 0; k < segCount; k++) {
					bevelFaceIndices.push(nextFaces.length);
					nextFaces.push({
						indices: [rowB[k], rowA[k], rowA[k + 1], rowB[k + 1]],
						materialIndex: baseMatIdx,
						uvs: [
							[1, k / segCount],
							[0, k / segCount],
							[0, (k + 1) / segCount],
							[1, (k + 1) / segCount],
						],
					});
				}
			}
		}

		// 3. Emit corner cap faces at vertices where >= 3 beveled edges meet (3 faces got separate faceCornerVerts)
		const vertToBevelCorners = new Map<number, Set<number>>();
		for (const [, sides] of edgeSides) {
			for (const s of sides) {
				const setA = vertToBevelCorners.get(s.aOld) ?? new Set<number>();
				setA.add(s.aNew);
				vertToBevelCorners.set(s.aOld, setA);
				const setB = vertToBevelCorners.get(s.bOld) ?? new Set<number>();
				setB.add(s.bNew);
				vertToBevelCorners.set(s.bOld, setB);
			}
		}
		for (const [oldVertIdx, newCornerSet] of vertToBevelCorners) {
			if (newCornerSet.size < 3) continue;
			// Only emit a corner patch if no un-beveled face already closed this vertex using getEdgeSlideVert
			const allIncidentBeveled = src.faces.every((f) => {
				const idxInFace = f.indices.indexOf(oldVertIdx);
				if (idxInFace < 0) return true;
				const n = f.indices.length;
				const vp = f.indices[(idxInFace - 1 + n) % n];
				const vn = f.indices[(idxInFace + 1) % n];
				return (
					beveledEdgeSet.has(makeEdgeKey(vp, oldVertIdx)) &&
					beveledEdgeSet.has(makeEdgeKey(oldVertIdx, vn))
				);
			});
			if (!allIncidentBeveled) continue;

			const cornerIds = Array.from(newCornerSet);
			const nV = vertNormals[oldVertIdx] ?? [0, 1, 0];
			const centerPos = cornerIds.reduce<MeshModelerTypes.Vec3Tuple>(
				(acc, id) => add3(acc, newVertices[id]),
				[0, 0, 0],
			);
			const cAvg = scale3(centerPos, 1 / cornerIds.length);
			// Tangent basis around nV for cyclic winding order
			const refAxis: MeshModelerTypes.Vec3Tuple = Math.abs(nV[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
			const tanU = normalize3(cross3(refAxis, nV));
			const tanV = cross3(nV, tanU);
			cornerIds.sort((ia, ib) => {
				const da = sub3(newVertices[ia], cAvg);
				const db = sub3(newVertices[ib], cAvg);
				const angA = Math.atan2(dot3(da, tanV), dot3(da, tanU));
				const angB = Math.atan2(dot3(db, tanV), dot3(db, tanU));
				return angA - angB;
			});

			// Ensure outward normal matches nV
			const checkN = cross3(
				sub3(newVertices[cornerIds[1]], newVertices[cornerIds[0]]),
				sub3(newVertices[cornerIds[2]], newVertices[cornerIds[0]]),
			);
			if (dot3(checkN, nV) < 0) {
				cornerIds.reverse();
			}
			bevelFaceIndices.push(nextFaces.length);
			nextFaces.push({
				indices: cornerIds,
				materialIndex: 0,
				uvs: cornerIds.map((_, ci) => [
					0.5 + 0.4 * Math.cos((ci / cornerIds.length) * Math.PI * 2),
					0.5 + 0.4 * Math.sin((ci / cornerIds.length) * Math.PI * 2),
				]),
			});
		}

		const result = MeshModelerCore.weldVertices(
			{
				name: src.name,
				meshClass: src.meshClass,
				materialSlots: src.materialSlots ? [...src.materialSlots] : undefined,
				vertices: newVertices,
				faces: nextFaces,
			},
			1e-6,
		);
		return { mesh: result, bevelFaceIndices };
	},

	bisectMeshPlane(
		mesh: MeshModelerTypes.EditableMeshData,
		axis: AdvancedModelingOpsTypes.SymmetryAxis,
		offset = 0,
		clearSide: AdvancedModelingOpsTypes.BisectClearSide = "none",
		fillCap = true,
	): AdvancedModelingOpsTypes.BisectResult {
		const axisIdx = axis === "x" ? 0 : axis === "y" ? 1 : 2;
		const src = MeshModelerCore.cloneMesh(mesh);
		const eps = 1e-6;
		const dists = src.vertices.map((v) => v[axisIdx] - offset);

		const newVerts: MeshModelerTypes.Vec3Tuple[] = src.vertices.map((v) => [v[0], v[1], v[2]]);
		const cutEdgeVertCache = new Map<string, number>();
		const cutVertexIndicesSet = new Set<number>();

		const getEdgeCutVert = (a: number, b: number): number => {
			const ek = makeEdgeKey(a, b);
			const existing = cutEdgeVertCache.get(ek);
			if (existing !== undefined) return existing;
			const da = dists[a];
			const db = dists[b];
			const t = Math.max(0, Math.min(1, da / (da - db)));
			const p = lerp3(newVerts[a], newVerts[b], t);
			p[axisIdx] = offset;
			const idx = newVerts.length;
			newVerts.push(p);
			cutEdgeVertCache.set(ek, idx);
			cutVertexIndicesSet.add(idx);
			return idx;
		};

		const nextFaces: MeshModelerTypes.MeshFace[] = [];
		const capEdges: Array<[number, number]> = [];

		for (const f of src.faces) {
			const n = f.indices.length;
			if (n < 3) continue;
			const fDists = f.indices.map((vi) => dists[vi]);
			const hasPos = fDists.some((d) => d > eps);
			const hasNeg = fDists.some((d) => d < -eps);

			if (!hasPos || !hasNeg) {
				const onPos = fDists.some((d) => d > eps) || !hasNeg;
				if ((clearSide === "positive" && onPos) || (clearSide === "negative" && !onPos)) {
					continue;
				}
				f.indices.forEach((vi, k) => {
					if (Math.abs(dists[vi]) <= eps) cutVertexIndicesSet.add(vi);
					const nextVi = f.indices[(k + 1) % n];
					if (Math.abs(dists[vi]) <= eps && Math.abs(dists[nextVi]) <= eps) {
						capEdges.push([vi, nextVi]);
					}
				});
				nextFaces.push(f);
				continue;
			}

			// Split polygon into positive and negative loops
			const posIdx: number[] = [];
			const posUv: MeshModelerTypes.Vec2Tuple[] = [];
			const negIdx: number[] = [];
			const negUv: MeshModelerTypes.Vec2Tuple[] = [];
			const hasUvs = Boolean(f.uvs && f.uvs.length === n);
			let enterPosCut = -1;
			let exitPosCut = -1;

			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				const vi = f.indices[i];
				const vj = f.indices[j];
				const di = fDists[i];
				const dj = fDists[j];
				const uvi = f.uvs?.[i];
				const uvj = f.uvs?.[j];

				if (di >= -eps) {
					posIdx.push(vi);
					if (hasUvs && uvi) posUv.push(uvi);
				}
				if (di <= eps) {
					negIdx.push(vi);
					if (hasUvs && uvi) negUv.push(uvi);
				}
				if (Math.abs(di) <= eps) cutVertexIndicesSet.add(vi);

				if ((di > eps && dj < -eps) || (di < -eps && dj > eps)) {
					const cutV = getEdgeCutVert(vi, vj);
					const t = Math.max(0, Math.min(1, di / (di - dj)));
					const cutUv = hasUvs && uvi && uvj ? lerp2(uvi, uvj, t) : undefined;
					posIdx.push(cutV);
					negIdx.push(cutV);
					if (cutUv) {
						posUv.push(cutUv);
						negUv.push(cutUv);
					}
					if (di > eps) exitPosCut = cutV;
					else enterPosCut = cutV;
				}
			}

			if (enterPosCut >= 0 && exitPosCut >= 0 && enterPosCut !== exitPosCut) {
				if (clearSide === "positive") {
					capEdges.push([enterPosCut, exitPosCut]);
				} else if (clearSide === "negative") {
					capEdges.push([exitPosCut, enterPosCut]);
				}
			}

			if (clearSide !== "positive" && posIdx.length >= 3) {
				nextFaces.push({
					indices: posIdx,
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: hasUvs && posUv.length === posIdx.length ? posUv : undefined,
				});
			}
			if (clearSide !== "negative" && negIdx.length >= 3) {
				nextFaces.push({
					indices: negIdx,
					materialIndex: f.materialIndex,
					groupName: f.groupName,
					uvs: hasUvs && negUv.length === negIdx.length ? negUv : undefined,
				});
			}
		}

		let capFaceIndex: number | null = null;
		if (fillCap && clearSide !== "none" && capEdges.length >= 3) {
			const planeNormal: MeshModelerTypes.Vec3Tuple = [0, 0, 0];
			planeNormal[axisIdx] = clearSide === "positive" ? 1 : -1;
			const loops = orderBoundaryEdgesIntoLoops(capEdges);
			for (const loop of loops) {
				if (loop.length < 3) continue;
				const pa = newVerts[loop[0]];
				const pb = newVerts[loop[1]];
				const pc = newVerts[loop[2]];
				const nCheck = cross3(sub3(pb, pa), sub3(pc, pa));
				const ordered = dot3(nCheck, planeNormal) < 0 ? [...loop].reverse() : loop;
				capFaceIndex = nextFaces.length;
				nextFaces.push({
					indices: ordered,
					materialIndex: 0,
					uvs: ordered.map((vi) => {
						const v = newVerts[vi];
						if (axis === "y") return [v[0] + 0.5, v[2] + 0.5];
						if (axis === "x") return [v[2] + 0.5, v[1] + 0.5];
						return [v[0] + 0.5, v[1] + 0.5];
					}),
				});
			}
		}

		const welded = MeshModelerCore.weldVertices(
			{
				name: src.name,
				meshClass: src.meshClass,
				materialSlots: src.materialSlots ? [...src.materialSlots] : undefined,
				vertices: newVerts,
				faces: nextFaces,
			},
			1e-6,
		);

		const usedVerts = new Set<number>();
		for (const f of welded.faces) {
			for (const vi of f.indices) usedVerts.add(vi);
		}
		const remap = new Map<number, number>();
		const compactVerts: MeshModelerTypes.Vec3Tuple[] = [];
		welded.vertices.forEach((v, idx) => {
			if (!usedVerts.has(idx)) return;
			remap.set(idx, compactVerts.length);
			compactVerts.push(v);
		});
		const pruned: MeshModelerTypes.EditableMeshData = {
			...welded,
			vertices: compactVerts,
			faces: welded.faces.map((f) => ({
				...f,
				indices: f.indices.map((vi) => remap.get(vi) ?? vi),
			})),
		};
		const cutVertsOut: number[] = [];
		pruned.vertices.forEach((v, vi) => {
			if (Math.abs(v[axisIdx] - offset) <= 1e-4) {
				cutVertsOut.push(vi);
			}
		});

		return {
			mesh: pruned,
			cutVertexIndices: cutVertsOut,
			capFaceIndex,
		};
	},

	mirrorMesh(
		mesh: MeshModelerTypes.EditableMeshData,
		axis: AdvancedModelingOpsTypes.SymmetryAxis = "x",
		weldCenterThreshold = 0.004,
		keepOriginal = true,
	): MeshModelerTypes.EditableMeshData {
		const axisIdx = axis === "x" ? 0 : axis === "y" ? 1 : 2;
		const mirrored = MeshModelerCore.cloneMesh(mesh);
		mirrored.vertices = mirrored.vertices.map((v) => {
			const next: MeshModelerTypes.Vec3Tuple = [v[0], v[1], v[2]];
			next[axisIdx] = -next[axisIdx];
			return next;
		});
		// Negative scale flips orientation -> reverse winding so face normals remain outward
		mirrored.faces = mirrored.faces.map((f) => ({
			...f,
			indices: [...f.indices].reverse(),
			uvs: f.uvs ? [...f.uvs].reverse() : undefined,
		}));

		if (!keepOriginal) {
			return mirrored;
		}
		const merged = MeshModelerCore.mergeMeshes([mesh, mirrored], mesh.name);
		return weldCenterThreshold > 0
			? MeshModelerCore.weldVertices(merged, weldCenterThreshold)
			: merged;
	},

	revolveLatheProfile(
		points2d: MeshModelerTypes.Vec2Tuple[],
		segments = 16,
		angleDeg = 360,
		name = "LatheMesh",
	): MeshModelerTypes.EditableMeshData {
		const pts = points2d.length >= 2 ? points2d : [[0.01, -0.2], [0.18, -0.2], [0.12, 0.0], [0.2, 0.2], [0.01, 0.2]];
		const segs = Math.max(3, Math.min(64, Math.round(segments)));
		const fullCircle = Math.abs(angleDeg - 360) < 0.01;
		const radTotal = (Math.max(15, Math.min(360, angleDeg)) * Math.PI) / 180;
		const ringCols = fullCircle ? segs : segs + 1;
		const pCount = pts.length;

		const vertices: MeshModelerTypes.Vec3Tuple[] = [];
		const faces: MeshModelerTypes.MeshFace[] = [];

		for (let s = 0; s < ringCols; s++) {
			const u = s / segs;
			const theta = u * radTotal;
			const cosT = Math.cos(theta);
			const sinT = Math.sin(theta);
			for (let j = 0; j < pCount; j++) {
				const r = Math.max(0, pts[j][0]);
				const y = pts[j][1];
				vertices.push([cosT * r, y, sinT * r]);
			}
		}

		for (let s = 0; s < segs; s++) {
			const sNext = fullCircle ? (s + 1) % segs : s + 1;
			for (let j = 0; j < pCount - 1; j++) {
				const i00 = s * pCount + j;
				const i01 = s * pCount + j + 1;
				const i10 = sNext * pCount + j;
				const i11 = sNext * pCount + j + 1;
				const u0 = s / segs;
				const u1 = (s + 1) / segs;
				const v0 = j / (pCount - 1);
				const v1 = (j + 1) / (pCount - 1);
				faces.push({
					indices: [i00, i01, i11, i10],
					uvs: [
						[u0, v0],
						[u0, v1],
						[u1, v1],
						[u1, v0],
					],
				});
			}
		}

		// Close bottom & top if open ring radius > eps
		const firstR = pts[0][0];
		if (firstR > 1e-4) {
			const botCenter = vertices.length;
			vertices.push([0, pts[0][1], 0]);
			for (let s = 0; s < segs; s++) {
				const sNext = fullCircle ? (s + 1) % segs : s + 1;
				faces.push({
					indices: [botCenter, s * pCount, sNext * pCount],
					uvs: [
						[0.5, 0.5],
						[0.5 + 0.5 * Math.cos((s / segs) * radTotal), 0.5 + 0.5 * Math.sin((s / segs) * radTotal)],
						[0.5 + 0.5 * Math.cos(((s + 1) / segs) * radTotal), 0.5 + 0.5 * Math.sin(((s + 1) / segs) * radTotal)],
					],
				});
			}
		}
		const lastR = pts[pCount - 1][0];
		if (lastR > 1e-4) {
			const topCenter = vertices.length;
			vertices.push([0, pts[pCount - 1][1], 0]);
			for (let s = 0; s < segs; s++) {
				const sNext = fullCircle ? (s + 1) % segs : s + 1;
				faces.push({
					indices: [topCenter, sNext * pCount + pCount - 1, s * pCount + pCount - 1],
					uvs: [
						[0.5, 0.5],
						[0.5 + 0.5 * Math.cos(((s + 1) / segs) * radTotal), 0.5 + 0.5 * Math.sin(((s + 1) / segs) * radTotal)],
						[0.5 + 0.5 * Math.cos((s / segs) * radTotal), 0.5 + 0.5 * Math.sin((s / segs) * radTotal)],
					],
				});
			}
		}

		return MeshModelerCore.weldVertices(
			{
				name,
				meshClass: "standard",
				vertices,
				faces,
			},
			1e-5,
		);
	},

	extrudePolygon2d(
		points2d: MeshModelerTypes.Vec2Tuple[],
		depth = 0.2,
		bevel = 0,
		name = "ExtrudedProfile",
	): MeshModelerTypes.EditableMeshData {
		const pts = points2d.length >= 3 ? points2d : [[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]];
		const n = pts.length;
		const hz = Math.max(0.01, depth) * 0.5;
		const b = Math.max(0, Math.min(0.45, bevel));

		let cx = 0;
		let cy = 0;
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		for (const [x, y] of pts) {
			cx += x;
			cy += y;
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
		cx /= n;
		cy /= n;
		const spanX = Math.max(1e-4, maxX - minX);
		const spanY = Math.max(1e-4, maxY - minY);

		// Ensure CCW winding in XY
		let area2 = 0;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			area2 += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
		}
		const poly = area2 >= 0 ? pts : [...pts].reverse();

		const vertices: MeshModelerTypes.Vec3Tuple[] = [];
		const frontUvs: MeshModelerTypes.Vec2Tuple[] = [];
		const backUvs: MeshModelerTypes.Vec2Tuple[] = [];
		const scaleFactor = 1 - b;

		// Back ring (0..n-1) and Front ring (n..2n-1)
		for (let i = 0; i < n; i++) {
			const x = cx + (poly[i][0] - cx) * scaleFactor;
			const y = cy + (poly[i][1] - cy) * scaleFactor;
			vertices.push([x, y, -hz]);
			backUvs.push([(x - minX) / spanX, (y - minY) / spanY]);
		}
		for (let i = 0; i < n; i++) {
			const x = cx + (poly[i][0] - cx) * scaleFactor;
			const y = cy + (poly[i][1] - cy) * scaleFactor;
			vertices.push([x, y, hz]);
			frontUvs.push([(x - minX) / spanX, (y - minY) / spanY]);
		}

		const faces: MeshModelerTypes.MeshFace[] = [
			{ indices: Array.from({ length: n }, (_, i) => n + i), uvs: frontUvs },
			{ indices: Array.from({ length: n }, (_, i) => n - 1 - i), uvs: [...backUvs].reverse() },
		];

		for (let i = 0; i < n; i++) {
			const next = (i + 1) % n;
			faces.push({
				indices: [i, next, n + next, n + i],
				uvs: [
					[i / n, 0],
					[(i + 1) / n, 0],
					[(i + 1) / n, 1],
					[i / n, 1],
				],
			});
		}

		return {
			name,
			meshClass: "standard",
			vertices,
			faces,
		};
	},

	bridgeEdgeLoops(
		mesh: MeshModelerTypes.EditableMeshData,
		edgesA: Array<[number, number]>,
		edgesB: Array<[number, number]>,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const count = Math.min(edgesA.length, edgesB.length);
		for (let i = 0; i < count; i++) {
			const [a0, a1] = edgesA[i];
			const [b0, b1] = edgesB[i];
			if (
				a0 < 0 ||
				a1 < 0 ||
				b0 < 0 ||
				b1 < 0 ||
				a0 >= out.vertices.length ||
				a1 >= out.vertices.length ||
				b0 >= out.vertices.length ||
				b1 >= out.vertices.length
			) {
				continue;
			}
			// Pick closer pairing between (a0-b0, a1-b1) vs crossed (a0-b1, a1-b0)
			const dDirect =
				Math.hypot(
					out.vertices[a0][0] - out.vertices[b0][0],
					out.vertices[a0][1] - out.vertices[b0][1],
					out.vertices[a0][2] - out.vertices[b0][2],
				) +
				Math.hypot(
					out.vertices[a1][0] - out.vertices[b1][0],
					out.vertices[a1][1] - out.vertices[b1][1],
					out.vertices[a1][2] - out.vertices[b1][2],
				);
			const dCross =
				Math.hypot(
					out.vertices[a0][0] - out.vertices[b1][0],
					out.vertices[a0][1] - out.vertices[b1][1],
					out.vertices[a0][2] - out.vertices[b1][2],
				) +
				Math.hypot(
					out.vertices[a1][0] - out.vertices[b0][0],
					out.vertices[a1][1] - out.vertices[b0][1],
					out.vertices[a1][2] - out.vertices[b0][2],
				);
			const quad = dDirect <= dCross ? [a0, a1, b1, b0] : [a0, a1, b0, b1];
			out.faces.push({
				indices: quad,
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

	smoothVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		vertexIndices?: number[],
		factor = 0.5,
		iterations = 1,
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const k = Math.max(0.05, Math.min(1.0, factor));
		const steps = Math.max(1, Math.min(8, Math.round(iterations)));
		const targetSet =
			vertexIndices && vertexIndices.length > 0
				? new Set(vertexIndices.filter((vi) => vi >= 0 && vi < out.vertices.length))
				: new Set(out.vertices.map((_, i) => i));

		const neighbors = new Map<number, Set<number>>();
		for (const f of out.faces) {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const a = f.indices[i];
				const b = f.indices[(i + 1) % n];
				if (a === b) continue;
				const sa = neighbors.get(a) ?? new Set<number>();
				sa.add(b);
				neighbors.set(a, sa);
				const sb = neighbors.get(b) ?? new Set<number>();
				sb.add(a);
				neighbors.set(b, sb);
			}
		}

		for (let iter = 0; iter < steps; iter++) {
			const snapshot = out.vertices.map((v) => [v[0], v[1], v[2]] as MeshModelerTypes.Vec3Tuple);
			for (const vi of targetSet) {
				const nb = neighbors.get(vi);
				if (!nb || nb.size === 0) continue;
				let ax = 0;
				let ay = 0;
				let az = 0;
				for (const ni of nb) {
					const nv = snapshot[ni];
					ax += nv[0];
					ay += nv[1];
					az += nv[2];
				}
				const count = nb.size;
				const cur = snapshot[vi];
				out.vertices[vi] = [
					cur[0] + (ax / count - cur[0]) * k,
					cur[1] + (ay / count - cur[1]) * k,
					cur[2] + (az / count - cur[2]) * k,
				];
			}
		}
		return out;
	},

	arrayDuplicate(
		mesh: MeshModelerTypes.EditableMeshData,
		count: number,
		offsetPos: MeshModelerTypes.Vec3Tuple = [0.25, 0, 0],
		offsetRotDeg: MeshModelerTypes.Vec3Tuple = [0, 0, 0],
		offsetScale: MeshModelerTypes.Vec3Tuple = [1, 1, 1],
	): MeshModelerTypes.EditableMeshData {
		const instancesCount = Math.max(1, Math.min(32, Math.round(count)));
		const chunks: MeshModelerTypes.EditableMeshData[] = [];
		for (let i = 0; i < instancesCount; i++) {
			const p: MeshModelerTypes.Vec3Tuple = [
				offsetPos[0] * i,
				offsetPos[1] * i,
				offsetPos[2] * i,
			];
			const r: MeshModelerTypes.Vec3Tuple = [
				offsetRotDeg[0] * i,
				offsetRotDeg[1] * i,
				offsetRotDeg[2] * i,
			];
			const s: MeshModelerTypes.Vec3Tuple = [
				Math.pow(offsetScale[0], i),
				Math.pow(offsetScale[1], i),
				Math.pow(offsetScale[2], i),
			];
			chunks.push(MeshModelerCore.transformMesh(mesh, p, r, s));
		}
		return MeshModelerCore.mergeMeshes(chunks, mesh.name);
	},

	deleteFaces(
		mesh: MeshModelerTypes.EditableMeshData,
		faceIndices: number[],
	): MeshModelerTypes.EditableMeshData {
		if (faceIndices.length === 0) return mesh;
		const drop = new Set(faceIndices);
		const out = MeshModelerCore.cloneMesh(mesh);
		out.faces = out.faces.filter((_, fi) => !drop.has(fi));
		return out.faces.length > 0 ? out : mesh;
	},

	capOpenHoles(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const directedEdges = new Set<string>();
		const allPairs: Array<[number, number]> = [];
		for (const f of out.faces) {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const a = f.indices[i];
				const b = f.indices[(i + 1) % n];
				directedEdges.add(`${a}->${b}`);
				allPairs.push([a, b]);
			}
		}
		// Boundary half-edges have NO reverse twin; cap loop uses reverse direction (b -> a)
		const capEdges: Array<[number, number]> = [];
		for (const [a, b] of allPairs) {
			if (!directedEdges.has(`${b}->${a}`)) {
				capEdges.push([b, a]);
			}
		}
		const loops = orderBoundaryEdgesIntoLoops(capEdges);
		for (const loop of loops) {
			if (loop.length < 3) continue;
			out.faces.push({
				indices: loop,
				materialIndex: 0,
				uvs: loop.map((_, idx) => [
					0.5 + 0.45 * Math.cos((idx / loop.length) * Math.PI * 2),
					0.5 + 0.45 * Math.sin((idx / loop.length) * Math.PI * 2),
				]),
			});
		}
		return out;
	},
};
