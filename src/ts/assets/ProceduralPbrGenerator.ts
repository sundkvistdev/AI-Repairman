import { AssetLibraryTypes } from "./AssetLibraryTypes";
import { ProceduralPbrGeneratorTypes } from "./ProceduralPbrGeneratorTypes";

function clamp255(n: number): number {
	return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function hash2d(x: number, y: number, seed = 1337): number {
	let h = Math.imul(x ^ (seed * 374761393), 668265263) ^ Math.imul(y, 2246822519);
	h = (h ^ (h >>> 13)) * 1274126177;
	return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2d(u: number, v: number, freq: number, seed = 1337): number {
	const x = u * freq;
	const y = v * freq;
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const x1 = (x0 + 1) % freq;
	const y1 = (y0 + 1) % freq;
	const n00 = hash2d(((x0 % freq) + freq) % freq, ((y0 % freq) + freq) % freq, seed);
	const n10 = hash2d((x1 + freq) % freq, ((y0 % freq) + freq) % freq, seed);
	const n01 = hash2d(((x0 % freq) + freq) % freq, (y1 + freq) % freq, seed);
	const n11 = hash2d((x1 + freq) % freq, (y1 + freq) % freq, seed);
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const nx0 = n00 + (n10 - n00) * sx;
	const nx1 = n01 + (n11 - n01) * sx;
	return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u: number, v: number, baseFreq = 8, seed = 42): number {
	return (
		valueNoise2d(u, v, baseFreq, seed) * 0.55 +
		valueNoise2d(u, v, baseFreq * 2, seed + 17) * 0.3 +
		valueNoise2d(u, v, baseFreq * 4, seed + 53) * 0.15
	);
}

function setPixel(
	buf: Uint8ClampedArray,
	idx: number,
	r: number,
	g: number,
	b: number,
	a = 255,
): void {
	buf[idx] = clamp255(r);
	buf[idx + 1] = clamp255(g);
	buf[idx + 2] = clamp255(b);
	buf[idx + 3] = clamp255(a);
}

export const ProceduralPbrGenerator = {
	bakeNormalFromHeight(
		heightMap: Float32Array,
		width: number,
		height: number,
		strength = 3.2,
		tileWrap = true,
	): Uint8ClampedArray {
		const out = new Uint8ClampedArray(width * height * 4);
		const sampleH = (x: number, y: number): number => {
			const sx = tileWrap ? ((x % width) + width) % width : Math.max(0, Math.min(width - 1, x));
			const sy = tileWrap ? ((y % height) + height) % height : Math.max(0, Math.min(height - 1, y));
			return heightMap[sy * width + sx] ?? 0.5;
		};

		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				// Sobel gradient
				const tl = sampleH(x - 1, y - 1);
				const t = sampleH(x, y - 1);
				const tr = sampleH(x + 1, y - 1);
				const l = sampleH(x - 1, y);
				const r = sampleH(x + 1, y);
				const bl = sampleH(x - 1, y + 1);
				const b = sampleH(x, y + 1);
				const br = sampleH(x + 1, y + 1);

				const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
				const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

				let nx = -dX * strength;
				let ny = -dY * strength;
				let nz = 1.0;
				const len = Math.hypot(nx, ny, nz) || 1;
				nx /= len;
				ny /= len;
				nz /= len;

				const idx = (y * width + x) * 4;
				out[idx] = clamp255((nx * 0.5 + 0.5) * 255);
				out[idx + 1] = clamp255((ny * 0.5 + 0.5) * 255);
				out[idx + 2] = clamp255((nz * 0.5 + 0.5) * 255);
				out[idx + 3] = 255;
			}
		}
		return out;
	},

	bakeDerivedMapsFromAlbedoRgba(
		albedoRgba: Uint8ClampedArray,
		width: number,
		height: number,
		normalStrength = 3.0,
		invertRoughness = false,
	): ProceduralPbrGeneratorTypes.BakedDerivedMaps {
		const heightMap = new Float32Array(width * height);
		const roughnessRgba = new Uint8ClampedArray(width * height * 4);
		const aoRgba = new Uint8ClampedArray(width * height * 4);

		for (let i = 0; i < width * height; i++) {
			const idx = i * 4;
			const lum =
				(0.299 * albedoRgba[idx] + 0.587 * albedoRgba[idx + 1] + 0.114 * albedoRgba[idx + 2]) / 255;
			heightMap[i] = lum;
			const roughVal = invertRoughness ? lum : 1 - lum * 0.45;
			const roughByte = clamp255(roughVal * 255);
			const aoByte = clamp255((0.45 + lum * 0.55) * 255);
			setPixel(roughnessRgba, idx, roughByte, roughByte, roughByte, 255);
			setPixel(aoRgba, idx, aoByte, aoByte, aoByte, 255);
		}

		const normalRgba = ProceduralPbrGenerator.bakeNormalFromHeight(
			heightMap,
			width,
			height,
			normalStrength,
			true,
		);

		return { width, height, normalRgba, roughnessRgba, aoRgba };
	},

	generatePbrTextureSet(
		preset: AssetLibraryTypes.ProceduralTexturePreset,
		size = 128,
		seed = 101,
	): ProceduralPbrGeneratorTypes.GeneratedPbrTextureSet {
		const width = size;
		const height = size;
		const count = width * height;
		const albedoRgba = new Uint8ClampedArray(count * 4);
		const roughnessRgba = new Uint8ClampedArray(count * 4);
		const aoRgba = new Uint8ClampedArray(count * 4);
		const metalnessRgba = new Uint8ClampedArray(count * 4);
		const heightMap = new Float32Array(count);

		for (let y = 0; y < height; y++) {
			const v = y / height;
			for (let x = 0; x < width; x++) {
				const u = x / width;
				const pi = y * width + x;
				const idx = pi * 4;
				const n = fbmTileable(u, v, 8, seed);

				let r = 128;
				let g = 128;
				let b = 128;
				let a = 255;
				let h = 0.5 + (n - 0.5) * 0.3;
				let rough = 0.75;
				let metal = 0.04;
				let ao = 0.85 + n * 0.15;

				if (preset === "brick") {
					const rows = 8;
					const cols = 4;
					const ry = (v * rows) % 1;
					const rowIdx = Math.floor(v * rows);
					const rx = (u * cols + (rowIdx % 2) * 0.5) % 1;
					const isMortar = ry < 0.12 || rx < 0.07;
					const tileNoise = hash2d(Math.floor(u * cols + (rowIdx % 2) * 0.5), rowIdx, seed);
					if (isMortar) {
						r = 178 + n * 24;
						g = 168 + n * 22;
						b = 152 + n * 20;
						h = 0.18 + n * 0.12;
						rough = 0.94;
						ao = 0.55;
					} else {
						r = 132 + tileNoise * 35 + n * 18;
						g = 58 + tileNoise * 16 + n * 12;
						b = 44 + tileNoise * 12 + n * 10;
						h = 0.65 + n * 0.25;
						rough = 0.82 + n * 0.1;
						ao = 0.88 + n * 0.12;
					}
				} else if (preset === "stone") {
					const cells = fbmTileable(u, v, 6, seed + 5);
					const crack = Math.abs(valueNoise2d(u, v, 10, seed + 99) - 0.5);
					const ridge = crack < 0.04 ? crack / 0.04 : 1;
					const shade = 78 + cells * 58;
					r = shade * (0.65 + 0.35 * ridge);
					g = (shade + 3) * (0.65 + 0.35 * ridge);
					b = (shade + 9) * (0.65 + 0.35 * ridge);
					h = cells * 0.7 + ridge * 0.3;
					rough = 0.88 - cells * 0.15;
					ao = 0.5 + ridge * 0.48;
				} else if (preset === "wood_planks" || preset === "wood_bark") {
					const planks = preset === "wood_planks" ? 6 : 12;
					const px = (u * planks) % 1;
					const pid = Math.floor(u * planks);
					const seam = px < 0.05 || (preset === "wood_planks" && ((v * 2 + pid * 0.37) % 1) < 0.025);
					const grain = Math.sin((u * 38 + n * 4.5 + pid * 1.7) * Math.PI) * 0.5 + 0.5;
					const baseTone = 0.75 + hash2d(pid, 3, seed) * 0.35;
					if (seam) {
						r = 38;
						g = 26;
						b = 18;
						h = 0.12;
						ao = 0.38;
						rough = 0.95;
					} else {
						r = (112 + grain * 42) * baseTone;
						g = (76 + grain * 28) * baseTone;
						b = (48 + grain * 18) * baseTone;
						h = 0.55 + grain * 0.3 + n * 0.1;
						rough = 0.62 + (1 - grain) * 0.25;
						ao = 0.8 + grain * 0.18;
					}
				} else if (preset === "metal_panel" || preset === "copper_brushed") {
					const streak = valueNoise2d(u * 0.25, v, 32, seed + 12);
					const panelEdge = u < 0.03 || u > 0.97 || v < 0.03 || v > 0.97;
					const baseR = preset === "copper_brushed" ? 196 : 148;
					const baseG = preset === "copper_brushed" ? 124 : 158;
					const baseB = preset === "copper_brushed" ? 86 : 168;
					const mult = panelEdge ? 0.62 : 0.85 + streak * 0.3;
					r = baseR * mult;
					g = baseG * mult;
					b = baseB * mult;
					h = panelEdge ? 0.25 : 0.6 + streak * 0.18;
					rough = panelEdge ? 0.58 : 0.24 + streak * 0.2;
					metal = panelEdge ? 0.6 : 0.88;
					ao = panelEdge ? 0.52 : 0.95;
				} else if (preset === "diamond_plate") {
					const gx = (u * 8) % 1;
					const gy = (v * 8) % 1;
					const cellX = Math.floor(u * 8);
					const cellY = Math.floor(v * 8);
					const flip = (cellX + cellY) % 2 === 0;
					const dx = gx - 0.5;
					const dy = gy - 0.5;
					const rotX = flip ? (dx + dy) * 0.707 : (dx - dy) * 0.707;
					const rotY = flip ? (-dx + dy) * 0.707 : (dx + dy) * 0.707;
					const diamond = Math.abs(rotX) < 0.24 && Math.abs(rotY) < 0.085;
					r = diamond ? 178 + n * 20 : 108 + n * 18;
					g = diamond ? 186 + n * 20 : 114 + n * 18;
					b = diamond ? 196 + n * 20 : 122 + n * 18;
					h = diamond ? 0.92 : 0.3 + n * 0.1;
					rough = diamond ? 0.22 : 0.48;
					metal = 0.86;
					ao = diamond ? 1.0 : 0.72 + n * 0.15;
				} else if (preset === "circuit_pcb") {
					const grid = ((u * 16) % 1) < 0.08 || ((v * 16) % 1) < 0.08;
					const pad = Math.hypot(((u * 8) % 1) - 0.5, ((v * 8) % 1) - 0.5) < 0.18;
					if (pad) {
						r = 212;
						g = 174;
						b = 82;
						h = 0.85;
						rough = 0.24;
						metal = 0.92;
					} else if (grid) {
						r = 38;
						g = 132;
						b = 76;
						h = 0.65;
						rough = 0.35;
						metal = 0.3;
					} else {
						r = 18;
						g = 76;
						b = 44;
						h = 0.35;
						rough = 0.55;
						metal = 0.05;
					}
				} else if (preset === "checker_uv") {
					const cx = Math.floor(u * 8);
					const cy = Math.floor(v * 8);
					const dark = (cx + cy) % 2 === 0;
					const sub = ((u * 16) % 1) < 0.06 || ((v * 16) % 1) < 0.06;
					r = sub ? 245 : dark ? 42 : 212;
					g = sub ? 158 : dark ? 48 : 218;
					b = sub ? 11 : dark ? 58 : 228;
					h = dark ? 0.45 : 0.55;
					rough = 0.55;
				} else if (preset === "hazard_stripes") {
					const band = (((u + v) * 6) % 1) < 0.5;
					const wear = n < 0.25 ? 0.68 : 1.0;
					r = (band ? 234 : 26) * wear;
					g = (band ? 176 : 28) * wear;
					b = (band ? 24 : 32) * wear;
					h = wear < 1 ? 0.3 : 0.65;
					rough = wear < 1 ? 0.85 : 0.42;
				} else if (preset === "fabric_weave") {
					const wx = Math.sin(u * 64 * Math.PI) * 0.5 + 0.5;
					const wy = Math.sin(v * 64 * Math.PI) * 0.5 + 0.5;
					const weave = ((Math.floor(u * 32) + Math.floor(v * 32)) % 2 === 0 ? wx : wy);
					r = 68 + weave * 54 + n * 16;
					g = 76 + weave * 56 + n * 16;
					b = 92 + weave * 62 + n * 16;
					h = 0.3 + weave * 0.55;
					rough = 0.92;
					ao = 0.65 + weave * 0.35;
				} else if (preset === "grass") {
					r = 52 + n * 38;
					g = 92 + n * 54;
					b = 42 + n * 24;
					h = n;
					rough = 0.92;
				} else if (preset === "dirt" || preset === "gravel") {
					const base = preset === "dirt" ? 96 : 112;
					r = base + n * 44;
					g = (preset === "dirt" ? 72 : 114) + n * 40;
					b = (preset === "dirt" ? 48 : 118) + n * 38;
					h = n;
					rough = 0.94;
				} else if (preset === "concrete_weathered" || preset === "plaster") {
					const tone = preset === "plaster" ? 204 : 132;
					r = tone + (n - 0.5) * 34;
					g = tone - 2 + (n - 0.5) * 34;
					b = tone - 6 + (n - 0.5) * 34;
					h = 0.45 + n * 0.25;
					rough = 0.88;
				} else if (preset === "foliage_leaf" || preset === "foliage_pine") {
					const dx = u - 0.5;
					const dy = v - 0.5;
					const inside = preset === "foliage_pine"
						? Math.abs(dx) < (1 - v) * 0.44
						: Math.hypot(dx, dy) < 0.42 + (n - 0.5) * 0.14;
					r = 46 + n * 32;
					g = 96 + n * 48;
					b = 42 + n * 20;
					a = inside ? 255 : 0;
					h = inside ? 0.65 + n * 0.2 : 0;
					rough = 0.82;
				} else {
					// roof_shingle / sky_gradient
					const row = Math.floor(v * 6);
					const seam = (v * 6) % 1 < 0.08;
					const shade = seam ? 34 : 52 + hash2d(row, Math.floor(u * 6), seed) * 26 + n * 14;
					r = shade;
					g = shade + 4;
					b = shade + 10;
					h = seam ? 0.18 : 0.72;
					rough = 0.86;
				}

				heightMap[pi] = h;
				const roughByte = clamp255(rough * 255);
				const aoByte = clamp255(ao * 255);
				const metalByte = clamp255(metal * 255);
				setPixel(albedoRgba, idx, r, g, b, a);
				setPixel(roughnessRgba, idx, roughByte, roughByte, roughByte, 255);
				setPixel(aoRgba, idx, aoByte, aoByte, aoByte, 255);
				setPixel(metalnessRgba, idx, metalByte, metalByte, metalByte, 255);
			}
		}

		const normalRgba = ProceduralPbrGenerator.bakeNormalFromHeight(heightMap, width, height, 3.4, true);
		return {
			width,
			height,
			albedoRgba,
			normalRgba,
			roughnessRgba,
			aoRgba,
			metalnessRgba,
		};
	},

	rgbaToDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string {
		if (typeof document === "undefined") {
			return "";
		}
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext("2d");
		if (!ctx) return "";
		const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
		ctx.putImageData(imgData, 0, 0);
		return canvas.toDataURL("image/png");
	},
};
