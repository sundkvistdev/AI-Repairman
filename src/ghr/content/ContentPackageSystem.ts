import { Crc32Utils } from "../../ts/storage/Crc32Utils";
import { RuntimeZipPackageTypes } from "../../ts/storage/RuntimeZipPackageTypes";
import { ContentManifestTypes } from "./ContentManifestTypes";

const LEGAL_CATEGORIES: readonly ContentManifestTypes.PackageCategory[] = [
	"Maps",
	"Parts",
	"Meshes",
	"Textures",
	"Materials",
	"Audio",
	"Missions",
	"Routines",
	"Other",
];

function trimVersionSegment(value: number): number {
	return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
}

export const ContentPackageSystem = {
	parseSemver(versionStr: string): ContentManifestTypes.ParsedSemver | null {
		const trimmed = versionStr.trim().replace(/\/+$/, "");
		const match = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(trimmed);
		if (!match) return null;
		return {
			major: trimVersionSegment(Number(match[1])),
			minor: trimVersionSegment(Number(match[2])),
			patch: trimVersionSegment(Number(match[3] ?? 0)),
			raw: trimmed,
		};
	},

	compareSemver(a: string, b: string): number {
		const pa = ContentPackageSystem.parseSemver(a);
		const pb = ContentPackageSystem.parseSemver(b);
		if (!pa || !pb) return a.localeCompare(b);
		if (pa.major !== pb.major) return pa.major - pb.major;
		if (pa.minor !== pb.minor) return pa.minor - pb.minor;
		return pa.patch - pb.patch;
	},

	/**
	 * Increments a major.minor.patch version enforcing the specification's <100 rollover rule:
	 * if incrementing a version part would reach >= 100, roll it over to 0 and carry into the next larger part.
	 */
	incrementSemver(
		currentVersion: string,
		changeKind: ContentManifestTypes.SemverChangeKind = "patch",
	): string {
		const parsed = ContentPackageSystem.parseSemver(currentVersion) ?? {
			major: 1,
			minor: 0,
			patch: 0,
			raw: "1.0.0",
		};
		let { major, minor, patch } = parsed;
		if (changeKind === "major") {
			major += 1;
			minor = 0;
			patch = 0;
		} else if (changeKind === "minor") {
			minor += 1;
			patch = 0;
			if (minor >= 100) {
				minor = 0;
				major += 1;
			}
		} else {
			patch += 1;
			if (patch >= 100) {
				patch = 0;
				minor += 1;
				if (minor >= 100) {
					minor = 0;
					major += 1;
				}
			}
		}
		return `${major}.${minor}.${patch}`;
	},

	validateGameConfiguration(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.GameConfigurationJson> {
		const errors: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["gameConfig.json must be a JSON object."], warnings: [] };
		}
		if (obj.type !== "ghr.GameConfiguration") {
			errors.push(`Invalid type "${String(obj.type)}": expected "ghr.GameConfiguration".`);
		}
		if (typeof obj.gameDirectory !== "string" || !obj.gameDirectory) {
			errors.push("Missing gameDirectory.");
		}
		if (typeof obj.gameManifest !== "string" || !obj.gameManifest) {
			errors.push("Missing gameManifest.");
		}
		if (errors.length > 0) {
			return { ok: false, errors, warnings: [] };
		}
		return {
			ok: true,
			data: obj as unknown as ContentManifestTypes.GameConfigurationJson,
			errors: [],
			warnings: [],
		};
	},

	validateGameManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.GameManifestJson> {
		const errors: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Game manifest must be a JSON object."], warnings: [] };
		}
		if (obj.type !== "samsoft.ghr.Game" && obj.type !== "ghr.Game") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.Game" or "ghr.Game".`);
		}
		if (typeof obj.id !== "string" || !obj.id) errors.push("Missing id.");
		if (typeof obj.name !== "string" || !obj.name) errors.push("Missing name.");
		if (typeof obj.contentDirectory !== "string" || !obj.contentDirectory) errors.push("Missing contentDirectory.");
		if (typeof obj.contentManifest !== "string" || !obj.contentManifest) errors.push("Missing contentManifest.");
		if (errors.length > 0) return { ok: false, errors, warnings: [] };
		return { ok: true, data: obj as unknown as ContentManifestTypes.GameManifestJson, errors: [], warnings: [] };
	},

	validateGameContentManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.GameContentManifestJson> {
		const errors: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Game content manifest must be a JSON object."], warnings: [] };
		}
		if (obj.type !== "ghr.GameContent") {
			errors.push(`Invalid type "${String(obj.type)}": expected "ghr.GameContent".`);
		}
		if (!Array.isArray(obj.contentDirectories)) {
			errors.push("contentDirectories must be an array.");
		}
		if (typeof obj.contentDirectoryVersionedContentFile !== "string") {
			errors.push("Missing contentDirectoryVersionedContentFile.");
		}
		if (errors.length > 0) return { ok: false, errors, warnings: [] };
		return {
			ok: true,
			data: obj as unknown as ContentManifestTypes.GameContentManifestJson,
			errors: [],
			warnings: [],
		};
	},

	validateVersionedContentManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.VersionedContentManifestJson> {
		const errors: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Versioned content manifest must be a JSON object."], warnings: [] };
		}
		if (obj.type !== "samsoft.ghr.VersionedContent" && obj.type !== "ghr.VersionedContent") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.VersionedContent".`);
		}
		const dirs = obj.contentVersionDirectories ?? obj.contentDirectories;
		if (!Array.isArray(dirs)) {
			errors.push("Missing contentVersionDirectories array.");
		}
		if (errors.length > 0) return { ok: false, errors, warnings: [] };
		return {
			ok: true,
			data: obj as unknown as ContentManifestTypes.VersionedContentManifestJson,
			errors: [],
			warnings: [],
		};
	},

	getOrderedVersionDirectories(v: ContentManifestTypes.VersionedContentManifestJson): string[] {
		const rawDirs = v.contentVersionDirectories ?? v.contentDirectories ?? [];
		return [...rawDirs].sort((a, b) =>
			ContentPackageSystem.compareSemver(a.replace(/\/+$/, ""), b.replace(/\/+$/, "")),
		);
	},

	validateContentPackageManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.ContentPackageManifestJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Package index.json must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.Content" && obj.type !== "ghr.Content") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.Content" or "ghr.Content".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) errors.push("Missing package id.");
		if (typeof obj.name !== "string" || !obj.name.trim()) warnings.push("Missing package name; defaulting to id.");
		if (typeof obj.version !== "string" || !obj.version.trim()) warnings.push("Missing version; defaulting to 1.0.0.");
		if (!Array.isArray(obj.contentFiles)) {
			errors.push("contentFiles must be an array.");
		}
		if (errors.length > 0) return { ok: false, errors, warnings };
		const normalized: ContentManifestTypes.ContentPackageManifestJson = {
			...(obj as unknown as ContentManifestTypes.ContentPackageManifestJson),
			name: typeof obj.name === "string" && obj.name.trim() ? obj.name : String(obj.id),
			version: typeof obj.version === "string" && obj.version.trim() ? obj.version : "1.0.0",
			kind: obj.kind === "replace" ? "replace" : "addon",
		};
		return { ok: true, data: normalized, errors: [], warnings };
	},

	validateChecksumCollection(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.ChecksumCollectionJson> {
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Checksums file must be a JSON object."], warnings: [] };
		}
		if (obj.type === "samsoft.ghr.ChecksumCollection" && obj.checksums && typeof obj.checksums === "object") {
			return {
				ok: true,
				data: obj as unknown as ContentManifestTypes.ChecksumCollectionJson,
				errors: [],
				warnings: [],
			};
		}
		// Legacy flat checksum record support
		const flat: Record<string, string> = {};
		let validFlat = true;
		for (const [k, v] of Object.entries(obj)) {
			if (typeof v !== "string") {
				validFlat = false;
				break;
			}
			flat[k] = v;
		}
		if (validFlat && Object.keys(flat).length > 0) {
			return {
				ok: true,
				data: { type: "samsoft.ghr.ChecksumCollection", checksums: flat },
				errors: [],
				warnings: ["Legacy un-typed checksum map detected; upgrade to samsoft.ghr.ChecksumCollection."],
			};
		}
		return {
			ok: false,
			errors: ["Expected type \"samsoft.ghr.ChecksumCollection\" with a checksums object."],
			warnings: [],
		};
	},

	buildChecksumCollection(
		entries: Record<string, Uint8Array>,
	): ContentManifestTypes.ChecksumCollectionJson {
		const checksums: Record<string, string> = {};
		for (const [rawPath, bytes] of Object.entries(entries)) {
			const normalized = rawPath.replace(/^\/+/, "").replace(/\\/g, "/");
			if (normalized === "checksums.json") continue;
			checksums[normalized] = Crc32Utils.computeCrc32Hex(bytes).toLowerCase();
		}
		return {
			type: "samsoft.ghr.ChecksumCollection",
			checksums,
		};
	},

	upgradeLegacyManifest(
		legacy: RuntimeZipPackageTypes.ModManifestJson,
		extraContentFiles: string[] = [],
	): {
		modern: ContentManifestTypes.ContentPackageManifestJson;
		warnings: string[];
	} {
		const contentFiles = Array.from(
			new Set([
				...(legacy.checksums ? [legacy.checksums] : ["checksums.json"]),
				...[
					legacy.textureList,
					legacy.materialList,
					legacy.meshList,
					legacy.audioList ?? legacy.soundList,
					legacy.partList,
					legacy.missionList,
					legacy.mapList ?? legacy.houseList,
					legacy.routineList ?? legacy.subroutineList,
					legacy.baseGameOverrides,
				].filter((v): v is string => typeof v === "string" && v.length > 0),
				...extraContentFiles,
			]),
		);
		return {
			modern: {
				type: "samsoft.ghr.Content",
				id: legacy.id || "samsoft.ghr.legacy_package",
				name: legacy.name || legacy.id || "Legacy Content Package",
				description: legacy.description ?? "Upgraded from deprecated manifest.json format.",
				author: legacy.author ?? "Community",
				version: legacy.version ?? "1.0.0",
				kind: legacy.type === "replace" ? "replace" : "addon",
				contentFiles,
				textureList: legacy.textureList,
				materialList: legacy.materialList,
				meshList: legacy.meshList,
				audioList: legacy.audioList ?? legacy.soundList,
				partList: legacy.partList,
				missionList: legacy.missionList,
				mapList: legacy.mapList ?? legacy.houseList,
				routineList: legacy.routineList ?? legacy.subroutineList,
				baseGameOverrides: legacy.baseGameOverrides,
			},
			warnings: [
				`Deprecated manifest.json detected for "${legacy.id || "package"}"; auto-upgraded to samsoft.ghr.Content (index.json).`,
			],
		};
	},

	/**
	 * Resolves ordered content packages into an effective item map.
	 * - "addon": adds items, shadows matching keys, or deletes/hides items shadowed by a blank definition ({ __blank: true } or { blank: true }).
	 * - "replace": entirely replaces the resolved view with ONLY the replacer package's items (cumulative within same package id versions).
	 */
	resolvePackageLayers(
		packages: ContentManifestTypes.PackageEntryRecord[],
	): ContentManifestTypes.ResolvedPackageView {
		const ordered = [...packages].sort((a, b) => {
			if (a.id === b.id) {
				return ContentPackageSystem.compareSemver(a.version, b.version);
			}
			return 0;
		});

		let items: Record<string, unknown> = {};
		const shadowedSet = new Set<string>();
		let replacedByPackageId: string | null = null;
		let activeReplacerId: string | null = null;

		for (const pkg of ordered) {
			if (pkg.kind === "replace" && activeReplacerId !== pkg.id) {
				items = {};
				shadowedSet.clear();
				replacedByPackageId = pkg.id;
				activeReplacerId = pkg.id;
			}
			for (const [key, val] of Object.entries(pkg.items)) {
				const isBlank =
					val === null ||
					(typeof val === "object" &&
						((val as { __blank?: boolean }).__blank === true ||
							(val as { blank?: boolean }).blank === true ||
							Object.keys(val as Record<string, unknown>).length === 0));
				if (isBlank) {
					delete items[key];
					shadowedSet.add(key);
				} else {
					shadowedSet.delete(key);
					items[key] = structuredClone(val);
				}
			}
		}

		return {
			items,
			shadowedIds: Array.from(shadowedSet),
			replacedByPackageId,
		};
	},

	validateSaveCategoryPath(
		expectedCategory: ContentManifestTypes.PackageCategory,
		rawPath: string,
	): { ok: boolean; normalizedPath: string; error?: string } {
		const cleaned = rawPath
			.trim()
			.replace(/\\/g, "/")
			.replace(/^\/+/, "")
			.replace(/\/+/g, "/");
		if (!cleaned) {
			return {
				ok: false,
				normalizedPath: "",
				error: `Enter a path inside ${expectedCategory}/ (for example: ${expectedCategory}/MyItem1).`,
			};
		}
		if (cleaned.includes("..")) {
			return {
				ok: false,
				normalizedPath: "",
				error: "Save paths cannot contain '..'.",
			};
		}
		const firstSeg = cleaned.split("/")[0];
		const matchedOther = LEGAL_CATEGORIES.find(
			(cat) => cat.toLowerCase() === firstSeg.toLowerCase() && cat !== expectedCategory,
		);
		if (matchedOther) {
			return {
				ok: false,
				normalizedPath: "",
				error: `Cannot save a "${expectedCategory}" asset inside the "${matchedOther}/" category.`,
			};
		}
		const finalPath =
			firstSeg.toLowerCase() === expectedCategory.toLowerCase()
				? `${expectedCategory}/${cleaned.slice(firstSeg.length + 1)}`
				: `${expectedCategory}/${cleaned}`;
		if (finalPath.endsWith("/")) {
			return {
				ok: false,
				normalizedPath: "",
				error: `Specify an asset name under ${expectedCategory}/.`,
			};
		}
		return { ok: true, normalizedPath: finalPath };
	},
};
