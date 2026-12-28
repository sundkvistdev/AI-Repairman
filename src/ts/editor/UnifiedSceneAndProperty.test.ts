import test from "node:test";
import assert from "node:assert/strict";
import { UnifiedSceneModel } from "./UnifiedSceneModel";
import { PropertySystem } from "./PropertySystem";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { DialogViewspaceStore } from "../ui/DialogViewspaceStore";

function makeSampleMap(): HouseLoaderTypes.LoadedHouseBundle {
	return {
		meta: {
			id: "house_test",
			name: "Test Map",
			description: "Unit test map",
			floorHeight: 3,
			playerEyeHeight: 1.65,
			playerRadius: 0.35,
			playerSpawn: { x: 0, y: 0, z: 4 },
			grandmaBedPose: { position: { x: 0, y: 0, z: 0 }, rotation: [0, 0, 0] },
			grandmaDoorSpawn: {
				position: { x: 0, y: 0, z: 6 },
				doorEntryPoint: { x: 0, y: 0, z: 5 },
			},
			initialBreaker: {
				id: "main_breaker",
				kind: "breaker",
				subType: "breaker_box",
				room: "hall",
				position: { x: -3.5, y: 1.4, z: 0 },
				normal: { x: 1, y: 0, z: 0 },
			},
			rooms: [
				{
					id: "hall",
					label: "Hall",
					minX: -4,
					maxX: 4,
					minY: 0,
					maxY: 3,
					minZ: -4,
					maxZ: 4,
				},
			],
			stairRamps: [],
			upperFloorZones: [],
			basementFloorZones: [],
			recommendedSlots: [],
			grandmaWaypoints: [],
			geometryFilePath: "house_test_geometry.json",
		},
		geometry: {
			walls: [
				{
					id: "wall_n",
					label: "North Wall",
					pos: [0, 1.5, -4],
					size: [8, 3, 0.25],
					rotDeg: [0, 0, 0],
					material: "plaster",
				},
				{
					id: "wall_s",
					label: "South Wall",
					pos: [0, 1.5, 4],
					size: [6, 3, 0.25],
					rotDeg: [0, 45, 0],
					material: "brick",
				},
			],
			ceilingsAndFloors: [],
			upperRailing: [],
			furnishings: [],
			windows: [],
			stairs: [],
			frontDoor: {
				hingePos: [-0.5, 0, 4],
				width: 1,
				height: 2.2,
				thickness: 0.08,
			},
			props: [],
			colliders: [],
		},
	};
}

test("UnifiedSceneModel extracts and roundtrips Map components", () => {
	const bundle = makeSampleMap();
	let entities = UnifiedSceneModel.extractFromMap(bundle);
	assert.equal(entities.length, 3); // 2 walls + 1 room

	entities = PropertySystem.addComponentToSelection(entities, new Set(["walls:0"]), "Collider");
	entities = PropertySystem.applyComponentPropChange(
		entities,
		new Set(["walls:0"]),
		"Mesh",
		"material",
		"oakFloor",
	);

	const updated = UnifiedSceneModel.applyToMap(bundle, entities);
	assert.equal(updated.geometry.walls[0].material, "oakFloor");
	assert.equal(updated.geometry.walls[0].collider?.enabled, true);
});

test("PropertySystem hides inspector with empty selection, omits ID on multi-select, and shows Mixed diffs", () => {
	const entities = UnifiedSceneModel.extractFromMap(makeSampleMap());

	const emptyView = PropertySystem.buildInspectorView([], "map");
	assert.equal(emptyView.visible, false);

	const singleView = PropertySystem.buildInspectorView([entities[0]], "map");
	assert.equal(singleView.visible, true);
	assert.equal(singleView.singleIdVisible, true);
	assert.equal(singleView.singleIdValue, "wall_n");

	const multiView = PropertySystem.buildInspectorView([entities[0], entities[1]], "map");
	assert.equal(multiView.visible, true);
	assert.equal(multiView.singleIdVisible, false);
	const meshComp = multiView.components.find((c) => c.type === "Mesh");
	assert.ok(meshComp);
	const matField = meshComp.fields.find((f) => f.key === "material");
	const sizeYField = meshComp.fields.find((f) => f.key === "height");
	assert.equal(matField?.state, "mixed");
	assert.equal(sizeYField?.state, "uniform");
	assert.equal(sizeYField?.value, 3);
});

test("PropertySystem batch edit applies to all selected entities and leaves Transform unremovable", () => {
	let entities = UnifiedSceneModel.extractFromMap(makeSampleMap());
	const sel = new Set(["walls:0", "walls:1"]);

	entities = PropertySystem.applyComponentPropChange(entities, sel, "Mesh", "material", "slateRoof");
	assert.equal(entities[0].components.find((c) => c.type === "Mesh")?.props.material, "slateRoof");
	assert.equal(entities[1].components.find((c) => c.type === "Mesh")?.props.material, "slateRoof");

	entities = PropertySystem.removeComponentFromSelection(entities, sel, "Transform");
	assert.ok(entities[0].components.some((c) => c.type === "Transform"));
});

test("UnifiedSceneModel extracts and roundtrips Part subparts and light components", () => {
	const meta: PartCatalogLoaderTypes.PartMetadataFile = {
		id: "test_lamp",
		name: "Test Lamp",
		description: "Unit test lamp fixture",
		kind: "lamp_base",
		price: 25,
		geometryFilePath: "test_lamp_geometry.json",
	};
	const geo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.3, 0.3, 0.3],
		terminalPostMode: "linear",
		elements: [
			{
				id: "base",
				role: "base",
				shape: "box",
				size: [0.2, 0.1, 0.2],
				pos: [0, 0, 0],
				material: "brassPolished",
			},
		],
		subparts: [
			{
				id: "bulb_light",
				type: "subpart",
				template: "light_source",
				pos: [0, 0.15, 0],
				templateArgs: {
					lightType: "point",
					lightColor: "#ffddaa",
					intensity: 2.0,
					distance: 8,
					watts: 60,
				},
			},
		],
	};

	let entities = UnifiedSceneModel.extractFromPart(meta, geo);
	assert.equal(entities.length, 2);
	entities = PropertySystem.applyComponentPropChange(
		entities,
		new Set(["subparts:0"]),
		"Light",
		"intensity",
		4.5,
	);
	const out = UnifiedSceneModel.applyToPart(meta, geo, entities);
	assert.equal(out.geometry.subparts?.[0].templateArgs?.intensity, 4.5);
});

test("DialogViewspaceStore cascades new dialogs, deduplicates identical alerts, and supports moving", () => {
	DialogViewspaceStore.dismissAll();
	const id1 = DialogViewspaceStore.reportWarning("Warning A", "First issue");
	const id1Dup = DialogViewspaceStore.reportWarning("Warning A", "First issue");
	assert.equal(id1, id1Dup);
	assert.equal(DialogViewspaceStore.getDialogs().length, 1);
	assert.equal(DialogViewspaceStore.getDialogs()[0].repeatCount, 2);

	const id2 = DialogViewspaceStore.reportError("Error B", new Error("Second issue"));
	const list = DialogViewspaceStore.getDialogs();
	assert.equal(list.length, 2);
	assert.notEqual(list[0].y, list[1].y);

	DialogViewspaceStore.moveDialog(id2, 220, 140);
	const moved = DialogViewspaceStore.getDialogs().find((d) => d.id === id2);
	assert.equal(moved?.x, 220);
	assert.equal(moved?.y, 140);
	DialogViewspaceStore.dismissAll();
});
