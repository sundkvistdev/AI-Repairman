import { MeshModelerCore } from "./MeshModelerCore";
import { MeshModelerTypes } from "./MeshModelerTypes";
import { UvUnwrapperTypes } from "./UvUnwrapperTypes";

function quantUvKey(vertIdx: number, u: number, v: number): string {
	return `${vertIdx}:${Math.round(u * 2000)}:${Math.round(v * 2000)}`;
}

function makeEdgeKey3d(a: number, b: number): string {
	return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function computeFaceAreaAndNormal(
	mesh: MeshModelerTypes.EditableMeshData,
	face: MeshModelerTypes.MeshFace,
): { normal: MeshModelerTypes.Vec3Tuple; area: number } {
	if (face.indices.length < 3) return { normal: [0, 1, 0], area: 0 };
	const v0 = mesh.vertices[face.indices[0]] ?? [0, 0, 0];
	let nx = 0;
	let ny = 0;
	let nz = 0;
	for (let i = 1; i < face.indices.length - 1; i++) {
		const v1 = mesh.vertices[face.indices[i]] ?? v0;
		const v2 = mesh.vertices[face.indices[i + 1]] ?? v0;
		const ax = v1[0] - v0[0];
		const ay = v1[1] - v0[1];
		const az = v1[2] - v0[2];
		const bx = v2[0] - v0[0];
		const by = v2[1] - v0[1];
		const bz = v2[2] - v0[2];
		nx += ay * bz - az * by;
		ny += az * bx - ax * bz;
		nz += ax * by - ay * bx;
	}
	const len = Math.hypot(nx, ny, nz);
	if (len <= 1e-8) return { normal: [0, 1, 0], area: 0 };
	return {
		normal: [nx / len, ny / len, nz / len],
		area: len * 0.5,
	};
}

function computeFaceUvArea(uvs: MeshModelerTypes.Vec2Tuple[] | undefined): number {
	if (!uvs || uvs.length < 3) return 0;
	let sum = 0;
	for (let i = 0; i < uvs.length; i++) {
		const j = (i + 1) % uvs.length;
		sum += uvs[i][0] * uvs[j][1] - uvs[j][0] * uvs[i][1];
	}
	return Math.abs(sum) * 0.5;
}

function buildTangentBasis(normal: MeshModelerTypes.Vec3Tuple): {
	tangent: MeshModelerTypes.Vec3Tuple;
	bitangent: MeshModelerTypes.Vec3Tuple;
} {
	const up: MeshModelerTypes.Vec3Tuple =
		Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
	// tangent = normalize(cross(up, normal))
	let tx = up[1] * normal[2] - up[2] * normal[1];
	let ty = up[2] * normal[0] - up[0] * normal[2];
	let tz = up[0] * normal[1] - up[1] * normal[0];
	const tLen = Math.hypot(tx, ty, tz) || 1;
	tx /= tLen;
	ty /= tLen;
	tz /= tLen;
	// bitangent = cross(normal, tangent)
	const bx = normal[1] * tz - normal[2] * ty;
	const by = normal[2] * tx - normal[0] * tz;
	const bz = normal[0] * ty - normal[1] * tx;
	return {
		tangent: [tx, ty, tz],
		bitangent: [bx, by, bz],
	};
}

function resolveCornerSelection(
	mesh: MeshModelerTypes.EditableMeshData,
	refs: UvUnwrapperTypes.UvCornerRef[],
): UvUnwrapperTypes.UvCornerRef[] {
	if (refs.length > 0) return refs;
	const all: UvUnwrapperTypes.UvCornerRef[] = [];
	mesh.faces.forEach((f, fi) => {
		for (let ci = 0; ci < f.indices.length; ci++) {
			all.push({ faceIndex: fi, cornerIndex: ci });
		}
	});
	return all;
}

export const UvUnwrapper = {
	ensureCornerUvs(mesh: MeshModelerTypes.EditableMeshData): MeshModelerTypes.EditableMeshData {
		const needsAny = mesh.faces.some((f) => !f.uvs || f.uvs.length !== f.indices.length);
		if (!needsAny) return MeshModelerCore.cloneMesh(mesh);

		// Populate missing face UVs from vertex UVs if present, otherwise box project missing faces
		const out = MeshModelerCore.cloneMesh(mesh);
		const missingIndices: number[] = [];
		out.faces.forEach((f, fi) => {
			if (f.uvs && f.uvs.length === f.indices.length) return;
			if (out.uvs && f.indices.every((vi) => Boolean(out.uvs?.[vi]))) {
				f.uvs = f.indices.map((vi) => [out.uvs![vi][0], out.uvs![vi][1]]);
			} else {
				missingIndices.push(fi);
			}
		});
		if (missingIndices.length > 0) {
			return MeshModelerCore.projectUVs(out, "box", [1, 1], [0, 0], 0, missingIndices);
		}
		return out;
	},

	extractUvIslands(mesh: MeshModelerTypes.EditableMeshData): UvUnwrapperTypes.UvIslandInfo[] {
		const withUvs = UvUnwrapper.ensureCornerUvs(mesh);
		const uvEdgeToFaces = new Map<string, number[]>();

		withUvs.faces.forEach((f, fi) => {
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				const uvA = f.uvs?.[i] ?? [0, 0];
				const uvB = f.uvs?.[j] ?? [0, 0];
				const qa = quantUvKey(f.indices[i], uvA[0], uvA[1]);
				const qb = quantUvKey(f.indices[j], uvB[0], uvB[1]);
				const key = qa < qb ? `${qa}|${qb}` : `${qb}|${qa}`;
				const list = uvEdgeToFaces.get(key) ?? [];
				list.push(fi);
				uvEdgeToFaces.set(key, list);
			}
		});

		const visited = new Uint8Array(withUvs.faces.length);
		const islands: UvUnwrapperTypes.UvIslandInfo[] = [];

		for (let startF = 0; startF < withUvs.faces.length; startF++) {
			if (visited[startF]) continue;
			const queue: number[] = [startF];
			visited[startF] = 1;
			const faceIndices: number[] = [];

			while (queue.length > 0) {
				const fi = queue.pop()!;
				faceIndices.push(fi);
				const f = withUvs.faces[fi];
				const n = f.indices.length;
				for (let i = 0; i < n; i++) {
					const j = (i + 1) % n;
					const uvA = f.uvs?.[i] ?? [0, 0];
					const uvB = f.uvs?.[j] ?? [0, 0];
					const qa = quantUvKey(f.indices[i], uvA[0], uvA[1]);
					const qb = quantUvKey(f.indices[j], uvB[0], uvB[1]);
					const key = qa < qb ? `${qa}|${qb}` : `${qb}|${qa}`;
					const adj = uvEdgeToFaces.get(key) ?? [];
					for (const nfi of adj) {
						if (!visited[nfi]) {
							visited[nfi] = 1;
							queue.push(nfi);
						}
					}
				}
			}

			let minU = Infinity;
			let maxU = -Infinity;
			let minV = Infinity;
			let maxV = -Infinity;
			let areaUv = 0;
			let area3d = 0;
			for (const fi of faceIndices) {
				const f = withUvs.faces[fi];
				area3d += computeFaceAreaAndNormal(withUvs, f).area;
				areaUv += computeFaceUvArea(f.uvs);
				for (const [u, v] of f.uvs ?? []) {
					if (u < minU) minU = u;
					if (u > maxU) maxU = u;
					if (v < minV) minV = v;
					if (v > maxV) maxV = v;
				}
			}

			islands.push({
				id: islands.length,
				faceIndices,
				minU: Number.isFinite(minU) ? minU : 0,
				maxU: Number.isFinite(maxU) ? maxU : 0,
				minV: Number.isFinite(minV) ? minV : 0,
				maxV: Number.isFinite(maxV) ? maxV : 0,
				areaUv,
				area3d,
			});
		}

		return islands;
	},

	packUvIslands(
		mesh: MeshModelerTypes.EditableMeshData,
		margin = 0.02,
		preserveAreaScale = true,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const islands = UvUnwrapper.extractUvIslands(out);
		if (islands.length === 0) return out;

		const pad = Math.max(0.002, Math.min(0.1, margin));
		// Measure world area vs UV area if preserveAreaScale
		interface ChartBox {
			island: UvUnwrapperTypes.UvIslandInfo;
			w: number;
			h: number;
		}

		const boxes: ChartBox[] = islands.map((isl) => {
			let rawW = Math.max(1e-4, isl.maxU - isl.minU);
			let rawH = Math.max(1e-4, isl.maxV - isl.minV);
			if (preserveAreaScale && isl.areaUv > 1e-8 && isl.area3d > 1e-8) {
				const texelFactor = Math.sqrt(isl.area3d / isl.areaUv);
				rawW *= texelFactor;
				rawH *= texelFactor;
			}
			return { island: isl, w: rawW, h: rawH };
		});

		// Sort tallest first for clean shelf packing
		boxes.sort((a, b) => b.h - a.h || b.w - a.w);

		const totalArea = boxes.reduce((acc, b) => acc + b.w * b.h, 0);
		const initialTargetWidth = Math.max(
			Math.sqrt(totalArea) * 1.15,
			...boxes.map((b) => b.w),
			1e-3,
		);

		const layoutForWidth = (rowWidth: number) => {
			let curX = 0;
			let curY = 0;
			let rowH = 0;
			let usedW = 0;
			const placements: Array<{ box: ChartBox; x: number; y: number }> = [];
			const localPad = rowWidth * pad * 0.65;
			for (const b of boxes) {
				if (curX > 0 && curX + b.w > rowWidth) {
					curX = 0;
					curY += rowH + localPad;
					rowH = 0;
				}
				placements.push({ box: b, x: curX, y: curY });
				curX += b.w + localPad;
				if (curX - localPad > usedW) usedW = curX - localPad;
				if (b.h > rowH) rowH = b.h;
			}
			return {
				placements,
				width: Math.max(1e-4, usedW),
				height: Math.max(1e-4, curY + rowH),
			};
		};

		// Pick best aspect ratio closest to square [1, 1]
		let best = layoutForWidth(initialTargetWidth);
		for (const mult of [0.85, 1.0, 1.2, 1.45]) {
			const cand = layoutForWidth(Math.max(initialTargetWidth * mult, ...boxes.map((b) => b.w)));
			const bestMax = Math.max(best.width, best.height);
			const candMax = Math.max(cand.width, cand.height);
			if (candMax < bestMax) {
				best = cand;
			}
		}

		const usableSpan = 1 - pad * 2;
		const maxExtent = Math.max(best.width, best.height, 1e-4);
		const normScale = usableSpan / maxExtent;

		for (const p of best.placements) {
			const isl = p.box.island;
			const rawW = Math.max(1e-5, isl.maxU - isl.minU);
			const rawH = Math.max(1e-5, isl.maxV - isl.minV);
			const sU = (p.box.w * normScale) / rawW;
			const sV = (p.box.h * normScale) / rawH;
			const baseU = pad + p.x * normScale;
			const baseV = pad + p.y * normScale;

			for (const fi of isl.faceIndices) {
				const f = out.faces[fi];
				if (!f?.uvs) continue;
				f.uvs = f.uvs.map(([u, v]) => [
					baseU + (u - isl.minU) * sU,
					baseV + (v - isl.minV) * sV,
				]);
			}
		}

		return out;
	},

	smartUvProject(
		mesh: MeshModelerTypes.EditableMeshData,
		angleThresholdDeg = 42,
		islandMargin = 0.02,
		faceIndices?: number[],
	): { mesh: MeshModelerTypes.EditableMeshData; islandCount: number } {
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetFaces = faceIndices && faceIndices.length > 0
			? new Set(faceIndices.filter((i) => i >= 0 && i < out.faces.length))
			: new Set(out.faces.map((_, idx) => idx));

		if (targetFaces.size === 0) {
			return { mesh: out, islandCount: 0 };
		}

		const normalsAndAreas = out.faces.map((f) => computeFaceAreaAndNormal(out, f));
		const cosThreshold = Math.cos((Math.max(1, Math.min(179, angleThresholdDeg)) * Math.PI) / 180);

		const edgeToFaces = new Map<string, number[]>();
		for (const fi of targetFaces) {
			const f = out.faces[fi];
			const n = f.indices.length;
			for (let i = 0; i < n; i++) {
				const ek = makeEdgeKey3d(f.indices[i], f.indices[(i + 1) % n]);
				const list = edgeToFaces.get(ek) ?? [];
				list.push(fi);
				edgeToFaces.set(ek, list);
			}
		}

		// Group faces into smooth-angle islands
		const visited = new Set<number>();
		const charts: number[][] = [];

		for (const seedFi of targetFaces) {
			if (visited.has(seedFi)) continue;
			visited.add(seedFi);
			const chart: number[] = [seedFi];
			const queue: number[] = [seedFi];
			const seedN = normalsAndAreas[seedFi].normal;

			while (queue.length > 0) {
				const curFi = queue.pop()!;
				const f = out.faces[curFi];
				const curN = normalsAndAreas[curFi].normal;
				const n = f.indices.length;
				for (let i = 0; i < n; i++) {
					const ek = makeEdgeKey3d(f.indices[i], f.indices[(i + 1) % n]);
					const adj = edgeToFaces.get(ek) ?? [];
					for (const nfi of adj) {
						if (visited.has(nfi) || !targetFaces.has(nfi)) continue;
						const nN = normalsAndAreas[nfi].normal;
						const dotAdj = curN[0] * nN[0] + curN[1] * nN[1] + curN[2] * nN[2];
						const dotSeed = seedN[0] * nN[0] + seedN[1] * nN[1] + seedN[2] * nN[2];
						if (dotAdj >= cosThreshold && dotSeed >= Math.min(cosThreshold, 0.2)) {
							visited.add(nfi);
							queue.push(nfi);
							chart.push(nfi);
						}
					}
				}
			}
			charts.push(chart);
		}

		// Project each chart cleanly in true 3D local coordinates, then offset slightly so charts are distinct islands before packing
		charts.forEach((chartFaces, cIdx) => {
			let nx = 0;
			let ny = 0;
			let nz = 0;
			for (const fi of chartFaces) {
				const na = normalsAndAreas[fi];
				const w = Math.max(1e-5, na.area);
				nx += na.normal[0] * w;
				ny += na.normal[1] * w;
				nz += na.normal[2] * w;
			}
			const nLen = Math.hypot(nx, ny, nz) || 1;
			const avgN: MeshModelerTypes.Vec3Tuple = [nx / nLen, ny / nLen, nz / nLen];
			const { tangent, bitangent } = buildTangentBasis(avgN);

			// Displace island by integer lattice offset (cIdx * 10, 0) initially so extractUvIslands keeps charts separated
			const islandOffsetU = (cIdx % 16) * 10;
			const islandOffsetV = Math.floor(cIdx / 16) * 10;

			for (const fi of chartFaces) {
				const f = out.faces[fi];
				f.uvs = f.indices.map((vi) => {
					const v = out.vertices[vi] ?? [0, 0, 0];
					const u = v[0] * tangent[0] + v[1] * tangent[1] + v[2] * tangent[2] + islandOffsetU;
					const vv = v[0] * bitangent[0] + v[1] * bitangent[1] + v[2] * bitangent[2] + islandOffsetV;
					return [u, vv];
				});
			}
		});

		// Pack all islands (or whole mesh) into [0, 1]
		const packed = UvUnwrapper.packUvIslands(out, islandMargin, true);
		return { mesh: packed, islandCount: charts.length };
	},

	cylindricalProject(
		mesh: MeshModelerTypes.EditableMeshData,
		axis: UvUnwrapperTypes.UvCylinderAxis = "y",
		scale: MeshModelerTypes.Vec2Tuple = [1, 1],
		offset: MeshModelerTypes.Vec2Tuple = [0, 0],
		faceIndices?: number[],
	): MeshModelerTypes.EditableMeshData {
		const out = MeshModelerCore.cloneMesh(mesh);
		const targetSet = faceIndices && faceIndices.length > 0 ? new Set(faceIndices) : null;
		let minA = Infinity;
		let maxA = -Infinity;
		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (const v of out.vertices) {
			cx += v[0];
			cy += v[1];
			cz += v[2];
			const axVal = axis === "x" ? v[0] : axis === "z" ? v[2] : v[1];
			if (axVal < minA) minA = axVal;
			if (axVal > maxA) maxA = axVal;
		}
		const nV = Math.max(1, out.vertices.length);
		cx /= nV;
		cy /= nV;
		cz /= nV;
		const spanA = Math.max(1e-4, maxA - minA);

		out.faces.forEach((f, fi) => {
			if (targetSet && !targetSet.has(fi)) return;
			const rawUvs: MeshModelerTypes.Vec2Tuple[] = f.indices.map((vi) => {
				const v = out.vertices[vi] ?? [0, 0, 0];
				let theta = 0;
				let hNorm = 0;
				if (axis === "x") {
					theta = Math.atan2(v[2] - cz, v[1] - cy);
					hNorm = (v[0] - minA) / spanA;
				} else if (axis === "z") {
					theta = Math.atan2(v[1] - cy, v[0] - cx);
					hNorm = (v[2] - minA) / spanA;
				} else {
					theta = Math.atan2(v[2] - cz, v[0] - cx);
					hNorm = (v[1] - minA) / spanA;
				}
				const u = 0.5 + theta / (Math.PI * 2);
				return [u, hNorm];
			});

			// Fix cylindrical seam wrap across triangles/quads crossing u=0/1
			const maxU = Math.max(...rawUvs.map((uv) => uv[0]));
			const minU = Math.min(...rawUvs.map((uv) => uv[0]));
			if (maxU - minU > 0.65) {
				for (const uv of rawUvs) {
					if (uv[0] < 0.35) uv[0] += 1;
				}
			}

			f.uvs = rawUvs.map(([u, vv]) => [u * scale[0] + offset[0], vv * scale[1] + offset[1]]);
		});

		return out;
	},

	translateUvCorners(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		du: number,
		dv: number,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		for (const r of resolveCornerSelection(out, refs)) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (uv) {
				uv[0] += du;
				uv[1] += dv;
			}
		}
		return out;
	},

	scaleUvCorners(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		su: number,
		sv: number,
		pivot?: MeshModelerTypes.Vec2Tuple,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const targets = resolveCornerSelection(out, refs);
		if (targets.length === 0) return out;
		const p = pivot ?? UvUnwrapper.computeSelectionCentroid(out, targets);
		for (const r of targets) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (uv) {
				uv[0] = p[0] + (uv[0] - p[0]) * su;
				uv[1] = p[1] + (uv[1] - p[1]) * sv;
			}
		}
		return out;
	},

	rotateUvCorners(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		angleDeg: number,
		pivot?: MeshModelerTypes.Vec2Tuple,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const targets = resolveCornerSelection(out, refs);
		if (targets.length === 0) return out;
		const p = pivot ?? UvUnwrapper.computeSelectionCentroid(out, targets);
		const rad = (angleDeg * Math.PI) / 180;
		const c = Math.cos(rad);
		const s = Math.sin(rad);
		for (const r of targets) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (uv) {
				const du = uv[0] - p[0];
				const dv = uv[1] - p[1];
				uv[0] = p[0] + du * c - dv * s;
				uv[1] = p[1] + du * s + dv * c;
			}
		}
		return out;
	},

	flipUvCorners(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		axis: "u" | "v",
	): MeshModelerTypes.EditableMeshData {
		return UvUnwrapper.scaleUvCorners(mesh, refs, axis === "u" ? -1 : 1, axis === "v" ? -1 : 1);
	},

	alignUvCorners(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		edge: UvUnwrapperTypes.UvAlignEdge,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const targets = resolveCornerSelection(out, refs);
		if (targets.length === 0) return out;

		let minU = Infinity;
		let maxU = -Infinity;
		let minV = Infinity;
		let maxV = -Infinity;
		for (const r of targets) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (!uv) continue;
			if (uv[0] < minU) minU = uv[0];
			if (uv[0] > maxU) maxU = uv[0];
			if (uv[1] < minV) minV = uv[1];
			if (uv[1] > maxV) maxV = uv[1];
		}
		const targetU = (minU + maxU) * 0.5;
		const targetV = (minV + maxV) * 0.5;

		for (const r of targets) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (!uv) continue;
			if (edge === "left") uv[0] = minU;
			else if (edge === "right") uv[0] = maxU;
			else if (edge === "center_u") uv[0] = targetU;
			else if (edge === "bottom") uv[1] = minV;
			else if (edge === "top") uv[1] = maxV;
			else if (edge === "center_v") uv[1] = targetV;
		}
		return out;
	},

	weldUvVertices(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		threshold = 0.04,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const targets = resolveCornerSelection(out, refs);
		// Group selected corners by UV proximity (or all if selected) -> merge to average UV
		const groups: Array<{ corners: UvUnwrapperTypes.UvCornerRef[]; avgU: number; avgV: number }> = [];
		const t2 = threshold * threshold;

		for (const r of targets) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (!uv) continue;
			let matchedGroup = groups.find((g) => {
				const du = uv[0] - g.avgU;
				const dv = uv[1] - g.avgV;
				return du * du + dv * dv <= t2;
			});
			if (!matchedGroup) {
				matchedGroup = { corners: [], avgU: uv[0], avgV: uv[1] };
				groups.push(matchedGroup);
			}
			matchedGroup.corners.push(r);
			const n = matchedGroup.corners.length;
			matchedGroup.avgU = matchedGroup.corners.reduce((s, c) => s + out.faces[c.faceIndex].uvs![c.cornerIndex][0], 0) / n;
			matchedGroup.avgV = matchedGroup.corners.reduce((s, c) => s + out.faces[c.faceIndex].uvs![c.cornerIndex][1], 0) / n;
		}

		for (const g of groups) {
			if (g.corners.length < 2) continue;
			for (const c of g.corners) {
				const uv = out.faces[c.faceIndex]?.uvs?.[c.cornerIndex];
				if (uv) {
					uv[0] = g.avgU;
					uv[1] = g.avgV;
				}
			}
		}
		return out;
	},

	snapUvCornersToGrid(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
		gridDivisions = 16,
	): MeshModelerTypes.EditableMeshData {
		const out = UvUnwrapper.ensureCornerUvs(mesh);
		const step = 1 / Math.max(2, Math.min(64, Math.round(gridDivisions)));
		for (const r of resolveCornerSelection(out, refs)) {
			const uv = out.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (uv) {
				uv[0] = Math.round(uv[0] / step) * step;
				uv[1] = Math.round(uv[1] / step) * step;
			}
		}
		return out;
	},

	computeSelectionCentroid(
		mesh: MeshModelerTypes.EditableMeshData,
		refs: UvUnwrapperTypes.UvCornerRef[],
	): MeshModelerTypes.Vec2Tuple {
		if (refs.length === 0) return [0.5, 0.5];
		let su = 0;
		let sv = 0;
		let count = 0;
		for (const r of refs) {
			const uv = mesh.faces[r.faceIndex]?.uvs?.[r.cornerIndex];
			if (uv) {
				su += uv[0];
				sv += uv[1];
				count++;
			}
		}
		return count > 0 ? [su / count, sv / count] : [0.5, 0.5];
	},

	computeUvDistortionMetrics(mesh: MeshModelerTypes.EditableMeshData): UvUnwrapperTypes.UvFaceDistortion[] {
		const withUvs = UvUnwrapper.ensureCornerUvs(mesh);
		const raw = withUvs.faces.map((f, fi) => {
			const area3d = Math.max(1e-8, computeFaceAreaAndNormal(withUvs, f).area);
			const areaUv = Math.max(1e-8, computeFaceUvArea(f.uvs));
			return { fi, area3d, areaUv, ratio: areaUv / area3d };
		});
		const total3d = raw.reduce((s, r) => s + r.area3d, 0) || 1;
		const totalUv = raw.reduce((s, r) => s + r.areaUv, 0) || 1;
		const idealRatio = totalUv / total3d;

		return raw.map((r) => {
			const rel = r.ratio / Math.max(1e-8, idealRatio);
			const logDev = Math.abs(Math.log2(Math.max(0.05, Math.min(20, rel))));
			return {
				faceIndex: r.fi,
				area3d: r.area3d,
				areaUv: r.areaUv,
				distortionScore: Math.min(1, logDev / 2.2),
			};
		});
	},
};
