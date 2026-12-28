import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { DeveloperContentStore } from "./DeveloperContentStore";
import { ElectricalCatalogTypes } from "./ElectricalCatalogTypes";
import { PartCatalogLoaderTypes } from "./PartCatalogLoaderTypes";

function registerPartIntoRegistry(
	registry: PartCatalogLoaderTypes.LoadedPartRegistry,
	meta: PartCatalogLoaderTypes.PartMetadataFile,
	rawGeo: unknown,
): void {
	if (!registry.partMetas) {
		registry.partMetas = {};
	}
	const canonicalMeta: PartCatalogLoaderTypes.PartMetadataFile = {
		...meta,
		geometryFilePath: meta.geometryFilePath ?? meta.geometryFile,
	};
	registry.partMetas[canonicalMeta.id] = canonicalMeta;
	if (canonicalMeta.kind === "breaker") {
		registry.breakerMeta = canonicalMeta;
		registry.breakerGeometry = (rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition) ?? null;
	} else if (canonicalMeta.kind === "switch") {
		registry.switches[canonicalMeta.id] = {
			id: canonicalMeta.id as ElectricalCatalogTypes.SwitchTypeId,
			name: canonicalMeta.name,
			codeName: canonicalMeta.codeName ?? canonicalMeta.name,
			description: canonicalMeta.description,
			price: canonicalMeta.price,
			lidName: canonicalMeta.lidName ?? "Switch Lid",
			terminals: canonicalMeta.terminals ?? [],
			hasRightRocker: Boolean(canonicalMeta.hasRightRocker),
		};
		if (rawGeo) {
			registry.switchGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		}
	} else if (canonicalMeta.kind === "lamp_base") {
		registry.lampBases[canonicalMeta.id] = {
			id: canonicalMeta.id as ElectricalCatalogTypes.LampBaseTypeId,
			name: canonicalMeta.name,
			description: canonicalMeta.description,
			price: canonicalMeta.price,
			lidName: canonicalMeta.lidName ?? "Lamp Cover",
			isConductiveChassis: Boolean(canonicalMeta.isConductiveChassis),
			terminals: canonicalMeta.terminals ?? [],
			mountSurface: canonicalMeta.mountSurface ?? "wall_or_ceiling",
		};
		if (rawGeo) {
			registry.lampBaseGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		}
	} else if (canonicalMeta.kind === "outlet") {
		registry.outlets[canonicalMeta.id] = {
			id: canonicalMeta.id as ElectricalCatalogTypes.OutletTypeId,
			name: canonicalMeta.name,
			codeName: canonicalMeta.codeName ?? canonicalMeta.name,
			description: canonicalMeta.description,
			price: canonicalMeta.price,
			lidName: canonicalMeta.lidName ?? "Outlet Faceplate",
			ratedAmps: canonicalMeta.ratedAmps ?? 16,
			isConductiveChassis: Boolean(canonicalMeta.isConductiveChassis),
			terminals: canonicalMeta.terminals ?? [],
		};
		if (rawGeo) {
			registry.outletGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		}
	} else if (canonicalMeta.kind === "appliance") {
		registry.appliances[canonicalMeta.id] = {
			id: canonicalMeta.id as ElectricalCatalogTypes.ApplianceTypeId,
			name: canonicalMeta.name,
			codeName: canonicalMeta.codeName ?? canonicalMeta.name,
			description: canonicalMeta.description,
			price: canonicalMeta.price,
			lidName: canonicalMeta.lidName ?? "Terminal Cover",
			watts: canonicalMeta.watts ?? 2000,
			ratedAmps: canonicalMeta.ratedAmps ?? 16,
			isConductiveChassis: canonicalMeta.isConductiveChassis ?? true,
			hasRockerSwitch: canonicalMeta.hasRockerSwitch ?? true,
			terminals: canonicalMeta.terminals ?? [],
		};
		if (rawGeo) {
			registry.applianceGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		}
	} else if (canonicalMeta.kind === "bulb") {
		registry.bulbs[canonicalMeta.id] = {
			id: canonicalMeta.id as ElectricalCatalogTypes.BulbTypeId,
			name: canonicalMeta.name,
			category: (canonicalMeta.category as "fragile" | "durable" | "hazardous") ?? "fragile",
			description: canonicalMeta.description,
			watts: canonicalMeta.watts ?? 60,
			price: canonicalMeta.price,
			colorHex: canonicalMeta.colorHex ?? "#ffbe6b",
			warmupSeconds: canonicalMeta.warmupSeconds ?? 0.2,
			maxOvervoltageRatio: canonicalMeta.maxOvervoltageRatio ?? 1.25,
		};
		if (rawGeo) {
			registry.bulbGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.BulbGeometryDefinition;
		}
	} else if (canonicalMeta.kind === "prop") {
		registry.props[canonicalMeta.id] = {
			id: canonicalMeta.id,
			name: canonicalMeta.name,
			codeName: canonicalMeta.codeName ?? canonicalMeta.name,
			description: canonicalMeta.description,
			price: canonicalMeta.price,
			category:
				canonicalMeta.category === "exterior" ||
				canonicalMeta.category === "interior" ||
				canonicalMeta.category === "utility" ||
				canonicalMeta.category === "foliage"
					? canonicalMeta.category
					: "exterior",
			interactable: canonicalMeta.interactable,
		};
		if (rawGeo) {
			registry.propGeometries[canonicalMeta.id] = rawGeo as PartCatalogLoaderTypes.FixtureGeometryDefinition;
		}
	}
}

export const PartCatalogLoader = {
	loadFromPartList(
		partPaths?: string[],
		includeCustom = true,
	): PartCatalogLoaderTypes.LoadedPartRegistry {
		const snapshot = ContentRepositoryLoader.getStoreSnapshot();
		const registry: PartCatalogLoaderTypes.LoadedPartRegistry = {
			partPathsScanned: [],
			partMetas: {},
			breakerMeta: null,
			breakerGeometry: null,
			switches: {},
			switchGeometries: {},
			lampBases: {},
			lampBaseGeometries: {},
			outlets: {},
			outletGeometries: {},
			appliances: {},
			applianceGeometries: {},
			bulbs: {},
			bulbGeometries: {},
			props: {},
			propGeometries: {},
		};

		const filterSet = partPaths ? new Set(partPaths) : null;
		for (const entry of Object.values(snapshot.parts)) {
			if (filterSet && !filterSet.has(entry.relativePath)) {
				continue;
			}
			registry.partPathsScanned.push(entry.relativePath);
			registerPartIntoRegistry(registry, entry.meta, entry.geometry);
		}

		if (includeCustom && !partPaths) {
			const customBundle = DeveloperContentStore.loadBundle();
			for (const custom of Object.values(customBundle.parts)) {
				const localId = PackageIdResolver.getLocalId(snapshot.defaultPackageId, custom.meta.id);
				registerPartIntoRegistry(
					registry,
					{ ...custom.meta, id: localId },
					custom.geometry,
				);
			}
		}

		return registry;
	},
};
