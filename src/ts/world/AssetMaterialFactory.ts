import * as THREE from "three";
import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { MeshModelerTypes } from "../modeling/MeshModelerTypes";
import { ObjCodec } from "../modeling/ObjCodec";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { HouseMaterialPalette } from "./HouseMaterials";

const textureCache = new Map<string, THREE.Texture>();
const materialCache = new Map<string, THREE.Material>();

function drawProceduralTexture(
	preset: AssetLibraryTypes.ProceduralTexturePreset,
): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = 256;
	canvas.height = 256;
	const ctx = canvas.getContext("2d")!;

	if (preset === "grass") {
		ctx.fillStyle = "#3f6a32";
		ctx.fillRect(0, 0, 256, 256);
		for (let i = 0; i < 900; i++) {
			const x = (i * 73) % 256;
			const y = (i * 139) % 256;
			ctx.fillStyle = i % 3 === 0 ? "#4e7f3c" : i % 3 === 1 ? "#335828" : "#5e8f48";
			ctx.fillRect(x, y, 2, 5);
		}
	} else if (preset === "dirt") {
		ctx.fillStyle = "#6e553d";
		ctx.fillRect(0, 0, 256, 256);
		for (let i = 0; i < 800; i++) {
			const x = (i * 89) % 256;
			const y = (i * 151) % 256;
			ctx.fillStyle = i % 2 === 0 ? "rgba(40,25,14,0.22)" : "rgba(160,130,98,0.16)";
			ctx.fillRect(x, y, 3, 3);
		}
	} else if (preset === "gravel") {
		ctx.fillStyle = "#6f7378";
		ctx.fillRect(0, 0, 256, 256);
		for (let i = 0; i < 900; i++) {
			const x = (i * 61) % 256;
			const y = (i * 113) % 256;
			const r = 2 + (i % 3);
			ctx.fillStyle = i % 3 === 0 ? "#8a8f96" : i % 3 === 1 ? "#53575c" : "#9aa0a6";
			ctx.fillRect(x, y, r, r);
		}
	} else if (preset === "stone") {
		ctx.fillStyle = "#5c6066";
		ctx.fillRect(0, 0, 256, 256);
		ctx.strokeStyle = "#3f4348";
		ctx.lineWidth = 3;
		for (let y = 0; y < 256; y += 48) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(256, y);
			ctx.stroke();
			const off = ((y / 48) % 2) * 32;
			for (let x = off; x < 256; x += 64) {
				ctx.beginPath();
				ctx.moveTo(x, y);
				ctx.lineTo(x, y + 48);
				ctx.stroke();
			}
		}
	} else if (preset === "brick") {
		ctx.fillStyle = "#8a4236";
		ctx.fillRect(0, 0, 256, 256);
		ctx.fillStyle = "#b5aca0";
		for (let y = 0; y < 256; y += 32) {
			ctx.fillRect(0, y, 256, 3);
			const off = ((y / 32) % 2) * 32;
			for (let x = off; x < 256; x += 64) {
				ctx.fillRect(x, y, 3, 32);
			}
		}
	} else if (preset === "plaster") {
		ctx.fillStyle = "#dad3c4";
		ctx.fillRect(0, 0, 256, 256);
		for (let i = 0; i < 450; i++) {
			ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.05)";
			ctx.fillRect((i * 83) % 256, (i * 127) % 256, 4, 4);
		}
	} else if (preset === "wood_bark") {
		ctx.fillStyle = "#4f3828";
		ctx.fillRect(0, 0, 256, 256);
		for (let x = 0; x < 256; x += 10) {
			ctx.fillStyle = x % 20 === 0 ? "#3c281b" : "#624735";
			ctx.fillRect(x, 0, 5, 256);
		}
	} else if (preset === "foliage_leaf") {
		ctx.clearRect(0, 0, 256, 256);
		const blades = 18;
		for (let i = 0; i < blades; i++) {
			const cx = 36 + ((i * 37) % 184);
			const h = 110 + (i % 5) * 26;
			ctx.fillStyle = i % 3 === 0 ? "#3d7430" : i % 3 === 1 ? "#4c8a3c" : "#2e5c24";
			ctx.beginPath();
			ctx.moveTo(cx - 14, 254);
			ctx.quadraticCurveTo(cx - 6, 254 - h * 0.55, cx + (i % 2 === 0 ? 10 : -10), 254 - h);
			ctx.quadraticCurveTo(cx + 10, 254 - h * 0.55, cx + 14, 254);
			ctx.closePath();
			ctx.fill();
		}
	} else if (preset === "foliage_pine") {
		ctx.clearRect(0, 0, 256, 256);
		// Trunk spine
		ctx.fillStyle = "#4b3322";
		ctx.fillRect(118, 120, 20, 136);
		// Layered evergreen tiers
		for (let t = 0; t < 4; t++) {
			const topY = 18 + t * 38;
			const botY = 92 + t * 44;
			const halfW = 36 + t * 24;
			ctx.fillStyle = t % 2 === 0 ? "#244d2b" : "#2d5f34";
			ctx.beginPath();
			ctx.moveTo(128, topY);
			ctx.lineTo(128 - halfW, botY);
			ctx.lineTo(128 + halfW, botY);
			ctx.closePath();
			ctx.fill();
		}
	} else if (preset === "roof_shingle") {
		ctx.fillStyle = "#323740";
		ctx.fillRect(0, 0, 256, 256);
		for (let y = 0; y < 256; y += 28) {
			ctx.fillStyle = "#1d2128";
			ctx.fillRect(0, y, 256, 3);
		}
	} else if (preset === "metal_panel") {
		ctx.fillStyle = "#7a8490";
		ctx.fillRect(0, 0, 256, 256);
		for (let y = 0; y < 256; y += 4) {
			ctx.fillStyle = y % 8 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)";
			ctx.fillRect(0, y, 256, 2);
		}
	} else {
		// sky_gradient
		const grad = ctx.createLinearGradient(0, 0, 0, 256);
		grad.addColorStop(0.0, "#102347");
		grad.addColorStop(0.55, "#2f578c");
		grad.addColorStop(0.9, "#9cb9d6");
		grad.addColorStop(1.0, "#d4c8b4");
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, 256, 256);
	}

	return canvas;
}

export const AssetMaterialFactory = {
	clearCaches(): void {
		for (const tex of textureCache.values()) {
			tex.dispose();
		}
		textureCache.clear();
		for (const mat of materialCache.values()) {
			mat.dispose();
		}
		materialCache.clear();
	},

	invalidateAsset(assetId: string): void {
		for (const [key, tex] of textureCache.entries()) {
			if (key.includes(assetId)) {
				tex.dispose();
				textureCache.delete(key);
			}
		}
		for (const [key, mat] of materialCache.entries()) {
			if (key.includes(assetId)) {
				mat.dispose();
				materialCache.delete(key);
			}
		}
	},

	getTextureCanvasOrImage(
		textureId: string,
		customAssets?: AssetLibraryTypes.AssetBundleSection | null,
	): HTMLCanvasElement {
		const def = AssetLibrary.getTextureById(textureId, customAssets ?? DeveloperContentStore.getAssets());
		if (def?.proceduralPreset) {
			return drawProceduralTexture(def.proceduralPreset);
		}
		return drawProceduralTexture("grass");
	},

	resolveThreeTexture(
		textureId: string,
		wrapModeOverride?: AssetLibraryTypes.AssetWrappingMode,
		repeatOverride?: [number, number],
		customAssets?: AssetLibraryTypes.AssetBundleSection | null,
	): THREE.Texture | null {
		const def = AssetLibrary.getTextureById(textureId, customAssets ?? DeveloperContentStore.getAssets());
		if (!def) return null;

		const wrapMode = wrapModeOverride ?? def.wrapMode ?? "tile_uniform";
		const repeat = repeatOverride ?? def.repeat ?? [1, 1];
		const sig = `${def.id}|${wrapMode}|${repeat[0].toFixed(2)},${repeat[1].toFixed(2)}|${def.dataUrl?.slice(0, 32) ?? def.proceduralPreset ?? ""}`;
		const cached = textureCache.get(sig);
		if (cached) return cached;

		let tex: THREE.Texture;
		if (def.dataUrl) {
			const img = new Image();
			tex = new THREE.Texture(img);
			img.onload = () => {
				tex.needsUpdate = true;
			};
			img.src = def.dataUrl;
		} else {
			const canvas = drawProceduralTexture(def.proceduralPreset ?? "grass");
			tex = new THREE.CanvasTexture(canvas);
		}

		tex.colorSpace = THREE.SRGBColorSpace;
		if (wrapMode === "stretch") {
			tex.wrapS = THREE.ClampToEdgeWrapping;
			tex.wrapT = THREE.ClampToEdgeWrapping;
			tex.repeat.set(1, 1);
		} else {
			tex.wrapS = THREE.RepeatWrapping;
			tex.wrapT = THREE.RepeatWrapping;
			tex.repeat.set(repeat[0], repeat[1]);
		}
		tex.needsUpdate = true;
		textureCache.set(sig, tex);
		return tex;
	},

	resolveMaterialFromAssetOrPalette(
		keyOrId: string | undefined,
		palette: HouseMaterialPalette,
		options?: {
			roughness?: number;
			metalness?: number;
			doubleSided?: boolean;
			side?: THREE.Side;
			customAssets?: AssetLibraryTypes.AssetBundleSection | null;
		},
	): THREE.Material {
		const assets = options?.customAssets ?? DeveloperContentStore.getAssets();
		if (!keyOrId) {
			return palette.plasticCheap;
		}

		// 1. Check Material Asset Library
		const matAsset = AssetLibrary.getMaterialById(keyOrId, assets);
		if (matAsset) {
			const side = options?.side ?? (matAsset.doubleSided ? THREE.DoubleSide : THREE.FrontSide);
			const sig = `mat:${matAsset.id}|side:${side}|${matAsset.color}|${matAsset.albedoTextureId ?? ""}|${matAsset.wrapMode}|${matAsset.tileScale.join(",")}`;
			const cached = materialCache.get(sig);
			if (cached) return cached;

			const map = matAsset.albedoTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.albedoTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
				  )
				: null;
			if (map && (matAsset.uvOffset[0] !== 0 || matAsset.uvOffset[1] !== 0 || matAsset.uvRotationDeg !== 0)) {
				map.offset.set(matAsset.uvOffset[0], matAsset.uvOffset[1]);
				map.rotation = (matAsset.uvRotationDeg * Math.PI) / 180;
			}
			const mat = new THREE.MeshStandardMaterial({
				color: matAsset.color || "#ffffff",
				map: map ?? undefined,
				roughness: options?.roughness ?? matAsset.roughness,
				metalness: options?.metalness ?? matAsset.metalness,
				alphaTest: matAsset.alphaTest ?? 0,
				transparent: Boolean(matAsset.transparent),
				side,
				emissive: matAsset.emissiveColor ? new THREE.Color(matAsset.emissiveColor) : new THREE.Color(0x000000),
				emissiveIntensity: matAsset.emissiveIntensity ?? 0,
			});
			materialCache.set(sig, mat);
			return mat;
		}

		// 2. Check Texture Asset ID directly (creates textured MeshStandardMaterial)
		const texAsset = AssetLibrary.getTextureById(keyOrId, assets);
		if (texAsset) {
			const side = options?.side ?? (options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide);
			const sig = `texmat:${texAsset.id}|side:${side}`;
			const cached = materialCache.get(sig);
			if (cached) return cached;
			const map = AssetMaterialFactory.resolveThreeTexture(texAsset.id, texAsset.wrapMode, texAsset.repeat, assets);
			const mat = new THREE.MeshStandardMaterial({
				color: "#ffffff",
				map: map ?? undefined,
				roughness: options?.roughness ?? 0.8,
				metalness: options?.metalness ?? 0.04,
				alphaTest: texAsset.category === "foliage" ? 0.42 : 0,
				side,
			});
			materialCache.set(sig, mat);
			return mat;
		}

		// 3. Hex color string
		if (keyOrId.startsWith("#")) {
			return new THREE.MeshStandardMaterial({
				color: keyOrId,
				roughness: options?.roughness ?? 0.52,
				metalness: options?.metalness ?? 0.08,
				side: options?.side ?? (options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide),
			});
		}

		// 4. Built-in HouseMaterialPalette key
		const rec = palette as unknown as Record<string, THREE.Material | undefined>;
		const found = rec[keyOrId];
		if (found) {
			if (options?.side !== undefined && found instanceof THREE.MeshStandardMaterial && found.side !== options.side) {
				const cloned = found.clone();
				cloned.side = options.side;
				return cloned;
			}
			return found;
		}

		return palette.plasticCheap;
	},

	buildThreeMeshFromEditable(
		meshData: MeshModelerTypes.EditableMeshData,
		palette: HouseMaterialPalette,
		defaultMaterialKey?: string,
		overrideClass?: MeshModelerTypes.MeshBuildingClass,
	): THREE.Mesh {
		const arrays = ObjCodec.buildNormalizedMeshArrays(meshData);
		const geo = new THREE.BufferGeometry();
		geo.setAttribute("position", new THREE.BufferAttribute(arrays.positions, 3));
		geo.setAttribute("normal", new THREE.BufferAttribute(arrays.normals, 3));
		geo.setAttribute("uv", new THREE.BufferAttribute(arrays.uvs, 2));

		const meshClass = overrideClass ?? meshData.meshClass ?? "standard";
		const side = meshClass === "combined" ? THREE.DoubleSide : THREE.FrontSide;
		const slots = meshData.materialSlots ?? [];

		let matOrArray: THREE.Material | THREE.Material[];
		if (arrays.groups.length > 1 || slots.length > 1) {
			geo.clearGroups();
			const matList: THREE.Material[] = [];
			const slotCount = Math.max(slots.length, ...arrays.groups.map((g) => g.materialIndex + 1), 1);
			for (let s = 0; s < slotCount; s++) {
				const key = slots[s] ?? defaultMaterialKey ?? "plasticCheap";
				matList.push(
					AssetMaterialFactory.resolveMaterialFromAssetOrPalette(key, palette, { side }),
				);
			}
			for (const grp of arrays.groups) {
				geo.addGroup(grp.start, grp.count, grp.materialIndex);
			}
			matOrArray = matList;
		} else {
			const key = slots[0] ?? defaultMaterialKey ?? "plasticCheap";
			matOrArray = AssetMaterialFactory.resolveMaterialFromAssetOrPalette(key, palette, { side });
		}

		geo.computeBoundingBox();
		geo.computeBoundingSphere();
		const mesh = new THREE.Mesh(geo, matOrArray);
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		return mesh;
	},
};
