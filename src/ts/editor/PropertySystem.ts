import { PropertySystemTypes } from "./PropertySystemTypes";
import { UnifiedSceneModelTypes } from "./UnifiedSceneModelTypes";

const COMPONENT_SCHEMAS: Record<
	UnifiedSceneModelTypes.UnifiedComponentType,
	PropertySystemTypes.PropertySchemaField[]
> = {
	Transform: [
		{ key: "posX", label: "Pos X", kind: "number", step: 0.05 },
		{ key: "posY", label: "Pos Y", kind: "number", step: 0.05 },
		{ key: "posZ", label: "Pos Z", kind: "number", step: 0.05 },
		{ key: "rotX", label: "Rot X°", kind: "number", step: 5 },
		{ key: "rotY", label: "Rot Y°", kind: "number", step: 5 },
		{ key: "rotZ", label: "Rot Z°", kind: "number", step: 5 },
		{ key: "scaleX", label: "Scale X", kind: "number", step: 0.05, min: 0.01 },
		{ key: "scaleY", label: "Scale Y", kind: "number", step: 0.05, min: 0.01 },
		{ key: "scaleZ", label: "Scale Z", kind: "number", step: 0.05, min: 0.01 },
	],
	Part: [
		{ key: "partId", label: "Part Asset ID", kind: "string" },
		{ key: "castShadow", label: "Cast Shadow", kind: "boolean" },
	],
	Mesh: [
		{ key: "shape", label: "Shape", kind: "string" },
		{ key: "material", label: "Material", kind: "string" },
		{ key: "width", label: "Size X", kind: "number", step: 0.05, min: 0.02 },
		{ key: "height", label: "Size Y", kind: "number", step: 0.05, min: 0.02 },
		{ key: "depth", label: "Size Z", kind: "number", step: 0.05, min: 0.02 },
		{ key: "castShadow", label: "Cast Shadow", kind: "boolean" },
	],
	Collider: [
		{ key: "enabled", label: "Enabled", kind: "boolean" },
		{ key: "isTrigger", label: "Trigger Only", kind: "boolean" },
		{ key: "sizeX", label: "Size X", kind: "number", step: 0.05, min: 0.02 },
		{ key: "sizeY", label: "Size Y", kind: "number", step: 0.05, min: 0.02 },
		{ key: "sizeZ", label: "Size Z", kind: "number", step: 0.05, min: 0.02 },
		{ key: "offsetX", label: "Offset X", kind: "number", step: 0.05 },
		{ key: "offsetY", label: "Offset Y", kind: "number", step: 0.05 },
		{ key: "offsetZ", label: "Offset Z", kind: "number", step: 0.05 },
	],
	Interactable: [
		{ key: "enabled", label: "Enabled", kind: "boolean" },
		{ key: "label", label: "Prompt Label", kind: "string" },
		{ key: "outlineColor", label: "Outline", kind: "color" },
		{ key: "routineId", label: "Routine ID", kind: "string" },
	],
	Subpart: [
		{ key: "template", label: "Template", kind: "string" },
		{ key: "signalBindingIn", label: "Input Signal", kind: "string" },
		{ key: "signalBindingOut", label: "Output Signal", kind: "string" },
	],
	Light: [
		{ key: "lightType", label: "Type", kind: "select", options: ["point", "spot"] },
		{ key: "color", label: "Light Color", kind: "color" },
		{ key: "intensity", label: "Intensity", kind: "number", step: 0.1, min: 0 },
		{ key: "distance", label: "Range (m)", kind: "number", step: 0.5, min: 0.2 },
		{ key: "watts", label: "Wattage", kind: "number", step: 5, min: 0 },
	],
	MountSurface: [{ key: "enabled", label: "Allow Mounting", kind: "boolean" }],
	Terrain: [
		{ key: "width", label: "Width (m)", kind: "number", step: 1, min: 2 },
		{ key: "depth", label: "Depth (m)", kind: "number", step: 1, min: 2 },
		{ key: "resolutionX", label: "Res X", kind: "number", step: 1, min: 2 },
		{ key: "resolutionZ", label: "Res Z", kind: "number", step: 1, min: 2 },
		{ key: "textureId", label: "Texture ID", kind: "string" },
		{ key: "wrapMode", label: "Wrap Mode", kind: "select", options: ["tile_uniform", "stretch"] },
	],
	Vegetation: [
		{ key: "preset", label: "Preset", kind: "string" },
		{ key: "count", label: "Count", kind: "number", step: 1, min: 1 },
	],
	Tree: [
		{ key: "mode", label: "Mode", kind: "select", options: ["local_mesh", "crossed_planes"] },
		{ key: "trunkHeight", label: "Trunk Height", kind: "number", step: 0.2, min: 0.5 },
		{ key: "trunkRadius", label: "Trunk Radius", kind: "number", step: 0.05, min: 0.05 },
		{ key: "canopyRadius", label: "Canopy Radius", kind: "number", step: 0.1, min: 0.2 },
	],
	Skybox: [
		{ key: "enabled", label: "Enabled", kind: "boolean" },
		{ key: "sizeX", label: "Width", kind: "number", step: 5, min: 20 },
		{ key: "sizeY", label: "Height", kind: "number", step: 5, min: 20 },
		{ key: "sizeZ", label: "Depth", kind: "number", step: 5, min: 20 },
		{ key: "textureId", label: "Texture ID", kind: "string" },
		{ key: "tintColor", label: "Tint Color", kind: "color" },
	],
	RoomVolume: [
		{ key: "sizeX", label: "Width", kind: "number", step: 0.25, min: 0.2 },
		{ key: "sizeY", label: "Height", kind: "number", step: 0.25, min: 0.2 },
		{ key: "sizeZ", label: "Depth", kind: "number", step: 0.25, min: 0.2 },
	],
	MountSlot: [
		{ key: "kind", label: "Slot Kind", kind: "select", options: ["switch", "lamp", "outlet", "appliance"] },
		{ key: "room", label: "Room ID", kind: "string" },
		{ key: "hintSubType", label: "Hint Part", kind: "string" },
	],
};

function defaultComponentRecord(
	type: UnifiedSceneModelTypes.UnifiedComponentType,
): UnifiedSceneModelTypes.UnifiedComponentRecord {
	switch (type) {
		case "Collider":
			return {
				type: "Collider",
				props: { enabled: true, isTrigger: false, sizeX: 1, sizeY: 1, sizeZ: 1, offsetX: 0, offsetY: 0, offsetZ: 0 },
			};
		case "Interactable":
			return {
				type: "Interactable",
				props: { enabled: true, label: "Interact", outlineColor: "#ffffff", routineId: "" },
			};
		case "MountSurface":
			return { type: "MountSurface", props: { enabled: true } };
		case "Light":
			return {
				type: "Light",
				props: { lightType: "point", color: "#ffcb80", intensity: 2.0, distance: 8.0, watts: 60 },
			};
		case "Part":
			return { type: "Part", props: { partId: "street_light", castShadow: true } };
		case "Mesh":
			return {
				type: "Mesh",
				props: { shape: "box", material: "trimWood", width: 1, height: 1, depth: 1, castShadow: true },
			};
		default:
			return { type, props: {} };
	}
}

function summarizeStrings(values: string[]): { state: "uniform" | "mixed"; value: string } {
	if (values.length === 0) return { state: "uniform", value: "" };
	const first = values[0];
	for (let i = 1; i < values.length; i++) {
		if (values[i] !== first) return { state: "mixed", value: "" };
	}
	return { state: "uniform", value: first };
}

export const PropertySystem = {
	buildInspectorView(
		selectedEntities: UnifiedSceneModelTypes.UnifiedEntity[],
		targetKind: UnifiedSceneModelTypes.EditorTargetKind,
	): PropertySystemTypes.PropertyInspectorView {
		if (selectedEntities.length === 0) {
			return {
				selectionCount: 0,
				visible: false,
				singleIdVisible: false,
				singleIdValue: "",
				labelState: "uniform",
				labelValue: "",
				descriptionState: "uniform",
				descriptionValue: "",
				layerState: "uniform",
				layerValue: "",
				components: [],
				addableComponents: [],
			};
		}

		const isMulti = selectedEntities.length > 1;
		const labelSum = summarizeStrings(selectedEntities.map((e) => e.label));
		const descSum = summarizeStrings(selectedEntities.map((e) => e.description));
		const layerSum = summarizeStrings(selectedEntities.map((e) => e.layerId));

		// Shared component types = intersection of component types across ALL selected entities
		const firstTypes = selectedEntities[0].components.map((c) => c.type);
		const sharedTypes = firstTypes.filter((t) =>
			selectedEntities.every((ent) => ent.components.some((c) => c.type === t)),
		);

		const components: PropertySystemTypes.InspectedComponentGroup[] = sharedTypes.map((type) => {
			const schema = COMPONENT_SCHEMAS[type] ?? [];
			const fields: PropertySystemTypes.InspectedPropertyField[] = [];
			for (const fieldDef of schema) {
				// Unique fields (if any) are omitted on multi-select
				if (isMulti && fieldDef.unique) continue;
				const vals = selectedEntities.map(
					(ent) => ent.components.find((c) => c.type === type)?.props[fieldDef.key],
				);
				const firstVal = vals[0];
				const allEqual = vals.every((v) => v === firstVal);
				fields.push({
					...fieldDef,
					state: allEqual ? "uniform" : "mixed",
					value: allEqual ? firstVal : undefined,
				});
			}
			return {
				type,
				removable: type !== "Transform",
				fields,
			};
		});

		const candidateAdds: UnifiedSceneModelTypes.UnifiedComponentType[] =
			targetKind === "map"
				? ["Collider", "Interactable", "MountSurface", "Light"]
				: targetKind === "part"
					? ["Collider", "Interactable", "Light"]
					: ["Collider", "Interactable"];

		const addableComponents = candidateAdds.filter(
			(cand) => !selectedEntities.every((ent) => ent.components.some((c) => c.type === cand)),
		);

		return {
			selectionCount: selectedEntities.length,
			visible: true,
			singleIdVisible: !isMulti,
			singleIdValue: !isMulti ? selectedEntities[0].id : "",
			labelState: labelSum.state,
			labelValue: labelSum.value,
			descriptionState: descSum.state,
			descriptionValue: descSum.value,
			layerState: layerSum.state,
			layerValue: layerSum.value,
			components,
			addableComponents,
		};
	},

	applyIdentityFieldChange(
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
		selectedKeys: Set<string>,
		field: "id" | "label" | "description" | "layerId",
		value: string,
	): UnifiedSceneModelTypes.UnifiedEntity[] {
		if (field === "id" && selectedKeys.size > 1) {
			return entities;
		}
		return entities.map((ent) => {
			if (!selectedKeys.has(ent.key)) return ent;
			return { ...ent, [field]: value };
		});
	},

	applyComponentPropChange(
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
		selectedKeys: Set<string>,
		componentType: UnifiedSceneModelTypes.UnifiedComponentType,
		propKey: string,
		value: UnifiedSceneModelTypes.ComponentPropValue,
	): UnifiedSceneModelTypes.UnifiedEntity[] {
		return entities.map((ent) => {
			if (!selectedKeys.has(ent.key)) return ent;
			return {
				...ent,
				components: ent.components.map((comp) =>
					comp.type === componentType
						? { ...comp, props: { ...comp.props, [propKey]: value } }
						: comp,
				),
			};
		});
	},

	addComponentToSelection(
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
		selectedKeys: Set<string>,
		componentType: UnifiedSceneModelTypes.UnifiedComponentType,
	): UnifiedSceneModelTypes.UnifiedEntity[] {
		return entities.map((ent) => {
			if (!selectedKeys.has(ent.key)) return ent;
			if (ent.components.some((c) => c.type === componentType)) return ent;
			return {
				...ent,
				components: [...ent.components, defaultComponentRecord(componentType)],
			};
		});
	},

	removeComponentFromSelection(
		entities: UnifiedSceneModelTypes.UnifiedEntity[],
		selectedKeys: Set<string>,
		componentType: UnifiedSceneModelTypes.UnifiedComponentType,
	): UnifiedSceneModelTypes.UnifiedEntity[] {
		if (componentType === "Transform") return entities;
		return entities.map((ent) => {
			if (!selectedKeys.has(ent.key)) return ent;
			return {
				...ent,
				components: ent.components.filter((c) => c.type !== componentType),
			};
		});
	},
};
