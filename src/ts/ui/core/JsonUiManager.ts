import { ContentRepositoryLoader } from "../../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../../ghr/content/PackageIdResolver";
import { UiDefinitionTypes } from "../../../ghr/ui/UiDefinitionTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { RoutineSystem } from "../../simulation/RoutineSystem";
import { RoutineSystemTypes } from "../../simulation/RoutineSystemTypes";
import { JsonUiRenderer, MountedUiInstance } from "./JsonUiRenderer";

export class JsonUiManager {
	private readonly container: HTMLElement;
	private readonly routineSystem: RoutineSystem;
	private readonly mounted = new Map<string, MountedUiInstance>();

	constructor(container: HTMLElement, routineSystem: RoutineSystem) {
		this.container = container;
		this.routineSystem = routineSystem;
	}

	public resolveUiDefinition(uiId: string): UiDefinitionTypes.UiDefinition | null {
		const bundle = DeveloperContentStore.loadBundle();
		const custom = bundle.uis?.[uiId];
		if (custom) return custom;

		const snap = ContentRepositoryLoader.getStoreSnapshot();
		const found = PackageIdResolver.lookup(snap.uis, uiId, snap.defaultPackageId, snap.uiAliases);
		return found ?? null;
	}

	public listAvailableUis(): UiDefinitionTypes.UiDefinition[] {
		const map = new Map<string, UiDefinitionTypes.UiDefinition>();
		const snap = ContentRepositoryLoader.getStoreSnapshot();
		for (const def of Object.values(snap.uis)) {
			map.set(def.id, def);
		}
		const bundle = DeveloperContentStore.loadBundle();
		for (const def of Object.values(bundle.uis ?? {})) {
			map.set(def.id, def);
		}
		return Array.from(map.values());
	}

	public openUi(uiIdOrDef: string | UiDefinitionTypes.UiDefinition): MountedUiInstance | null {
		const def = typeof uiIdOrDef === "string" ? this.resolveUiDefinition(uiIdOrDef) : uiIdOrDef;
		if (!def) return null;
		const key = PackageIdResolver.getLocalId("samsoft.ghr.content", def.id);
		const existing = this.mounted.get(key);
		if (existing) {
			existing.root.hidden = false;
			existing.refreshAll();
			return existing;
		}
		const instance = JsonUiRenderer.mount(def, this.routineSystem);
		this.mounted.set(key, instance);
		this.container.appendChild(instance.root);
		return instance;
	}

	public closeUi(uiId: string): void {
		const key = PackageIdResolver.getLocalId("samsoft.ghr.content", uiId);
		const inst = this.mounted.get(key);
		if (!inst) return;
		inst.dispose();
		this.mounted.delete(key);
	}

	public setUiProp(
		uiId: string,
		elementId: string,
		property: string,
		value: RoutineSystemTypes.RoutineSignalValue,
	): void {
		const key = PackageIdResolver.getLocalId("samsoft.ghr.content", uiId);
		const inst = this.mounted.get(key);
		inst?.setElementProp(elementId, property, value);
	}

	public reloadMountedUis(): void {
		const openIds = Array.from(this.mounted.keys());
		for (const id of openIds) {
			this.closeUi(id);
			this.openUi(id);
		}
	}

	public dispose(): void {
		for (const inst of this.mounted.values()) {
			inst.dispose();
		}
		this.mounted.clear();
	}
}
