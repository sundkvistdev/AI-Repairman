import { Crc32Utils } from "../../ts/storage/Crc32Utils";
import { RuntimeZipPackageTypes } from "../../ts/storage/RuntimeZipPackageTypes";
import { ContentManifestTypes } from "./ContentManifestTypes";
import { PackageIdResolver } from "./PackageIdResolver";

const LEGAL_CATEGORIES: readonly ContentManifestTypes.PackageCategory[] = [
	"Maps",
	"Parts",
	"Meshes",
	"Textures",
	"Materials",
	"Audio",
	"Missions",
	"Routines",
	"UIs",
	"Lang",
	"Other",
];

function trimVersionSegment(value: number): number {
	return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
}

function isValidSchemaTypeName(typeStr: unknown): typeStr is string {
	return typeof typeStr === "string" && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*\.[A-Z][A-Za-z0-9]*$/.test(typeStr);
}

export const ContentPackageSystem = {
	isValidSchemaTypeName,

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
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["gameConfig.json must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.GameConfiguration" && obj.type !== "ghr.GameConfiguration") {
			errors.push(
				`Invalid type "${String(obj.type)}": expected "samsoft.ghr.GameConfiguration".`,
			);
		} else if (obj.type === "ghr.GameConfiguration") {
			warnings.push(`Legacy type "ghr.GameConfiguration" detected; upgrade to "samsoft.ghr.GameConfiguration".`);
		}
		const gameDirectoryPath =
			typeof obj.gameDirectoryPath === "string" && obj.gameDirectoryPath
				? obj.gameDirectoryPath
				: typeof obj.gameDirectory === "string" && obj.gameDirectory
					? obj.gameDirectory
					: "";
		const gameManifestFilePath =
			typeof obj.gameManifestFilePath === "string" && obj.gameManifestFilePath
				? obj.gameManifestFilePath
				: typeof obj.gameManifest === "string" && obj.gameManifest
					? obj.gameManifest
					: "";
		if (!gameDirectoryPath) errors.push("Missing gameDirectoryPath.");
		if (!gameManifestFilePath) errors.push("Missing gameManifestFilePath.");
		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}
		return {
			ok: true,
			data: {
				...(obj as Record<string, unknown>),
				type: "samsoft.ghr.GameConfiguration",
				gameDirectoryPath,
				gameManifestFilePath,
			},
			errors: [],
			warnings,
		};
	},

	validateUiCollection(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.UiCollectionJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["UI collection must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.UICollection") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.UICollection".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("UICollection requires a package-local string id.");
		}
		const uiFilePaths = Array.isArray(obj.uiFilePaths)
			? obj.uiFilePaths.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
			: [];
		if (!Array.isArray(obj.uiFilePaths)) {
			errors.push("uiFilePaths must be an array of relative file paths.");
		}
		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.UICollection",
				id: String(obj.id).trim(),
				uiFilePaths,
			},
			errors: [],
			warnings,
		};
	},

	validateLanguageCollection(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.LanguageCollectionJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Language collection must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.LanguageCollection") {
			errors.push(
				`Invalid type "${String(obj.type)}": expected "samsoft.ghr.LanguageCollection".`,
			);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("LanguageCollection requires a package-local string id.");
		}
		const languageFilePaths = Array.isArray(obj.languageFilePaths)
			? obj.languageFilePaths.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
			: [];
		if (!Array.isArray(obj.languageFilePaths)) {
			errors.push("languageFilePaths must be an array of relative file paths.");
		}
		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.LanguageCollection",
				id: String(obj.id).trim(),
				defaultLocale:
					typeof obj.defaultLocale === "string" && obj.defaultLocale.trim()
						? obj.defaultLocale.trim().toLowerCase()
						: "en_us",
				languageFilePaths,
			},
			errors: [],
			warnings,
		};
	},

	validateLanguageFile(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.LanguageFileJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Language file must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.Language") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.Language".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("Language file requires a string id.");
		}
		if (typeof obj.locale !== "string" || !obj.locale.trim()) {
			errors.push("Language file requires a locale string.");
		}
		if (!obj.entries || typeof obj.entries !== "object" || Array.isArray(obj.entries)) {
			errors.push("Language file requires an entries object.");
		}
		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}
		const cleanEntries: Record<string, string> = {};
		for (const [k, v] of Object.entries(obj.entries as Record<string, unknown>)) {
			if (typeof v === "string") {
				cleanEntries[k] = v;
			} else {
				cleanEntries[k] = String(v ?? "");
			}
		}
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.Language",
				id: String(obj.id).trim(),
				locale: String(obj.locale).trim().toLowerCase(),
				name: typeof obj.name === "string" ? obj.name : undefined,
				entries: cleanEntries,
			},
			errors: [],
			warnings,
		};
	},

	validateGameManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.GameManifestJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Game manifest must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.Game" && obj.type !== "ghr.Game") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.Game".`);
		} else if (obj.type === "ghr.Game") {
			warnings.push(`Legacy type "ghr.Game" detected; upgrade to "samsoft.ghr.Game".`);
		}
		if (typeof obj.id !== "string" || !obj.id) errors.push("Missing id.");
		if (typeof obj.name !== "string" || !obj.name) errors.push("Missing name.");
		const contentDirectoryPath =
			typeof obj.contentDirectoryPath === "string" && obj.contentDirectoryPath
				? obj.contentDirectoryPath
				: typeof obj.contentDirectory === "string" && obj.contentDirectory
					? obj.contentDirectory
					: "";
		const contentManifestFilePath =
			typeof obj.contentManifestFilePath === "string" && obj.contentManifestFilePath
				? obj.contentManifestFilePath
				: typeof obj.contentManifest === "string" && obj.contentManifest
					? obj.contentManifest
					: "";
		if (!contentDirectoryPath) errors.push("Missing contentDirectoryPath.");
		if (!contentManifestFilePath) errors.push("Missing contentManifestFilePath.");
		if (errors.length > 0) return { ok: false, errors, warnings };
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.Game",
				id: String(obj.id),
				name: String(obj.name),
				description: typeof obj.description === "string" ? obj.description : "",
				author: typeof obj.author === "string" ? obj.author : "Samsoft",
				contentDirectoryPath,
				contentManifestFilePath,
			},
			errors: [],
			warnings,
		};
	},

	validateGameContentManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.GameContentManifestJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Game content manifest must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.GameContent" && obj.type !== "ghr.GameContent") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.GameContent".`);
		} else if (obj.type === "ghr.GameContent") {
			warnings.push(`Legacy type "ghr.GameContent" detected; upgrade to "samsoft.ghr.GameContent".`);
		}
		const contentDirectoryPaths = Array.isArray(obj.contentDirectoryPaths)
			? (obj.contentDirectoryPaths as string[])
			: Array.isArray(obj.contentDirectories)
				? (obj.contentDirectories as string[])
				: null;
		if (!contentDirectoryPaths) {
			errors.push("contentDirectoryPaths must be an array.");
		}
		const versionedContentFilePath =
			typeof obj.versionedContentFilePath === "string" && obj.versionedContentFilePath
				? obj.versionedContentFilePath
				: typeof obj.contentDirectoryVersionedContentFile === "string" && obj.contentDirectoryVersionedContentFile
					? obj.contentDirectoryVersionedContentFile
					: "";
		if (!versionedContentFilePath) {
			errors.push("Missing versionedContentFilePath.");
		}
		if (errors.length > 0 || !contentDirectoryPaths) return { ok: false, errors, warnings };
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.GameContent",
				contentDirectoryPaths,
				versionedContentFilePath,
			},
			errors: [],
			warnings,
		};
	},

	validateVersionedContentManifest(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.VersionedContentManifestJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Versioned content manifest must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.VersionedContent" && obj.type !== "ghr.VersionedContent") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.VersionedContent".`);
		} else if (obj.type === "ghr.VersionedContent") {
			warnings.push(`Legacy type "ghr.VersionedContent" detected; upgrade to "samsoft.ghr.VersionedContent".`);
		}
		const dirs = Array.isArray(obj.contentVersionDirectoryPaths)
			? (obj.contentVersionDirectoryPaths as string[])
			: Array.isArray(obj.contentVersionDirectories)
				? (obj.contentVersionDirectories as string[])
				: Array.isArray(obj.contentDirectories)
					? (obj.contentDirectories as string[])
					: null;
		if (!dirs) {
			errors.push("Missing contentVersionDirectoryPaths array.");
		}
		const contentManifestFilePath =
			typeof obj.contentManifestFilePath === "string" && obj.contentManifestFilePath
				? obj.contentManifestFilePath
				: typeof obj.contentDirectoryManifest === "string" && obj.contentDirectoryManifest
					? obj.contentDirectoryManifest
					: "index.json";
		if (errors.length > 0 || !dirs) return { ok: false, errors, warnings };
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.VersionedContent",
				contentVersionDirectoryPaths: dirs,
				contentManifestFilePath,
			},
			errors: [],
			warnings,
		};
	},

	getOrderedVersionDirectories(v: ContentManifestTypes.VersionedContentManifestJson): string[] {
		const rawDirs =
			v.contentVersionDirectoryPaths ?? v.contentVersionDirectories ?? v.contentDirectories ?? [];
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
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.Content".`);
		} else if (obj.type === "ghr.Content") {
			warnings.push(`Legacy type "ghr.Content" detected; upgrade to "samsoft.ghr.Content".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) errors.push("Missing package id.");
		if (typeof obj.name !== "string" || !obj.name.trim()) warnings.push("Missing package name; defaulting to id.");
		if (typeof obj.version !== "string" || !obj.version.trim()) warnings.push("Missing version; defaulting to 1.0.0.");

		const contentFilePaths = Array.isArray(obj.contentFilePaths)
			? (obj.contentFilePaths as string[])
			: Array.isArray(obj.contentFiles)
				? (obj.contentFiles as string[])
				: null;
		if (!contentFilePaths) {
			errors.push("contentFilePaths must be an array.");
		}
		if (errors.length > 0 || !contentFilePaths) return { ok: false, errors, warnings };

		const normalizedId = obj.id === "ghr.content" ? "samsoft.ghr.content" : String(obj.id);
		if (obj.id === "ghr.content") {
			warnings.push(`Legacy package id "ghr.content" auto-mapped to "samsoft.ghr.content".`);
		}

		const normalized: ContentManifestTypes.ContentPackageManifestJson = {
			...(obj as unknown as ContentManifestTypes.ContentPackageManifestJson),
			type: "samsoft.ghr.Content",
			id: normalizedId,
			name: typeof obj.name === "string" && obj.name.trim() ? obj.name : normalizedId,
			version: typeof obj.version === "string" && obj.version.trim() ? obj.version : "1.0.0",
			kind: obj.kind === "replace" ? "replace" : "addon",
			checksumsFilePath:
				typeof obj.checksumsFilePath === "string"
					? obj.checksumsFilePath
					: contentFilePaths.find((f) => f.endsWith("checksums.json")) ?? "checksums.json",
			contentFilePaths,
			contentFiles: contentFilePaths,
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
			errors: ['Expected type "samsoft.ghr.ChecksumCollection" with a checksums object.'],
			warnings: [],
		};
	},

	validateRoutineCollection(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<ContentManifestTypes.RoutineCollectionJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["Routine collection must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.RoutineCollection") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.RoutineCollection".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("RoutineCollection requires a package-local string id.");
		}
		const sourceFilePaths = Array.isArray(obj.sourceFilePaths)
			? obj.sourceFilePaths.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
			: [];
		const compiledFilePaths = Array.isArray(obj.compiledFilePaths)
			? obj.compiledFilePaths.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
			: [];

		if (obj.sourceFilePaths !== undefined && !Array.isArray(obj.sourceFilePaths)) {
			errors.push("sourceFilePaths must be an array of relative file paths.");
		}
		if (obj.compiledFilePaths !== undefined && !Array.isArray(obj.compiledFilePaths)) {
			errors.push("compiledFilePaths must be an array of relative file paths.");
		}

		// Routines must be stored as EITHER source OR compiled binary (or neither), NEVER both.
		const sourceNames = new Set(sourceFilePaths.map((p) => PackageIdResolver.stripExtension(p)));
		for (const cp of compiledFilePaths) {
			const base = PackageIdResolver.stripExtension(cp);
			if (sourceNames.has(base)) {
				errors.push(
					`Routine "${base}" is listed in both sourceFilePaths and compiledFilePaths. Store routines as source OR binary, never both.`,
				);
			}
		}

		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}
		return {
			ok: true,
			data: {
				type: "samsoft.ghr.RoutineCollection",
				id: String(obj.id).trim(),
				sourceFilePaths,
				compiledFilePaths,
			},
			errors: [],
			warnings,
		};
	},

	buildChecksumCollection(
		entries: Record<string, Uint8Array>,
	): ContentManifestTypes.ChecksumCollectionJson {
		const checksums: Record<string, string> = {};
		const sortedKeys = Object.keys(entries).sort();
		for (const rawPath of sortedKeys) {
			const normalized = rawPath.replace(/^\/+/, "").replace(/\\/g, "/");
			if (normalized === "checksums.json") continue;
			checksums[normalized] = Crc32Utils.computeCrc32Hex(entries[rawPath]).toLowerCase();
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
		const contentFilePaths = Array.from(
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
		const normalizedId =
			legacy.id === "ghr.content"
				? "samsoft.ghr.content"
				: legacy.id || "samsoft.ghr.legacy_package";
		return {
			modern: {
				type: "samsoft.ghr.Content",
				id: normalizedId,
				name: legacy.name || normalizedId || "Legacy Content Package",
				description: legacy.description ?? "Upgraded from deprecated manifest.json format.",
				author: legacy.author ?? "Community",
				version: legacy.version ?? "1.0.0",
				kind: legacy.type === "replace" ? "replace" : "addon",
				checksumsFilePath: legacy.checksums ?? "checksums.json",
				contentFilePaths,
				contentFiles: contentFilePaths,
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
				`Deprecated manifest.json detected for "${normalizedId}"; auto-upgraded to samsoft.ghr.Content (index.json).`,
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
