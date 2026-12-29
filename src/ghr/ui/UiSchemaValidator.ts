import { ContentManifestTypes } from "../content/ContentManifestTypes";
import { UiDefinitionTypes } from "./UiDefinitionTypes";

const VALID_MODES = new Set<UiDefinitionTypes.UiWindowMode>(["fullScreen", "dialog", "frame"]);
const VALID_LAYOUTS = new Set<UiDefinitionTypes.UiLayoutMode>(["flow", "local", "global"]);
const VALID_DIRECTIONS = new Set<UiDefinitionTypes.UiFlowDirection>(["down", "up", "right", "left"]);
const VALID_ANCHORS = new Set<UiDefinitionTypes.UiAnchor>([
	"topLeft",
	"topCenter",
	"topRight",
	"middleLeft",
	"center",
	"middleRight",
	"bottomLeft",
	"bottomCenter",
	"bottomRight",
]);

function validateElement(
	raw: unknown,
	path: string,
	errors: string[],
): UiDefinitionTypes.UiElement | null {
	if (!raw || typeof raw !== "object") {
		errors.push(`${path}: element must be a JSON object.`);
		return null;
	}
	const obj = raw as Record<string, unknown>;
	if (typeof obj.type !== "string" || !obj.type.startsWith("samsoft.ghr.UI")) {
		errors.push(`${path}: invalid or missing UI element type "${String(obj.type)}".`);
		return null;
	}
	if (obj.type === "samsoft.ghr.UIContainer") {
		const rawChildren = Array.isArray(obj.children) ? obj.children : [];
		const children: UiDefinitionTypes.UiElement[] = [];
		for (let i = 0; i < rawChildren.length; i++) {
			const child = validateElement(rawChildren[i], `${path}.children[${i}]`, errors);
			if (child) children.push(child);
		}
		return {
			...(obj as unknown as UiDefinitionTypes.UiContainerElement),
			children,
		};
	}
	return obj as unknown as UiDefinitionTypes.UiElement;
}

export const UiSchemaValidator = {
	validateUiCollection(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<UiDefinitionTypes.UiCollectionJson> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["UICollection must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.UICollection") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.UICollection".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("UICollection requires a non-empty string id.");
		}
		const uiFilePaths = Array.isArray(obj.uiFilePaths)
			? obj.uiFilePaths.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
			: null;
		if (!uiFilePaths) {
			errors.push("UICollection requires a uiFilePaths string array.");
		}
		if (errors.length > 0 || !uiFilePaths) {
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

	validateUiDefinition(
		raw: unknown,
	): ContentManifestTypes.ManifestValidationResult<UiDefinitionTypes.UiDefinition> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const obj = raw as Record<string, unknown> | null;
		if (!obj || typeof obj !== "object") {
			return { ok: false, errors: ["UI definition must be a JSON object."], warnings };
		}
		if (obj.type !== "samsoft.ghr.UI") {
			errors.push(`Invalid type "${String(obj.type)}": expected "samsoft.ghr.UI".`);
		}
		if (typeof obj.id !== "string" || !obj.id.trim()) {
			errors.push("UI definition requires a non-empty string id.");
		}
		const modeRaw = typeof obj.mode === "string" ? obj.mode : "frame";
		if (!VALID_MODES.has(modeRaw as UiDefinitionTypes.UiWindowMode)) {
			errors.push(`Invalid UI mode "${modeRaw}". Expected fullScreen, dialog, or frame.`);
		}
		if (obj.layoutMode !== undefined && !VALID_LAYOUTS.has(obj.layoutMode as UiDefinitionTypes.UiLayoutMode)) {
			warnings.push(`Unknown layoutMode "${String(obj.layoutMode)}"; defaulting to flow.`);
		}
		if (
			obj.flowDirection !== undefined &&
			!VALID_DIRECTIONS.has(obj.flowDirection as UiDefinitionTypes.UiFlowDirection)
		) {
			warnings.push(`Unknown flowDirection "${String(obj.flowDirection)}"; defaulting to down.`);
		}
		if (obj.anchor !== undefined && !VALID_ANCHORS.has(obj.anchor as UiDefinitionTypes.UiAnchor)) {
			warnings.push(`Unknown anchor "${String(obj.anchor)}"; defaulting to topLeft.`);
		}

		const rawChildren = Array.isArray(obj.children) ? obj.children : [];
		const children: UiDefinitionTypes.UiElement[] = [];
		for (let i = 0; i < rawChildren.length; i++) {
			const child = validateElement(rawChildren[i], `children[${i}]`, errors);
			if (child) children.push(child);
		}

		if (errors.length > 0) {
			return { ok: false, errors, warnings };
		}

		const normalized: UiDefinitionTypes.UiDefinition = {
			...(obj as unknown as UiDefinitionTypes.UiDefinition),
			type: "samsoft.ghr.UI",
			id: String(obj.id).trim(),
			mode: VALID_MODES.has(modeRaw as UiDefinitionTypes.UiWindowMode)
				? (modeRaw as UiDefinitionTypes.UiWindowMode)
				: "frame",
			layoutMode: VALID_LAYOUTS.has(obj.layoutMode as UiDefinitionTypes.UiLayoutMode)
				? (obj.layoutMode as UiDefinitionTypes.UiLayoutMode)
				: "flow",
			flowDirection: VALID_DIRECTIONS.has(obj.flowDirection as UiDefinitionTypes.UiFlowDirection)
				? (obj.flowDirection as UiDefinitionTypes.UiFlowDirection)
				: "down",
			anchor: VALID_ANCHORS.has(obj.anchor as UiDefinitionTypes.UiAnchor)
				? (obj.anchor as UiDefinitionTypes.UiAnchor)
				: undefined,
			children,
		};
		return { ok: true, data: normalized, errors: [], warnings };
	},
};
