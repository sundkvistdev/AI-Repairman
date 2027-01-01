import * as THREE from "three";
import { ElectricalCatalog } from "../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../simulation/ElectricalCatalogTypes";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { HouseMaterialPalette } from "./HouseMaterials";

import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { AssetMaterialFactory } from "./AssetMaterialFactory";
import { PartSubpartEngine } from "./PartSubpartEngine";
import { PartSubpartEngineTypes } from "./PartSubpartEngineTypes";
import { GraphicsSettingsTypes } from "../simulation/GraphicsSettingsTypes";
import { PartSubpartUtils } from "../simulation/PartSubpartUtils";
import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { MeshBakeCache } from "../modeling/MeshBakeCache";
import { EditorLayerUtils } from "../editor/EditorLayerUtils";
import { LightingPhysicsTypes } from "./LightingPhysicsTypes";
import { DisposableResource, ThreeResourceDisposer } from "./ThreeResourceDisposer";

const _encBox = new THREE.Box3();

function classifyElementContainer(
	el: PartCatalogLoaderTypes.PartGeometryElement,
): "cover" | "internal" | "base" {
	if (
		EditorLayerUtils.isCoverLayerId(el.layerId) ||
		el.role === "cover" ||
		el.role === "screw"
	) {
		return "cover";
	}
	if (EditorLayerUtils.isInternalLayerId(el.layerId) || el.role === "internal") {
		return "internal";
	}
	if (el.role === "leftRocker" || el.role === "rightRocker") {
		if (el.layerId === "housing" || el.layerId === "base") {
			return "base";
		}
		return "cover";
	}
	return "base";
}

function applyRockerElementPose(mesh: THREE.Mesh, isOn: boolean): void {
	const restPos = (mesh.userData.restPos as [number, number, number] | undefined) ?? [
		mesh.position.x,
		mesh.position.y,
		mesh.position.z,
	];
	const restRot = (mesh.userData.restRot as [number, number, number] | undefined) ?? [
		mesh.rotation.x,
		mesh.rotation.y,
		mesh.rotation.z,
	];
	const elDef = mesh.userData.rockerElDef as PartCatalogLoaderTypes.PartGeometryElement | undefined;
	const posOff = isOn ? elDef?.onPosOffset : elDef?.offPosOffset;
	if (posOff) {
		mesh.position.set(restPos[0] + posOff[0], restPos[1] + posOff[1], restPos[2] + posOff[2]);
	} else {
		mesh.position.set(restPos[0], restPos[1], restPos[2]);
	}
	const rotOffDeg = isOn ? elDef?.onRotDegOffset : elDef?.offRotDegOffset;
	if (rotOffDeg) {
		mesh.rotation.set(
			restRot[0] + THREE.MathUtils.degToRad(rotOffDeg[0]),
			restRot[1] + THREE.MathUtils.degToRad(rotOffDeg[1]),
			restRot[2] + THREE.MathUtils.degToRad(rotOffDeg[2]),
		);
	} else if (!posOff) {
		mesh.rotation.set(isOn ? -0.24 : 0.24, restRot[1], restRot[2]);
	} else {
		mesh.rotation.set(restRot[0], restRot[1], restRot[2]);
	}
}

function collectTransparentEnclosures(meshes: THREE.Mesh[]): LightingPhysicsTypes.TransparentEnclosure[] {
	const out: LightingPhysicsTypes.TransparentEnclosure[] = [];
	for (let i = 0; i < meshes.length; i++) {
		const m = meshes[i];
		if (!m.visible || m.userData.isEditorOnlyProxy) continue;
		const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as
			| THREE.MeshStandardMaterial
			| undefined;
		if (!mat || !mat.transparent) continue;
		const optical = mat.userData?.optical as LightingPhysicsTypes.OpticalMaterialProps | undefined;
		const op = optical?.opacity ?? mat.opacity ?? 0.55;
		if (op >= 0.96) continue;
		m.updateWorldMatrix(true, false);
		if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
		if (!m.geometry.boundingBox) continue;
		_encBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
		out.push({
			id: `enc_${i}`,
			bounds: {
				min: [_encBox.min.x, _encBox.min.y, _encBox.min.z],
				max: [_encBox.max.x, _encBox.max.y, _encBox.max.z],
			},
			optical: {
				transparent: true,
				opacity: op,
				absorption: optical?.absorption ?? 0.25,
				reflectivity: optical?.reflectivity ?? 0.35,
				tintHex: optical?.tintHex ?? `#${mat.color.getHexString()}`,
			},
		});
	}
	return out;
}

export interface FixtureVisualHandle extends DisposableResource {
	fixtureId: string;
	group: THREE.Group;
	coverGroup: THREE.Group;
	internalGroup: THREE.Group;
	leftRockerMesh?: THREE.Mesh;
	rightRockerMesh?: THREE.Mesh;
	bulbGroup: THREE.Group;
	bulbGlassMat?: THREE.MeshStandardMaterial;
	heatIndicatorMats: THREE.MeshStandardMaterial[];
	subpartHandles: PartSubpartEngineTypes.SubpartRuntimeHandle[];
	hitboxMesh: THREE.Mesh;
	highlightBox: THREE.LineSegments;
	partMeshes: THREE.Mesh[];
	interactableSubMeshes: THREE.Object3D[];
	signalOverrides?: Record<string, number | boolean | string>;
}

export interface PropVisualHandle extends DisposableResource {
	propId: string;
	partId: string;
	group: THREE.Group;
	coverGroup: THREE.Group;
	internalGroup: THREE.Group;
	subpartHandles: PartSubpartEngineTypes.SubpartRuntimeHandle[];
	signalOverrides?: Record<string, number | boolean | string>;
	partMeshes: THREE.Mesh[];
	interactableSubMeshes: THREE.Object3D[];
}

function orientGroupToNormal(group: THREE.Object3D, normal: ElectricalCatalogTypes.Vec3): void {
	const dir = new THREE.Vector3(normal.x, normal.y, normal.z).normalize();
	const up = new THREE.Vector3(0, 0, 1);
	const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
	group.quaternion.copy(q);
}

function resolveMaterial(
	matKey: string,
	palette: HouseMaterialPalette,
	roughnessOverride?: number,
	metalnessOverride?: number,
): THREE.Material {
	return AssetMaterialFactory.resolveMaterialFromAssetOrPalette(matKey, palette, {
		roughness: roughnessOverride,
		metalness: metalnessOverride,
	});
}

function buildElementMesh(
	el: PartCatalogLoaderTypes.PartGeometryElement,
	palette: HouseMaterialPalette,
	partId = "preview",
	elIndex = 0,
): THREE.Mesh | null {
	let mesh: THREE.Mesh | null = null;
	const effectiveMatKey = el.materialId ?? el.textureId ?? el.material;

	if (el.editableMesh) {
		mesh = AssetMaterialFactory.buildThreeMeshFromEditable(el.editableMesh, palette, effectiveMatKey);
	} else if (el.meshAssetId) {
		const meshAsset = AssetLibrary.getMeshById(el.meshAssetId, DeveloperContentStore.getAssets());
		const parsed = AssetLibrary.resolveMeshEditableData(meshAsset);
		if (parsed) {
			mesh = AssetMaterialFactory.buildThreeMeshFromEditable(parsed, palette, effectiveMatKey);
		}
	}

	if (!mesh) {
		let geo: THREE.BufferGeometry | null = null;
		const baked = MeshBakeCache.bakeElement(partId, elIndex, el);
		if (baked && baked.triangleCount > 0) {
			mesh = AssetMaterialFactory.buildThreeMeshFromEditable(
				baked.editableMesh,
				palette,
				effectiveMatKey,
			);
		} else {
			if (el.shape === "box") {
				const [w, h, d] = el.size ?? [0.1, 0.1, 0.02];
				geo = new THREE.BoxGeometry(w, h, d);
			} else if (el.shape === "cylinder") {
				geo = new THREE.CylinderGeometry(
					el.radiusTop ?? 0.04,
					el.radiusBottom ?? 0.04,
					el.height ?? 0.04,
					el.segments ?? 16,
				);
			} else if (el.shape === "cone") {
				geo = new THREE.ConeGeometry(
					el.radiusBottom ?? el.radius ?? 0.3,
					el.height ?? 0.6,
					el.segments ?? 12,
				);
			} else if (el.shape === "lathe") {
				const pts = (el.points ?? []).map(([x, y]) => new THREE.Vector2(x, y));
				if (pts.length >= 2) {
					geo = new THREE.LatheGeometry(pts, el.segments ?? 24);
				}
			} else if (el.shape === "torus") {
				geo = new THREE.TorusGeometry(
					el.radius ?? 0.16,
					el.tube ?? 0.015,
					el.radialSegments ?? 10,
					el.tubularSegments ?? 24,
				);
			} else if (el.shape === "dome") {
				geo = new THREE.SphereGeometry(
					el.radius ?? 0.16,
					el.widthSegments ?? 20,
					el.heightSegments ?? 14,
					0,
					Math.PI * 2,
					0,
					el.thetaLength ?? Math.PI * 0.55,
				);
			} else if (el.shape === "helix") {
				const turns = el.turns ?? 5;
				const r = el.radius ?? 0.024;
				const startZ = el.startZ ?? 0.06;
				const lengthZ = el.lengthZ ?? 0.34;
				const helixPts: THREE.Vector3[] = [];
				for (let i = 0; i <= 36; i++) {
					const t = i / 36;
					const ang = t * Math.PI * 2 * turns;
					helixPts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, startZ + t * lengthZ));
				}
				const curve = new THREE.CatmullRomCurve3(helixPts);
				geo = new THREE.TubeGeometry(curve, 48, el.tubeRadius ?? 0.008, 8, false);
			} else if (el.shape === "chain") {
				geo = new THREE.TorusGeometry(el.radius ?? 0.022, el.tubeRadius ?? 0.0055, 8, 14);
			}
			if (geo) {
				const mat = resolveMaterial(effectiveMatKey, palette, el.roughness, el.metalness);
				mesh = new THREE.Mesh(geo, mat);
			}
		}
	}

	if (!mesh) return null;
	if (el.pos) {
		mesh.position.set(el.pos[0], el.pos[1], el.pos[2]);
	}
	const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(el.rotDeg, el.rot);
	if (rx !== 0 || ry !== 0 || rz !== 0) {
		mesh.rotation.set(rx, ry, rz);
	}
	if (el.scale) {
		mesh.scale.set(el.scale[0], el.scale[1], el.scale[2]);
	}
	AssetMaterialFactory.applyOpacityShadowSupport(mesh);
	if (el.castShadow === false) {
		mesh.castShadow = false;
	}
	if (el.receiveShadow === false) {
		mesh.receiveShadow = false;
	}
	if (el.renderOrder !== undefined) {
		mesh.renderOrder = el.renderOrder;
	}
	return mesh;
}

function buildBulbGeometry(
	bulbType: ElectricalCatalogTypes.BulbTypeId,
	palette: HouseMaterialPalette,
	bulbGlassMat: THREE.MeshStandardMaterial,
	bulbGroup: THREE.Group,
): void {
	const bulbGeoDef = ElectricalCatalog.getGeometryForBulb(bulbType);
	const collarR = bulbGeoDef?.collarRadius ?? 0.025;
	const globeR = bulbGeoDef?.globeRadius ?? 0.048;
	const globeZ = bulbGeoDef?.globeOffsetZ ?? 0.062;
	const shape = bulbGeoDef?.bulbShape ?? "globe";

	const bulbCollar = new THREE.Mesh(
		new THREE.CylinderGeometry(collarR, collarR + 0.001, 0.03, 14),
		palette.brassPolished,
	);
	bulbCollar.rotation.x = Math.PI / 2;
	bulbCollar.position.z = 0.01;
	bulbGroup.add(bulbCollar);

	if (shape === "led_dome") {
		const heatSink = new THREE.Mesh(
			new THREE.CylinderGeometry(globeR * 0.88, collarR, 0.032, 16),
			palette.plasticCheap,
		);
		heatSink.rotation.x = Math.PI / 2;
		heatSink.position.z = 0.035;
		bulbGroup.add(heatSink);

		const dome = new THREE.Mesh(
			new THREE.SphereGeometry(globeR, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
			bulbGlassMat,
		);
		dome.rotation.x = Math.PI / 2;
		dome.position.z = globeZ;
		bulbGroup.add(dome);
	} else if (shape === "spiral") {
		const spiralPts: THREE.Vector3[] = [];
		for (let i = 0; i <= 32; i++) {
			const t = i / 32;
			const ang = t * Math.PI * 6;
			const r = 0.026 * (1 - t * 0.32);
			spiralPts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, 0.032 + t * 0.075));
		}
		const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
		const tube = new THREE.Mesh(new THREE.TubeGeometry(spiralCurve, 40, 0.008, 8, false), bulbGlassMat);
		bulbGroup.add(tube);
	} else {
		const bulbGlobe = new THREE.Mesh(new THREE.SphereGeometry(globeR, 16, 12), bulbGlassMat);
		bulbGlobe.position.z = globeZ;
		bulbGroup.add(bulbGlobe);
	}
}

export const FixtureMeshes = {
	buildFixture(
		fixture: ElectricalCatalogTypes.PlacedFixture,
		palette: HouseMaterialPalette,
		allowLights: boolean,
		geoDefOverride?: PartCatalogLoaderTypes.FixtureGeometryDefinition | null,
	): FixtureVisualHandle {
		const group = new THREE.Group();
		group.position.set(fixture.position.x, fixture.position.y, fixture.position.z);
		group.userData.routineTargetId = fixture.id;
		group.userData.fixtureId = fixture.id;
		group.userData.partAssetId = fixture.subType;
		group.userData.room = fixture.room;
		orientGroupToNormal(group, fixture.normal);

		const coverGroup = new THREE.Group();
		coverGroup.name = "coverGroup";
		const internalGroup = new THREE.Group();
		internalGroup.name = "internalGroup";
		const bulbGroup = new THREE.Group();
		bulbGroup.name = "bulbGroup";
		group.add(coverGroup);
		group.add(internalGroup);
		group.add(bulbGroup);

		let leftRockerMesh: THREE.Mesh | undefined;
		let rightRockerMesh: THREE.Mesh | undefined;
		let bulbGlassMat: THREE.MeshStandardMaterial | undefined;
		const heatIndicatorMats: THREE.MeshStandardMaterial[] = [];
		const partMeshes: THREE.Mesh[] = [];
		let subpartHandles: PartSubpartEngineTypes.SubpartRuntimeHandle[] = [];

		const geoDef = geoDefOverride !== undefined ? geoDefOverride : ElectricalCatalog.getGeometryForFixture(fixture);

		if (geoDef) {
			geoDef.elements.forEach((el, elIdx) => {
				const bucket = classifyElementContainer(el);
				const targetContainer =
					bucket === "cover" ? coverGroup : bucket === "internal" ? internalGroup : group;

				if (el.shape === "chain") {
					const links = el.links ?? 6;
					const startZ = el.startZ ?? 0.08;
					const stepZ = el.stepZ ?? 0.048;
					const mat = resolveMaterial(el.material, palette, el.roughness);
					const linkGeo = new THREE.TorusGeometry(el.radius ?? 0.022, el.tubeRadius ?? 0.0055, 8, 14);
					for (let l = 0; l < links; l++) {
						const link = new THREE.Mesh(linkGeo, mat);
						link.position.z = startZ + l * stepZ;
						if (l % 2 === 1) link.rotation.y = Math.PI / 2;
						link.userData.partElIndex = elIdx;
						targetContainer.add(link);
						partMeshes.push(link);
					}
					return;
				}

				const mesh = buildElementMesh(el, palette, fixture.subType, elIdx);
				if (!mesh) return;
				mesh.userData.partElIndex = elIdx;
				partMeshes.push(mesh);

				if (el.role === "leftRocker") {
					leftRockerMesh = mesh;
					mesh.userData.restPos = [mesh.position.x, mesh.position.y, mesh.position.z];
					mesh.userData.restRot = [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z];
					mesh.userData.rockerElDef = el;
				} else if (el.role === "rightRocker") {
					rightRockerMesh = mesh;
					mesh.userData.restPos = [mesh.position.x, mesh.position.y, mesh.position.z];
					mesh.userData.restRot = [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z];
					mesh.userData.rockerElDef = el;
				} else if (el.role === "heatIndicator") {
					const mat = mesh.material as THREE.MeshStandardMaterial;
					heatIndicatorMats.push(mat);
				}

				targetContainer.add(mesh);
			});

			// Build modular JSON subpart hierarchy (rocker_switch, indicator_bulb, light_source, etc.)
			subpartHandles = PartSubpartEngine.buildSubpartTree(
				geoDef.subparts,
				group,
				coverGroup,
				palette,
				allowLights,
				partMeshes,
				internalGroup,
			);
		}

		coverGroup.visible = !fixture.coverRemoved;

		if (fixture.kind === "lamp") {
			const bulbOffsetZ = geoDef?.bulbOffsetZ ?? 0.11;
			bulbGroup.position.z = bulbOffsetZ;

			bulbGlassMat = new THREE.MeshStandardMaterial({
				color: 0xf7f2e6,
				emissive: 0x000000,
				emissiveIntensity: 0,
				roughness: 0.25,
				metalness: 0.05,
			});

			const bulbType = fixture.installedBulb?.bulbType ?? "incandescent_60";
			buildBulbGeometry(bulbType, palette, bulbGlassMat, bulbGroup);
			bulbGroup.visible = Boolean(fixture.installedBulb);
		}

		const hitboxSize = geoDef?.hitboxSize ?? (fixture.kind === "breaker" ? [0.5, 0.62, 0.22] : [0.24, 0.24, 0.34]);
		const hitboxMesh = new THREE.Mesh(
			new THREE.BoxGeometry(hitboxSize[0], hitboxSize[1], hitboxSize[2]),
			new THREE.MeshBasicMaterial({ visible: false }),
		);
		hitboxMesh.position.z = hitboxSize[2] * 0.4;
		hitboxMesh.userData.fixtureId = fixture.id;
		hitboxMesh.layers.set(1);
		group.add(hitboxMesh);

		const partMeta = ElectricalCatalog.getMetaForFixture(fixture);
		const interactCfg = PartSubpartUtils.extractPartInteractableInfo(partMeta, geoDef);
		const defaultOutlineHex = interactCfg?.outlineColor ?? "#ffffff";
		if (interactCfg) {
			hitboxMesh.userData.interactable = true;
			hitboxMesh.userData.interactLabel = interactCfg.label ?? "";
			hitboxMesh.userData.outlineColor = defaultOutlineHex;
			hitboxMesh.userData.routineId = interactCfg.routineId;
		} else {
			hitboxMesh.userData.outlineColor = "#ffffff";
		}

		// Compute local-space bounding box around visible fixture geometry for crisp white raster hover outline
		group.updateMatrixWorld(true);
		const invGroupMat = new THREE.Matrix4().copy(group.matrixWorld).invert();
		const localBounds = new THREE.Box3();
		const tmpCorner = new THREE.Vector3();
		let hasBounds = false;
		const meshBox = new THREE.Box3();
		for (const pm of partMeshes) {
			if (pm.userData.isEditorOnlyProxy) continue;
			pm.geometry.computeBoundingBox();
			if (!pm.geometry.boundingBox) continue;
			meshBox.copy(pm.geometry.boundingBox).applyMatrix4(pm.matrixWorld).applyMatrix4(invGroupMat);
			localBounds.union(meshBox);
			hasBounds = true;
		}
		if (!hasBounds) {
			localBounds.setFromCenterAndSize(
				tmpCorner.set(0, 0, hitboxSize[2] * 0.4),
				new THREE.Vector3(hitboxSize[0], hitboxSize[1], hitboxSize[2]),
			);
		}
		localBounds.expandByScalar(0.014);
		const boundSize = new THREE.Vector3();
		const boundCenter = new THREE.Vector3();
		localBounds.getSize(boundSize);
		localBounds.getCenter(boundCenter);

		const highlightBox = new THREE.LineSegments(
			new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
			new THREE.LineBasicMaterial({
				color: new THREE.Color(defaultOutlineHex),
				transparent: true,
				opacity: 0.96,
			}),
		);
		highlightBox.position.copy(boundCenter);
		highlightBox.scale.set(
			Math.max(0.06, boundSize.x),
			Math.max(0.06, boundSize.y),
			Math.max(0.06, boundSize.z),
		);
		highlightBox.visible = false;
		group.add(highlightBox);

		// Collect subobject-level interactables (e.g. specific rockers, switches, handles) when present
		const interactableSubMeshes: THREE.Object3D[] = [];
		for (const pm of partMeshes) {
			if (!pm.userData.isEditorOnlyProxy && pm.userData.interactable && pm.userData.partSubPath) {
				pm.userData.fixtureId = fixture.id;
				interactableSubMeshes.push(pm);
			}
		}
		if (leftRockerMesh) {
			leftRockerMesh.userData.fixtureId = fixture.id;
			if (!interactableSubMeshes.includes(leftRockerMesh)) {
				interactableSubMeshes.push(leftRockerMesh);
			}
		}
		if (rightRockerMesh) {
			rightRockerMesh.userData.fixtureId = fixture.id;
			if (!interactableSubMeshes.includes(rightRockerMesh)) {
				interactableSubMeshes.push(rightRockerMesh);
			}
		}
		hitboxMesh.userData.hasSubInteractables = interactableSubMeshes.length > 0;

		let handleDisposed = false;
		const defaultCenterVec = boundCenter.clone();
		const defaultScaleVec = new THREE.Vector3(
			Math.max(0.06, boundSize.x),
			Math.max(0.06, boundSize.y),
			Math.max(0.06, boundSize.z),
		);

		const handle: FixtureVisualHandle = {
			fixtureId: fixture.id,
			group,
			coverGroup,
			internalGroup,
			leftRockerMesh,
			rightRockerMesh,
			bulbGroup,
			bulbGlassMat,
			heatIndicatorMats,
			subpartHandles,
			hitboxMesh,
			highlightBox,
			partMeshes,
			interactableSubMeshes,
			dispose: () => {
				if (handleDisposed) return;
				handleDisposed = true;
				for (const sh of subpartHandles) {
					sh.dispose();
				}
				if (bulbGlassMat) {
					ThreeResourceDisposer.disposeMaterial(bulbGlassMat);
				}
				for (const hm of heatIndicatorMats) {
					ThreeResourceDisposer.disposeMaterial(hm);
				}
				ThreeResourceDisposer.disposeObject3D(group);
			},
		};
		(highlightBox.userData as Record<string, unknown>).defaultCenter = defaultCenterVec;
		(highlightBox.userData as Record<string, unknown>).defaultScale = defaultScaleVec;
		return handle;
	},

	setFixtureHovered(
		handle: FixtureVisualHandle,
		hovered: boolean,
		accentHex = 0xffffff,
		focusSubObject?: THREE.Object3D | null,
	): void {
		handle.highlightBox.visible = hovered;
		if (hovered) {
			(handle.highlightBox.material as THREE.LineBasicMaterial).color.setHex(accentHex);
			if (focusSubObject) {
				handle.group.updateMatrixWorld(true);
				const invGroupMat = new THREE.Matrix4().copy(handle.group.matrixWorld).invert();
				const subBox = new THREE.Box3();
				focusSubObject.traverse((child) => {
					if (child instanceof THREE.Mesh && child.visible && !child.userData.isEditorOnlyProxy && child.geometry) {
						child.geometry.computeBoundingBox();
						if (child.geometry.boundingBox) {
							const b = child.geometry.boundingBox
								.clone()
								.applyMatrix4(child.matrixWorld)
								.applyMatrix4(invGroupMat);
							subBox.union(b);
						}
					}
				});
				if (!subBox.isEmpty()) {
					subBox.expandByScalar(0.012);
					const c = subBox.getCenter(new THREE.Vector3());
					const s = subBox.getSize(new THREE.Vector3());
					handle.highlightBox.position.copy(c);
					handle.highlightBox.scale.set(
						Math.max(0.035, s.x),
						Math.max(0.035, s.y),
						Math.max(0.035, s.z),
					);
					return;
				}
			}
			const dc = handle.highlightBox.userData.defaultCenter as THREE.Vector3 | undefined;
			const ds = handle.highlightBox.userData.defaultScale as THREE.Vector3 | undefined;
			if (dc && ds) {
				handle.highlightBox.position.copy(dc);
				handle.highlightBox.scale.copy(ds);
			}
		}
	},

	syncFixtureVisuals(
		handle: FixtureVisualHandle,
		fixture: ElectricalCatalogTypes.PlacedFixture,
		signalData: {
			voltageV: number;
			currentA: number;
			brightness: number;
			heatingActive: boolean;
		},
		exploded: boolean,
		graphics: GraphicsSettingsTypes.GraphicsSettings,
		allowShadowCast = false,
		allowLightEmission = true,
		localSignals?: Record<string, number | boolean | string>,
		ambientLightLevel = 0.35,
	): void {
		handle.coverGroup.visible = !fixture.coverRemoved && !exploded;

		if (handle.leftRockerMesh) {
			applyRockerElementPose(handle.leftRockerMesh, fixture.leftRockerOn);
		}
		if (handle.rightRockerMesh) {
			applyRockerElementPose(handle.rightRockerMesh, fixture.rightRockerOn);
		}

		if (handle.heatIndicatorMats.length > 0) {
			const heating = signalData.heatingActive && !exploded;
			for (const mat of handle.heatIndicatorMats) {
				if (heating) {
					mat.color.setHex(0xff6b2b);
					mat.emissive.setHex(0xff4d0a);
					mat.emissiveIntensity = 1.9;
				} else {
					mat.color.setHex(0x4a2218);
					mat.emissive.setHex(0x000000);
					mat.emissiveIntensity = 0;
				}
			}
		}

		let bulbColorHex = "#ffcb80";
		let bulbWatts = 60;
		let effectiveBulbBrightness = 0;

		if (fixture.kind === "lamp") {
			handle.bulbGroup.visible = Boolean(fixture.installedBulb) && !exploded;
			if (handle.bulbGlassMat && fixture.installedBulb) {
				const def = ElectricalCatalog.BULBS[fixture.installedBulb.bulbType];
				bulbColorHex = def?.colorHex ?? "#ffcb80";
				bulbWatts = def?.watts ?? 60;
				if (fixture.installedBulb.burnedOut || exploded) {
					handle.bulbGlassMat.color.setHex(0x2a2523);
					handle.bulbGlassMat.emissive.setHex(0x000000);
					handle.bulbGlassMat.emissiveIntensity = 0;
				} else if (signalData.brightness > 0.02 && def) {
					effectiveBulbBrightness = signalData.brightness;
					handle.bulbGlassMat.color.set(def.colorHex);
					handle.bulbGlassMat.emissive.set(def.colorHex);
					handle.bulbGlassMat.emissiveIntensity = signalData.brightness * 2.8;
				} else {
					handle.bulbGlassMat.color.setHex(0xebe5d8);
					handle.bulbGlassMat.emissive.setHex(0x000000);
					handle.bulbGlassMat.emissiveIntensity = 0;
				}
			}
		}

		const bus: PartSubpartEngineTypes.FixtureSignalBus = {
			voltage: signalData.voltageV,
			normalizedVoltage: Math.min(1.5, signalData.voltageV / 230),
			current: signalData.currentA,
			isEnergized: !exploded && signalData.voltageV >= 100,
			heatingActive: !exploded && signalData.heatingActive,
			leftRocker: fixture.leftRockerOn,
			rightRocker: fixture.rightRockerOn,
			isOn: fixture.leftRockerOn,
			coverClosed: !fixture.coverRemoved,
			bulbBrightness: effectiveBulbBrightness,
			bulbColor: bulbColorHex,
			bulbWatts: bulbWatts,
			...(localSignals ?? {}),
			...(handle.signalOverrides ?? {}),
		};

		const transparentEnclosures = collectTransparentEnclosures(handle.partMeshes);

		PartSubpartEngine.syncSubparts(handle.subpartHandles, bus, {
			allowShadowCast,
			allowLightEmission,
			shadowMapSize: graphics.shadowMapSize,
			flaresEnabled: graphics.flaresEnabled,
			flareIntensity: graphics.flareIntensity,
			exploded,
			ambientLightLevel,
			indirectLightingMode: graphics.indirectLightingMode,
			transparentEnclosures,
		});
	},

	buildPropVisual(
		prop: HouseLoaderTypes.HousePropPlacementDef,
		palette: HouseMaterialPalette,
		allowLights: boolean,
		editorIndex?: number,
	): PropVisualHandle {
		const group = new THREE.Group();
		group.position.set(prop.pos[0], prop.pos[1], prop.pos[2]);
		const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(prop.rotDeg);
		group.rotation.set(rx, ry, rz);
		if (prop.scale) {
			group.scale.set(prop.scale[0], prop.scale[1], prop.scale[2]);
		}
		group.userData.routineTargetId = prop.id;
		group.userData.propId = prop.id;
		group.userData.partAssetId = prop.partId;
		if (editorIndex !== undefined) {
			group.userData.editorElementType = "prop";
			group.userData.editorIndex = editorIndex;
		}

		const coverGroup = new THREE.Group();
		coverGroup.name = "coverGroup";
		const internalGroup = new THREE.Group();
		internalGroup.name = "internalGroup";
		group.add(coverGroup);
		group.add(internalGroup);
		const partMeshes: THREE.Mesh[] = [];
		const geoDef = ElectricalCatalog.getGeometryForProp(prop.partId);
		const meta = ElectricalCatalog.getMetaForProp(prop.partId);

		let subpartHandles: PartSubpartEngineTypes.SubpartRuntimeHandle[] = [];
		if (geoDef) {
			geoDef.elements.forEach((el, elIdx) => {
				const mesh = buildElementMesh(el, palette, prop.partId, elIdx);
				if (!mesh) return;
				if (prop.castShadow !== undefined) {
					mesh.castShadow = prop.castShadow;
				}
				mesh.userData.partElIndex = elIdx;
				partMeshes.push(mesh);
				const bucket = classifyElementContainer(el);
				const targetContainer =
					bucket === "cover" ? coverGroup : bucket === "internal" ? internalGroup : group;
				targetContainer.add(mesh);
			});

			subpartHandles = PartSubpartEngine.buildSubpartTree(
				geoDef.subparts,
				group,
				coverGroup,
				palette,
				allowLights,
				partMeshes,
				internalGroup,
			);
		}

		// Collect subpart-level interactables first so focus stays strictly on interactable subobjects
		const interactableSubMeshes: THREE.Object3D[] = [];
		for (const m of partMeshes) {
			if (!m.userData.isEditorOnlyProxy && m.userData.interactable && m.userData.partSubPath) {
				interactableSubMeshes.push(m);
			}
		}

		const partInteract = PartSubpartUtils.extractPartInteractableInfo(meta, geoDef);
		const finalInteract = prop.interactable?.enabled !== undefined ? prop.interactable : partInteract;
		if (interactableSubMeshes.length === 0 && finalInteract?.enabled) {
			// Only fall back to tagging the whole prop when there are NO specific interactable subparts
			group.userData.interactable = true;
			group.userData.interactLabel = finalInteract.label ?? prop.label ?? meta?.name ?? prop.partId;
			group.userData.outlineColor = finalInteract.outlineColor ?? "#ffffff";
			group.userData.routineId = finalInteract.routineId ?? prop.routineId;
			for (const m of partMeshes) {
				m.userData.interactable = true;
				m.userData.interactLabel = group.userData.interactLabel;
				m.userData.outlineColor = group.userData.outlineColor;
				m.userData.routineId = group.userData.routineId;
			}
		}

		let propDisposed = false;
		return {
			propId: prop.id,
			partId: prop.partId,
			group,
			coverGroup,
			internalGroup,
			subpartHandles,
			signalOverrides: prop.signalOverrides,
			partMeshes,
			interactableSubMeshes,
			dispose: () => {
				if (propDisposed) return;
				propDisposed = true;
				for (const sh of subpartHandles) {
					sh.dispose();
				}
				ThreeResourceDisposer.disposeObject3D(group);
			},
		};
	},

	syncPropVisuals(
		handle: PropVisualHandle,
		routineSignals: Record<string, number | boolean | string>,
		allowLightEmission: boolean,
		graphics: GraphicsSettingsTypes.GraphicsSettings,
		localScopedSignals?: Record<string, number | boolean | string>,
		allowShadowCast = false,
		ambientLightLevel = 0.25,
	): void {
		if (handle.subpartHandles.length === 0) return;
		const bus: PartSubpartEngineTypes.FixtureSignalBus = {
			voltage: 230,
			normalizedVoltage: 1,
			current: 0,
			isEnergized: Boolean(routineSignals.mainsOn ?? true),
			heatingActive: false,
			leftRocker: false,
			rightRocker: false,
			isOn: true,
			coverClosed: true,
			bulbBrightness: 0,
			bulbColor: "#ffcb80",
			bulbWatts: 60,
			...routineSignals,
			...(handle.signalOverrides ?? {}),
			...(localScopedSignals ?? {}),
		};
		const transparentEnclosures = collectTransparentEnclosures(handle.partMeshes);
		PartSubpartEngine.syncSubparts(handle.subpartHandles, bus, {
			allowShadowCast,
			allowLightEmission,
			shadowMapSize: graphics.shadowMapSize,
			flaresEnabled: graphics.flaresEnabled,
			flareIntensity: graphics.flareIntensity,
			exploded: false,
			ambientLightLevel,
			indirectLightingMode: graphics.indirectLightingMode,
			transparentEnclosures,
		});
	},
};


