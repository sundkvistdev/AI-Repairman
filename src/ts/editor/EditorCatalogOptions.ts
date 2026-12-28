import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { HouseLoader } from "../simulation/HouseLoader";
import { HouseLoaderTypes } from "../simulation/HouseLoaderTypes";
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
	{ value: "player_pos_x", label: "Player Position X", group: "Player", detail: "number (m)" },
	{ value: "player_pos_y", label: "Player Position Y", group: "Player", detail: "number (m)" },
	{ value: "player_pos_z", label: "Player Position Z", group: "Player", detail: "number (m)" },
	{ value: "distance_to_self", label: "Distance to @self / Target", group: "World", detail: "number (m)" },
	{ value: "grandma_passed", label: "Grandma Inspection Passed", group: "Mission", detail: "boolean" },
	{ value: "grandma_active", label: "Grandma Inspection Active", group: "Mission", detail: "boolean" },
	{ value: "elapsed_sec", label: "Elapsed Shift Time (s)", group: "Mission", detail: "number (s)" },
	{ value: "signal_exists", label: "Signal Exists", group: "Signal", detail: "boolean" },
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

function inferSignalTypeTag(name: string, defaultVal?: unknown): string {
	if (typeof defaultVal === "boolean") return "bool";
	if (typeof defaultVal === "number") return "num";
	if (typeof defaultVal === "string") return "str";
	const l = name.toLowerCase();
	if (l.includes("volt") || l.includes("amp") || l.includes("watt") || l.includes("count") || l.includes("bright") || l.includes("heat") || l.includes("threshold")) {
		return "num";
	}
	if (l.includes("is_") || l.includes("open") || l.includes("lamp") || l.includes("led") || l.includes("switch") || l.includes("active") || l.includes("seen") || l.includes("on")) {
		return "bool";
	}
	return "val";
}

function collectSubpartIds(
	nodes: PartCatalogLoaderTypes.PartSubpartNode[] | undefined,
	out: EditorCatalogOptionsTypes.AutocompleteOption[],
	_partLabel: string,
	idxPrefix = "",
	idPrefix = "",
): void {
	if (!nodes) return;
	for (let i = 0; i < nodes.length; i++) {
		const n = nodes[i];
		const idxPath = idxPrefix ? `${idxPrefix}.${i}` : `${i}`;
		const segId = (n.id && n.id.trim()) ? n.id.trim() : `sub_${i}`;
		const idPath = idPrefix ? `${idPrefix}.${segId}` : segId;
		out.push({
			value: `@self.${idPath}`,
			label: `@self.${idPath}`,
			group: "Subpart",
			detail: n.template,
		});
		const sigIn = n.signalBindingIn?.trim() || (n.template === "indicator_bulb" ? "is_on" : n.template === "light_source" ? "voltage" : "");
		if (sigIn) {
			const cleanIn = sigIn.startsWith("@self.") ? sigIn.slice(6) : sigIn;
			const fullSig = cleanIn.startsWith(`${idPath}.`) ? `@self.${cleanIn}` : `@self.${idPath}.${cleanIn}`;
			out.push({
				value: fullSig,
				label: fullSig,
				group: "Local Signal",
				detail: inferSignalTypeTag(cleanIn),
			});
		}
		const sigOut = n.signalBindingOut?.trim() || (n.template === "rocker_switch" ? "is_on" : "");
		if (sigOut) {
			const cleanOut = sigOut.startsWith("@self.") ? sigOut.slice(6) : sigOut;
			const fullSig = cleanOut.startsWith(`${idPath}.`) ? `@self.${cleanOut}` : `@self.${idPath}.${cleanOut}`;
			out.push({
				value: fullSig,
				label: fullSig,
				group: "Local Signal",
				detail: inferSignalTypeTag(cleanOut),
			});
		}
		if (n.children && n.children.length > 0) {
			collectSubpartIds(n.children, out, _partLabel, idxPath, idPath);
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
		const pushRoutineAndSubs = (def: RoutineSystemTypes.SubroutineDefinition) => {
			const scopeTag = def.contextMode === "part_local" ? "@self" : "global";
			opts.push({
				value: def.id,
				label: def.id,
				group: def.isCustom ? "Custom Routine" : "Routine",
				detail: scopeTag,
			});
			if (def.sourceCode) {
				const subRegex = /^\s*#subroutine\s+([A-Za-z0-9_-]+)/gm;
				let match: RegExpExecArray | null = subRegex.exec(def.sourceCode);
				while (match) {
					const subName = match[1];
					const fullRef = `${def.id}.${subName}`;
					opts.push({
						value: fullRef,
						label: fullRef,
						group: "Subroutine",
						detail: scopeTag,
					});
					match = subRegex.exec(def.sourceCode);
				}
			}
		};

		const seenIds = new Set<string>();
		const custom = DeveloperContentStore.loadBundle();
		for (const r of Object.values(custom.routines ?? {})) {
			if (!r?.id) continue;
			seenIds.add(r.id);
			pushRoutineAndSubs(r);
		}
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		for (const def of Object.values(snapshot.routines)) {
			if (def?.id && !seenIds.has(def.id)) {
				pushRoutineAndSubs(def);
			}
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
			{ value: "@self", label: "@self", group: "Context", detail: "owner" },
			{ value: "front_door", label: "front_door", group: "Door", detail: "pivot" },
			{ value: "grandma", label: "grandma", group: "Actor", detail: "npc" },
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
				if (o.group === "Subpart") {
					opts.push(o);
				}
			}
		} else {
			for (const [pid, geo] of Object.entries(allPartGeos)) {
				const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
				collectSubpartIds(geo.subparts, subOpts, pid);
				for (const o of subOpts) {
					if (o.group === "Subpart") {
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
					label: p.id,
					group: "Prop",
					detail: p.partId,
				});
			}
			for (const slot of house.meta.recommendedSlots ?? []) {
				opts.push({
					value: slot.id,
					label: slot.id,
					group: "Fixture",
					detail: slot.kind,
				});
			}
			opts.push({
				value: house.meta.initialBreaker.id,
				label: house.meta.initialBreaker.id,
				group: "Fixture",
				detail: "breaker",
			});
			for (const w of house.geometry.walls ?? []) {
				if (w.id) opts.push({ value: w.id, label: w.id, group: "Element", detail: "wall" });
			}
			for (const f of house.geometry.furnishings ?? []) {
				if (f.id) opts.push({ value: f.id, label: f.id, group: "Element", detail: "prop" });
			}
			for (const bm of house.geometry.buildingMeshes ?? []) {
				opts.push({ value: bm.id, label: bm.id, group: "Mesh", detail: bm.meshClass });
			}
		}

		return dedupeOptions(opts);
	},

	getSignalOptions(
		contextPartId?: string,
		activeRoutine?: RoutineSystemTypes.SubroutineDefinition | null,
	): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const opts: EditorCatalogOptionsTypes.AutocompleteOption[] = [
			{ value: "@self.is_on", label: "@self.is_on", group: "Core", detail: "bool" },
			{ value: "@self.door_open", label: "@self.door_open", group: "Core", detail: "bool" },
			{ value: "@self.voltage", label: "@self.voltage", group: "Core", detail: "num" },
			{ value: "@self.use_count", label: "@self.use_count", group: "Core", detail: "num" },
			{ value: "is_on", label: "is_on", group: "Signal", detail: "bool" },
		];

		if (activeRoutine?.defaultSignals) {
			for (const k of Object.keys(activeRoutine.defaultSignals)) {
				opts.push({
					value: k,
					label: k,
					group: "Routine",
					detail: inferSignalTypeTag(k, activeRoutine.defaultSignals[k]),
				});
			}
		}

		if (activeRoutine?.steps) {
			const stepKeys = new Set<string>();
			collectSignalsFromSteps(activeRoutine.steps, stepKeys);
			for (const k of stepKeys) {
				opts.push({ value: k, label: k, group: "Routine", detail: inferSignalTypeTag(k) });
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
				if (o.group === "Local Signal") opts.push(o);
			}
		} else {
			for (const [pid, geo] of Object.entries(allPartGeos)) {
				const subOpts: EditorCatalogOptionsTypes.AutocompleteOption[] = [];
				collectSubpartIds(geo.subparts, subOpts, pid);
				for (const o of subOpts) {
					if (o.group === "Local Signal") opts.push(o);
				}
			}
		}

		return dedupeOptions(opts);
	},
};
