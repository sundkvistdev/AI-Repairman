export namespace UnifiedSceneModelTypes {
	export type EditorTargetKind = "map" | "part" | "mesh";

	export type UnifiedObjectKind =
		| "wall"
		| "floor"
		| "window"
		| "railing"
		| "furnishing"
		| "prop"
		| "collider"
		| "slot"
		| "room"
		| "terrain"
		| "vegetation"
		| "tree"
		| "buildingMesh"
		| "skybox"
		| "frontDoor"
		| "partElement"
		| "subpart"
		| "meshRoot";

	export type UnifiedComponentType =
		| "Transform"
		| "Part"
		| "Mesh"
		| "Collider"
		| "Interactable"
		| "Subpart"
		| "Light"
		| "MountSurface"
		| "Terrain"
		| "Vegetation"
		| "Tree"
		| "Skybox"
		| "RoomVolume"
		| "MountSlot";

	export type ComponentPropValue = string | number | boolean;

	export interface UnifiedComponentRecord {
		type: UnifiedComponentType;
		props: Record<string, ComponentPropValue>;
	}

	export interface UnifiedEntity {
		key: string;
		id: string;
		label: string;
		description: string;
		objectKind: UnifiedObjectKind;
		layerId: string;
		parentId: string | null;
		components: UnifiedComponentRecord[];
	}
}
