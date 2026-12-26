import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { HouseLoader } from "../simulation/HouseLoader";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
import { JsonAssetDiscovery } from "../simulation/JsonAssetDiscovery";
import { PartCatalogLoader } from "../simulation/PartCatalogLoader";
import { PartCatalogLoaderTypes } from "../simulation/PartCatalogLoaderTypes";
import { RoutineSystemTypes } from "../simulation/RoutineSystemTypes";
import { EditorCatalogOptionsTypes } from "./EditorCatalogOptionsTypes";

const SOLVER_METRIC_OPTIONS: EditorCatalogOptionsTypes.AutocompleteOption[] = [
	{ value: "mains_on", label: "Mains Breaker On", group: "Solver", detail: "boolean" },
	{ value: "total_watts", label: "Total Circuit Watts", group: "Solver", detail: "number (W)" },
	{ value: "total_amps", label: "Total Circuit Amps", group: "Solver", detail: "number (A)" },
	{ value: "short_circuit", label: "Short Circuit Tripped", group: "Solver", detail: "boolean" },
	{ value: "hazard_count", label: "Hazard Count", group: "Solver", detail: "number" },
	{ value: "fixture_voltage", label: "Fixture Voltage (V)", group: "Fixture", detail: "targetId" },
	{ value: "fixture_current", label: "Fixture Current (A)", group: "Fixture", detail: "targetId" },
	{ value: "fixture_lit", label: "Fixture Lit", group: "Fixture", detail: "boolean" },
	{ value: "fixture_switch_on", label: "Fixture Switch On", group: "Fixture", detail: "boolean" },
	{ value: "fixture_cover_removed", label: "Fixture Cover Open", group: "Fixture", detail: "boolean" },
	{ value: "room_name", label: "Current Room Name", group: "World", detail: "string" },
	{ value: "player_cash", label: "Player Cash ($)", group: "Player", detail: "number" },
	{ value: "tasks_completed", label: "Tasks Completed", group: "Mission", detail: "number" },
	{ value: "time_of_day", label: "Time Of Day", group: "World", detail: "day | night" },
];

const FX_OPTIONS: EditorCatalogOptionsTypes.AutocompleteOption[] = [
	{ value: "sparks", label: "Electrical Arc Sparks", group: "FX", detail: "yellow-blue burst" },
	{ value: "smoke", label: "Overheat Smoke Plume", group: "FX", detail: "rising grey puff" },
	{ value: "flash", label: "Arc Flash Pop", group: "FX", detail: "bright pulse" },
];

const BUILTIN_HOUSE_MATERIAL_OPTIONS: EditorCatalogOptionsTypes.AutocompleteOption[] = [
	{ value: "plasticCheap", label: "Cheap Plastic", group: "Legacy Palette" },
	{ value: "brassPolished", label: "Polished Brass", group: "Legacy Palette" },
	{ value: "goldExquisite", label: "Exquisite Gold", group: "Legacy Palette" },
	{ value: "ironRustic", label: "Rustic Iron", group: "Legacy Palette" },
	{ value: "steelBrushed", label: "Brushed Steel", group: "Legacy Palette" },
	{ value: "copperTerminal", label: "Copper Terminal", group: "Legacy Palette" },
	{ value: "frostedDome", label: "Frosted Glass", group: "Legacy Palette" },
	{ value: "trimWood", label: "Interior Trim Wood", group: "Legacy Palette" },
	{ value: "exteriorSiding", label: "Exterior Siding", group: "Legacy Palette" },
	{ value: "concreteWall", label: "Concrete Wall", group: "Legacy Palette" },
	{ value: "concreteBasement", label: "Basement Concrete", group: "Legacy Palette" },
	{ value: "nightLawn", label: "Night Lawn", group: "Legacy Palette" },
	{ value: "plasterWarm", label: "Warm Plaster", group: "Legacy Palette" },
	{ value: "oakFloor", label: "Oak Floorboard", group: "Legacy Palette" },
];

function collectSubpartIds(
	nodes: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	out: EditorCatalogOptionsTypes.AutocompleteOption[],
	partLabel: string,
	prefix = "",
): void {
	if (!nodes) return;
	for (let i = 0; i < nodes.length; i++) {
		const n = nodes[i];
		const path = prefix ? `${prefix}.${i}` : `${i}`;
		const subId = n.id ?? `sub_${path}`;
		out.push({
			value: `@subpart:${subId}`,
			label: `@subpart:${subId}`,
			group: "Context Subpart",
			detail: `${partLabel} · ${n.template}`,
		});
		if (n.signalBindingIn) {
			out.push({
				value: n.signalBindingIn,
				label: n.signalBindingIn,
				group: "Part Input Signal",
				detail: `${subId} (${n.template})`,
			});
		}
		if (n.signalBindingOut) {
			out.push({
				value: n.signalBindingOut,
				label: n.signalBindingOut,
				group: "Part Output Signal",
				detail: `${subId} (${n.template})`,
			});
		}
		if (n.children && n.children.length > 0) {
			collectSubpartIds(n.children, out, partLabel, path);
		}
	}
}

function collectSignalsFromSteps(
	steps: RoutineSystemTypes.RoutineStep[] | undefined,
	out: Set<string>,
): void {
	if (!steps) return;
	for (const s of steps) {
		if ("signal" in s && typeof s.signal === "string" && s.signal.trim()) {
			out.add(s.signal.trim());
		}
		if ("storeSignal" in s && typeof s.storeSignal === "string" && s.storeSignal.trim()) {
			out.add(s.storeSignal.trim());
		}
		if ("steps" in s && Array.isArray(s.steps)) {
			collectSignalsFromSteps(s.steps, out);
		}
		if ("thenSteps" in s && Array.isArray(s.thenSteps)) {
			collectSignalsFromSteps(s.thenSteps, out);
		}
		if ("elseSteps" in s && Array.isArray(s.elseSteps)) {
			collectSignalsFromSteps(s.elseSteps, out);
		}
	}
}

function dedupeOptions(
	options: EditorCatalogOptionsTypes.AutocompleteOption[],
): EditorCatalogOptionsTypes.AutocompleteOption[] {
	const seen = new Set<string>();
	const out: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
	for (const opt of options) {
		const key = `${opt.group}::${opt.value}`;
		if (!opt.value || seen.has(key)) continue;
		seen.add(key);
		out.push(opt);
	}
	return out;
}

export const EditorCatalogOptions = {
	getSolverMetricOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return SOLVER_METRIC_OPTIONS;
	},

	getFxOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return FX_OPTIONS;
	},

	getSoundOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const assets = DeveloperContentStore.getAssets();
		return AssetLibrary.listAllSounds(assets).map((s) => ({
			value: s.id,
			label: s.name,
			group: s.source === "uploaded" ? "Uploaded Audio" : `Audio · ${s.category}`,
			detail: s.id,
		}));
	},

	getTextureOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const assets = DeveloperContentStore.getAssets();
		return AssetLibrary.listAllTextures(assets).map((t) => ({
			value: t.id,
			label: t.name,
			group: t.isCustom ? `Custom Texture (${t.category})` : `Texture · ${t.category}`,
			detail: `${t.wrapMode} · ${t.id}`,
			previewDataUrl: t.dataUrl,
		}));
	},

	getMaterialOptions(includeLegacy = true): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const assets = DeveloperContentStore.getAssets();
		const assetOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = AssetLibrary.listAllMaterials(assets).map(
			(m) => {
				const tex = m.albedoTextureId ? AssetLibrary.getTextureById(m.albedoTextureId, assets) : null;
				return {
					value: m.id,
					label: m.name,
					group: m.isCustom ? "Custom Material" : "Material Asset",
					detail: `${m.wrapMode} · ${m.id}`,
					previewColor: m.color,
					previewDataUrl: tex?.dataUrl,
				};
			},
		);
		return includeLegacy ? [...assetOpts, ...BUILTIN_HOUSE_MATERIAL_OPTIONS] : assetOpts;
	},

	getMeshAssetOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const assets = DeveloperContentStore.getAssets();
		return AssetLibrary.listAllMeshes(assets).map((m) => ({
			value: m.id,
			label: m.name,
			group: `Mesh (${m.meshClass})`,
			detail: `${m.editableMesh ? m.editableMesh.faces.length : 0}f · ${m.id}`,
		}));
	},

	getRoutineOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const opts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
		const manifest = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineListFile>(
			"subroutines/subroutinelist.json",
		);
		for (const file of manifest?.subroutines ?? []) {
			const def = JsonAssetDiscovery.readJson<RoutineSystemTypes.SubroutineDefinition>(
				`subroutines/${file}`,
			);
			if (def?.id) {
				opts.push({
					value: def.id,
					label: def.name || def.id,
					group: def.contextMode === "part_local" ? "Routine (Part-Local)" : "Routine (Global)",
					detail: def.id,
				});
			}
		}
		const custom = DeveloperContentStore.loadBundle();
		for (const r of Object.values(custom.routines ?? {})) {
			opts.push({
				value: r.id,
				label: r.name || r.id,
				group: r.contextMode === "part_local" ? "Custom (Part-Local)" : "Custom (Global)",
				detail: r.id,
			});
		}
		return dedupeOptions(opts);
	},

	getCatalogItemOptions(
		kindFilter?: "bulb" | "switch" | "lamp_base" | "outlet" | "appliance" | "prop",
	): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const reg = PartCatalogLoader.loadFromPartList(undefined, true);
		const opts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
		if (!kindFilter || kindFilter === "switch") {
			Object.values(reg.switches).forEach((s) =>
				opts.push({ value: s.id, label: s.name, group: "Switch", detail: `$${s.price} · ${s.id}` }),
			);
		}
		if (!kindFilter || kindFilter === "lamp_base") {
			Object.values(reg.lampBases).forEach((l) =>
				opts.push({ value: l.id, label: l.name, group: "Lamp Base", detail: `$${l.price} · ${l.id}` }),
			);
		}
		if (!kindFilter || kindFilter === "outlet") {
			Object.values(reg.outlets).forEach((o) =>
				opts.push({ value: o.id, label: o.name, group: "Outlet", detail: `${o.ratedAmps}A · ${o.id}` }),
			);
		}
		if (!kindFilter || kindFilter === "appliance") {
			Object.values(reg.appliances).forEach((a) =>
				opts.push({ value: a.id, label: a.name, group: "Appliance", detail: `${a.watts}W · ${a.id}` }),
			);
		}
		if (!kindFilter || kindFilter === "bulb") {
			Object.values(reg.bulbs).forEach((b) =>
				opts.push({ value: b.id, label: b.name, group: "Bulb", detail: `${b.watts}W · ${b.id}` }),
			);
		}
		if (!kindFilter || kindFilter === "prop") {
			Object.values(reg.props).forEach((p) =>
				opts.push({ value: p.id, label: p.name, group: "Prop", detail: `${p.category ?? "prop"} · ${p.id}` }),
			);
		}
		return dedupeOptions(opts);
	},

	getRoomOptions(houseBundle?: HouseLoaderTypes.LoadedHouseBundle | null): EditorCatalogOptionsTypes.AutocompleteOption[] {
		let bundle = houseBundle ?? null;
		if (!bundle) {
			try {
				bundle = HouseLoader.loadHouse();
			} catch {
				bundle = null;
			}
		}
		if (!bundle) {
			return [
				{ value: "living_room", label: "Living Room", group: "Room" },
				{ value: "bedroom", label: "Bedroom", group: "Room" },
				{ value: "kitchen", label: "Kitchen", group: "Room" },
				{ value: "hallway", label: "Hallway", group: "Room" },
				{ value: "basement", label: "Basement", group: "Room" },
				{ value: "exterior", label: "Exterior Yard", group: "Room" },
			];
		}
		return bundle.meta.rooms.map((r) => ({
			value: r.id,
			label: r.label ?? r.id,
			group: "House Room",
			detail: r.id,
		}));
	},

	getTargetIdOptions(
		activeHouse?: HouseLoaderTypes.LoadedHouseBundle | null,
		contextPartId?: string,
	): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const opts: EditorCatalogOptionsTypes.AutocompleteOption[] = [
			{ value: "@self", label: "@self (Owning Part / Prop)", group: "Context Self", detail: "Current instance" },
			{ value: "@part", label: "@part (Parent Fixture)", group: "Context Self", detail: "Root fixture" },
			{ value: "front_door", label: "front_door (House Entrance)", group: "House Door", detail: "Door pivot" },
			{ value: "grandma", label: "grandma (NPC Actor)", group: "Actor", detail: "Grandma character" },
		];

		const reg = PartCatalogLoader.loadFromPartList(undefined, true);
		const allPartGeos: Record<string, PartCatalogLoaderTypes.FixtureGeometryDefinition> = {
			...reg.switchGeometries,
			...reg.lampBaseGeometries,
			...reg.outletGeometries,
			...reg.applianceGeometries,
			...reg.propGeometries,
		};

		if (contextPartId && allPartGeos[contextPartId]) {
			const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
			collectSubpartIds(allPartGeos[contextPartId].subparts, subOpts, contextPartId);
			for (const o of subOpts) {
				if (o.value.startsWith("@subpart:")) {
					opts.push(o);
				}
			}
		} else {
			for (const [pid, geo] of Object.entries(allPartGeos)) {
				const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
				collectSubpartIds(geo.subparts, subOpts, pid);
				for (const o of subOpts) {
					if (o.value.startsWith("@subpart:")) {
						opts.push(o);
					}
				}
			}
		}

		let house = activeHouse ?? null;
		if (!house) {
			try {
				house = HouseLoader.loadHouse();
			} catch {
				house = null;
			}
		}
		if (house) {
			for (const p of house.geometry.props ?? []) {
				opts.push({
					value: p.id,
					label: p.label ?? p.id,
					group: "Scene Prop",
					detail: `${p.partId} · ${p.id}`,
				});
			}
			for (const slot of house.meta.recommendedSlots ?? []) {
				opts.push({
					value: slot.id,
					label: slot.label,
					group: "Mount Slot",
					detail: `${slot.room} · ${slot.kind}`,
				});
			}
			opts.push({
				value: house.meta.initialBreaker.id,
				label: `Main Breaker (${house.meta.initialBreaker.id})`,
				group: "Fixture",
				detail: house.meta.initialBreaker.room,
			});
			for (const w of house.geometry.walls ?? []) {
				if (w.id) opts.push({ value: w.id, label: w.label ?? w.id, group: "House Element", detail: "wall" });
			}
			for (const f of house.geometry.furnishings ?? []) {
				if (f.id) opts.push({ value: f.id, label: f.label ?? f.id, group: "House Element", detail: "furnishing" });
			}
			for (const bm of house.geometry.buildingMeshes ?? []) {
				opts.push({ value: bm.id, label: bm.label ?? bm.id, group: "Building Mesh", detail: bm.meshClass });
			}
		}

		return dedupeOptions(opts);
	},

	getSignalOptions(
		contextPartId?: string,
		activeRoutine?: RoutineSystemTypes.SubroutineDefinition | null,
	): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const opts: EditorCatalogOptionsTypes.AutocompleteOption[] = [
			{ value: "is_on", label: "is_on", group: "Common Local", detail: "boolean" },
			{ value: "door_open", label: "door_open", group: "Common Local", detail: "boolean" },
			{ value: "activated", label: "activated", group: "Common Local", detail: "boolean" },
			{ value: "voltage", label: "voltage", group: "Part Electrical", detail: "number (V)" },
			{ value: "current", label: "current", group: "Part Electrical", detail: "number (A)" },
			{ value: "brightness", label: "brightness", group: "Part Light", detail: "0..1" },
			{ value: "heat", label: "heat", group: "Part Thermal", detail: "0..1" },
			{ value: "use_count", label: "use_count", group: "Counter", detail: "integer" },
			{ value: "safety_notice_seen", label: "safety_notice_seen", group: "Global Flag", detail: "boolean" },
		];

		if (activeRoutine?.defaultSignals) {
			for (const k of Object.keys(activeRoutine.defaultSignals)) {
				opts.push({
					value: k,
					label: k,
					group: "Routine Default",
					detail: String(activeRoutine.defaultSignals[k]),
				});
			}
		}

		if (activeRoutine?.steps) {
			const stepKeys = new Set<string>();
			collectSignalsFromSteps(activeRoutine.steps, stepKeys);
			for (const k of stepKeys) {
				opts.push({ value: k, label: k, group: "Used in Routine" });
			}
		}

		const reg = PartCatalogLoader.loadFromPartList(undefined, true);
		const allPartGeos: Record<string, PartCatalogLoaderTypes.FixtureGeometryDefinition> = {
			...reg.switchGeometries,
			...reg.lampBaseGeometries,
			...reg.outletGeometries,
			...reg.applianceGeometries,
			...reg.propGeometries,
		};
		if (contextPartId && allPartGeos[contextPartId]) {
			const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
			collectSubpartIds(allPartGeos[contextPartId].subparts, subOpts, contextPartId);
			for (const o of subOpts) {
				if (!o.value.startsWith("@subpart:")) opts.push(o);
			}
		} else {
			for (const [pid, geo] of Object.entries(allPartGeos)) {
				const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
				collectSubpartIds(geo.subparts, subOpts, pid);
				for (const o of subOpts) {
					if (!o.value.startsWith("@subpart:")) opts.push(o);
				}
			}
		}

		return dedupeOptions(opts);
	},
};
