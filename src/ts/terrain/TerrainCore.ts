import { TerrainCoreTypes } from "./TerrainCoreTypes";

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v));
}

function sampleGridBilinear(
	heights: number[],
	resX: number,
	resZ: number,
	u: number,
	v: number,
): number {
	const cols = resX + 1;
	const rows = resZ + 1;
	const gx = clamp(u, 0, 1) * resX;
	const gz = clamp(v, 0, 1) * resZ;
	const x0 = Math.floor(gx);
	const z0 = Math.floor(gz);
	const x1 = Math.min(cols - 1, x0 + 1);
	const z1 = Math.min(rows - 1, z0 + 1);
	const tx = gx - x0;
	const tz = gz - z0;

	const h00 = heights[z0 * cols + x0] ?? 0;
	const h10 = heights[z0 * cols + x1] ?? 0;
	const h01 = heights[z1 * cols + x0] ?? 0;
	const h11 = heights[z1 * cols + x1] ?? 0;

	const top = h00 + (h10 - h00) * tx;
	const bot = h01 + (h11 - h01) * tx;
	return top + (bot - top) * tz;
}

export const TerrainCore = {
	createDefaultSkybox(): TerrainCoreTypes.SkyboxDef {
		return {
			enabled: true,
			size: [180, 96, 180],
			pos: [0, 14, 0],
			dayTopColor: "#235799",
			dayHorizonColor: "#bcd4ea",
			nightTopColor: "#040812",
			nightHorizonColor: "#111b31",
		};
	},

	createFlatTerrain(partial?: Partial<TerrainCoreTypes.TerrainDef>): TerrainCoreTypes.TerrainDef {
		const resX = Math.max(2, Math.min(128, Math.round(partial?.resolutionX ?? 24)));
		const resZ = Math.max(2, Math.min(128, Math.round(partial?.resolutionZ ?? 24)));
		const count = (resX + 1) * (resZ + 1);
		return {
			id: partial?.id ?? `terrain_${Date.now().toString(36)}`,
			label: partial?.label ?? "Ground Terrain",
			layerId: partial?.layerId,
			pos: partial?.pos ?? [0, -0.06, 4],
			width: Math.max(2, partial?.width ?? 44),
			depth: Math.max(2, partial?.depth ?? 44),
			resolutionX: resX,
			resolutionZ: resZ,
			heights:
				partial?.heights && partial.heights.length === count
					? [...partial.heights]
					: new Array<number>(count).fill(0),
			paintResX: Math.max(32, Math.min(1024, Math.round(partial?.paintResX ?? 256))),
			paintResZ: Math.max(32, Math.min(1024, Math.round(partial?.paintResZ ?? 256))),
			paintBaseTextureId: partial?.paintBaseTextureId ?? "tex_grass",
			wrapMode: partial?.wrapMode ?? "tile_uniform",
			uvScale: partial?.uvScale ?? [0.25, 0.25],
			paintCanvasDataUrl: partial?.paintCanvasDataUrl,
			colliderEnabled: partial?.colliderEnabled ?? true,
			mount: partial?.mount ?? false,
		};
	},

	resampleTerrainHeights(
		heights: number[],
		oldResX: number,
		oldResZ: number,
		newResX: number,
		newResZ: number,
	): number[] {
		const rx = Math.max(2, Math.min(128, Math.round(newResX)));
		const rz = Math.max(2, Math.min(128, Math.round(newResZ)));
		const next = new Array<number>((rx + 1) * (rz + 1)).fill(0);
		if (heights.length < (oldResX + 1) * (oldResZ + 1)) {
			return next;
		}
		for (let z = 0; z <= rz; z++) {
			const v = z / rz;
			for (let x = 0; x <= rx; x++) {
				const u = x / rx;
				next[z * (rx + 1) + x] = Number(sampleGridBilinear(heights, oldResX, oldResZ, u, v).toFixed(4));
			}
		}
		return next;
	},

	setTerrainResolution(
		terrain: TerrainCoreTypes.TerrainDef,
		nextResX: number,
		nextResZ: number,
	): TerrainCoreTypes.TerrainDef {
		const rx = Math.max(2, Math.min(128, Math.round(nextResX)));
		const rz = Math.max(2, Math.min(128, Math.round(nextResZ)));
		return {
			...terrain,
			resolutionX: rx,
			resolutionZ: rz,
			heights: TerrainCore.resampleTerrainHeights(
				terrain.heights,
				terrain.resolutionX,
				terrain.resolutionZ,
				rx,
				rz,
			),
		};
	},

	setTerrainNodeHeight(
		terrain: TerrainCoreTypes.TerrainDef,
		col: number,
		row: number,
		height: number,
	): TerrainCoreTypes.TerrainDef {
		const c = clamp(Math.round(col), 0, terrain.resolutionX);
		const r = clamp(Math.round(row), 0, terrain.resolutionZ);
		const idx = r * (terrain.resolutionX + 1) + c;
		const heights = [...terrain.heights];
		heights[idx] = Number(height.toFixed(4));
		return { ...terrain, heights };
	},

	getTerrainHeightAtWorld(
		terrain: TerrainCoreTypes.TerrainDef,
		worldX: number,
		worldZ: number,
	): number | null {
		const halfW = terrain.width * 0.5;
		const halfD = terrain.depth * 0.5;
		const minX = terrain.pos[0] - halfW;
		const maxX = terrain.pos[0] + halfW;
		const minZ = terrain.pos[2] - halfD;
		const maxZ = terrain.pos[2] + halfD;
		if (worldX < minX || worldX > maxX || worldZ < minZ || worldZ > maxZ) {
			return null;
		}
		const u = (worldX - minX) / terrain.width;
		const v = (worldZ - minZ) / terrain.depth;
		return terrain.pos[1] + sampleGridBilinear(terrain.heights, terrain.resolutionX, terrain.resolutionZ, u, v);
	},

	getHighestTerrainHeightAtWorld(
		terrains: TerrainCoreTypes.TerrainDef[] | undefined,
		worldX: number,
		worldZ: number,
	): number | null {
		if (!terrains || terrains.length === 0) return null;
		let best: number | null = null;
		for (const t of terrains) {
			const h = TerrainCore.getTerrainHeightAtWorld(t, worldX, worldZ);
			if (h !== null && (best === null || h > best)) {
				best = h;
			}
		}
		return best;
	},

	applyHeightBrush(
		terrain: TerrainCoreTypes.TerrainDef,
		worldX: number,
		worldZ: number,
		tool: TerrainCoreTypes.TerrainBrushTool,
		radius: number,
		strength: number,
		targetHeight = 0,
	): TerrainCoreTypes.TerrainDef {
		const r = Math.max(0.2, radius);
		const cols = terrain.resolutionX + 1;
		const rows = terrain.resolutionZ + 1;
		const nextHeights = [...terrain.heights];
		const minX = terrain.pos[0] - terrain.width * 0.5;
		const minZ = terrain.pos[2] - terrain.depth * 0.5;

		for (let row = 0; row < rows; row++) {
			const vz = minZ + (row / terrain.resolutionZ) * terrain.depth;
			for (let col = 0; col < cols; col++) {
				const vx = minX + (col / terrain.resolutionX) * terrain.width;
				const dist = Math.hypot(vx - worldX, vz - worldZ);
				if (dist > r) continue;
				const falloff = Math.cos((dist / r) * (Math.PI * 0.5));
				const weight = clamp(falloff * strength, 0, 1);
				const idx = row * cols + col;
				const cur = terrain.heights[idx] ?? 0;

				if (tool === "raise") {
					nextHeights[idx] = Number((cur + weight).toFixed(4));
				} else if (tool === "lower") {
					nextHeights[idx] = Number((cur - weight).toFixed(4));
				} else if (tool === "flatten") {
					nextHeights[idx] = Number((cur + (targetHeight - cur) * clamp(weight, 0, 0.85)).toFixed(4));
				} else if (tool === "smooth") {
					let sum = cur;
					let count = 1;
					const neighbors: Array<[number, number]> = [
						[col - 1, row],
						[col + 1, row],
						[col, row - 1],
						[col, row + 1],
					];
					for (const [nc, nr] of neighbors) {
						if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) {
							sum += terrain.heights[nr * cols + nc] ?? 0;
							count++;
						}
					}
					const avg = sum / count;
					nextHeights[idx] = Number((cur + (avg - cur) * clamp(weight, 0, 0.85)).toFixed(4));
				} else if (tool === "set_node") {
					nextHeights[idx] = Number(targetHeight.toFixed(4));
				}
			}
		}

		return { ...terrain, heights: nextHeights };
	},

	buildTerrainGeometryBuffers(terrain: TerrainCoreTypes.TerrainDef): {
		positions: Float32Array;
		normals: Float32Array;
		uvs: Float32Array;
		paintUvs: Float32Array;
		indices: Uint32Array;
	} {
		const cols = terrain.resolutionX + 1;
		const rows = terrain.resolutionZ + 1;
		const vCount = cols * rows;
		const positions = new Float32Array(vCount * 3);
		const normals = new Float32Array(vCount * 3);
		const uvs = new Float32Array(vCount * 2);
		const paintUvs = new Float32Array(vCount * 2);

		const stepX = terrain.width / terrain.resolutionX;
		const stepZ = terrain.depth / terrain.resolutionZ;
		const halfW = terrain.width * 0.5;
		const halfD = terrain.depth * 0.5;

		for (let r = 0; r < rows; r++) {
			const vNorm = r / terrain.resolutionZ;
			const z = -halfD + vNorm * terrain.depth;
			for (let c = 0; c < cols; c++) {
				const uNorm = c / terrain.resolutionX;
				const x = -halfW + uNorm * terrain.width;
				const idx = r * cols + c;
				const h = terrain.heights[idx] ?? 0;

				positions[idx * 3] = x;
				positions[idx * 3 + 1] = h;
				positions[idx * 3 + 2] = z;

				// Splat/paint canvas UV is always normalized 0..1 across terrain rectangle
				paintUvs[idx * 2] = uNorm;
				paintUvs[idx * 2 + 1] = 1 - vNorm;

				if (terrain.wrapMode === "stretch") {
					uvs[idx * 2] = uNorm * terrain.uvScale[0];
					uvs[idx * 2 + 1] = vNorm * terrain.uvScale[1];
				} else {
					// Uniform world-space tiling scaled cleanly over hills
					uvs[idx * 2] = (x + halfW) * terrain.uvScale[0];
					uvs[idx * 2 + 1] = (z + halfD) * terrain.uvScale[1];
				}
			}
		}

		// Central finite differences for smooth heightfield vertex normals
		for (let r = 0; r < rows; r++) {
			for (let c = 0; c < cols; c++) {
				const cL = Math.max(0, c - 1);
				const cR = Math.min(cols - 1, c + 1);
				const rD = Math.max(0, r - 1);
				const rU = Math.min(rows - 1, r + 1);
				const hL = terrain.heights[r * cols + cL] ?? 0;
				const hR = terrain.heights[r * cols + cR] ?? 0;
				const hD = terrain.heights[rD * cols + c] ?? 0;
				const hU = terrain.heights[rU * cols + c] ?? 0;

				const dx = (cR - cL) * stepX || stepX;
				const dz = (rU - rD) * stepZ || stepZ;
				const nx = -(hR - hL) / dx;
				const ny = 1;
				const nz = -(hU - hD) / dz;
				const len = Math.hypot(nx, ny, nz) || 1;

				const idx = r * cols + c;
				normals[idx * 3] = nx / len;
				normals[idx * 3 + 1] = ny / len;
				normals[idx * 3 + 2] = nz / len;
			}
		}

		const indices = new Uint32Array(terrain.resolutionX * terrain.resolutionZ * 6);
		let ptr = 0;
		for (let r = 0; r < terrain.resolutionZ; r++) {
			for (let c = 0; c < terrain.resolutionX; c++) {
				const a = r * cols + c;
				const b = a + 1;
				const d = a + cols;
				const e = d + 1;
				indices[ptr++] = a;
				indices[ptr++] = d;
				indices[ptr++] = b;
				indices[ptr++] = b;
				indices[ptr++] = d;
				indices[ptr++] = e;
			}
		}

		return { positions, normals, uvs, paintUvs, indices };
	},

	computeDeterministicVegetationPlacements(
		veg: TerrainCoreTypes.VegetationDef,
		terrains: TerrainCoreTypes.TerrainDef[] | undefined,
	): TerrainCoreTypes.VegetationScatterSample[] {
		const samples: TerrainCoreTypes.VegetationScatterSample[] = [];
		const count = Math.max(1, Math.min(800, Math.round(veg.count)));
		let state = (Math.floor(veg.seed || 1337) ^ 0x9e3779b9) >>> 0;
		const nextRand = () => {
			state = (state * 1664525 + 1013904223) >>> 0;
			return state / 4294967296;
		};

		for (let i = 0; i < count; i++) {
			const ox = (nextRand() - 0.5) * veg.areaSize[0];
			const oz = (nextRand() - 0.5) * veg.areaSize[1];
			const wx = veg.pos[0] + ox;
			const wz = veg.pos[2] + oz;
			const groundY = TerrainCore.getHighestTerrainHeightAtWorld(terrains, wx, wz);
			const h = veg.minHeight + (veg.maxHeight - veg.minHeight) * nextRand();
			const w = h * (0.75 + 0.45 * nextRand());
			const yawRad = nextRand() * Math.PI * 2;
			samples.push({
				x: wx,
				y: (groundY ?? veg.pos[1]) + h * 0.5,
				z: wz,
				height: h,
				width: w,
				yawRad,
			});
		}

		return samples;
	},
};
