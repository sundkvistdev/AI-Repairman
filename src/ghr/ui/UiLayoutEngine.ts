import { UiDefinitionTypes } from "./UiDefinitionTypes";

export type SignalLookupFn = (key: string) => number | boolean | string | undefined;

const TEMPLATE_REGEX = /\{\{([@a-zA-Z0-9_.:-]+)\}\}/g;

function formatDimensionAxis(axis: UiDefinitionTypes.UiSizeAxis | undefined): string | undefined {
	if (axis === undefined) return undefined;
	if (axis === "auto") return "auto";
	if (axis === "fit") return "fit-content";
	if (typeof axis === "number") {
		if (axis >= 0 && axis <= 1) {
			return `${Number((axis * 100).toFixed(4))}%`;
		}
		return `${axis}px`;
	}
	return String(axis);
}

function formatSpacingValue(val: string | number | undefined): string | undefined {
	if (val === undefined) return undefined;
	if (typeof val === "number") {
		return `${val}px`;
	}
	return val;
}

function mapAlign(align: UiDefinitionTypes.UiAlignItems | undefined): string | undefined {
	switch (align) {
		case "start":
			return "flex-start";
		case "end":
			return "flex-end";
		case "center":
			return "center";
		case "stretch":
			return "stretch";
		case "baseline":
			return "baseline";
		default:
			return undefined;
	}
}

function mapJustify(justify: UiDefinitionTypes.UiJustifyContent | undefined): string | undefined {
	switch (justify) {
		case "start":
			return "flex-start";
		case "end":
			return "flex-end";
		case "center":
			return "center";
		case "between":
			return "space-between";
		case "around":
			return "space-around";
		case "evenly":
			return "space-evenly";
		default:
			return undefined;
	}
}

function mapFlowDirection(dir: UiDefinitionTypes.UiFlowDirection | undefined): string {
	switch (dir) {
		case "up":
			return "column-reverse";
		case "right":
			return "row";
		case "left":
			return "row-reverse";
		case "down":
		default:
			return "column";
	}
}

export const UiLayoutEngine = {
	formatDimensionAxis,
	formatSpacingValue,

	resolveRootPlacementStyles(def: UiDefinitionTypes.UiDefinition): Record<string, string> {
		const out: Record<string, string> = {};
		const mode = def.mode;
		const pointerEvents = def.pointerEvents === "boxNone" ? "none" : (def.pointerEvents ?? "auto");
		out.pointerEvents = pointerEvents;
		if (def.layerOrder !== undefined) {
			out.zIndex = String(def.layerOrder);
		}

		if (mode === "fullScreen") {
			out.position = "absolute";
			out.inset = "0";
			out.width = "100%";
			out.height = "100%";
			return out;
		}

		out.position = "absolute";
		const w = formatDimensionAxis(def.size?.[0]);
		const h = formatDimensionAxis(def.size?.[1]);
		if (w) out.width = w;
		if (h) out.height = h;

		const anchor = def.anchor ?? (mode === "dialog" ? "center" : "topLeft");
		const px = def.position?.[0];
		const py = def.position?.[1];

		if (px !== undefined || py !== undefined) {
			const normX = px ?? 0;
			const normY = py ?? 0;
			out.left = `${Number((normX * 100).toFixed(4))}%`;
			out.top = `${Number((normY * 100).toFixed(4))}%`;
			const tx =
				anchor.endsWith("Center") || anchor === "center"
					? "-50%"
					: anchor.endsWith("Right")
						? "-100%"
						: "0%";
			const ty = anchor.startsWith("middle") || anchor === "center"
				? "-50%"
				: anchor.startsWith("bottom")
					? "-100%"
					: "0%";
			if (tx !== "0%" || ty !== "0%") {
				out.transform = `translate(${tx}, ${ty})`;
			}
			return out;
		}

		switch (anchor) {
			case "topCenter":
				out.top = "12px";
				out.left = "50%";
				out.transform = "translateX(-50%)";
				break;
			case "topRight":
				out.top = "12px";
				out.right = "12px";
				break;
			case "middleLeft":
				out.top = "50%";
				out.left = "12px";
				out.transform = "translateY(-50%)";
				break;
			case "center":
				out.top = "50%";
				out.left = "50%";
				out.transform = "translate(-50%, -50%)";
				break;
			case "middleRight":
				out.top = "50%";
				out.right = "12px";
				out.transform = "translateY(-50%)";
				break;
			case "bottomLeft":
				out.bottom = "12px";
				out.left = "12px";
				break;
			case "bottomCenter":
				out.bottom = "12px";
				out.left = "50%";
				out.transform = "translateX(-50%)";
				break;
			case "bottomRight":
				out.bottom = "12px";
				out.right = "12px";
				break;
			case "topLeft":
			default:
				out.top = "0";
				out.left = "0";
				break;
		}
		return out;
	},

	resolveContainerStyles(
		node: {
			type?: string;
			layoutMode?: UiDefinitionTypes.UiLayoutMode;
			flowDirection?: UiDefinitionTypes.UiFlowDirection;
			alignItems?: UiDefinitionTypes.UiAlignItems;
			justifyContent?: UiDefinitionTypes.UiJustifyContent;
			wrap?: boolean;
			gap?: string | number;
			padding?: string | number;
			size?: [UiDefinitionTypes.UiSizeAxis, UiDefinitionTypes.UiSizeAxis];
			flexGrow?: number;
		},
		parentLayoutMode: UiDefinitionTypes.UiLayoutMode = "flow",
		nodePosition?: [number, number],
		nodeAnchor?: UiDefinitionTypes.UiAnchor,
	): Record<string, string> {
		const out: Record<string, string> = {};
		const isContainer =
			node.type === "samsoft.ghr.UIContainer" ||
			node.layoutMode !== undefined ||
			node.flowDirection !== undefined;
		const layoutMode = node.layoutMode ?? "flow";

		if (parentLayoutMode === "local" || parentLayoutMode === "global") {
			out.position = parentLayoutMode === "global" ? "fixed" : "absolute";
			if (nodePosition) {
				out.left = `${Number((nodePosition[0] * 100).toFixed(4))}%`;
				out.top = `${Number((nodePosition[1] * 100).toFixed(4))}%`;
			}
			const anchor = nodeAnchor ?? "topLeft";
			const tx =
				anchor.endsWith("Center") || anchor === "center"
					? "-50%"
					: anchor.endsWith("Right")
						? "-100%"
						: "0%";
			const ty = anchor.startsWith("middle") || anchor === "center"
				? "-50%"
				: anchor.startsWith("bottom")
					? "-100%"
					: "0%";
			if (tx !== "0%" || ty !== "0%") {
				out.transform = `translate(${tx}, ${ty})`;
			}
		}

		if (isContainer && layoutMode === "flow") {
			out.display = "flex";
			out.flexDirection = mapFlowDirection(node.flowDirection);
			const align = mapAlign(node.alignItems);
			const justify = mapJustify(node.justifyContent);
			if (align) out.alignItems = align;
			if (justify) out.justifyContent = justify;
			if (node.wrap) out.flexWrap = "wrap";
		} else if (layoutMode !== "flow") {
			out.position = out.position || "relative";
		}

		const gap = formatSpacingValue(node.gap);
		const pad = formatSpacingValue(node.padding);
		const w = formatDimensionAxis(node.size?.[0]);
		const h = formatDimensionAxis(node.size?.[1]);
		if (gap) out.gap = gap;
		if (pad) out.padding = pad;
		if (w) out.width = w;
		if (h) out.height = h;
		if (node.flexGrow !== undefined) out.flex = `${node.flexGrow} 1 0%`;
		return out;
	},

	interpolateTemplate(
		raw: string,
		lookup: SignalLookupFn,
		resolveLang?: (value: string) => string,
	): string {
		const resolved = resolveLang ? resolveLang(raw) : raw;
		if (!resolved.includes("{{")) return resolved;
		return resolved.replace(TEMPLATE_REGEX, (_match, rawExpr: string) => {
			const expr = rawExpr.trim();
			const colonIdx = expr.indexOf(":");
			const key = colonIdx > 0 ? expr.slice(0, colonIdx) : expr;
			const fmt = colonIdx > 0 ? expr.slice(colonIdx + 1) : undefined;
			const val = lookup(key);
			if (val === undefined) return "--";
			if (fmt === "currency") {
				return `$${Number(val).toFixed(0)}`;
			}
			if (fmt === "fixed1") {
				return Number(val).toFixed(1);
			}
			if (fmt === "fixed2") {
				return Number(val).toFixed(2);
			}
			if (fmt === "boolOnOff") {
				return Boolean(val) ? "ON" : "OFF";
			}
			if (typeof val === "boolean") {
				return val ? "ON" : "OFF";
			}
			return String(val);
		});
	},

	evaluateSignalExpression(expr: string | undefined, lookup: SignalLookupFn): boolean {
		if (!expr || !expr.trim()) return true;
		const orParts = expr.split("||").map((p) => p.trim()).filter(Boolean);
		for (const orBranch of orParts) {
			const andParts = orBranch.split("&&").map((p) => p.trim()).filter(Boolean);
			let allTrue = true;
			for (const clause of andParts) {
				if (!UiLayoutEngine.evaluateSingleClause(clause, lookup)) {
					allTrue = false;
					break;
				}
			}
			if (allTrue) return true;
		}
		return false;
	},

	evaluateSingleClause(clause: string, lookup: SignalLookupFn): boolean {
		const trimmed = clause.trim();
		if (!trimmed) return true;
		if (trimmed.startsWith("!")) {
			const key = trimmed.slice(1).trim();
			return !UiLayoutEngine.toBool(lookup(key));
		}
		for (const op of ["==", "!=", ">=", "<=", ">", "<"] as const) {
			const idx = trimmed.indexOf(op);
			if (idx > 0) {
				const lhsKey = trimmed.slice(0, idx).trim();
				const rhsRaw = trimmed.slice(idx + op.length).trim();
				const actual = lookup(lhsKey);
				const rhs = UiLayoutEngine.parseLiteral(rhsRaw);
				switch (op) {
					case "==":
						return actual === rhs || String(actual ?? "") === String(rhs);
					case "!=":
						return actual !== rhs && String(actual ?? "") !== String(rhs);
					case ">":
						return Number(actual ?? 0) > Number(rhs);
					case ">=":
						return Number(actual ?? 0) >= Number(rhs);
					case "<":
						return Number(actual ?? 0) < Number(rhs);
					case "<=":
						return Number(actual ?? 0) <= Number(rhs);
				}
			}
		}
		return UiLayoutEngine.toBool(lookup(trimmed));
	},

	toBool(val: number | boolean | string | undefined): boolean {
		if (typeof val === "boolean") return val;
		if (typeof val === "number") return val !== 0;
		if (typeof val === "string") return val.length > 0 && val !== "false" && val !== "0";
		return false;
	},

	parseLiteral(raw: string): number | boolean | string {
		if (
			(raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
			(raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
		) {
			return raw.slice(1, -1);
		}
		if (raw === "true") return true;
		if (raw === "false") return false;
		if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
		return raw;
	},

	extractSignalDependencies(
		textOrExpr: string | undefined,
		resolveLang?: (value: string) => string,
	): string[] {
		if (!textOrExpr) return [];
		const resolved = resolveLang ? resolveLang(textOrExpr) : textOrExpr;
		const deps = new Set<string>();
		let m: RegExpExecArray | null;
		const re = /\{\{([@a-zA-Z0-9_.:-]+)\}\}/g;
		while ((m = re.exec(resolved)) !== null) {
			const expr = m[1].trim();
			const colonIdx = expr.indexOf(":");
			deps.add(colonIdx > 0 ? expr.slice(0, colonIdx) : expr);
		}
		if (!resolved.includes("{{")) {
			const clauses = resolved.split(/&&|\|\|/);
			for (const c of clauses) {
				let clean = c.trim();
				if (!clean) continue;
				if (clean.startsWith("!")) clean = clean.slice(1).trim();
				const opMatch = /^([@a-zA-Z0-9_.-]+)\s*(?:==|!=|>=|<=|>|<)/.exec(clean);
				if (opMatch) {
					deps.add(opMatch[1]);
				} else if (/^[@a-zA-Z0-9_.-]+$/.test(clean)) {
					deps.add(clean);
				}
			}
		}
		return Array.from(deps);
	},
};
