import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { MeshBakeCache } from "../modeling/MeshBakeCache";
import { ElectricalCatalogTypes } from "../simulation/ElectricalCatalogTypes";
import { GraphicsSettingsTypes } from "../simulation/GraphicsSettingsTypes";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { FixtureMeshes } from "./FixtureMeshes";
import { HouseMaterialPalette } from "./HouseMaterials";

const PARTS_DIR = path.resolve(
	process.cwd(),
	"public/ghr/content/samsoft.ghr.content/1.0.0/parts",
);

function createHeadlessPalette(): HouseMaterialPalette {
	const std = (color: number) => new THREE.MeshStandardMaterial({ color });
	const phys = (color: number) => new THREE.MeshPhysicalMaterial({ color });
	const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
	const glass = new THREE.MeshPhysicalMaterial({ color: 0xa6c4de, transparent: true, opacity: 0.45 });
	const frosted = new THREE.MeshPhysicalMaterial({ color: 0xf6efe2, transparent: true, opacity: 0.72 });
	const mats = {
		woodFloor: std(0x68472e),
		stairOak: std(0x785235),
		tileKitchen: std(0x8a7e6e),
		tileBath: std(0x8fb0ba),
		tileBathWall: std(0xc2d5db),
		concreteBasement: std(0x4a4d52),
		concreteWall: std(0x575b61),
		wallpaperWarm: std(0x4d4942),
		wallpaperHall: std(0x3d4649),
		plasterCeiling: std(0xd8d3c9),
		trimWood: std(0x3b281c),
		exteriorSiding: std(0x2c343d),
		nightLawn: std(0x1a261f),
		rugFabric: std(0x5c2521),
		bedQuilt: std(0x6f3941),
		bedLinen: std(0xe6dfd3),
		windowGlass: glass,
		plasticCheap: std(0xe5dfd1),
		brassPolished: phys(0xd8ad4f),
		goldExquisite: phys(0xf7ca48),
		ironRustic: std(0x2f3338),
		copperTerminal: std(0xc97343),
		steelBrushed: std(0x7e8792),
		frostedDome: frosted,
		charredSoot: std(0x161414),
		cableCopper: std(0x3b424d),
		cableAluminum: std(0x626b78),
		cableCloth: std(0x7a6e56),
		cableMelted: std(0x1a1515),
		flashlightCookie: tex as unknown as THREE.CanvasTexture,
		disposables: [],
	};
	return mats;
}

const DEFAULT_GFX: GraphicsSettingsTypes.GraphicsSettings = {
	preset: "medium",
	bloomEnabled: false,
	bloomStrength: 0.25,
	bloomRadius: 0.35,
	bloomThreshold: 0.85,
	flaresEnabled: true,
	flareIntensity: 0.7,
	shadowsEnabled: false,
	allLightsCastShadows: false,
	indirectLightingMode: "simple",
	shadowMapSize: 512,
	pixelRatioScale: 1.0,
	maxActiveLights: 4,
};

function loadPartFromDisk(partId: string): {
	meta: PartCatalogLoaderTypes.PartMetadataFile;
	geo: PartCatalogLoaderTypes.FixtureGeometryDefinition;
} {
	const metaPath = path.join(PARTS_DIR, partId, `${partId}.part.json`);
	const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as PartCatalogLoaderTypes.PartMetadataFile;
	const geoRel = meta.geometryFilePath ?? `${partId}_geometry.json`;
	const geoPath = path.join(PARTS_DIR, partId, geoRel);
	const geo = JSON.parse(fs.readFileSync(geoPath, "utf8")) as PartCatalogLoaderTypes.FixtureGeometryDefinition;
	return { meta, geo };
}

test("all stock non-bulb geometry files conform to layer, screw, and non-legacy specs", () => {
	const collection = JSON.parse(
		fs.readFileSync(path.join(PARTS_DIR, "collection.json"), "utf8"),
	) as { partFilePaths: string[] };
	let inspected = 0;

	for (const relPartPath of collection.partFilePaths) {
		const metaPath = path.join(PARTS_DIR, relPartPath);
		const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as PartCatalogLoaderTypes.PartMetadataFile;
		if (meta.kind === "bulb") continue;

		const geoRel = meta.geometryFilePath ?? `${meta.id}_geometry.json`;
		const geoPath = path.join(path.dirname(metaPath), geoRel);
		const geo = JSON.parse(fs.readFileSync(geoPath, "utf8")) as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		inspected++;

		assert.equal(
			(geo as unknown as Record<string, unknown>).terminalPostMode,
			undefined,
			`${meta.id} must not declare legacy terminalPostMode`,
		);
		assert.ok(Array.isArray(geo.layers) && geo.layers.length >= 4, `${meta.id} must declare standard layers`);
		const layerIds = new Set((geo.layers ?? []).map((l) => l.id));
		for (const requiredId of ["housing", "cover", "internal", "subparts"]) {
			assert.ok(layerIds.has(requiredId), `${meta.id} missing layer "${requiredId}"`);
		}

		for (const [idx, el] of (geo.elements ?? []).entries()) {
			assert.ok(
				typeof el.layerId === "string" && el.layerId.length > 0,
				`${meta.id} element[${idx}] (${el.id ?? el.shape}) missing layerId`,
			);
		}
		const verifySubparts = (nodes: PartCatalogLoaderTypes.PartSubpartNode[] | undefined) => {
			for (const node of nodes ?? []) {
				assert.ok(
					typeof node.layerId === "string" && node.layerId.length > 0,
					`${meta.id} subpart (${node.id ?? node.template}) missing layerId`,
				);
				verifySubparts(node.children);
			}
		};
		verifySubparts(geo.subparts);

		const hasCoverEl = (geo.elements ?? []).some(
			(el) => el.layerId === "cover" || el.role === "cover" || el.role === "screw",
		);
		if (hasCoverEl) {
			assert.ok(
				Array.isArray(geo.screws) && geo.screws.length > 0,
				`${meta.id} has cover geometry so it must define screws[]`,
			);
		}
	}

	assert.equal(inspected, 25);
});

test("outlet_single and outlet_double bake valid CSG socket wells and recessed pin holes", () => {
	MeshBakeCache.clear();
	for (const partId of ["outlet_single", "outlet_double"]) {
		const { geo } = loadPartFromDisk(partId);
		const faceplateIdx = geo.elements.findIndex((el) => Array.isArray(el.csgRecipe) && el.csgRecipe.length > 0);
		assert.ok(faceplateIdx >= 0, `${partId} must include a CSG-carved faceplate`);
		const bakedPlate = MeshBakeCache.bakeElement(partId, faceplateIdx, geo.elements[faceplateIdx]);
		assert.ok(bakedPlate && bakedPlate.triangleCount > 24, `${partId} CSG faceplate must produce manifold triangles`);

		const pinHoleWellCount = geo.elements.filter(
			(el) =>
				(el.id ?? "").includes("well_floor") &&
				Array.isArray(el.csgRecipe) &&
				el.csgRecipe.length >= 2,
		).length;
		assert.equal(
			pinHoleWellCount,
			partId === "outlet_double" ? 2 : 1,
			`${partId} must have CSG pin-hole wells`,
		);

		geo.elements.forEach((el, idx) => {
			if (el.csgRecipe && el.csgRecipe.length > 0) {
				const baked = MeshBakeCache.bakeElement(partId, idx, el);
				assert.ok(baked && baked.triangleCount > 0, `${partId} element[${idx}] (${el.id}) CSG bake failed`);
			}
		});
	}
});

test("FixtureMeshes routes cover/internal/base cleanly, avoids hardcoded geometry, and silences cover emitters when open", () => {
	const palette = createHeadlessPalette();

	// 1. Breaker toggle lives on internal/base with JSON-driven offsets (no hardcoded fixture.kind Y hacks)
	const { geo: breakerGeo } = loadPartFromDisk("breaker_main");
	const breakerFixture: ElectricalCatalogTypes.PlacedFixture = {
		id: "br_main",
		kind: "breaker",
		subType: "breaker_main",
		room: "basement",
		position: { x: 0, y: 1.5, z: 0 },
		normal: { x: 0, y: 0, z: 1 },
		coverRemoved: false,
		leftRockerOn: false,
		rightRockerOn: false,
		installedBulb: null,
		exploded: false,
		charred: false,
	};
	const brHandle = FixtureMeshes.buildFixture(breakerFixture, palette, false, breakerGeo);
	assert.ok(brHandle.coverGroup.children.length > 0, "breaker cover elements populate coverGroup");
	assert.ok(brHandle.internalGroup.children.length > 0, "breaker internal elements populate internalGroup");
	assert.ok(brHandle.leftRockerMesh, "breaker defines leftRocker");
	assert.equal(brHandle.leftRockerMesh.parent, brHandle.internalGroup);

	FixtureMeshes.syncFixtureVisuals(
		brHandle,
		{ ...breakerFixture, leftRockerOn: true, coverRemoved: true },
		{ voltageV: 230, currentA: 1, brightness: 0, heatingActive: false },
		false,
		DEFAULT_GFX,
		false,
		false,
	);
	assert.equal(brHandle.coverGroup.visible, false);
	const rockerOnY = brHandle.leftRockerMesh.position.y;

	FixtureMeshes.syncFixtureVisuals(
		brHandle,
		{ ...breakerFixture, leftRockerOn: false, coverRemoved: false },
		{ voltageV: 0, currentA: 0, brightness: 0, heatingActive: false },
		false,
		DEFAULT_GFX,
		false,
		false,
	);
	const rockerOffY = brHandle.leftRockerMesh.position.y;
	assert.ok(rockerOnY > rockerOffY, "breaker toggle position must follow onPosOffset/offPosOffset");
	brHandle.dispose();

	// 2. Part with NO internal elements must produce ZERO internal geometry (no fallback cylinders)
	const noInternalGeo: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		hitboxSize: [0.2, 0.2, 0.1],
		elements: [
			{ id: "cup", role: "base", layerId: "housing", shape: "box", size: [0.1, 0.1, 0.04], material: "ironRustic" },
			{ id: "lid", role: "cover", layerId: "cover", shape: "box", size: [0.12, 0.12, 0.02], material: "plasticCheap" },
		],
	};
	const blankHandle = FixtureMeshes.buildFixture(
		{
			...breakerFixture,
			id: "blank_part",
			kind: "outlet",
			subType: "custom_blank",
		},
		palette,
		false,
		noInternalGeo,
	);
	assert.equal(blankHandle.internalGroup.children.length, 0);
	blankHandle.dispose();

	// 3. Indicator bulb inside coverGroup must switch off when coverRemoved === true
	const { geo: outletDoubleGeo } = loadPartFromDisk("outlet_double");
	const doubleGeoNoFlare: PartCatalogLoaderTypes.FixtureGeometryDefinition = {
		...outletDoubleGeo,
		subparts: (outletDoubleGeo.subparts ?? []).map((sp) => ({
			...sp,
			templateArgs: { ...(sp.templateArgs ?? {}), flareEnabled: false },
		})),
	};
	const doubleFixture: ElectricalCatalogTypes.PlacedFixture = {
		id: "out_dbl",
		kind: "outlet",
		subType: "outlet_double",
		room: "kitchen",
		position: { x: 1, y: 1, z: 0 },
		normal: { x: 0, y: 0, z: 1 },
		coverRemoved: false,
		leftRockerOn: false,
		rightRockerOn: false,
		installedBulb: null,
		exploded: false,
		charred: false,
	};
	const dblHandle = FixtureMeshes.buildFixture(doubleFixture, palette, true, doubleGeoNoFlare);
	assert.ok(dblHandle.subpartHandles.length > 0);
	const coverIndicator = dblHandle.subpartHandles[0];
	assert.equal(coverIndicator.kind, "indicator_bulb");
	assert.equal(coverIndicator.rootGroup?.parent, dblHandle.coverGroup);

	FixtureMeshes.syncFixtureVisuals(
		dblHandle,
		{ ...doubleFixture, coverRemoved: false },
		{ voltageV: 230, currentA: 0.2, brightness: 0, heatingActive: false },
		false,
		DEFAULT_GFX,
		false,
		true,
	);
	assert.ok(coverIndicator.lensMat.emissiveIntensity > 0, "cover indicator should glow while cover closed & energized");

	FixtureMeshes.syncFixtureVisuals(
		dblHandle,
		{ ...doubleFixture, coverRemoved: true },
		{ voltageV: 230, currentA: 0.2, brightness: 0, heatingActive: false },
		false,
		DEFAULT_GFX,
		false,
		true,
	);
	assert.equal(dblHandle.coverGroup.visible, false);
	assert.equal(coverIndicator.lensMat.emissiveIntensity, 0, "cover indicator must shut off when cover is unscrewed");
	assert.equal(coverIndicator.microPointLight?.intensity ?? 0, 0);
	dblHandle.dispose();
});
