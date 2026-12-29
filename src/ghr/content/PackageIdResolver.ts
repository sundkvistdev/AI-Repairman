import { PackageIdResolverTypes } from "./PackageIdResolverTypes";

export const PackageIdResolver = {
	stripExtension(filePath: string): string {
		const base = (filePath.split("/").pop() ?? filePath).trim();
		return base
			.replace(/\.(texture|material|mesh|sound|part|map|house|mission|routine|ui)\.json$/i, "")
			.replace(/\.(rout|rb|ghbc|obj|png|jpg|jpeg|webp|wav|ogg|mp3)$/i, "")
			.replace(/\.[^.]+$/i, "");
	},

	getLocalId(packageId: string, rawId: string): string {
		const cleanPkg = packageId.trim();
		const cleanId = rawId.trim();
		if (cleanPkg && cleanId.startsWith(`${cleanPkg}.`)) {
			return cleanId.slice(cleanPkg.length + 1);
		}
		return cleanId;
	},

	qualifyId(packageId: string, localOrQualifiedId: string): string {
		const cleanPkg = packageId.trim();
		const cleanId = localOrQualifiedId.trim();
		if (!cleanPkg) return cleanId;
		if (cleanId.startsWith(`${cleanPkg}.`)) {
			return cleanId;
		}
		return `${cleanPkg}.${cleanId}`;
	},

	parse(defaultPackageId: string, rawId: string): PackageIdResolverTypes.ResolvedIdParts {
		const cleanId = rawId.trim();
		const cleanPkg = defaultPackageId.trim();
		if (cleanPkg && cleanId.startsWith(`${cleanPkg}.`)) {
			return {
				packageId: cleanPkg,
				localId: cleanId.slice(cleanPkg.length + 1),
				qualifiedId: cleanId,
			};
		}
		const segs = cleanId.split(".");
		if (segs.length >= 3) {
			return {
				packageId: segs.slice(0, -1).join("."),
				localId: segs[segs.length - 1],
				qualifiedId: cleanId,
			};
		}
		return {
			packageId: cleanPkg || null,
			localId: cleanId,
			qualifiedId: cleanPkg ? `${cleanPkg}.${cleanId}` : cleanId,
		};
	},

	registerWithAliases<T>(
		targetMap: Record<string, T>,
		packageId: string,
		rawId: string,
		value: T,
		aliasMap?: Record<string, T>,
	): { localId: string; qualifiedId: string } {
		const localId = PackageIdResolver.getLocalId(packageId, rawId);
		const qualifiedId = PackageIdResolver.qualifyId(packageId, localId);
		targetMap[localId] = value;
		if (aliasMap) {
			aliasMap[qualifiedId] = value;
			aliasMap[localId] = value;
		}
		return { localId, qualifiedId };
	},

	lookup<T>(
		primaryMap: Record<string, T>,
		id: string | undefined,
		defaultPackageId = "samsoft.ghr.content",
		aliasMap?: Record<string, T>,
	): T | undefined {
		if (!id) return undefined;
		if (id in primaryMap) return primaryMap[id];
		if (aliasMap && id in aliasMap) return aliasMap[id];
		const local = PackageIdResolver.getLocalId(defaultPackageId, id);
		if (local in primaryMap) return primaryMap[local];
		const qualified = PackageIdResolver.qualifyId(defaultPackageId, id);
		if (aliasMap && qualified in aliasMap) return aliasMap[qualified];
		return undefined;
	},
};
