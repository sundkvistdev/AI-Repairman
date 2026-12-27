import { MeshModelerCore } from "../modeling/MeshModelerCore";
import { ObjCodec } from "../modeling/ObjCodec";
import { AssetLibraryTypes } from "./AssetLibraryTypes";

const BUILTIN_TEXTURES: Record<string, AssetLibraryTypes.TextureAssetDef> = {
	tex_grass: {
		id: "tex_grass",
		name: "Meadow Grass",
		category: "terrain",
		proceduralPreset: "grass",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [12, 12],
	},
	tex_dirt: {
		id: "tex_dirt",
		name: "Packed Earth & Loam",
		category: "terrain",
		proceduralPreset: "dirt",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [12, 12],
	},
	tex_gravel: {
		id: "tex_gravel",
		name: "Driveway Gravel",
		category: "terrain",
		proceduralPreset: "gravel",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [12, 12],
	},
	tex_stone: {
		id: "tex_stone",
		name: "Weathered Slate Stone",
		category: "terrain",
		proceduralPreset: "stone",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [10, 10],
	},
	tex_brick: {
		id: "tex_brick",
		name: "Classic Brick Masonry",
		category: "surface",
		proceduralPreset: "brick",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [4, 4],
	},
	tex_plaster: {
		id: "tex_plaster",
		name: "Interior Plaster Wall",
		category: "surface",
		proceduralPreset: "plaster",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_wood_bark: {
		id: "tex_wood_bark",
		name: "Oak Tree Bark",
		category: "surface",
		proceduralPreset: "wood_bark",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [2, 3],
	},
	tex_foliage_leaf: {
		id: "tex_foliage_leaf",
		name: "Fern & Shrub Foliage Card",
		category: "foliage",
		proceduralPreset: "foliage_leaf",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_foliage_pine: {
		id: "tex_foliage_pine",
		name: "Distant Pine Tree Card",
		category: "foliage",
		proceduralPreset: "foliage_pine",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_roof_shingle: {
		id: "tex_roof_shingle",
		name: "Roof Slate Shingles",
		category: "surface",
		proceduralPreset: "roof_shingle",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [6, 6],
	},
	tex_metal_panel: {
		id: "tex_metal_panel",
		name: "Brushed Steel Panel",
		category: "surface",
		proceduralPreset: "metal_panel",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [2, 2],
	},
	tex_sky_gradient: {
		id: "tex_sky_gradient",
		name: "Sky Horizon Dome Gradient",
		category: "skybox",
		proceduralPreset: "sky_gradient",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_checker_uv: {
		id: "tex_checker_uv",
		name: "UV Test Checkerboard",
		category: "general",
		channelKind: "albedo",
		proceduralPreset: "checker_uv",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_diamond_plate: {
		id: "tex_diamond_plate",
		name: "Industrial Diamond Plate",
		category: "surface",
		channelKind: "albedo",
		proceduralPreset: "diamond_plate",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [2, 2],
	},
	tex_hazard_stripes: {
		id: "tex_hazard_stripes",
		name: "High-Voltage Hazard Stripes",
		category: "surface",
		channelKind: "albedo",
		proceduralPreset: "hazard_stripes",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [2, 2],
	},
	tex_wood_planks: {
		id: "tex_wood_planks",
		name: "Varnished Wood Planks",
		category: "surface",
		channelKind: "albedo",
		proceduralPreset: "wood_planks",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [2, 2],
	},
	tex_circuit_pcb: {
		id: "tex_circuit_pcb",
		name: "Circuit Board PCB",
		category: "surface",
		channelKind: "albedo",
		proceduralPreset: "circuit_pcb",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "stretch",
		repeat: [1, 1],
	},
	tex_cable_sheath: {
		id: "tex_cable_sheath",
		name: "Extruded Cable Sheath",
		category: "surface",
		channelKind: "albedo",
		proceduralPreset: "cable_sheath",
		mimeType: "image/png",
		width: 256,
		height: 256,
		wrapMode: "tile_uniform",
		repeat: [6, 1],
	},
};

const BUILTIN_MATERIALS: Record<string, AssetLibraryTypes.MaterialAssetDef> = {
	mat_cable_copper: {
		id: "mat_cable_copper",
		name: "Cable Sheath — Copper Core",
		color: "#3b424d",
		roughness: 0.56,
		metalness: 0.16,
		albedoTextureId: "tex_cable_sheath",
		wrapMode: "tile_uniform",
		tileScale: [6, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_cable_aluminum: {
		id: "mat_cable_aluminum",
		name: "Cable Sheath — Aluminum Core",
		color: "#626b78",
		roughness: 0.52,
		metalness: 0.24,
		albedoTextureId: "tex_cable_sheath",
		wrapMode: "tile_uniform",
		tileScale: [6, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_cable_cloth: {
		id: "mat_cable_cloth",
		name: "Cable Sheath — Braided Cloth",
		color: "#7a6e56",
		roughness: 0.84,
		metalness: 0.04,
		albedoTextureId: "tex_cable_sheath",
		wrapMode: "tile_uniform",
		tileScale: [8, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_cable_melted: {
		id: "mat_cable_melted",
		name: "Cable Sheath — Melted / Charred",
		color: "#1a1515",
		roughness: 0.92,
		metalness: 0.04,
		albedoTextureId: "tex_cable_sheath",
		wrapMode: "tile_uniform",
		tileScale: [6, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_grass_terrain: {
		id: "mat_grass_terrain",
		name: "Meadow Grass (Tiled)",
		color: "#4d783d",
		roughness: 0.92,
		metalness: 0.02,
		albedoTextureId: "tex_grass",
		wrapMode: "tile_uniform",
		tileScale: [12, 12],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_dirt_terrain: {
		id: "mat_dirt_terrain",
		name: "Earth Path (Tiled)",
		color: "#765d42",
		roughness: 0.95,
		metalness: 0.02,
		albedoTextureId: "tex_dirt",
		wrapMode: "tile_uniform",
		tileScale: [12, 12],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_gravel_walkway: {
		id: "mat_gravel_walkway",
		name: "Gravel Walkway Stone",
		color: "#4d535e",
		roughness: 0.92,
		metalness: 0.04,
		albedoTextureId: "tex_gravel",
		wrapMode: "tile_uniform",
		tileScale: [2, 6],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_brick_exterior: {
		id: "mat_brick_exterior",
		name: "Brick Exterior Masonry",
		color: "#9a4b3c",
		roughness: 0.85,
		metalness: 0.05,
		albedoTextureId: "tex_brick",
		wrapMode: "tile_uniform",
		tileScale: [3, 3],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_plaster_interior: {
		id: "mat_plaster_interior",
		name: "Interior Plaster Shell",
		color: "#d8d1c2",
		roughness: 0.78,
		metalness: 0.02,
		albedoTextureId: "tex_plaster",
		wrapMode: "stretch",
		tileScale: [1, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_metal_brushed: {
		id: "mat_metal_brushed",
		name: "Brushed Enclosure Steel",
		color: "#7f8a96",
		roughness: 0.34,
		metalness: 0.78,
		albedoTextureId: "tex_metal_panel",
		wrapMode: "tile_uniform",
		tileScale: [1, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_diamond_plate: {
		id: "mat_diamond_plate",
		name: "Diamond Tread Steel",
		color: "#ffffff",
		roughness: 0.38,
		metalness: 0.82,
		albedoTextureId: "tex_diamond_plate",
		wrapMode: "tile_uniform",
		tileScale: [2, 2],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_checker_uv: {
		id: "mat_checker_uv",
		name: "UV Calibration Checker",
		color: "#ffffff",
		roughness: 0.5,
		metalness: 0.04,
		albedoTextureId: "tex_checker_uv",
		wrapMode: "stretch",
		tileScale: [1, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_tree_bark: {
		id: "mat_tree_bark",
		name: "Oak Bark",
		color: "#5c4330",
		roughness: 0.92,
		metalness: 0.02,
		albedoTextureId: "tex_wood_bark",
		wrapMode: "tile_uniform",
		tileScale: [2, 3],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0,
		transparent: false,
		doubleSided: false,
	},
	mat_foliage_card: {
		id: "mat_foliage_card",
		name: "Crossed-Plane Foliage",
		color: "#4f843c",
		roughness: 0.85,
		metalness: 0.02,
		albedoTextureId: "tex_foliage_leaf",
		wrapMode: "stretch",
		tileScale: [1, 1],
		uvOffset: [0, 0],
		uvRotationDeg: 0,
		alphaTest: 0.42,
		transparent: false,
		doubleSided: true,
	},
};

const shedBase = MeshModelerCore.createPrimitive({
	kind: "box",
	size: [3.4, 2.5, 3.0],
	pos: [0, 1.25, 0],
});
const shedShells = MeshModelerCore.createExteriorInteriorShellPair(shedBase, 0.14);

const BUILTIN_MESHES: Record<string, AssetLibraryTypes.MeshAssetDef> = {
	mesh_cube: {
		id: "mesh_cube",
		name: "Unit Cube Mesh",
		meshClass: "subpart",
		editableMesh: MeshModelerCore.createPrimitive({ kind: "box", size: [0.4, 0.4, 0.4] }),
		defaultMaterialId: "mat_metal_brushed",
	},
	mesh_sphere: {
		id: "mesh_sphere",
		name: "Unit Sphere Mesh",
		meshClass: "subpart",
		editableMesh: MeshModelerCore.createPrimitive({ kind: "sphere", radiusTop: 0.22, segments: 12 }),
		defaultMaterialId: "mat_metal_brushed",
	},
	mesh_cylinder: {
		id: "mesh_cylinder",
		name: "Cylinder Tube Mesh",
		meshClass: "subpart",
		editableMesh: MeshModelerCore.createPrimitive({ kind: "cylinder", radiusTop: 0.15, radiusBottom: 0.15, height: 0.4, segments: 12 }),
		defaultMaterialId: "mat_metal_brushed",
	},
	mesh_crossed_planes: {
		id: "mesh_crossed_planes",
		name: "Crossed-Plane Foliage Card",
		meshClass: "prop",
		editableMesh: MeshModelerCore.createPrimitive({ kind: "crossed_planes", size: [0.7, 0.85, 0.7], segments: 2 }),
		defaultMaterialId: "mat_foliage_card",
	},
	mesh_shed_exterior: {
		id: "mesh_shed_exterior",
		name: "Utility Shed Exterior Shell",
		meshClass: "exterior",
		editableMesh: shedShells.exterior,
		objText: ObjCodec.serializeToObj(shedShells.exterior, "UtilityShedExterior"),
		defaultMaterialId: "mat_brick_exterior",
		gapPadding: 0.14,
	},
	mesh_shed_interior: {
		id: "mesh_shed_interior",
		name: "Utility Shed Interior Shell",
		meshClass: "interior",
		editableMesh: shedShells.interior,
		objText: ObjCodec.serializeToObj(shedShells.interior, "UtilityShedInterior"),
		defaultMaterialId: "mat_plaster_interior",
		gapPadding: 0.14,
	},
};

const BUILTIN_SOUNDS: Record<string, AssetLibraryTypes.SoundAssetDef> = {
	switch_on: { id: "switch_on", name: "Switch Click On", source: "builtin", category: "Electrical", mimeType: "audio/wav" },
	switch_off: { id: "switch_off", name: "Switch Click Off", source: "builtin", category: "Electrical", mimeType: "audio/wav" },
	screw_turn: { id: "screw_turn", name: "Terminal Screw Turn", source: "builtin", category: "Tools", mimeType: "audio/wav" },
	hammer_thud: { id: "hammer_thud", name: "Chisel / Hammer Thud", source: "builtin", category: "Tools", mimeType: "audio/wav" },
	wire_snap: { id: "wire_snap", name: "Wire Snap Connect", source: "builtin", category: "Electrical", mimeType: "audio/wav" },
	multimeter_beep: { id: "multimeter_beep", name: "Multimeter Continuity Beep", source: "builtin", category: "Tools", mimeType: "audio/wav" },
	explosion: { id: "explosion", name: "Breaker Arc / Explosion", source: "builtin", category: "Hazard", mimeType: "audio/wav" },
	electric_shock: { id: "electric_shock", name: "Electric Shock Buzz", source: "builtin", category: "Hazard", mimeType: "audio/wav" },
	success_chime: { id: "success_chime", name: "Mission Complete Chime", source: "builtin", category: "UI", mimeType: "audio/wav" },
	door_open: { id: "door_open", name: "Door Latch Open", source: "builtin", category: "World", mimeType: "audio/wav" },
	footstep: { id: "footstep", name: "Footstep Thump", source: "builtin", category: "World", mimeType: "audio/wav" },
	cable_tag: { id: "cable_tag", name: "Cable Label / Tag", source: "builtin", category: "Tools", mimeType: "audio/wav" },
};

let replaceBaseAssetsFlag = false;

export const AssetLibrary = {
	setReplaceBaseAssets(active: boolean): void {
		replaceBaseAssetsFlag = Boolean(active);
	},

	isReplaceBaseAssetsActive(): boolean {
		return replaceBaseAssetsFlag;
	},

	createEmptyAssetSection(): AssetLibraryTypes.AssetBundleSection {
		return {
			textures: {},
			materials: {},
			meshes: {},
			sounds: {},
		};
	},

	normalizeAssetSection(
		raw: Partial<AssetLibraryTypes.AssetBundleSection> | null | undefined,
	): AssetLibraryTypes.AssetBundleSection {
		return {
			textures: raw?.textures ?? {},
			materials: raw?.materials ?? {},
			meshes: raw?.meshes ?? {},
			sounds: raw?.sounds ?? {},
		};
	},

	getBuiltinTextures(): Record<string, AssetLibraryTypes.TextureAssetDef> {
		return BUILTIN_TEXTURES;
	},

	getBuiltinMaterials(): Record<string, AssetLibraryTypes.MaterialAssetDef> {
		return BUILTIN_MATERIALS;
	},

	getBuiltinMeshes(): Record<string, AssetLibraryTypes.MeshAssetDef> {
		return BUILTIN_MESHES;
	},

	getBuiltinSounds(): Record<string, AssetLibraryTypes.SoundAssetDef> {
		return BUILTIN_SOUNDS;
	},

	listAllTextures(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.TextureAssetDef[] {
		const merged: Record<string, AssetLibraryTypes.TextureAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.textures ?? {}) }
			: {
					...BUILTIN_TEXTURES,
					...(custom?.textures ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllMaterials(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MaterialAssetDef[] {
		const merged: Record<string, AssetLibraryTypes.MaterialAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.materials ?? {}) }
			: {
					...BUILTIN_MATERIALS,
					...(custom?.materials ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllMeshes(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MeshAssetDef[] {
		const merged: Record<string, AssetLibraryTypes.MeshAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.meshes ?? {}) }
			: {
					...BUILTIN_MESHES,
					...(custom?.meshes ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllSounds(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.SoundAssetDef[] {
		const merged: Record<string, AssetLibraryTypes.SoundAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.sounds ?? {}) }
			: {
					...BUILTIN_SOUNDS,
					...(custom?.sounds ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	getTextureById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.TextureAssetDef | undefined {
		if (!id) return undefined;
		return custom?.textures?.[id] ?? (replaceBaseAssetsFlag ? undefined : BUILTIN_TEXTURES[id]);
	},

	getMaterialById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MaterialAssetDef | undefined {
		if (!id) return undefined;
		return custom?.materials?.[id] ?? (replaceBaseAssetsFlag ? undefined : BUILTIN_MATERIALS[id]);
	},

	getMeshById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MeshAssetDef | undefined {
		if (!id) return undefined;
		return custom?.meshes?.[id] ?? (replaceBaseAssetsFlag ? undefined : BUILTIN_MESHES[id]);
	},

	getSoundById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.SoundAssetDef | undefined {
		if (!id) return undefined;
		return custom?.sounds?.[id] ?? (replaceBaseAssetsFlag ? undefined : BUILTIN_SOUNDS[id]);
	},

	resolveMeshEditableData(
		asset: AssetLibraryTypes.MeshAssetDef | undefined,
	): AssetLibraryTypes.MeshAssetDef["editableMesh"] {
		if (!asset) return undefined;
		if (asset.editableMesh) {
			return MeshModelerCore.cloneMesh(asset.editableMesh);
		}
		if (asset.objText) {
			return ObjCodec.parseFromObj(asset.objText, asset.name);
		}
		return undefined;
	},
};
