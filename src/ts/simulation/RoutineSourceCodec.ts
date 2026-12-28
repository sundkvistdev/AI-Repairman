import { RoutineBytecode } from "./RoutineBytecode";
import { RoutineSourceCodecTypes } from "./RoutineSourceCodecTypes";
import { RoutineSystemTypes } from "./RoutineSystemTypes";

function parseScalar(raw: string): RoutineSystemTypes.RoutineSignalValue {
	const t = raw.trim();
	if (
		(t.startsWith('"') && t.endsWith('"') && t.length >= 2) ||
		(t.startsWith("'") && t.endsWith("'") && t.length >= 2)
	) {
		try {
			return JSON.parse(t.startsWith("'") ? `"${t.slice(1, -1).replace(/"/g, '\\"')}"` : t);
		} catch {
			return t.slice(1, -1);
		}
	}
	if (t === "true") return true;
	if (t === "false") return false;
	if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
	return t;
}

export const RoutineSourceCodec = {
	parseHeader(rawSource: string): RoutineSourceCodecTypes.ParsedRoutHeader {
		const header: RoutineSourceCodecTypes.ParsedRoutHeader = {
			defaultSignals: {},
		};
		const lines = rawSource.split(/\r?\n/);
		for (const rawLine of lines) {
			const trimmed = rawLine.trim();
			if (!trimmed || trimmed.startsWith("//")) continue;
			if (trimmed.startsWith("#meta ")) {
				const rest = trimmed.slice(6).trim();
				const sp = rest.indexOf(" ");
				if (sp <= 0) continue;
				const key = rest.slice(0, sp).trim();
				const val = String(parseScalar(rest.slice(sp + 1)));
				if (key === "id") header.id = val;
				else if (key === "name") header.name = val;
				else if (key === "description") header.description = val;
				else if (key === "contextMode" && (val === "global" || val === "part_local")) {
					header.contextMode = val;
				} else if (key === "contextPartId") {
					header.contextPartId = val;
				} else if (key === "routineMode" && (val === "steps" || val === "bytecode")) {
					header.routineMode = val;
				}
			} else if (trimmed.startsWith("#default ")) {
				const rest = trimmed.slice(9).trim();
				const sp = rest.indexOf(" ");
				if (sp <= 0) continue;
				const sigKey = String(parseScalar(rest.slice(0, sp)));
				header.defaultSignals[sigKey] = parseScalar(rest.slice(sp + 1));
			}
		}
		return header;
	},

	parseRoutSource(
		rawSource: string,
		fallbackId: string,
		packageId?: string,
	): RoutineSystemTypes.SubroutineDefinition {
		const header = RoutineSourceCodec.parseHeader(rawSource);
		const bodyLines: string[] = [];
		for (const line of rawSource.split(/\r?\n/)) {
			const t = line.trim();
			if (t.startsWith("#meta ") || t.startsWith("#default ")) {
				continue;
			}
			bodyLines.push(line);
		}
		const cleanSource = bodyLines.join("\n").trim() + "\n";
		const id = header.id?.trim() || fallbackId;
		return {
			type: "samsoft.ghr.Routine",
			id,
			packageId,
			name: header.name?.trim() || id,
			description: header.description,
			contextMode: header.contextMode ?? "global",
			contextPartId: header.contextPartId,
			defaultSignals: Object.keys(header.defaultSignals).length > 0 ? header.defaultSignals : undefined,
			steps: [],
			routineMode: "bytecode",
			storageMode: "source",
			sourceCode: cleanSource,
			bytecodeB64: undefined,
		};
	},

	serializeToRoutSource(def: RoutineSystemTypes.SubroutineDefinition): string {
		const lines: string[] = [];
		lines.push(`#meta id ${JSON.stringify(def.id)}`);
		lines.push(`#meta name ${JSON.stringify(def.name || def.id)}`);
		if (def.description) {
			lines.push(`#meta description ${JSON.stringify(def.description)}`);
		}
		if (def.contextMode) {
			lines.push(`#meta contextMode ${def.contextMode}`);
		}
		if (def.contextPartId) {
			lines.push(`#meta contextPartId ${JSON.stringify(def.contextPartId)}`);
		}
		if (def.defaultSignals) {
			for (const [sigKey, sigVal] of Object.entries(def.defaultSignals)) {
				lines.push(`#default ${sigKey} ${typeof sigVal === "string" ? JSON.stringify(sigVal) : String(sigVal)}`);
			}
		}
		lines.push("");

		const rawBody =
			def.sourceCode && def.sourceCode.trim().length > 0
				? def.sourceCode
				: RoutineBytecode.transpileStepsToSource(def);
		const filteredBody = rawBody
			.split(/\r?\n/)
			.filter((l) => {
				const t = l.trim();
				return !t.startsWith("#meta ") && !t.startsWith("#default ");
			})
			.join("\n")
			.trim();
		lines.push(filteredBody);
		return lines.join("\n") + "\n";
	},

	normalizeExclusiveRoutineStorage(
		def: RoutineSystemTypes.SubroutineDefinition,
		targetMode: RoutineSystemTypes.RoutineStorageMode,
	): RoutineSystemTypes.SubroutineDefinition {
		const base: RoutineSystemTypes.SubroutineDefinition = {
			...def,
			type: "samsoft.ghr.Routine",
		};
		if (targetMode === "none") {
			return {
				...base,
				storageMode: "none",
				sourceCode: undefined,
				bytecodeB64: undefined,
				steps: [],
			};
		}
		if (targetMode === "bytecode") {
			let bytecodeB64 = base.bytecodeB64;
			if (!bytecodeB64) {
				const src =
					base.sourceCode && base.sourceCode.trim().length > 0
						? base.sourceCode
						: RoutineBytecode.transpileStepsToSource(base);
				const compiled = RoutineBytecode.compile(src, base.id, {
					id: base.id,
					name: base.name,
					description: base.description,
					contextMode: base.contextMode,
					contextPartId: base.contextPartId,
					defaultSignals: base.defaultSignals,
				});
				if (compiled.ok) {
					bytecodeB64 = compiled.bytecodeB64;
				}
			}
			return {
				...base,
				storageMode: "bytecode",
				routineMode: "bytecode",
				compileForExport: true,
				sourceCode: undefined,
				steps: [],
				bytecodeB64,
			};
		}
		// targetMode === "source"
		const sourceCode =
			base.sourceCode && base.sourceCode.trim().length > 0
				? base.sourceCode
				: RoutineBytecode.transpileStepsToSource(base);
		return {
			...base,
			storageMode: "source",
			compileForExport: false,
			sourceCode,
			bytecodeB64: undefined,
		};
	},
};
