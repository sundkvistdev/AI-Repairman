import * as THREE from "three";
import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { PartSubpartUtils } from "../simulation/PartSubpartUtils";
import { RotationDegreesUtils } from "../simulation/RotationDegreesUtils";
import { MeshBakeCache } from "../modeling/MeshBakeCache";
import { AssetMaterialFactory } from "./AssetMaterialFactory";
import { EditorLayerUtils } from "../editor/EditorLayerUtils";
import { HouseMaterialPalette } from "./HouseMaterials";
import { LightingPhysics } from "./LightingPhysics";
import { LightingPhysicsTypes } from "./LightingPhysicsTypes";
import { PartSubpartEngineTypes } from "./PartSubpartEngineTypes";
import { ThreeResourceDisposer } from "./ThreeResourceDisposer";

function isObjectChainVisible(obj?: THREE.Object3D): boolean {
	let cur: THREE.Object3D | null | undefined = obj;
	while (cur) {
		if (!cur.visible) return false;
		cur = cur.parent;
	}
	return true;
}

let cachedFlareTexture: THREE.CanvasTexture | null = null;

function getSharedFlareTexture(): THREE.CanvasTexture {
	if (cachedFlareTexture) return cachedFlareTexture;
	const canvas = document.createElement("canvas");
	canvas.width = 128;
	canvas.height = 128;
	const ctx = canvas.getContext("2d")!;

	// Soft atmospheric halo
	const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
	grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
	grad.addColorStop(0.18, "rgba(255, 240, 210, 0.72)");
	grad.addColorStop(0.45, "rgba(255, 210, 150, 0.22)");
	grad.addColorStop(1.0, "rgba(255, 190, 120, 0.0)");
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, 128, 128);

	// Subtle horizontal & diagonal star streaks
	ctx.strokeStyle = "rgba(255, 250, 235, 0.45)";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(10, 64);
	ctx.lineTo(118, 64);
	ctx.moveTo(64, 22);
	ctx.lineTo(64, 106);
	ctx.stroke();

	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	ThreeResourceDisposer.markSharedAsset(tex);
	cachedFlareTexture = tex;
	return tex;
}

function resolveColorMaterial(
	matKeyOrColor: string | undefined,
	palette: HouseMaterialPalette,
	roughness = 0.45,
	metalness = 0.08,
): THREE.Material {
	return AssetMaterialFactory.resolveMaterialFromAssetOrPalette(matKeyOrColor, palette, {
		roughness,
		metalness,
	});
}

function resolveMaterialWithColorTint(
	materialRef: string | undefined,
	colorOverride: string | undefined,
	palette: HouseMaterialPalette,
	roughness = 0.45,
	metalness = 0.08,
): THREE.Material {
	const primaryKey = materialRef && materialRef.trim().length > 0 ? materialRef.trim() : colorOverride;
	const baseMat = resolveColorMaterial(primaryKey, palette, roughness, metalness);
	if (
		materialRef &&
		materialRef.trim().length > 0 &&
		colorOverride &&
		colorOverride.trim().startsWith("#") &&
		baseMat instanceof THREE.MeshStandardMaterial
	) {
		const tinted = baseMat.clone();
		tinted.color.set(colorOverride.trim());
		return tinted;
	}
	return baseMat;
}

function resolveBusSignal(
	bus: PartSubpartEngineTypes.FixtureSignalBus,
	bindingKey: string,
	subpartIdPath?: string,
): number | boolean | string | undefined {
	const clean = bindingKey.startsWith("@self.") ? bindingKey.slice(6) : bindingKey;
	if (subpartIdPath) {
		const fullKey = `${subpartIdPath}.${clean}`;
		if (bus[`@self.${fullKey}`] !== undefined) return bus[`@self.${fullKey}`];
		if (bus[fullKey] !== undefined) return bus[fullKey];
	}
	if (bus[bindingKey] !== undefined) return bus[bindingKey];
	if (bus[`@self.${clean}`] !== undefined) return bus[`@self.${clean}`];
	if (bus[clean] !== undefined) return bus[clean];
	return undefined;
}

function buildSubpartMeshGeometry(
	node: PartCatalogLoaderTypes.PartSubpartNode,
	palette: HouseMaterialPalette,
	matKey: string,
	roughness: number,
	metalness: number,
): THREE.Mesh {
	const args = node.templateArgs ?? {};
	const assets = DeveloperContentStore.getAssets();
	const customEditable =
		node.editableMesh ??
		args.editableMesh ??
		((node.meshAssetId ?? args.meshAssetId)
			? AssetLibrary.resolveMeshEditableData(AssetLibrary.getMeshById(node.meshAssetId ?? args.meshAssetId, assets))
			: undefined);

	if (customEditable) {
		return AssetMaterialFactory.buildThreeMeshFromEditable(
			customEditable,
			palette,
			matKey,
		);
	}

	const mat = resolveColorMaterial(matKey, palette, roughness, metalness);
	const size = args.size ?? [0.14, 0.14, 0.04];
	const shape = args.shape ?? "box";
	let geo: THREE.BufferGeometry;
	if (shape === "cylinder") {
		const r = args.radius ?? size[0] * 0.5;
		const h = args.height ?? size[2];
		geo = new THREE.CylinderGeometry(r, r, h, args.segments ?? 20);
	} else if (shape === "dome") {
		const r = args.radius ?? size[0] * 0.5;
		geo = new THREE.SphereGeometry(r, args.segments ?? 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
	} else if (shape === "sphere" || shape === "cone" || shape === "wedge" || shape === "plane" || shape === "crossed_planes") {
		const baked = MeshBakeCache.buildEditableFromSubpart(node);
		return AssetMaterialFactory.buildThreeMeshFromEditable(
			baked,
			palette,
			matKey,
			shape === "crossed_planes" || shape === "plane" ? "combined" : undefined,
		);
	} else {
		geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
	}
	const mesh = new THREE.Mesh(geo, mat);
	if (shape === "cylinder" || shape === "dome") {
		mesh.rotation.x = Math.PI / 2;
	}
	return mesh;
}

export const PartSubpartEngine = {
	getSharedFlareTexture,

	buildSubpartTree(
		subparts: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
		rootGroup: THREE.Group,
		coverGroup: THREE.Group,
		palette: HouseMaterialPalette,
		allowLights: boolean,
		collectMeshes: THREE.Mesh[],
		internalGroup?: THREE.Group,
	): PartSubpartEngineTypes.SubpartRuntimeHandle[] {
		const handles: PartSubpartEngineTypes.SubpartRuntimeHandle[] = [];
		if (!subparts || subparts.length === 0) {
			return handles;
		}

		const buildNode = (
			node: PartCatalogLoaderTypes.PartSubpartNode,
			parent: THREE.Object3D,
			pathIndices: number[],
			pathIds: string[],
		) => {
			const subPath = pathIndices.join(".");
			const selfSegId =
				node.id && node.id.trim().length > 0
					? node.id.trim()
					: `sub_${pathIndices[pathIndices.length - 1] ?? 0}`;
			const nextPathIds = [...pathIds, selfSegId];
			const subIdPath = nextPathIds.join(".");
			const nodeGroup = new THREE.Group();
			nodeGroup.userData.partSubPath = subPath;
			nodeGroup.userData.partSubIdPath = subIdPath;
			if (pathIndices.length === 1) {
				nodeGroup.userData.partSubIndex = pathIndices[0];
			}
			if (node.id) {
				nodeGroup.userData.routineTargetId = node.id;
			}
			if (node.pos) {
				nodeGroup.position.set(node.pos[0], node.pos[1], node.pos[2]);
			}
			const [rx, ry, rz] = RotationDegreesUtils.resolveEulerRadians(node.rotDeg, node.rot);
			if (rx !== 0 || ry !== 0 || rz !== 0) {
				nodeGroup.rotation.set(rx, ry, rz);
			}
			if (node.scale) {
				nodeGroup.scale.set(node.scale[0], node.scale[1], node.scale[2]);
			}

			const args = node.templateArgs ?? {};
			if (node.interactable?.enabled || node.template === "interactable") {
				nodeGroup.userData.interactable = true;
				nodeGroup.userData.interactLabel =
					node.interactable?.label ??
					(typeof args.interactLabel === "string" ? args.interactLabel : node.label) ??
					"";
				nodeGroup.userData.outlineColor =
					node.interactable?.outlineColor ??
					(typeof args.outlineColor === "string" ? args.outlineColor : "#ffffff");
				nodeGroup.userData.routineId =
					node.interactable?.routineId ??
					(typeof args.routineId === "string" ? args.routineId : undefined);
			}

			// Decide attachment container at top level from layerId and role
			let targetParent: THREE.Object3D = parent;
			if (parent === rootGroup) {
				const isCover =
					EditorLayerUtils.isCoverLayerId(node.layerId) ||
					node.role === "cover" ||
					node.role === "screw" ||
					((node.role === "leftRocker" || node.role === "rightRocker") &&
						!EditorLayerUtils.isInternalLayerId(node.layerId) &&
						node.layerId !== "housing");
				const isInternal =
					!isCover &&
					(EditorLayerUtils.isInternalLayerId(node.layerId) || node.role === "internal");
				if (isCover) {
					targetParent = coverGroup;
				} else if (isInternal && internalGroup) {
					targetParent = internalGroup;
				}
			}
			targetParent.add(nodeGroup);

			const tagSubMesh = (m: THREE.Mesh) => {
				m.userData.partSubPath = subPath;
				m.userData.partSubIdPath = subIdPath;
				if (pathIndices.length === 1) {
					m.userData.partSubIndex = pathIndices[0];
				}
				if (node.id) {
					m.userData.routineTargetId = node.id;
				}
				if (nodeGroup.userData.interactable) {
					m.userData.interactable = true;
					m.userData.interactLabel = nodeGroup.userData.interactLabel;
					m.userData.outlineColor = nodeGroup.userData.outlineColor;
					m.userData.routineId = nodeGroup.userData.routineId;
				}
				if (!m.userData.isEditorOnlyProxy) {
					AssetMaterialFactory.applyOpacityShadowSupport(m);
				}
				collectMeshes.push(m);
			};

			if (node.template === "empty") {
				const proxyPivot = new THREE.Mesh(
					new THREE.OctahedronGeometry(0.022, 0),
					new THREE.MeshBasicMaterial({
						color: 0x22d3ee,
						wireframe: true,
						transparent: true,
						opacity: 0.72,
					}),
				);
				proxyPivot.userData.isEditorOnlyProxy = true;
				proxyPivot.visible = false;
				nodeGroup.add(proxyPivot);
				tagSubMesh(proxyPivot);
			} else if (node.template === "collider") {
				const size = args.size ?? [0.22, 0.22, 0.14];
				const proxyCol = new THREE.Mesh(
					new THREE.BoxGeometry(size[0], size[1], size[2]),
					new THREE.MeshBasicMaterial({
						color: 0x34d399,
						wireframe: true,
						transparent: true,
						opacity: 0.65,
					}),
				);
				proxyCol.userData.isEditorOnlyProxy = true;
				proxyCol.visible = false;
				nodeGroup.add(proxyCol);
				tagSubMesh(proxyCol);
			} else if (node.template === "interactable") {
				const size = args.size ?? [0.18, 0.18, 0.12];
				const proxyInteract = new THREE.Mesh(
					new THREE.BoxGeometry(size[0], size[1], size[2]),
					new THREE.MeshBasicMaterial({
						color: new THREE.Color(
							typeof args.outlineColor === "string" ? args.outlineColor : "#ffffff",
						),
						wireframe: true,
						transparent: true,
						opacity: 0.78,
					}),
				);
				proxyInteract.userData.isEditorOnlyProxy = true;
				proxyInteract.visible = false;
				nodeGroup.add(proxyInteract);
				tagSubMesh(proxyInteract);
			} else if (node.template === "rocker_switch") {
				const size = args.size ?? [0.056, 0.068, 0.022];
				const paddleMatRef =
					args.paddleMaterial ?? args.paddleMaterialId ?? node.materialId ?? args.materialId ?? args.material;
				const paddleColor = args.paddleColor ?? args.color ?? "#ebe6dc";
				const mat = resolveMaterialWithColorTint(
					typeof paddleMatRef === "string" ? paddleMatRef : undefined,
					typeof paddleColor === "string" ? paddleColor : undefined,
					palette,
					args.roughness ?? 0.42,
					args.metalness ?? 0.06,
				);
				const bezelMatRef = args.bezelMaterial ?? args.bezelMaterialId;
				const bezelMat = resolveMaterialWithColorTint(
					typeof bezelMatRef === "string" ? bezelMatRef : undefined,
					args.bezelColor ?? "#252932",
					palette,
					0.5,
					0.16,
				);
				const bezel = new THREE.Mesh(
					new THREE.BoxGeometry(size[0] * 1.14, size[1] * 1.14, Math.max(0.006, size[2] * 0.45)),
					bezelMat,
				);
				bezel.position.z = -size[2] * 0.28;
				nodeGroup.add(bezel);
				tagSubMesh(bezel);

				const paddle =
					node.editableMesh || args.editableMesh || node.meshAssetId || args.meshAssetId
						? buildSubpartMeshGeometry(
								node,
								palette,
								(typeof paddleMatRef === "string" && paddleMatRef) ? paddleMatRef : String(paddleColor),
								args.roughness ?? 0.42,
								args.metalness ?? 0.06,
						  )
						: new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
				nodeGroup.add(paddle);
				tagSubMesh(paddle);

				// Tag ONLY paddle as interactable when this rocker_switch node itself is interactable (not bezel)
				if (nodeGroup.userData.interactable) {
					bezel.userData.interactable = false;
					nodeGroup.userData.interactable = false;
					nodeGroup.userData.interactableSubObject = paddle;
				}

				handles.push({
					kind: "rocker_switch",
					rootGroup: nodeGroup,
					pivot: paddle,
					rockerIndex: args.rockerIndex === 1 ? 1 : 0,
					flipAxis: args.flipAxis ?? "x",
					maxAngleRad: args.maxAngleRad ?? 0.24,
					signalBindingOut: node.signalBindingOut ?? "isOn",
					subpartIdPath: subIdPath,
					dispose: ThreeResourceDisposer.createDisposeStub().dispose,
				});
			} else if (node.template === "indicator_bulb") {
				const radius = args.radius ?? 0.012;
				const bezelMatRef = args.bezelMaterial ?? args.bezelMaterialId ?? node.materialId ?? args.materialId;
				const bezelMat = resolveMaterialWithColorTint(
					typeof bezelMatRef === "string" ? bezelMatRef : "steelBrushed",
					typeof args.bezelColor === "string" ? args.bezelColor : undefined,
					palette,
					0.35,
					0.7,
				);
				const bezel = new THREE.Mesh(
					new THREE.CylinderGeometry(radius * 1.25, radius * 1.35, 0.008, 14),
					bezelMat,
				);
				bezel.rotation.x = Math.PI / 2;
				nodeGroup.add(bezel);
				tagSubMesh(bezel);

				const domeHex =
					typeof args.domeColor === "string" && args.domeColor.trim().length > 0
						? args.domeColor.trim()
						: args.onColor ?? "#ff5924";
				const onCol = new THREE.Color(domeHex);
				const offCol =
					typeof args.offColor === "string" && args.offColor.trim().length > 0
						? new THREE.Color(args.offColor)
						: onCol.clone().multiplyScalar(0.28);
				const domeOpacity =
					typeof args.domeOpacity === "number" && Number.isFinite(args.domeOpacity)
						? Math.max(0.05, Math.min(1, args.domeOpacity))
						: 0.92;
				const lensMat = new THREE.MeshStandardMaterial({
					color: offCol.clone(),
					emissive: 0x000000,
					emissiveIntensity: 0,
					roughness: args.roughness ?? 0.18,
					metalness: args.metalness ?? 0.05,
					transparent: domeOpacity < 0.995,
					opacity: domeOpacity,
					depthWrite: domeOpacity >= 0.995,
				});
				const lens = new THREE.Mesh(
					new THREE.SphereGeometry(radius, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
					lensMat,
				);
				lens.rotation.x = Math.PI / 2;
				lens.position.z = 0.003;
				nodeGroup.add(lens);
				tagSubMesh(lens);

				let microPointLight: THREE.PointLight | null = null;
				if (allowLights && args.castIndicatorLight !== false) {
					microPointLight = new THREE.PointLight(onCol, 0, 1.85, 2.0);
					microPointLight.position.set(0, 0, 0.015);
					microPointLight.castShadow = false;
					nodeGroup.add(microPointLight);
				}

				handles.push({
					kind: "indicator_bulb",
					rootGroup: nodeGroup,
					lensMat,
					offColor: offCol,
					onColor: onCol,
					domeOpacity,
					emissiveIntensity: args.emissiveIntensity ?? 2.0,
					thresholdV: args.thresholdV ?? 25,
					signalBindingIn: node.signalBindingIn ?? "isOn",
					subpartIdPath: subIdPath,
					microPointLight,
					dispose: () => {
						lensMat.dispose();
						microPointLight?.dispose?.();
					},
				});
			} else if (node.template === "housing_panel" || node.template === "mesh") {
				const matKey =
					node.materialId ??
					args.materialId ??
					args.textureId ??
					args.color ??
					args.material ??
					"plasticCheap";
				const panel = buildSubpartMeshGeometry(
					node,
					palette,
					matKey,
					args.roughness ?? 0.55,
					args.metalness ?? 0.1,
				);
				nodeGroup.add(panel);
				tagSubMesh(panel);
			} else if (node.template === "terminal_block") {
				const matKey = node.materialId ?? args.materialId ?? args.color ?? args.material ?? "#1c2028";
				const mat = resolveColorMaterial(matKey, palette, 0.6, 0.05);
				const size = args.size ?? [0.06, 0.026, 0.022];
				const block =
					node.editableMesh || args.editableMesh
						? buildSubpartMeshGeometry(node, palette, matKey, 0.6, 0.05)
						: new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
				nodeGroup.add(block);
				tagSubMesh(block);
			} else if (node.template === "light_source") {
				const lightType: PartCatalogLoaderTypes.LightEmitterKind =
					(args.lightType as PartCatalogLoaderTypes.LightEmitterKind) ?? "point";
				const baseColor = new THREE.Color(args.color && !args.color.startsWith("$") ? args.color : "#ffcb80");
				const baseIntensity = typeof args.intensity === "number" ? args.intensity : 14.5;
				const distance = typeof args.distance === "number" ? args.distance : 14;
				const decay = typeof args.decay === "number" ? args.decay : 2;
				const angle = typeof args.angle === "number" ? args.angle : Math.PI / 4;
				const penumbra = typeof args.penumbra === "number" ? args.penumbra : 0.45;
				const ratedVoltage = typeof args.ratedVoltage === "number" ? args.ratedVoltage : 230;
				const dimThresholdV = typeof args.dimThresholdV === "number" ? args.dimThresholdV : 25;
				const watts = typeof args.watts === "number" ? args.watts : 40;
				const castShadowRequested = args.castShadow !== false;
				const flareEnabledRequested = args.flareEnabled !== false;
				const flareSize = typeof args.flareSize === "number" ? args.flareSize : 0.42;

				let light: THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight;
				if (lightType === "spot") {
					const spot = new THREE.SpotLight(baseColor, 0, distance, angle, penumbra, decay);
					const tgt = args.targetOffset ?? [0, 0, 2.5];
					spot.target.position.set(tgt[0], tgt[1], tgt[2]);
					nodeGroup.add(spot.target);
					spot.shadow.mapSize.set(1024, 1024);
					spot.shadow.bias = -0.0005;
					light = spot;
				} else if (lightType === "directional") {
					const dir = new THREE.DirectionalLight(baseColor, 0);
					const tgt = args.targetOffset ?? [0, -1, 1.5];
					dir.target.position.set(tgt[0], tgt[1], tgt[2]);
					nodeGroup.add(dir.target);
					dir.shadow.mapSize.set(1024, 1024);
					dir.shadow.bias = -0.0005;
					light = dir;
				} else {
					const pt = new THREE.PointLight(baseColor, 0, distance, decay);
					pt.shadow.mapSize.set(1024, 1024);
					pt.shadow.bias = -0.0005;
					pt.shadow.normalBias = 0.028;
					pt.shadow.camera.near = 0.15;
					pt.shadow.camera.far = Math.max(4, distance);
					light = pt;
				}

				if (allowLights) {
					nodeGroup.add(light);
				}

				// Tiny pickable handle mesh for Part Studio (invisible in gameplay since light radius pick is unneeded)
				const proxyBulb = new THREE.Mesh(
					new THREE.SphereGeometry(0.018, 10, 8),
					new THREE.MeshBasicMaterial({
						color: baseColor,
						wireframe: true,
						transparent: true,
						opacity: 0.45,
					}),
				);
				proxyBulb.userData.isEditorOnlyProxy = true;
				proxyBulb.visible = false;
				nodeGroup.add(proxyBulb);
				tagSubMesh(proxyBulb);

				let flareSprite: THREE.Sprite | null = null;
				if (flareEnabledRequested) {
					const flareMat = new THREE.SpriteMaterial({
						map: getSharedFlareTexture(),
						color: new THREE.Color(args.flareColor ?? baseColor),
						transparent: true,
						opacity: 0,
						blending: THREE.AdditiveBlending,
						depthWrite: false,
						depthTest: true,
					});
					flareSprite = new THREE.Sprite(flareMat);
					flareSprite.scale.set(flareSize, flareSize, 1);
					flareSprite.visible = false;
					nodeGroup.add(flareSprite);
				}

				handles.push({
					kind: "light_source",
					rootGroup: nodeGroup,
					lightType,
					light,
					flareSprite,
					baseColor,
					useInstalledBulb: Boolean(args.useInstalledBulb),
					ratedVoltage,
					dimThresholdV,
					baseIntensity,
					watts,
					castShadowRequested,
					flareEnabledRequested,
					flareSize,
					signalBindingIn: node.signalBindingIn ?? "voltage",
					subpartIdPath: subIdPath,
					worldPosition: new THREE.Vector3(),
					dispose: () => {
						light.shadow?.map?.dispose();
						light.dispose?.();
						if (flareSprite) {
							ThreeResourceDisposer.disposeMaterial(flareSprite.material);
						}
					},
				});
			}

			if (node.children && node.children.length > 0) {
				node.children.forEach((child, cIdx) => {
					buildNode(child, nodeGroup, [...pathIndices, cIdx], nextPathIds);
				});
			}
		};

		subparts.forEach((rootNode, rIdx) => {
			buildNode(rootNode, rootGroup, [rIdx], []);
		});
		return handles;
	},

	syncSubparts(
		handles: PartSubpartEngineTypes.SubpartRuntimeHandle[],
		bus: PartSubpartEngineTypes.FixtureSignalBus,
		options: {
			allowShadowCast: boolean;
			allowLightEmission: boolean;
			shadowMapSize: number;
			flaresEnabled: boolean;
			flareIntensity: number;
			exploded: boolean;
			ambientLightLevel?: number;
			indirectLightingMode?: LightingPhysicsTypes.IndirectLightingMode;
			transparentEnclosures?: LightingPhysicsTypes.TransparentEnclosure[];
		},
	): void {
		if (handles.length === 0) return;

		// Pass 1: Process signal outputs from interactive rockers
		for (const h of handles) {
			if (h.kind !== "rocker_switch") continue;
			const boundVal = resolveBusSignal(bus, h.signalBindingOut, h.subpartIdPath);
			const active = typeof boundVal === "boolean"
				? boundVal
				: h.rockerIndex === 1
					? bus.rightRocker
					: bus.leftRocker;
			bus[h.signalBindingOut] = active;
			if (h.subpartIdPath) {
				bus[`${h.subpartIdPath}.${h.signalBindingOut}`] = active;
				bus[`@self.${h.subpartIdPath}.${h.signalBindingOut}`] = active;
			}
			const angle = active ? -h.maxAngleRad : h.maxAngleRad;
			if (h.flipAxis === "y") {
				h.pivot.rotation.y = angle;
			} else if (h.flipAxis === "z") {
				h.pivot.rotation.z = angle;
			} else {
				h.pivot.rotation.x = angle;
			}
		}

		// Pass 2: Process indicators and light emitters driven by the signal bus
		for (const h of handles) {
			const chainVisible = isObjectChainVisible(h.rootGroup);
			if (h.kind === "indicator_bulb") {
				const rawVal = resolveBusSignal(bus, h.signalBindingIn, h.subpartIdPath);
				let activeRatio = 0;
				if (!options.exploded && chainVisible) {
					if (typeof rawVal === "boolean") {
						activeRatio = rawVal ? 1 : 0;
					} else if (typeof rawVal === "number") {
						activeRatio = rawVal >= h.thresholdV ? Math.min(1.2, rawVal / 230) : 0;
					}
				}
				const glow = LightingPhysics.computeIndicatorGlowLevel({
					activeRatio,
					ambientLightLevel: options.ambientLightLevel ?? 0.35,
					indirectMode: options.indirectLightingMode ?? "simple",
				});
				h.lensMat.opacity = h.domeOpacity;
				h.lensMat.transparent = h.domeOpacity < 0.995;
				if (activeRatio > 0.02) {
					h.lensMat.color.copy(h.onColor);
					h.lensMat.emissive.copy(h.onColor);
					h.lensMat.emissiveIntensity = Math.max(h.emissiveIntensity * activeRatio, glow.emissiveIntensity);
					if (h.microPointLight) {
						h.microPointLight.color.copy(h.onColor);
						h.microPointLight.intensity = options.allowLightEmission ? glow.microPointIntensity : 0;
					}
				} else {
					h.lensMat.color.copy(h.offColor);
					h.lensMat.emissive.setHex(0x000000);
					h.lensMat.emissiveIntensity = 0;
					if (h.microPointLight) {
						h.microPointLight.intensity = 0;
					}
				}
			} else if (h.kind === "light_source") {
				let outputFactor = 0;
				if (!options.exploded && chainVisible) {
					if (h.useInstalledBulb) {
						outputFactor = bus.bulbBrightness;
						if (bus.bulbColor) {
							h.baseColor.set(bus.bulbColor);
						}
					} else {
						const sig = resolveBusSignal(bus, h.signalBindingIn, h.subpartIdPath);
						outputFactor = PartSubpartUtils.computeSignalDimFactor(
							sig,
							h.ratedVoltage,
							h.dimThresholdV,
						);
					}
				}

				const wattScale = h.useInstalledBulb
					? Math.sqrt(Math.max(5, bus.bulbWatts) / 60)
					: Math.sqrt(Math.max(5, h.watts) / 60);
				const effectiveWattScale = Math.min(2.1, Math.max(0.4, wattScale));

				h.light.getWorldPosition(h.worldPosition);
				let transportScale = 1;
				let finalColorHex = `#${h.baseColor.getHexString()}`;
				if (options.transparentEnclosures && options.transparentEnclosures.length > 0 && outputFactor > 0.02) {
					const transport = LightingPhysics.evaluateTransparentLightTransport({
						lightWorldPos: [h.worldPosition.x, h.worldPosition.y, h.worldPosition.z],
						lightColorHex: finalColorHex,
						enclosures: options.transparentEnclosures,
					});
					transportScale = transport.transmittedIntensityScale;
					finalColorHex = transport.exitingColorHex;
				}

				h.light.color.set(finalColorHex);
				if (options.allowLightEmission && outputFactor > 0.02) {
					h.light.intensity = outputFactor * h.baseIntensity * effectiveWattScale * transportScale;
					const canShadow = options.allowShadowCast && h.castShadowRequested;
					if (h.light.castShadow !== canShadow) {
						h.light.castShadow = canShadow;
					}
					if (canShadow && h.light.shadow.mapSize.x !== options.shadowMapSize) {
						h.light.shadow.mapSize.set(options.shadowMapSize, options.shadowMapSize);
						h.light.shadow.map?.dispose();
						h.light.shadow.map = null;
					}
				} else {
					h.light.intensity = 0;
					h.light.castShadow = false;
				}

				if (h.flareSprite) {
					const showFlare =
						options.flaresEnabled && h.flareEnabledRequested && outputFactor > 0.05 && !options.exploded;
					h.flareSprite.visible = showFlare;
					if (showFlare) {
						const mat = h.flareSprite.material as THREE.SpriteMaterial;
						mat.color.set(finalColorHex);
						mat.opacity = Math.min(0.85, outputFactor * options.flareIntensity * 0.95 * Math.max(0.45, transportScale));
						const scale = h.flareSize * (0.6 + 0.55 * Math.min(1.4, outputFactor));
						h.flareSprite.scale.set(scale, scale, 1);
					}
				}
			}
		}
	},
};
