import * as THREE from "three";
import { AssetLibrary } from "../assets/AssetLibrary";
import { AssetLibraryTypes } from "../assets/AssetLibraryTypes";
import { ProceduralPbrGenerator } from "../assets/ProceduralPbrGenerator";
import { LargeDataAllocator } from "../memory/LargeDataAllocator";
import { MeshModelerTypes } from "../modeling/MeshModelerTypes";
import { ObjCodec } from "../modeling/ObjCodec";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { HouseMaterialPalette } from "./HouseMaterials";
import { LightingPhysics } from "./LightingPhysics";
import { ThreeResourceDisposer } from "./ThreeResourceDisposer";

const textureCache = new Map<string, THREE.Texture>();
const textureAllocIds = new Map<string, string>();
const materialCache = new Map<string, THREE.Material>();
const opacityDepthMatCache = new Map<string, THREE.Material>();

function getOpacityDitherDepthMaterial(shadowFactor: number, isDistance: boolean): THREE.Material {
	const bucket = Math.round(Math.max(0.05, Math.min(0.95, shadowFactor)) * 20) / 20;
	const key = `${isDistance ? "dist" : "depth"}:${bucket.toFixed(2)}`;
	const existing = opacityDepthMatCache.get(key);
	if (existing) return existing;

	const mat = isDistance
		? new THREE.MeshDistanceMaterial()
		: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
	mat.onBeforeCompile = (shader) => {
		shader.uniforms.uShadowOpacity = { value: bucket };
		shader.fragmentShader = `uniform float uShadowOpacity;\n${shader.fragmentShader}`.replace(
			"#include <clipping_planes_fragment>",
			`#include <clipping_planes_fragment>
			float bayerX = mod(floor(gl_FragCoord.x), 4.0);
			float bayerY = mod(floor(gl_FragCoord.y), 4.0);
			float bayerIdx = bayerX + bayerY * 4.0;
			float bayerThresh = (mod(bayerIdx * 7.0 + 3.0, 16.0) + 0.5) / 16.0;
			if (bayerThresh > uShadowOpacity) discard;`,
		);
	};
	mat.customProgramCacheKey = () => `ghr_opacity_shadow_${key}`;
	opacityDepthMatCache.set(key, mat);
	return mat;
}

function drawProceduralTexture(
	preset: AssetLibraryTypes.ProceduralTexturePreset,
): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = 256;
	canvas.height = 256;
	const ctx = canvas.getContext("2d")!;

	if (preset === "sky_gradient") {
		const grad = ctx.createLinearGradient(0, 0, 0, 256);
		grad.addColorStop(0.0, "#102347");
		grad.addColorStop(0.55, "#2f578c");
		grad.addColorStop(0.9, "#9cb9d6");
		grad.addColorStop(1.0, "#d4c8b4");
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, 256, 256);
		return canvas;
	}

	if (preset === "foliage_leaf") {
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
		return canvas;
	}

	if (preset === "foliage_pine") {
		ctx.clearRect(0, 0, 256, 256);
		ctx.fillStyle = "#4b3322";
		ctx.fillRect(118, 120, 20, 136);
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
		return canvas;
	}

	if (preset === "cable_sheath") {
		ctx.fillStyle = "#d8dce2";
		ctx.fillRect(0, 0, 256, 256);
		for (let x = 0; x < 256; x += 8) {
			ctx.fillStyle = x % 16 === 0 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.06)";
			ctx.fillRect(x, 0, 4, 256);
		}
		for (let y = 0; y < 256; y += 16) {
			ctx.fillStyle = "rgba(0,0,0,0.05)";
			ctx.fillRect(0, y, 256, 2);
		}
		return canvas;
	}

	const pbr = ProceduralPbrGenerator.generatePbrTextureSet(preset, 256, 101);
	const imgData = new ImageData(new Uint8ClampedArray(pbr.albedoRgba), pbr.width, pbr.height);
	ctx.putImageData(imgData, 0, 0);
	return canvas;
}

function configureTextureTransform(
	tex: THREE.Texture,
	wrapMode: AssetLibraryTypes.AssetWrappingMode,
	repeat: [number, number],
	uvOffset?: [number, number],
	uvRotationDeg?: number,
): void {
	if (wrapMode === "stretch") {
		tex.wrapS = THREE.ClampToEdgeWrapping;
		tex.wrapT = THREE.ClampToEdgeWrapping;
		tex.repeat.set(1, 1);
	} else {
		tex.wrapS = THREE.RepeatWrapping;
		tex.wrapT = THREE.RepeatWrapping;
		tex.repeat.set(repeat[0], repeat[1]);
	}
	if (uvOffset && (uvOffset[0] !== 0 || uvOffset[1] !== 0)) {
		tex.offset.set(uvOffset[0], uvOffset[1]);
	}
	if (uvRotationDeg) {
		tex.rotation = (uvRotationDeg * Math.PI) / 180;
	}
	tex.anisotropy = 4;
	tex.needsUpdate = true;
}

export const AssetMaterialFactory = {
	clearCaches(): void {
		const allocator = LargeDataAllocator.getShared();
		for (const [key, tex] of textureCache.entries()) {
			tex.dispose();
			allocator.release(textureAllocIds.get(key));
		}
		textureCache.clear();
		textureAllocIds.clear();
		for (const mat of materialCache.values()) {
			mat.dispose();
		}
		materialCache.clear();
	},

	invalidateAsset(assetId: string): void {
		const allocator = LargeDataAllocator.getShared();
		for (const [key, tex] of textureCache.entries()) {
			if (key.includes(assetId)) {
				tex.dispose();
				allocator.release(textureAllocIds.get(key));
				textureAllocIds.delete(key);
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
		colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
		uvOffset?: [number, number],
		uvRotationDeg?: number,
	): THREE.Texture | null {
		const def = AssetLibrary.getTextureById(textureId, customAssets ?? DeveloperContentStore.getAssets());
		if (!def) return null;

		const wrapMode = wrapModeOverride ?? def.wrapMode ?? "tile_uniform";
		const repeat = repeatOverride ?? def.repeat ?? [1, 1];
		const offStr = uvOffset ? uvOffset.join(",") : "0,0";
		const rotStr = (uvRotationDeg ?? 0).toFixed(1);
		const sig = `${def.id}|${colorSpace}|${wrapMode}|${repeat[0].toFixed(2)},${repeat[1].toFixed(2)}|${offStr}|${rotStr}|${def.dataUrl?.slice(0, 48) ?? def.proceduralPreset ?? ""}`;
		const cached = textureCache.get(sig);
		if (cached) return cached;

		let tex: THREE.Texture;
		let byteEstimate = 256 * 256 * 4;
		if (def.dataUrl) {
			const img = new Image();
			tex = new THREE.Texture(img);
			img.onload = () => {
				tex.needsUpdate = true;
			};
			img.src = def.dataUrl;
			byteEstimate = Math.max(def.dataUrl.length, (def.width ?? 256) * (def.height ?? 256) * 4);
		} else {
			const canvas = drawProceduralTexture(def.proceduralPreset ?? "grass");
			tex = new THREE.CanvasTexture(canvas);
			byteEstimate = canvas.width * canvas.height * 4;
		}

		tex.colorSpace = colorSpace;
		tex.channel = 0;
		configureTextureTransform(tex, wrapMode, repeat, uvOffset, uvRotationDeg);
		ThreeResourceDisposer.markSharedAsset(tex);
		textureCache.set(sig, tex);
		const allocId = LargeDataAllocator.getShared().allocate(
			`tex_gpu:${def.id}`,
			"texture",
			byteEstimate,
			undefined,
			colorSpace,
		);
		textureAllocIds.set(sig, allocId);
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
			const opacityVal = matAsset.opacity ?? (matAsset.transparent ? 0.55 : 1);
			const absVal = matAsset.absorption ?? (matAsset.transparent ? 0.25 : 0.9);
			const reflVal = matAsset.reflectivity ?? (matAsset.transparent ? 0.45 : 0.15);
			const pbrSig = [
				matAsset.id,
				side,
				matAsset.color,
				matAsset.roughness,
				matAsset.metalness,
				matAsset.albedoTextureId ?? "",
				matAsset.normalTextureId ?? "",
				matAsset.normalScale ?? 1,
				matAsset.roughnessTextureId ?? "",
				matAsset.metalnessTextureId ?? "",
				matAsset.aoTextureId ?? "",
				matAsset.aoIntensity ?? 1,
				matAsset.emissiveTextureId ?? "",
				matAsset.clearcoat ?? 0,
				matAsset.transparent ? 1 : 0,
				opacityVal.toFixed(2),
				absVal.toFixed(2),
				reflVal.toFixed(2),
				matAsset.wrapMode,
				matAsset.tileScale.join(","),
				matAsset.uvOffset.join(","),
				matAsset.uvRotationDeg,
			].join("|");
			const cached = materialCache.get(pbrSig);
			if (cached) return cached;

			const map = matAsset.albedoTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.albedoTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.SRGBColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;
			const normalMap = matAsset.normalTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.normalTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.NoColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;
			const roughnessMap = matAsset.roughnessTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.roughnessTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.NoColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;
			const metalnessMap = matAsset.metalnessTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.metalnessTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.NoColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;
			const aoMap = matAsset.aoTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.aoTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.NoColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;
			const emissiveMap = matAsset.emissiveTextureId
				? AssetMaterialFactory.resolveThreeTexture(
						matAsset.emissiveTextureId,
						matAsset.wrapMode,
						matAsset.tileScale,
						assets,
						THREE.SRGBColorSpace,
						matAsset.uvOffset,
						matAsset.uvRotationDeg,
				  )
				: null;

			const nScale = matAsset.normalScale ?? 1;
			const usePhysical = (matAsset.clearcoat ?? 0) > 0.01 || Boolean(matAsset.transparent);
			const sharedParams: THREE.MeshStandardMaterialParameters = {
				color: matAsset.color || "#ffffff",
				aoMapIntensity: matAsset.aoIntensity ?? 1,
				roughness: options?.roughness ?? matAsset.roughness,
				metalness: options?.metalness ?? matAsset.metalness,
				alphaTest: matAsset.alphaTest ?? 0,
				transparent: Boolean(matAsset.transparent),
				opacity: opacityVal,
				depthWrite: !(Boolean(matAsset.transparent) && opacityVal < 0.92),
				side,
				emissive: matAsset.emissiveColor ? new THREE.Color(matAsset.emissiveColor) : new THREE.Color(0x000000),
				emissiveIntensity: matAsset.emissiveIntensity ?? 0,
			};
			if (map) sharedParams.map = map;
			if (normalMap) {
				sharedParams.normalMap = normalMap;
				sharedParams.normalScale = new THREE.Vector2(nScale, nScale);
			}
			if (roughnessMap) sharedParams.roughnessMap = roughnessMap;
			if (metalnessMap) sharedParams.metalnessMap = metalnessMap;
			if (aoMap) sharedParams.aoMap = aoMap;
			if (emissiveMap) sharedParams.emissiveMap = emissiveMap;

			const mat = usePhysical
				? new THREE.MeshPhysicalMaterial({
						...sharedParams,
						clearcoat: matAsset.clearcoat ?? 0,
						clearcoatRoughness: matAsset.clearcoatRoughness ?? 0.2,
						reflectivity: reflVal,
				  })
				: new THREE.MeshStandardMaterial(sharedParams);
			mat.userData.optical = {
				transparent: Boolean(matAsset.transparent),
				opacity: opacityVal,
				absorption: absVal,
				reflectivity: reflVal,
				tintHex: matAsset.color || "#ffffff",
			};
			ThreeResourceDisposer.markSharedAsset(mat);
			materialCache.set(pbrSig, mat);
			return mat;
		}

		// 2. Check Texture Asset ID directly (creates textured MeshStandardMaterial)
		const texAsset = AssetLibrary.getTextureById(keyOrId, assets);
		if (texAsset) {
			const side = options?.side ?? (options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide);
			const sig = `texmat:${texAsset.id}|side:${side}|${texAsset.dataUrl?.slice(0, 32) ?? ""}`;
			const cached = materialCache.get(sig);
			if (cached) return cached;
			const map = AssetMaterialFactory.resolveThreeTexture(
				texAsset.id,
				texAsset.wrapMode,
				texAsset.repeat,
				assets,
				THREE.SRGBColorSpace,
			);
			const texMatParams: THREE.MeshStandardMaterialParameters = {
				color: "#ffffff",
				roughness: options?.roughness ?? 0.8,
				metalness: options?.metalness ?? 0.04,
				alphaTest: texAsset.category === "foliage" ? 0.42 : 0,
				side,
			};
			if (map) texMatParams.map = map;
			const mat = new THREE.MeshStandardMaterial(texMatParams);
			ThreeResourceDisposer.markSharedAsset(mat);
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

	resolveCableMaterial(
		cableKind: "copper" | "aluminum" | "cloth" | string,
		melted: boolean,
		palette: HouseMaterialPalette,
		customAssets?: AssetLibraryTypes.AssetBundleSection | null,
	): THREE.MeshStandardMaterial {
		const matId = melted
			? "mat_cable_melted"
			: cableKind === "copper"
				? "mat_cable_copper"
				: cableKind === "aluminum"
					? "mat_cable_aluminum"
					: "mat_cable_cloth";
		const resolved = AssetMaterialFactory.resolveMaterialFromAssetOrPalette(matId, palette, {
			customAssets,
		});
		if (resolved instanceof THREE.MeshStandardMaterial) {
			return resolved;
		}
		return melted
			? palette.cableMelted
			: cableKind === "copper"
				? palette.cableCopper
				: cableKind === "aluminum"
					? palette.cableAluminum
					: palette.cableCloth;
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
		const uvAttr = new THREE.BufferAttribute(arrays.uvs, 2);
		geo.setAttribute("uv", uvAttr);
		geo.setAttribute("uv1", uvAttr);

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
		AssetMaterialFactory.applyOpacityShadowSupport(mesh);
		return mesh;
	},

	applyOpacityShadowSupport(mesh: THREE.Mesh): void {
		const primaryMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
		const std = primaryMat as THREE.MeshStandardMaterial | undefined;
		if (!std) {
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			return;
		}
		const isTransparent = Boolean(std.transparent) && (std.opacity ?? 1) < 0.96;
		const op = std.opacity ?? 1;
		const shadowFactor = LightingPhysics.computeOpacityShadowFactor(op, isTransparent);
		mesh.receiveShadow = true;
		if (!isTransparent) {
			mesh.castShadow = true;
			mesh.customDepthMaterial = undefined;
			mesh.customDistanceMaterial = undefined;
			return;
		}
		if (shadowFactor <= 0.04) {
			mesh.castShadow = false;
			mesh.customDepthMaterial = undefined;
			mesh.customDistanceMaterial = undefined;
		} else {
			mesh.castShadow = true;
			mesh.customDepthMaterial = getOpacityDitherDepthMaterial(shadowFactor, false);
			mesh.customDistanceMaterial = getOpacityDitherDepthMaterial(shadowFactor, true);
		}
	},
};
