import * as THREE from "three";
import { AssetLibrary } from "../assets/AssetLibrary";
import { MeshModelerCore } from "../modeling/MeshModelerCore";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { TerrainCore } from "../terrain/TerrainCore";
import { TerrainCoreTypes } from "../terrain/TerrainCoreTypes";
import { LargeDataAllocator } from "../memory/LargeDataAllocator";
import { AssetMaterialFactory } from "./AssetMaterialFactory";
import { HouseMaterialPalette } from "./HouseMaterials";
import { DisposableResource, ThreeResourceDisposer } from "./ThreeResourceDisposer";

export interface TerrainRuntimeEntry extends DisposableResource {
	terrainId: string;
	index: number;
	mesh: THREE.Mesh;
	paintOverlayMesh: THREE.Mesh;
	paintCanvas: HTMLCanvasElement;
	paintTexture: THREE.CanvasTexture;
}

export interface SkyboxRuntimeHandle extends DisposableResource {
	mesh: THREE.Mesh;
	material: THREE.MeshBasicMaterial;
	def: TerrainCoreTypes.SkyboxDef;
	currentMode: "day" | "night" | "custom";
}

function buildSkyGradientCanvas(topHex: string, horizonHex: string): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 256;
	const ctx = canvas.getContext("2d")!;
	const grad = ctx.createLinearGradient(0, 0, 0, 256);
	grad.addColorStop(0.0, topHex);
	grad.addColorStop(0.52, horizonHex);
	grad.addColorStop(1.0, topHex);
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, 64, 256);
	return canvas;
}

function buildCrossedPlanesGeometry(planeCount = 2): THREE.BufferGeometry {
	const editable = MeshModelerCore.createPrimitive({
		kind: "crossed_planes",
		size: [1, 1, 1],
		segments: planeCount,
	});
	const arrays = {
		positions: [] as number[],
		normals: [] as number[],
		uvs: [] as number[],
	};
	for (const f of editable.faces) {
		if (f.indices.length < 3) continue;
		const v0 = editable.vertices[f.indices[0]];
		const v1 = editable.vertices[f.indices[1]];
		const v2 = editable.vertices[f.indices[2]];
		const v3 = editable.vertices[f.indices[3]];
		const uv0 = f.uvs?.[0] ?? [0, 0];
		const uv1 = f.uvs?.[1] ?? [1, 0];
		const uv2 = f.uvs?.[2] ?? [1, 1];
		const uv3 = f.uvs?.[3] ?? [0, 1];
		if (!v0 || !v1 || !v2 || !v3) continue;

		arrays.positions.push(
			v0[0], v0[1], v0[2],
			v1[0], v1[1], v1[2],
			v2[0], v2[1], v2[2],
			v0[0], v0[1], v0[2],
			v2[0], v2[1], v2[2],
			v3[0], v3[1], v3[2],
		);
		for (let i = 0; i < 6; i++) {
			arrays.normals.push(0, 1, 0);
		}
		arrays.uvs.push(
			uv0[0], uv0[1],
			uv1[0], uv1[1],
			uv2[0], uv2[1],
			uv0[0], uv0[1],
			uv2[0], uv2[1],
			uv3[0], uv3[1],
		);
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.Float32BufferAttribute(arrays.positions, 3));
	geo.setAttribute("normal", new THREE.Float32BufferAttribute(arrays.normals, 3));
	geo.setAttribute("uv", new THREE.Float32BufferAttribute(arrays.uvs, 2));
	geo.computeBoundingSphere();
	return geo;
}

export const TerrainVegetationBuilder = {
	buildTerrainEntry(
		terrain: TerrainCoreTypes.TerrainDef,
		index: number,
		palette: HouseMaterialPalette,
		tagSurfaceForMount = false,
	): TerrainRuntimeEntry {
		const buffers = TerrainCore.buildTerrainGeometryBuffers(terrain);
		const geo = new THREE.BufferGeometry();
		geo.setAttribute("position", new THREE.BufferAttribute(buffers.positions, 3));
		geo.setAttribute("normal", new THREE.BufferAttribute(buffers.normals, 3));
		geo.setAttribute("uv", new THREE.BufferAttribute(buffers.uvs, 2));
		geo.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
		geo.computeBoundingBox();
		geo.computeBoundingSphere();

		// Note: UV attribute already applies uniform tile_uniform vs stretch scaling, so texture repeat stays [1, 1]
		const baseTex = AssetMaterialFactory.resolveThreeTexture(
			terrain.paintBaseTextureId || "tex_grass",
			terrain.wrapMode,
			[1, 1],
			DeveloperContentStore.getAssets(),
		);
		const mat = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: baseTex ?? undefined,
			roughness: 0.92,
			metalness: 0.02,
		});
		if (!baseTex) {
			mat.color.copy((palette.nightLawn as THREE.MeshStandardMaterial).color);
		}

		const mesh = new THREE.Mesh(geo, mat);
		mesh.position.set(terrain.pos[0], terrain.pos[1], terrain.pos[2]);
		mesh.receiveShadow = true;
		mesh.userData.editorElementType = "terrain";
		mesh.userData.editorIndex = index;
		mesh.userData.terrainId = terrain.id;
		if (tagSurfaceForMount || terrain.mount) {
			mesh.userData.isMountSurface = true;
		}

		// Paint overlay sharing identical heightfield vertices with normalized 0..1 paintUvs
		const paintGeo = new THREE.BufferGeometry();
		paintGeo.setAttribute("position", geo.getAttribute("position"));
		paintGeo.setAttribute("normal", geo.getAttribute("normal"));
		paintGeo.setAttribute("uv", new THREE.BufferAttribute(buffers.paintUvs, 2));
		paintGeo.setIndex(geo.getIndex());

		const paintCanvas = document.createElement("canvas");
		paintCanvas.width = Math.max(32, terrain.paintResX || 256);
		paintCanvas.height = Math.max(32, terrain.paintResZ || 256);
		const ctx = paintCanvas.getContext("2d")!;
		ctx.clearRect(0, 0, paintCanvas.width, paintCanvas.height);

		const paintTexture = new THREE.CanvasTexture(paintCanvas);
		paintTexture.colorSpace = THREE.SRGBColorSpace;
		paintTexture.wrapS = THREE.ClampToEdgeWrapping;
		paintTexture.wrapT = THREE.ClampToEdgeWrapping;

		if (terrain.paintCanvasDataUrl) {
			const img = new Image();
			img.onload = () => {
				ctx.clearRect(0, 0, paintCanvas.width, paintCanvas.height);
				ctx.drawImage(img, 0, 0, paintCanvas.width, paintCanvas.height);
				paintTexture.needsUpdate = true;
			};
			img.src = terrain.paintCanvasDataUrl;
		}

		const paintMat = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: paintTexture,
			transparent: true,
			depthWrite: false,
			roughness: 0.9,
			metalness: 0.02,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -2,
		});
		const paintOverlayMesh = new THREE.Mesh(paintGeo, paintMat);
		paintOverlayMesh.receiveShadow = true;
		paintOverlayMesh.renderOrder = 1;
		mesh.add(paintOverlayMesh);

		const geoAllocId = `terrain_geo:${terrain.id}_${Math.random().toString(36).slice(2, 8)}`;
		const paintAllocId = `terrain_paint:${terrain.id}_${Math.random().toString(36).slice(2, 8)}`;
		const geoBytes =
			buffers.positions.byteLength +
			buffers.normals.byteLength +
			buffers.uvs.byteLength +
			buffers.paintUvs.byteLength +
			buffers.indices.byteLength;
		const paintBytes = paintCanvas.width * paintCanvas.height * 4;
		LargeDataAllocator.getShared().register(geoAllocId, "terrain", `Terrain geometry ${terrain.id}`, geoBytes);
		LargeDataAllocator.getShared().register(paintAllocId, "texture", `Terrain paint ${terrain.id}`, paintBytes);

		let entryDisposed = false;
		return {
			terrainId: terrain.id,
			index,
			mesh,
			paintOverlayMesh,
			paintCanvas,
			paintTexture,
			dispose: () => {
				if (entryDisposed) return;
				entryDisposed = true;
				LargeDataAllocator.getShared().release(geoAllocId);
				LargeDataAllocator.getShared().release(paintAllocId);
				ThreeResourceDisposer.disposeObject3D(mesh);
				paintCanvas.width = 0;
				paintCanvas.height = 0;
			},
		};
	},

	paintTerrainStrokeOnCanvas(
		entry: TerrainRuntimeEntry,
		terrain: TerrainCoreTypes.TerrainDef,
		worldX: number,
		worldZ: number,
		paintTextureId: string,
		radiusMeters: number,
		opacity: number,
	): void {
		const minX = terrain.pos[0] - terrain.width * 0.5;
		const minZ = terrain.pos[2] - terrain.depth * 0.5;
		const u = (worldX - minX) / terrain.width;
		const v = (worldZ - minZ) / terrain.depth;
		if (u < -0.1 || u > 1.1 || v < -0.1 || v > 1.1) return;

		const ctx = entry.paintCanvas.getContext("2d");
		if (!ctx) return;

		const cx = u * entry.paintCanvas.width;
		const cy = v * entry.paintCanvas.height;
		const rx = Math.max(2, (radiusMeters / terrain.width) * entry.paintCanvas.width);

		const brushCanvas = AssetMaterialFactory.getTextureCanvasOrImage(
			paintTextureId,
			DeveloperContentStore.getAssets(),
		);
		const pat = ctx.createPattern(brushCanvas, "repeat");

		ctx.save();
		ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
		ctx.beginPath();
		ctx.arc(cx, cy, rx, 0, Math.PI * 2);
		ctx.clip();
		if (pat) {
			ctx.fillStyle = pat;
			ctx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
		} else {
			ctx.fillStyle = "#6e553d";
			ctx.fill();
		}
		ctx.restore();

		entry.paintTexture.needsUpdate = true;
	},

	buildVegetation(
		veg: TerrainCoreTypes.VegetationDef,
		index: number,
		terrains: TerrainCoreTypes.TerrainDef[] | undefined,
		billboardList: THREE.Object3D[],
	): THREE.Object3D {
		const samples = TerrainCore.computeDeterministicVegetationPlacements(veg, terrains);
		const tex = AssetMaterialFactory.resolveThreeTexture(
			veg.textureId || "tex_foliage_leaf",
			"stretch",
			[1, 1],
			DeveloperContentStore.getAssets(),
		);

		const mat = new THREE.MeshStandardMaterial({
			color: veg.colorTint || "#ffffff",
			map: tex ?? undefined,
			alphaTest: veg.alphaTest ?? 0.4,
			side: THREE.DoubleSide,
			roughness: 0.85,
			metalness: 0.02,
		});

		if (veg.mode === "billboard") {
			const group = new THREE.Group();
			group.userData.editorElementType = "vegetation";
			group.userData.editorIndex = index;
			const planeGeo = new THREE.PlaneGeometry(1, 1);
			for (const s of samples) {
				const card = new THREE.Mesh(planeGeo, mat);
				card.position.set(s.x, s.y, s.z);
				card.scale.set(s.width, s.height, 1);
				card.castShadow = false;
				card.receiveShadow = true;
				card.userData.editorElementType = "vegetation";
				card.userData.editorIndex = index;
				group.add(card);
				billboardList.push(card);
			}
			return group;
		}

		// Preferred mode: Instanced crossed planes (high foliage density in 1 draw call)
		const crossedGeo = buildCrossedPlanesGeometry(2);
		const instanced = new THREE.InstancedMesh(crossedGeo, mat, samples.length);
		const dummy = new THREE.Object3D();
		samples.forEach((s, i) => {
			dummy.position.set(s.x, s.y, s.z);
			dummy.rotation.set(0, s.yawRad, 0);
			dummy.scale.set(s.width, s.height, s.width);
			dummy.updateMatrix();
			instanced.setMatrixAt(i, dummy.matrix);
		});
		instanced.instanceMatrix.needsUpdate = true;
		instanced.castShadow = false;
		instanced.receiveShadow = true;
		instanced.userData.editorElementType = "vegetation";
		instanced.userData.editorIndex = index;
		return instanced;
	},

	buildTree(
		tree: TerrainCoreTypes.TreeDef,
		index: number,
		palette: HouseMaterialPalette,
	): THREE.Group {
		const group = new THREE.Group();
		group.position.set(tree.pos[0], tree.pos[1], tree.pos[2]);
		const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(tree.rotDeg);
		group.rotation.set(rx, ry, rz);
		if (tree.scale) {
			group.scale.set(tree.scale[0], tree.scale[1], tree.scale[2]);
		}
		group.userData.editorElementType = "tree";
		group.userData.editorIndex = index;
		group.userData.routineTargetId = tree.id;

		if (tree.mode === "distant_crossed") {
			const tex = AssetMaterialFactory.resolveThreeTexture(
				tree.foliageTextureId || "tex_foliage_pine",
				"stretch",
				[1, 1],
				DeveloperContentStore.getAssets(),
			);
			const cardMat = new THREE.MeshStandardMaterial({
				color: tree.canopyColor || "#ffffff",
				map: tex ?? undefined,
				alphaTest: 0.4,
				side: THREE.DoubleSide,
				roughness: 0.88,
				metalness: 0.01,
			});
			const totalH = Math.max(2, tree.trunkHeight + tree.canopyRadius * 1.6);
			const totalW = Math.max(1.5, tree.canopyRadius * 2.2);
			const cardGeo = buildCrossedPlanesGeometry(2);
			const mesh = new THREE.Mesh(cardGeo, cardMat);
			mesh.position.y = totalH * 0.5;
			mesh.scale.set(totalW, totalH, totalW);
			mesh.userData.editorElementType = "tree";
			mesh.userData.editorIndex = index;
			group.add(mesh);
			return group;
		}

		// Local high-detail tree: optional custom mesh asset or composite trunk + branches + canopy
		const assets = DeveloperContentStore.getAssets();
		if (tree.meshAssetId) {
			const meshData = AssetLibrary.resolveMeshEditableData(AssetLibrary.getMeshById(tree.meshAssetId, assets));
			if (meshData) {
				const customMesh = AssetMaterialFactory.buildThreeMeshFromEditable(
					meshData,
					palette,
					tree.trunkMaterialId || "mat_tree_bark",
				);
				customMesh.userData.editorElementType = "tree";
				customMesh.userData.editorIndex = index;
				group.add(customMesh);
				return group;
			}
		}

		const barkMat = AssetMaterialFactory.resolveMaterialFromAssetOrPalette(
			tree.trunkMaterialId || "mat_tree_bark",
			palette,
			{ roughness: 0.92, metalness: 0.02 },
		);
		const th = Math.max(1.2, tree.trunkHeight || 2.8);
		const tr = Math.max(0.08, tree.trunkRadius || 0.22);
		const cr = Math.max(0.6, tree.canopyRadius || 1.6);

		const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.65, tr, th, 10), barkMat);
		trunk.position.y = th * 0.5;
		trunk.castShadow = true;
		trunk.receiveShadow = true;
		trunk.userData.editorElementType = "tree";
		trunk.userData.editorIndex = index;
		group.add(trunk);

		// Two secondary angled limbs
		for (let b = 0; b < 2; b++) {
			const limb = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.25, tr * 0.45, th * 0.45, 7), barkMat);
			limb.position.set(b === 0 ? cr * 0.28 : -cr * 0.26, th * 0.72, b === 0 ? 0.15 : -0.15);
			limb.rotation.z = b === 0 ? -0.58 : 0.62;
			limb.castShadow = true;
			limb.userData.editorElementType = "tree";
			limb.userData.editorIndex = index;
			group.add(limb);
		}

		const foliageTex = tree.foliageTextureId
			? AssetMaterialFactory.resolveThreeTexture(tree.foliageTextureId, "tile_uniform", [2, 2], assets)
			: null;
		const canopyMat = new THREE.MeshStandardMaterial({
			color: tree.canopyColor || "#2f5f2e",
			map: foliageTex ?? undefined,
			roughness: 0.88,
			metalness: 0.02,
		});

		const offsets: Array<[number, number, number, number]> = [
			[0, th + cr * 0.25, 0, cr],
			[cr * 0.5, th * 0.88, 0.25, cr * 0.72],
			[-cr * 0.46, th * 0.9, -0.25, cr * 0.7],
		];
		for (const [ox, oy, oz, rad] of offsets) {
			const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 1), canopyMat);
			blob.position.set(ox, oy, oz);
			blob.castShadow = true;
			blob.receiveShadow = true;
			blob.userData.editorElementType = "tree";
			blob.userData.editorIndex = index;
			group.add(blob);
		}

		return group;
	},

	buildBuildingMesh(
		bm: TerrainCoreTypes.BuildingMeshDef,
		index: number,
		palette: HouseMaterialPalette,
	): THREE.Mesh {
		const assets = DeveloperContentStore.getAssets();
		let meshData = bm.editableMesh ? MeshModelerCore.cloneMesh(bm.editableMesh) : undefined;
		if (!meshData && bm.meshAssetId) {
			meshData = AssetLibrary.resolveMeshEditableData(AssetLibrary.getMeshById(bm.meshAssetId, assets));
		}
		if (!meshData) {
			const baseBox = MeshModelerCore.createPrimitive({ kind: "box", size: [3, 2.5, 3] });
			meshData = MeshModelerCore.setMeshBuildingClass(baseBox, bm.meshClass, true);
		}

		const matKey =
			bm.materialId ??
			(bm.meshClass === "interior" ? "mat_plaster_interior" : "mat_brick_exterior");
		const mesh = AssetMaterialFactory.buildThreeMeshFromEditable(meshData, palette, matKey, bm.meshClass);
		mesh.position.set(bm.pos[0], bm.pos[1], bm.pos[2]);
		const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(bm.rotDeg);
		mesh.rotation.set(rx, ry, rz);
		if (bm.scale) {
			mesh.scale.set(bm.scale[0], bm.scale[1], bm.scale[2]);
		}
		mesh.userData.editorElementType = "buildingMesh";
		mesh.userData.editorIndex = index;
		mesh.userData.routineTargetId = bm.id;
		if (bm.mount) {
			mesh.userData.isMountSurface = true;
		}
		return mesh;
	},

	buildSkybox(skyboxDef?: TerrainCoreTypes.SkyboxDef): SkyboxRuntimeHandle | null {
		const def = skyboxDef ?? TerrainCore.createDefaultSkybox();
		if (!def.enabled) return null;
		const [w, h, d] = def.size;
		const geo = new THREE.BoxGeometry(w, h, d);
		const customTex = def.textureId
			? AssetMaterialFactory.resolveThreeTexture(
					def.textureId,
					"stretch",
					[1, 1],
					DeveloperContentStore.getAssets(),
			  )
			: null;
		const initialCanvas = buildSkyGradientCanvas(def.nightTopColor, def.nightHorizonColor);
		const fallbackTex = new THREE.CanvasTexture(initialCanvas);
		fallbackTex.colorSpace = THREE.SRGBColorSpace;

		const material = new THREE.MeshBasicMaterial({
			map: customTex ?? fallbackTex,
			side: THREE.BackSide,
			depthWrite: false,
			fog: false,
		});
		const mesh = new THREE.Mesh(geo, material);
		mesh.position.set(def.pos?.[0] ?? 0, def.pos?.[1] ?? 12, def.pos?.[2] ?? 0);
		mesh.renderOrder = -10;
		mesh.userData.editorElementType = "skybox";
		let skyDisposed = false;
		return {
			mesh,
			material,
			def,
			currentMode: customTex ? "custom" : "night",
			dispose: () => {
				if (skyDisposed) return;
				skyDisposed = true;
				ThreeResourceDisposer.disposeObject3D(mesh);
			},
		};
	},

	syncSkyboxForSunFactor(handle: SkyboxRuntimeHandle | null, sunFactor: number): void {
		if (!handle) return;
		if (handle.def.textureId) {
			const tint = sunFactor > 0.35 ? 0xffffff : 0x5d7294;
			handle.material.color.setHex(tint);
			return;
		}
		const targetMode = sunFactor > 0.35 ? "day" : "night";
		if (handle.currentMode === targetMode) return;
		handle.currentMode = targetMode;
		const canvas = buildSkyGradientCanvas(
			targetMode === "day" ? handle.def.dayTopColor : handle.def.nightTopColor,
			targetMode === "day" ? handle.def.dayHorizonColor : handle.def.nightHorizonColor,
		);
		const tex = new THREE.CanvasTexture(canvas);
		tex.colorSpace = THREE.SRGBColorSpace;
		handle.material.map?.dispose();
		handle.material.map = tex;
		handle.material.needsUpdate = true;
	},

	updateBillboardOrientations(billboards: THREE.Object3D[], camera: THREE.Camera): void {
		for (const obj of billboards) {
			const dx = camera.position.x - obj.position.x;
			const dz = camera.position.z - obj.position.z;
			obj.rotation.set(0, Math.atan2(dx, dz), 0);
		}
	},
};
