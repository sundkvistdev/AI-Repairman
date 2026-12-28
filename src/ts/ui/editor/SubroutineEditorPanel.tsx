import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { HouseLoader } from "../../simulation/HouseLoader";
import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../../simulation/RoutineSourceCodec";
import { RoutineSystem } from "../../simulation/RoutineSystem";
import { RoutineSystemTypes } from "../../simulation/RoutineSystemTypes";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { SoundEngine } from "../../audio/SoundEngine";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { ComboAutocomplete } from "./EditorUiPrimitives";
import { ResizableSplitPane } from "./ResizableSplitPane";
import { RoutineCodeEditor } from "./RoutineCodeEditor";
import {
	ArrowDown,
	ArrowUp,
	Code2,
	Copy,
	Cpu,
	Play,
	Plus,
	Save,
	Trash2,
	Volume2,
	Workflow,
} from "lucide-react";

export interface SubroutineEditorPanelProps {
	onRoutineSaved?: (routineId: string) => void;
	isActive?: boolean;
	history?: EditorHistoryManager;
	bridgeRef?: React.MutableRefObject<StudioBridgeTypes.StudioWorkspaceHandle | null>;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
}

const STEP_CATEGORIES: Array<{
	label: string;
	steps: RoutineSystemTypes.RoutineStep["type"][];
}> = [
	{
		label: "Transform",
		steps: [
			"rotate_object",
			"move_object",
			"scale_object",
			"set_object_visible",
			"set_subpart_signal",
			"set_light_state",
			"set_material_prop",
			"set_time_of_day",
		],
	},
	{
		label: "Signals",
		steps: [
			"set_signal",
			"toggle_signal",
			"set_component_prop",
			"math_op",
			"lerp_value",
			"string_op",
			"random",
			"read_solver",
		],
	},
	{
		label: "Electrical",
		steps: ["set_breaker", "toggle_fixture_switch", "play_sound", "stop_sound", "spawn_fx"],
	},
	{
		label: "Flow & UI",
		steps: [
			"if",
			"switch_case",
			"repeat",
			"while_loop",
			"wait",
			"set_timer",
			"cancel_timer",
			"emit_event",
			"call_subroutine",
			"context_message",
			"hint",
			"log_debug",
		],
	},
	{
		label: "Gameplay",
		steps: [
			"give_cash",
			"give_item",
			"complete_task",
			"camera_fx",
			"open_ui",
			"start_grandma_inspection",
			"teleport_player",
		],
	},
];

function parseSignalInput(raw: string): RoutineSystemTypes.RoutineSignalValue {
	const trimmed = raw.trim();
	if (trimmed === "true") return true;
	if (trimmed === "false") return false;
	if (trimmed !== "" && !Number.isNaN(Number(trimmed))) {
		return Number(trimmed);
	}
	return raw;
}

function createDefaultStep(
	kind: RoutineSystemTypes.RoutineStep["type"],
	contextMode: RoutineSystemTypes.RoutineContextMode = "global",
): RoutineSystemTypes.RoutineStep {
	const defaultTarget = contextMode === "part_local" ? "@self" : "prop_street_light";
	switch (kind) {
		case "rotate_object":
			return { type: "rotate_object", targetId: contextMode === "part_local" ? "@self" : "front_door", rotDeg: [0, 90, 0], mode: "set" };
		case "move_object":
			return { type: "move_object", targetId: defaultTarget, pos: [0, 0.2, 0], mode: "add" };
		case "set_object_visible":
			return { type: "set_object_visible", targetId: defaultTarget, visible: true };
		case "set_signal":
			return { type: "set_signal", signal: "is_on", value: true, scope: "auto" };
		case "toggle_signal":
			return { type: "toggle_signal", signal: "is_on", scope: "auto" };
		case "math_op":
			return { type: "math_op", signal: "use_count", op: "add", value: 1, scope: "auto" };
		case "random":
			return { type: "random", signal: "roll", min: 1, max: 10, integer: true, scope: "auto" };
		case "read_solver":
			return { type: "read_solver", query: "total_watts", storeSignal: "live_watts", scope: "auto" };
		case "repeat":
			return { type: "repeat", count: 3, routineId: "" };
		case "wait":
			return { type: "wait", durationSec: 1.5, thenRoutine: "" };
		case "toggle_fixture_switch":
			return { type: "toggle_fixture_switch", fixtureId: "sw_vestibule", rocker: "left" };
		case "set_breaker":
			return { type: "set_breaker", on: true };
		case "set_subpart_signal":
			return { type: "set_subpart_signal", targetId: defaultTarget, signal: "is_on", value: true, scope: "auto" };
		case "set_component_prop":
			return {
				type: "set_component_prop",
				targetId: defaultTarget,
				component: "Light",
				property: "intensity",
				value: 2.5,
				scope: "auto",
			};
		case "play_sound":
			return { type: "play_sound", soundId: "switch_on" };
		case "spawn_fx":
			return { type: "spawn_fx", fxKind: "sparks", targetId: defaultTarget };
		case "set_time_of_day":
			return { type: "set_time_of_day", mode: "toggle" };
		case "give_cash":
			return { type: "give_cash", amount: 25, reason: "Inspection bonus" };
		case "give_item":
			return { type: "give_item", kind: "bulb", itemId: "incandescent_60", quantity: 1 };
		case "open_ui":
			return { type: "open_ui", screen: "shop" };
		case "start_grandma_inspection":
			return { type: "start_grandma_inspection" };
		case "teleport_player":
			return { type: "teleport_player", pos: [0, 0, 8.5] };
		case "if":
			return {
				type: "if",
				signal: "is_on",
				operator: "==",
				operand: true,
				scope: "auto",
				thenRoutine: "",
				elseRoutine: "",
			};
		case "call_subroutine":
			return { type: "call_subroutine", routineId: "safety_notice" };
		case "context_message":
			return {
				type: "context_message",
				title: "Inspector Note",
				message: "Power load is {{live_watts}}W.",
				buttonLabel: "Understood",
			};
		case "hint":
			return { type: "hint", message: "Check voltage before touching terminals.", timeoutSec: 4 };
		case "scale_object":
			return { type: "scale_object", targetId: defaultTarget, scale: [1, 1, 1], mode: "set" };
		case "lerp_value":
			return { type: "lerp_value", signal: "lerp_out", from: 0, to: 1, t: 0.5, scope: "auto" };
		case "string_op":
			return { type: "string_op", signal: "label_text", op: "upper", scope: "auto" };
		case "set_light_state":
			return { type: "set_light_state", targetId: defaultTarget, enabled: true, colorHex: "#ffdd88", intensity: 2.5 };
		case "set_material_prop":
			return { type: "set_material_prop", targetId: defaultTarget, property: "color", value: "#ff8844" };
		case "emit_event":
			return { type: "emit_event", eventName: "custom_event", payload: true };
		case "set_timer":
			return { type: "set_timer", timerId: "timer_1", intervalSec: 1.0, routineId: "", repeat: false };
		case "cancel_timer":
			return { type: "cancel_timer", timerId: "timer_1" };
		case "stop_sound":
			return { type: "stop_sound", soundId: "" };
		case "camera_fx":
			return { type: "camera_fx", fxKind: "shake", intensity: 0.4, durationSec: 0.35 };
		case "while_loop":
			return { type: "while_loop", signal: "counter", operator: "<", operand: 5, maxIterations: 32, routineId: "" };
		case "switch_case":
			return { type: "switch_case", signal: "mode", scope: "auto", cases: [{ value: "a", routineId: "" }], defaultRoutine: "" };
		case "complete_task":
			return { type: "complete_task", taskId: "task_vestibule" };
		case "log_debug":
			return { type: "log_debug", message: "Debug: {{is_on}}", channel: "info" };
	}
}

export const SubroutineEditorPanel: React.FC<SubroutineEditorPanelProps> = ({
	onRoutineSaved,
	isActive = true,
	history,
	bridgeRef,
	onStatusChange,
}) => {
	const [routines, setRoutines] = useState<RoutineSystemTypes.SubroutineDefinition[]>(() =>
		new RoutineSystem().listRoutines(),
	);
	const [draft, setDraftRaw] = useState<RoutineSystemTypes.SubroutineDefinition>(() => {
		const initial = new RoutineSystem().listRoutines()[0];
		return (
			initial ?? {
				id: "custom_routine_1",
				name: "Custom Routine",
				description: "Interactable JSON subroutine",
				contextMode: "part_local",
				steps: [createDefaultStep("hint", "part_local")],
				isCustom: true,
			}
		);
	});
	const draftRef = useRef(draft);
	draftRef.current = draft;
	const historyRef = useRef(history);
	historyRef.current = history;

	const setDraft = (updater: React.SetStateAction<RoutineSystemTypes.SubroutineDefinition>) => {
		const prev = draftRef.current;
		const next = typeof updater === "function" ? updater(prev) : updater;
		draftRef.current = next;
		setDraftRaw(next);
	};

	const applyDraftChange = (
		label: string,
		updater: (prev: RoutineSystemTypes.SubroutineDefinition) => RoutineSystemTypes.SubroutineDefinition,
		mergeKey?: string,
	) => {
		const prev = draftRef.current;
		const next = updater(prev);
		if (next === prev) return;
		draftRef.current = next;
		setDraftRaw(next);
		const h = historyRef.current;
		if (h && !h.isReplaying()) {
			const before = prev;
			const after = next;
			h.push({
				tab: "routines",
				label,
				mergeKey,
				undo: () => {
					draftRef.current = before;
					setDraftRaw(before);
				},
				redo: () => {
					draftRef.current = after;
					setDraftRaw(after);
				},
			});
		}
	};

	const [editorMode, setEditorMode] = useState<"visual" | "code" | "json">(() => {
		const initial = draftRef.current;
		return initial &&
			initial.steps.length === 0 &&
			(initial.storageMode === "source" ||
				initial.storageMode === "bytecode" ||
				Boolean(initial.sourceCode) ||
				Boolean(initial.bytecodeB64))
			? "code"
			: "visual";
	});
	const [jsonText, setJsonText] = useState("");
	const [selectedStepIdx, setSelectedStepIdx] = useState<number | null>(null);
	const [statusMsg, setStatusMsg] = useState(
		"Author part-local (@self) or global routines with Visual Steps, Code/Bytecode VM, and live sandbox runner.",
	);

	// Sound preview helper
	const soundEngineRef = useRef<SoundEngine | null>(null);
	const previewSound = (soundId: string) => {
		if (!soundEngineRef.current) {
			soundEngineRef.current = new SoundEngine();
		}
		soundEngineRef.current.playSoundById(soundId);
	};

	// Sandbox tester state (supports separate local vs global signals + @self context target)
	const [sandboxGlobalSignals, setSandboxGlobalSignals] = useState<Record<string, RoutineSystemTypes.RoutineSignalValue>>({});
	const [sandboxLocalSignals, setSandboxLocalSignals] = useState<Record<string, RoutineSystemTypes.RoutineSignalValue>>({});
	const [simTargetInstance, setSimTargetInstance] = useState<string>("prop_street_light");
	const [sandboxLog, setSandboxLog] = useState<string[]>([]);
	const [previewHint, setPreviewHint] = useState<RoutineSystemTypes.ActiveHintMessage | null>(null);
	const [previewContextMsg, setPreviewContextMsg] = useState<RoutineSystemTypes.ActiveContextMessage | null>(null);
	const [newSigScope, setNewSigScope] = useState<"local" | "global">("local");
	const [newSigName, setNewSigName] = useState("is_on");
	const [newSigVal, setNewSigVal] = useState("true");

	// Autocomplete option catalogs
	const activeHouse = useMemo(() => {
		try {
			return HouseLoader.loadHouse();
		} catch {
			return null;
		}
	}, []);

	const partOptions = useMemo(() => EditorCatalogOptions.getCatalogItemOptions(), []);
	const targetOptions = useMemo(
		() => EditorCatalogOptions.getTargetIdOptions(activeHouse, draft.contextPartId),
		[activeHouse, draft.contextPartId],
	);
	const signalOptions = useMemo(
		() => EditorCatalogOptions.getSignalOptions(draft.contextPartId, draft),
		[draft.contextPartId, draft],
	);
	const routineOptions = useMemo(() => EditorCatalogOptions.getRoutineOptions(), [routines]);
	const soundOptions = useMemo(() => EditorCatalogOptions.getSoundOptions(), []);
	const fxOptions = useMemo(() => EditorCatalogOptions.getFxOptions(), []);
	const solverOptions = useMemo(() => EditorCatalogOptions.getSolverMetricOptions(), []);

	const customIds = useMemo(() => {
		const b = DeveloperContentStore.loadBundle();
		return new Set(Object.keys(b.routines ?? {}));
	}, [routines]);

	const refreshRoutines = (selectId?: string) => {
		const next = new RoutineSystem().listRoutines();
		setRoutines(next);
		if (selectId) {
			const match = next.find((r) => r.id === selectId);
			if (match) {
				setDraft(structuredClone(match));
			}
		}
	};

	const handleSelectRoutine = (r: RoutineSystemTypes.SubroutineDefinition) => {
		setDraft(structuredClone(r));
		setJsonText(JSON.stringify(r, null, "\t"));
		if (
			r.steps.length === 0 &&
			(r.storageMode === "source" ||
				r.storageMode === "bytecode" ||
				Boolean(r.sourceCode) ||
				Boolean(r.bytecodeB64))
		) {
			setEditorMode("code");
		} else {
			setEditorMode("visual");
		}
		setStatusMsg(`Loaded routine "${r.id}".`);
	};

	const handleNewRoutine = () => {
		const slug = `routine_${Date.now().toString(36).slice(-4)}`;
		const next: RoutineSystemTypes.SubroutineDefinition = {
			id: slug,
			name: "New Part-Local Subroutine",
			description: "Triggered by owning part/prop using @self.",
			contextMode: "part_local",
			contextPartId: "",
			steps: [
				createDefaultStep("toggle_signal", "part_local"),
				createDefaultStep("set_subpart_signal", "part_local"),
			],
			isCustom: true,
		};
		setDraft(next);
		setJsonText(JSON.stringify(next, null, "\t"));
		setEditorMode("visual");
		setStatusMsg(`Created draft "${slug}".`);
	};

	const handleCloneRoutine = () => {
		const slug = `${draft.id}_copy`;
		const cloned: RoutineSystemTypes.SubroutineDefinition = {
			...structuredClone(draft),
			id: slug,
			name: `${draft.name} (Copy)`,
			isCustom: true,
		};
		setDraft(cloned);
		setJsonText(JSON.stringify(cloned, null, "\t"));
		setStatusMsg(`Cloned "${draft.id}" into draft "${slug}".`);
	};

	const handleSave = () => {
		let toSave = draft;
		if (editorMode === "json") {
			try {
				const parsed = JSON.parse(jsonText) as RoutineSystemTypes.SubroutineDefinition;
				if (!parsed || typeof parsed.id !== "string" || !Array.isArray(parsed.steps)) {
					setStatusMsg("Invalid JSON: must include string id and steps array.");
					return;
				}
				toSave = parsed;
			} catch (err) {
				setStatusMsg(`JSON parse error: ${(err as Error).message}`);
				return;
			}
		} else if (editorMode === "code" && draft.sourceCode) {
			const compiled = RoutineBytecode.compile(draft.sourceCode, draft.id || "main", {
				id: draft.id,
				name: draft.name,
				description: draft.description,
				contextMode: draft.contextMode,
				contextPartId: draft.contextPartId,
				defaultSignals: draft.defaultSignals,
			});
			if (!compiled.ok) {
				setStatusMsg(
					`Bytecode compile failed: ${compiled.errors.map((e) => `L${e.line}: ${e.message}`).join("; ")}`,
				);
				return;
			}
			toSave = {
				...draft,
				routineMode: "bytecode",
				sourceCode: draft.sourceCode,
				bytecodeB64: compiled.bytecodeB64,
			};
		}

		const cleanId =
			toSave.id.trim().replace(/\s+/g, "_") || `routine_${Date.now().toString(36).slice(-4)}`;
		const wantMode: RoutineSystemTypes.RoutineStorageMode =
			toSave.storageMode === "none"
				? "none"
				: toSave.compileForExport || toSave.storageMode === "bytecode"
					? "bytecode"
					: "source";

		const exclusive = RoutineSourceCodec.normalizeExclusiveRoutineStorage(
			{
				...structuredClone(toSave),
				id: cleanId,
				name: toSave.name.trim() || cleanId,
				isCustom: true,
			},
			wantMode,
		);
		DeveloperContentStore.saveCustomRoutine({ ...exclusive, isCustom: true });
		refreshRoutines(cleanId);
		onRoutineSaved?.(cleanId);
		setStatusMsg(
			wantMode === "bytecode"
				? `Saved compiled binary routine "${cleanId}" (.rb · ${exclusive.bytecodeB64?.length ?? 0} B64 chars).`
				: wantMode === "none"
					? `Saved metadata-only routine "${cleanId}".`
					: `Saved source routine "${cleanId}" (.rout · ${toSave.steps.length} steps).`,
		);
	};

	const handleDelete = (id: string) => {
		DeveloperContentStore.deleteCustomRoutine(id);
		const updated = new RoutineSystem().listRoutines();
		setRoutines(updated);
		if (draft.id === id && updated[0]) {
			setDraft(structuredClone(updated[0]));
		}
		onRoutineSaved?.(id);
		setStatusMsg(`Deleted custom routine "${id}".`);
	};

	const updateStep = (idx: number, patch: Partial<RoutineSystemTypes.RoutineStep>) => {
		applyDraftChange(
			`Edit routine step #${idx + 1}`,
			(prev) => ({
				...prev,
				steps: prev.steps.map((st, i) =>
					i === idx ? ({ ...st, ...patch } as RoutineSystemTypes.RoutineStep) : st,
				),
			}),
			`routine:${draftRef.current.id}:step:${idx}`,
		);
	};

	const moveStep = (idx: number, dir: -1 | 1) => {
		applyDraftChange(`Reorder routine step #${idx + 1}`, (prev) => {
			const target = idx + dir;
			if (target < 0 || target >= prev.steps.length) return prev;
			const next = [...prev.steps];
			const tmp = next[idx];
			next[idx] = next[target];
			next[target] = tmp;
			return { ...prev, steps: next };
		});
	};

	const removeStep = (idx: number) => {
		applyDraftChange(`Remove routine step #${idx + 1}`, (prev) => ({
			...prev,
			steps: prev.steps.filter((_, i) => i !== idx),
		}));
	};

	const handleAddStep = (kind: RoutineSystemTypes.RoutineStep["type"]) => {
		applyDraftChange(`Add ${kind} step`, (prev) => ({
			...prev,
			steps: [...prev.steps, createDefaultStep(kind, prev.contextMode ?? "global")],
		}));
	};

	const handleRunSandbox = () => {
		const logs: string[] = [];
		setPreviewHint(null);
		setPreviewContextMsg(null);
		const simContext: RoutineSystemTypes.RoutineExecutionContext = {
			partInstanceId: simTargetInstance.trim() || "sim_instance",
			partAssetId: draft.contextPartId || undefined,
		};
		const scopeKey = RoutineSystem.resolveScopeKey(simContext) ?? "sim_instance";

		const sys = new RoutineSystem({
			rotateObject: (targetId, rotDeg, mode, ctx) =>
				logs.push(
					`rotate_object -> "${targetId}"${ctx?.subpartId ? ` (subpart:${ctx.subpartId})` : ""} [${rotDeg[0]}°, ${rotDeg[1]}°, ${rotDeg[2]}°] (${mode})`,
				),
			moveObject: (targetId, pos, mode, ctx) =>
				logs.push(
					`move_object -> "${targetId}"${ctx?.subpartId ? ` (subpart:${ctx.subpartId})` : ""} [${pos.join(", ")}] (${mode})`,
				),
			scaleObject: (targetId, scale, mode, ctx) =>
				logs.push(
					`scale_object -> "${targetId}"${ctx?.subpartId ? ` (subpart:${ctx.subpartId})` : ""} [${scale.join(", ")}] (${mode})`,
				),
			setObjectVisible: (targetId, visible, ctx) =>
				logs.push(
					`set_object_visible -> "${targetId}"${ctx?.subpartId ? ` (subpart:${ctx.subpartId})` : ""} = ${visible}`,
				),
			setLightState: (targetId, enabled, colorHex, intensity) =>
				logs.push(`set_light_state -> "${targetId}" enabled=${enabled} color=${colorHex ?? "-"} intensity=${intensity ?? "-"}`),
			setMaterialProp: (targetId, property, value) =>
				logs.push(`set_material_prop -> "${targetId}".${property} = ${JSON.stringify(value)}`),
			querySolver: (query, targetId) => {
				const mockMap: Record<RoutineSystemTypes.SolverQueryKind, RoutineSystemTypes.RoutineSignalValue> = {
					mains_on: true,
					total_watts: 185,
					total_amps: 0.8,
					short_circuit: false,
					hazard_count: 0,
					fixture_voltage: 230,
					fixture_current: 0.26,
					fixture_lit: true,
					fixture_switch_on: true,
					fixture_cover_removed: false,
					room_name: "Vestibule",
					player_cash: 250,
					tasks_completed: 2,
					time_of_day: "night",
					player_pos_x: 0,
					player_pos_y: 0,
					player_pos_z: 5.6,
					distance_to_self: 1.8,
					grandma_passed: false,
					grandma_active: false,
					elapsed_sec: 42.5,
					signal_exists: true,
				};
				const val = mockMap[query];
				logs.push(`read_solver -> ${query}${targetId ? `(${targetId})` : ""} = ${JSON.stringify(val)}`);
				return val;
			},
			toggleFixtureSwitch: (fixtureId, rocker, state) =>
				logs.push(`toggle_fixture_switch -> "${fixtureId}" (${rocker}, state=${state ?? "toggle"})`),
			setBreaker: (on) => logs.push(`set_breaker -> ${on}`),
			setSubpartSignal: (targetId, signal, value) =>
				logs.push(`set_subpart_signal -> ${targetId}.${signal} = ${JSON.stringify(value)}`),
			setComponentProp: (targetId, component, property, value) =>
				logs.push(`set_component_prop -> ${targetId}.${component}.${property} = ${JSON.stringify(value)}`),
			playSound: (soundId) => logs.push(`play_sound -> ${soundId}`),
			stopSound: (soundId) => logs.push(`stop_sound -> ${soundId || "all"}`),
			spawnFx: (fxKind, targetId, pos) =>
				logs.push(`spawn_fx -> ${fxKind} target=${targetId ?? "pos:" + JSON.stringify(pos)}`),
			cameraFx: (fxKind, intensity, durationSec) =>
				logs.push(`camera_fx -> ${fxKind} (${intensity}, ${durationSec}s)`),
			completeTask: (taskId) => logs.push(`complete_task -> ${taskId}`),
			emitEvent: (eventName, payload) =>
				logs.push(`emit_event -> ${eventName} (${JSON.stringify(payload ?? "")})`),
			onDebugLog: (channel, message) =>
				logs.push(`[${channel}] ${message}`),
			setTimeOfDay: (mode) => logs.push(`set_time_of_day -> ${mode}`),
			giveCash: (amount, reason) => logs.push(`give_cash -> +$${amount} (${reason ?? ""})`),
			giveItem: (kind, itemId, quantity) => logs.push(`give_item -> ${quantity}x ${kind}:${itemId}`),
			openUi: (screen) => logs.push(`open_ui -> ${screen}`),
			startGrandmaInspection: () => logs.push("start_grandma_inspection"),
			teleportPlayer: (pos) => logs.push(`teleport_player -> [${pos.join(", ")}]`),
			onSignalChange: (signal, value, scope) =>
				logs.push(`${scope ? `[local:${scope}] ` : "[global] "}${signal} = ${JSON.stringify(value)}`),
			onHint: (hint) => {
				logs.push(`hint (${hint.timeoutSec}s) -> "${hint.message}"`);
				setPreviewHint(hint);
			},
			onContextMessage: (msg) => {
				logs.push(`context_message -> [${msg.title}] "${msg.message}"`);
				setPreviewContextMsg(msg);
			},
		});

		for (const [k, v] of Object.entries(sandboxGlobalSignals)) {
			sys.setSignal(k, v);
		}
		for (const [k, v] of Object.entries(sandboxLocalSignals)) {
			sys.setScopedSignal(scopeKey, k, v, simContext);
		}
		sys.registerInlineRoutine(draft);
		const result = sys.executeRoutine(draft.id, undefined, 0, simContext);
		setSandboxGlobalSignals(sys.getAllSignals());
		setSandboxLocalSignals(sys.getAllScopedSignals(scopeKey));
		logs.push(
			result.ok
				? `Completed "${draft.id}" (context="${scopeKey}", ${result.stepsExecuted} step(s)).`
				: `Error: ${result.error ?? "Failed"}`,
		);
		setSandboxLog(logs);
		sys.disposePendingWaits();
	};

	const renderScopeSelect = (
		scopeVal: RoutineSystemTypes.RoutineSignalScope | undefined,
		onChangeScope: (next: RoutineSystemTypes.RoutineSignalScope) => void,
	) => (
		<label>
			<span className="block text-[9px] text-stone-400">Scope</span>
			<select
				value={scopeVal ?? "auto"}
				onChange={(e) => onChangeScope(e.target.value as RoutineSystemTypes.RoutineSignalScope)}
				className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
			>
				<option value="auto">auto</option>
				<option value="local">local</option>
				<option value="global">global</option>
			</select>
		</label>
	);

	const renderStepBody = (step: RoutineSystemTypes.RoutineStep, idx: number) => {
		switch (step.type) {
			case "rotate_object":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-6">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
								placeholder="@self or object ID..."
							/>
						</div>
						{(["X°", "Y°", "Z°"] as const).map((lbl, i) => (
							<label key={lbl}>
								<span className="block text-[9px] text-stone-400">Rot {lbl}</span>
								<input
									type="number"
									step={5}
									value={step.rotDeg[i]}
									onChange={(e) => {
										const nextRot: [number, number, number] = [...step.rotDeg] as [number, number, number];
										nextRot[i] = Number(e.target.value) || 0;
										updateStep(idx, { rotDeg: nextRot });
									}}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
						<label>
							<span className="block text-[9px] text-stone-400">Mode</span>
							<select
								value={step.mode ?? "set"}
								onChange={(e) => updateStep(idx, { mode: e.target.value as "set" | "add" })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="set">set</option>
								<option value="add">add</option>
							</select>
						</label>
					</div>
				);

			case "move_object":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-6">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
								placeholder="@self or ID..."
							/>
						</div>
						{(["X", "Y", "Z"] as const).map((lbl, i) => (
							<label key={lbl}>
								<span className="block text-[9px] text-stone-400">Pos {lbl}</span>
								<input
									type="number"
									step={0.1}
									value={step.pos[i]}
									onChange={(e) => {
										const nextPos: [number, number, number] = [...step.pos] as [number, number, number];
										nextPos[i] = Number(e.target.value) || 0;
										updateStep(idx, { pos: nextPos });
									}}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
						<label>
							<span className="block text-[9px] text-stone-400">Mode</span>
							<select
								value={step.mode ?? "set"}
								onChange={(e) => updateStep(idx, { mode: e.target.value as "set" | "add" })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="set">set</option>
								<option value="add">add</option>
							</select>
						</label>
					</div>
				);

			case "set_object_visible":
				return (
					<div className="grid grid-cols-2 gap-1">
						<div>
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						<label className="flex items-end gap-1.5 pb-0.5 text-[10px] text-stone-200">
							<input
								type="checkbox"
								checked={step.visible}
								onChange={(e) => updateStep(idx, { visible: e.target.checked })}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Visible</span>
						</label>
					</div>
				);

			case "set_signal":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-5">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Value (bool/num/str)</span>
							<input
								type="text"
								value={String(step.value)}
								onChange={(e) => updateStep(idx, { value: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "toggle_signal":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
						<div className="sm:col-span-3">
							<span className="block text-[9px] text-stone-400">Boolean Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "math_op":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-5">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Op</span>
							<select
								value={step.op}
								onChange={(e) =>
									updateStep(idx, { op: e.target.value as RoutineSystemTypes.MathOperationKind })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								{(
									[
										"add",
										"sub",
										"mul",
										"div",
										"mod",
										"round",
										"floor",
										"ceil",
										"abs",
										"clamp",
										"min",
										"max",
										"pow",
										"sqrt",
										"sin",
										"cos",
									] as const
								).map((op) => (
									<option key={op} value={op}>
										{op}
									</option>
								))}
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Value</span>
							<input
								type="number"
								step={0.1}
								value={step.value ?? 0}
								onChange={(e) => updateStep(idx, { value: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "random":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-6">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Min</span>
							<input
								type="number"
								value={step.min}
								onChange={(e) => updateStep(idx, { min: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Max</span>
							<input
								type="number"
								value={step.max}
								onChange={(e) => updateStep(idx, { max: Number(e.target.value) || 1 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="flex items-end gap-1 pb-0.5 text-[10px] text-stone-200">
							<input
								type="checkbox"
								checked={step.integer !== false}
								onChange={(e) => updateStep(idx, { integer: e.target.checked })}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Int</span>
						</label>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "read_solver":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
						<div>
							<span className="block text-[9px] text-stone-400">Solver Metric</span>
							<ComboAutocomplete
								value={step.query}
								options={solverOptions}
								onChange={(q) => updateStep(idx, { query: q as RoutineSystemTypes.SolverQueryKind })}
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId ?? ""}
								options={targetOptions}
								onChange={(val) => updateStep(idx, { targetId: val || undefined })}
								placeholder="@self or fixture..."
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Store Signal</span>
							<ComboAutocomplete
								value={step.storeSignal}
								options={signalOptions}
								onChange={(storeSignal) => updateStep(idx, { storeSignal })}
							/>
						</div>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "repeat":
				return (
					<div className="grid grid-cols-2 gap-1">
						<label>
							<span className="block text-[9px] text-stone-400">Count</span>
							<input
								type="number"
								min={1}
								max={50}
								value={step.count}
								onChange={(e) => updateStep(idx, { count: Math.max(1, Number(e.target.value) || 1) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<div>
							<span className="block text-[9px] text-stone-400">Routine ID to Repeat</span>
							<ComboAutocomplete
								value={step.routineId ?? ""}
								options={routineOptions}
								onChange={(val) => updateStep(idx, { routineId: val || undefined })}
								placeholder="Select routine..."
							/>
						</div>
					</div>
				);

			case "wait":
				return (
					<div className="grid grid-cols-2 gap-1">
						<label>
							<span className="block text-[9px] text-stone-400">Delay (sec)</span>
							<input
								type="number"
								min={0.1}
								step={0.25}
								value={step.durationSec}
								onChange={(e) =>
									updateStep(idx, { durationSec: Math.max(0.1, Number(e.target.value) || 0.5) })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<div>
							<span className="block text-[9px] text-stone-400">Then Routine</span>
							<ComboAutocomplete
								value={step.thenRoutine ?? ""}
								options={routineOptions}
								onChange={(val) => updateStep(idx, { thenRoutine: val || undefined })}
								placeholder="Select routine..."
							/>
						</div>
					</div>
				);

			case "toggle_fixture_switch":
				return (
					<div className="grid grid-cols-3 gap-1">
						<div>
							<span className="block text-[9px] text-stone-400">Fixture / @self</span>
							<ComboAutocomplete
								value={step.fixtureId}
								options={targetOptions}
								onChange={(fixtureId) => updateStep(idx, { fixtureId })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Rocker</span>
							<select
								value={step.rocker ?? "left"}
								onChange={(e) =>
									updateStep(idx, { rocker: e.target.value as "left" | "right" | "both" })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="left">left</option>
								<option value="right">right</option>
								<option value="both">both</option>
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Force State</span>
							<select
								value={step.state === undefined ? "toggle" : step.state ? "on" : "off"}
								onChange={(e) =>
									updateStep(idx, {
										state: e.target.value === "toggle" ? undefined : e.target.value === "on",
									})
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="toggle">toggle</option>
								<option value="on">force ON</option>
								<option value="off">force OFF</option>
							</select>
						</label>
					</div>
				);

			case "set_breaker":
				return (
					<label className="flex items-center gap-1.5 text-[10px] text-stone-200">
						<input
							type="checkbox"
							checked={step.on}
							onChange={(e) => updateStep(idx, { on: e.target.checked })}
							className="h-3 w-3 accent-amber-500"
						/>
						<span>Main Breaker ON</span>
					</label>
				);

			case "set_subpart_signal":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
						<div>
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Subpart Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Value</span>
							<input
								type="text"
								value={String(step.value)}
								onChange={(e) => updateStep(idx, { value: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "set_component_prop":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-5">
						<div>
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Component</span>
							<ComboAutocomplete
								value={step.component}
								options={[
									{ value: "Transform", label: "Transform", group: "Component" },
									{ value: "Mesh", label: "Mesh", group: "Component" },
									{ value: "Light", label: "Light", group: "Component" },
									{ value: "Collider", label: "Collider", group: "Component" },
									{ value: "Interactable", label: "Interactable", group: "Component" },
									{ value: "Subpart", label: "Subpart", group: "Component" },
									{ value: "Terrain", label: "Terrain", group: "Component" },
									{ value: "Tree", label: "Tree", group: "Component" },
									{ value: "Skybox", label: "Skybox", group: "Component" },
								]}
								onChange={(component) => updateStep(idx, { component })}
								placeholder="Light"
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Property</span>
							<ComboAutocomplete
								value={step.property}
								options={[
									{ value: "intensity", label: "intensity", group: "Light" },
									{ value: "color", label: "color", group: "Light" },
									{ value: "distance", label: "distance", group: "Light" },
									{ value: "pos", label: "pos", group: "Transform" },
									{ value: "rotDeg", label: "rotDeg", group: "Transform" },
									{ value: "scale", label: "scale", group: "Transform" },
									{ value: "visible", label: "visible", group: "General" },
									{ value: "material", label: "material", group: "Mesh" },
									{ value: "enabled", label: "enabled", group: "General" },
									{ value: "label", label: "label", group: "Interactable" },
									{ value: "routineId", label: "routineId", group: "Interactable" },
								]}
								onChange={(property) => updateStep(idx, { property })}
								placeholder="intensity"
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Value</span>
							<input
								type="text"
								value={String(step.value)}
								onChange={(e) => updateStep(idx, { value: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
					</div>
				);

			case "play_sound":
				return (
					<div className="flex items-end gap-1">
						<div className="min-w-0 flex-1">
							<span className="block text-[9px] text-stone-400">Sound Asset ID</span>
							<ComboAutocomplete
								value={step.soundId}
								options={soundOptions}
								onChange={(soundId) => updateStep(idx, { soundId })}
								placeholder="Select sound..."
							/>
						</div>
						<button
							type="button"
							onClick={() => previewSound(step.soundId)}
							className="inline-flex items-center gap-0.5 rounded-none border border-sky-500/50 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-900"
							title="Audition sound"
						>
							<Volume2 className="h-3 w-3" />
							<span>Play</span>
						</button>
					</div>
				);

			case "spawn_fx":
				return (
					<div className="grid grid-cols-2 gap-1">
						<div>
							<span className="block text-[9px] text-stone-400">FX Kind</span>
							<ComboAutocomplete
								value={step.fxKind}
								options={fxOptions}
								onChange={(fxKind) => updateStep(idx, { fxKind: fxKind as "sparks" | "smoke" | "flash" })}
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId ?? ""}
								options={targetOptions}
								onChange={(val) => updateStep(idx, { targetId: val || undefined })}
							/>
						</div>
					</div>
				);

			case "set_time_of_day":
				return (
					<label className="block">
						<span className="block text-[9px] text-stone-400">Time Mode</span>
						<select
							value={step.mode}
							onChange={(e) =>
								updateStep(idx, { mode: e.target.value as "day" | "night" | "toggle" })
							}
							className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
						>
							<option value="day">day</option>
							<option value="night">night</option>
							<option value="toggle">toggle</option>
						</select>
					</label>
				);

			case "give_cash":
				return (
					<div className="grid grid-cols-2 gap-1">
						<label>
							<span className="block text-[9px] text-stone-400">Amount ($)</span>
							<input
								type="number"
								value={step.amount}
								onChange={(e) => updateStep(idx, { amount: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Reason</span>
							<input
								type="text"
								value={step.reason ?? ""}
								onChange={(e) => updateStep(idx, { reason: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "give_item":
				return (
					<div className="grid grid-cols-4 gap-1">
						<label>
							<span className="block text-[9px] text-stone-400">Kind</span>
							<select
								value={step.kind}
								onChange={(e) =>
									updateStep(idx, {
										kind: e.target.value as "bulb" | "switch" | "lamp_base" | "outlet" | "appliance",
									})
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="bulb">bulb</option>
								<option value="switch">switch</option>
								<option value="lamp_base">lamp_base</option>
								<option value="outlet">outlet</option>
								<option value="appliance">appliance</option>
							</select>
						</label>
						<div className="col-span-2">
							<span className="block text-[9px] text-stone-400">Item ID</span>
							<ComboAutocomplete
								value={step.itemId}
								options={EditorCatalogOptions.getCatalogItemOptions(step.kind)}
								onChange={(itemId) => updateStep(idx, { itemId })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Qty</span>
							<input
								type="number"
								min={1}
								value={step.quantity ?? 1}
								onChange={(e) =>
									updateStep(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "open_ui":
				return (
					<label className="block">
						<span className="block text-[9px] text-stone-400">Screen</span>
						<select
							value={step.screen}
							onChange={(e) =>
								updateStep(idx, {
									screen: e.target.value as "shop" | "settings" | "missions" | "developer" | "none",
								})
							}
							className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
						>
							<option value="shop">shop</option>
							<option value="settings">settings</option>
							<option value="missions">missions</option>
							<option value="developer">developer</option>
							<option value="none">none (close modals)</option>
						</select>
					</label>
				);

			case "start_grandma_inspection":
				return (
					<div className="text-[10px] text-stone-400">
						Triggers Grandma's inspection cutscene &amp; automated walkthrough.
					</div>
				);

			case "teleport_player":
				return (
					<div className="grid grid-cols-3 gap-1">
						{(["X", "Y", "Z"] as const).map((lbl, i) => (
							<label key={lbl}>
								<span className="block text-[9px] text-stone-400">Target {lbl}</span>
								<input
									type="number"
									step={0.25}
									value={step.pos[i]}
									onChange={(e) => {
										const nextPos: [number, number, number] = [...step.pos] as [number, number, number];
										nextPos[i] = Number(e.target.value) || 0;
										updateStep(idx, { pos: nextPos });
									}}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
					</div>
				);

			case "if":
				return (
					<div className="space-y-1">
						<div className="grid grid-cols-2 gap-1 sm:grid-cols-6">
							<div className="sm:col-span-2">
								<span className="block text-[9px] text-stone-400">Signal</span>
								<ComboAutocomplete
									value={step.signal}
									options={signalOptions}
									onChange={(signal) => updateStep(idx, { signal })}
								/>
							</div>
							<label>
								<span className="block text-[9px] text-stone-400">Op</span>
								<select
									value={step.operator}
									onChange={(e) =>
										updateStep(idx, {
											operator: e.target.value as RoutineSystemTypes.RoutineCompareOperator,
										})
									}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								>
									<option value="==">==</option>
									<option value="!=">!=</option>
									<option value=">">&gt;</option>
									<option value=">=">&gt;=</option>
									<option value="<">&lt;</option>
									<option value="<=">&lt;=</option>
									<option value="contains">contains</option>
								</select>
							</label>
							<label>
								<span className="block text-[9px] text-stone-400">Operand</span>
								<input
									type="text"
									value={String(step.operand)}
									onChange={(e) => updateStep(idx, { operand: parseSignalInput(e.target.value) })}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
							{renderScopeSelect(step.scope, (scope) => updateStep(idx, { scope }))}
							<div>
								<span className="block text-[9px] text-stone-400">Then Routine</span>
								<ComboAutocomplete
									value={step.thenRoutine ?? ""}
									options={routineOptions}
									onChange={(val) => updateStep(idx, { thenRoutine: val || undefined })}
									placeholder={step.thenSteps?.length ? `(${step.thenSteps.length})` : "routine"}
								/>
							</div>
						</div>
						<div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
							<div>
								<span className="block text-[9px] text-stone-400">Else Routine (optional)</span>
								<ComboAutocomplete
									value={step.elseRoutine ?? ""}
									options={routineOptions}
									onChange={(val) => updateStep(idx, { elseRoutine: val || undefined })}
									placeholder={step.elseSteps?.length ? `(${step.elseSteps.length} inline)` : "routine_id"}
								/>
							</div>
							{(Boolean(step.thenSteps?.length) || Boolean(step.elseSteps?.length)) && (
								<div className="grid grid-cols-2 gap-1 rounded-none border border-stone-800 bg-stone-950/70 p-1 font-mono text-[9px]">
									<div>
										<span className="font-bold text-emerald-300">THEN ({step.thenSteps?.length ?? 0}): </span>
										{(step.thenSteps ?? []).map((s) => s.type).join(", ")}
									</div>
									<div>
										<span className="font-bold text-sky-300">ELSE ({step.elseSteps?.length ?? 0}): </span>
										{(step.elseSteps ?? []).map((s) => s.type).join(", ")}
									</div>
								</div>
							)}
						</div>
					</div>
				);

			case "call_subroutine":
				return (
					<div>
						<span className="block text-[9px] text-stone-400">Subroutine ID</span>
						<ComboAutocomplete
							value={step.routineId}
							options={routineOptions}
							onChange={(routineId) => updateStep(idx, { routineId })}
						/>
					</div>
				);

			case "context_message":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
						<label>
							<span className="block text-[9px] text-stone-400">Title</span>
							<input
								type="text"
								value={step.title ?? ""}
								onChange={(e) => updateStep(idx, { title: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Button Label</span>
							<input
								type="text"
								value={step.buttonLabel ?? ""}
								onChange={(e) => updateStep(idx, { buttonLabel: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label className="sm:col-span-3">
							<span className="block text-[9px] text-stone-400">
								Message (Supports {"{{@self}}"}, {"{{signal}}"}, {"{{global:signal}}"})
							</span>
							<input
								type="text"
								value={step.message}
								onChange={(e) => updateStep(idx, { message: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "hint":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
						<label className="sm:col-span-3">
							<span className="block text-[9px] text-stone-400">
								Hint Text (Supports {"{{signal}}"} &amp; {"{{@self}}"})
							</span>
							<input
								type="text"
								value={step.message}
								onChange={(e) => updateStep(idx, { message: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Timeout (s)</span>
							<input
								type="number"
								min={0.5}
								step={0.5}
								value={step.timeoutSec ?? 4}
								onChange={(e) =>
									updateStep(idx, { timeoutSec: Math.max(0.5, Number(e.target.value) || 4) })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "scale_object":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-6">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Target (@self / ID)</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						{(["X", "Y", "Z"] as const).map((lbl, i) => (
							<label key={lbl}>
								<span className="block text-[9px] text-stone-400">Scale {lbl}</span>
								<input
									type="number"
									step={0.1}
									value={step.scale[i]}
									onChange={(e) => {
										const nextScale: [number, number, number] = [...step.scale] as [number, number, number];
										nextScale[i] = Number(e.target.value) || 0;
										updateStep(idx, { scale: nextScale });
									}}
									className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
						))}
						<label>
							<span className="block text-[9px] text-stone-400">Mode</span>
							<select
								value={step.mode ?? "set"}
								onChange={(e) => updateStep(idx, { mode: e.target.value as "set" | "add" })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="set">set</option>
								<option value="add">add</option>
							</select>
						</label>
					</div>
				);

			case "lerp_value":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-5">
						<div className="sm:col-span-2">
							<span className="block text-[9px] text-stone-400">Target Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">From</span>
							<input
								type="number"
								step={0.1}
								value={step.from}
								onChange={(e) => updateStep(idx, { from: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">To</span>
							<input
								type="number"
								step={0.1}
								value={step.to}
								onChange={(e) => updateStep(idx, { to: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">t (0..1)</span>
							<input
								type="number"
								step={0.05}
								value={step.t}
								onChange={(e) => updateStep(idx, { t: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "string_op":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						<div>
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Op</span>
							<select
								value={step.op}
								onChange={(e) => updateStep(idx, { op: e.target.value as RoutineSystemTypes.StringOperationKind })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="concat">concat</option>
								<option value="upper">upper</option>
								<option value="lower">lower</option>
								<option value="trim">trim</option>
								<option value="replace">replace</option>
								<option value="len">len</option>
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Arg A</span>
							<input
								type="text"
								value={step.argA ?? ""}
								onChange={(e) => updateStep(idx, { argA: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Replace With</span>
							<input
								type="text"
								value={step.argB ?? ""}
								onChange={(e) => updateStep(idx, { argB: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "set_light_state":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						<div>
							<span className="block text-[9px] text-stone-400">Target Light</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Enabled</span>
							<select
								value={step.enabled ? "true" : "false"}
								onChange={(e) => updateStep(idx, { enabled: e.target.value === "true" })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="true">on</option>
								<option value="false">off</option>
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Color Hex</span>
							<input
								type="text"
								value={step.colorHex ?? ""}
								onChange={(e) => updateStep(idx, { colorHex: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Intensity</span>
							<input
								type="number"
								step={0.2}
								value={step.intensity ?? 2.5}
								onChange={(e) => updateStep(idx, { intensity: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "set_material_prop":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
						<div>
							<span className="block text-[9px] text-stone-400">Target Mesh</span>
							<ComboAutocomplete
								value={step.targetId}
								options={targetOptions}
								onChange={(targetId) => updateStep(idx, { targetId })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Property</span>
							<input
								type="text"
								value={step.property}
								onChange={(e) => updateStep(idx, { property: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Value</span>
							<input
								type="text"
								value={String(step.value)}
								onChange={(e) => updateStep(idx, { value: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "emit_event":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
						<label>
							<span className="block text-[9px] text-stone-400">Event Name</span>
							<input
								type="text"
								value={step.eventName}
								onChange={(e) => updateStep(idx, { eventName: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Payload</span>
							<input
								type="text"
								value={step.payload !== undefined ? String(step.payload) : ""}
								onChange={(e) => updateStep(idx, { payload: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "set_timer":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						<label>
							<span className="block text-[9px] text-stone-400">Timer ID</span>
							<input
								type="text"
								value={step.timerId}
								onChange={(e) => updateStep(idx, { timerId: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Interval (s)</span>
							<input
								type="number"
								step={0.1}
								min={0.05}
								value={step.intervalSec}
								onChange={(e) => updateStep(idx, { intervalSec: Math.max(0.05, Number(e.target.value) || 1) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<div>
							<span className="block text-[9px] text-stone-400">Trigger Routine</span>
							<ComboAutocomplete
								value={step.routineId}
								options={routineOptions}
								onChange={(routineId) => updateStep(idx, { routineId })}
							/>
						</div>
						<label className="flex items-end gap-1 pb-0.5 text-[10px] text-stone-300">
							<input
								type="checkbox"
								checked={Boolean(step.repeat)}
								onChange={(e) => updateStep(idx, { repeat: e.target.checked })}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Repeat</span>
						</label>
					</div>
				);

			case "cancel_timer":
				return (
					<label className="block">
						<span className="block text-[9px] text-stone-400">Timer ID</span>
						<input
							type="text"
							value={step.timerId}
							onChange={(e) => updateStep(idx, { timerId: e.target.value })}
							className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
						/>
					</label>
				);

			case "stop_sound":
				return (
					<div>
						<span className="block text-[9px] text-stone-400">Sound ID (blank = all active sounds)</span>
						<ComboAutocomplete
							value={step.soundId ?? ""}
							options={soundOptions}
							onChange={(soundId) => updateStep(idx, { soundId })}
						/>
					</div>
				);

			case "camera_fx":
				return (
					<div className="grid grid-cols-3 gap-1">
						<label>
							<span className="block text-[9px] text-stone-400">Effect</span>
							<select
								value={step.fxKind}
								onChange={(e) =>
									updateStep(idx, { fxKind: e.target.value as RoutineSystemTypes.CameraFxStep["fxKind"] })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="shake">shake</option>
								<option value="fov_pulse">fov_pulse</option>
								<option value="flash">flash</option>
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Intensity</span>
							<input
								type="number"
								step={0.1}
								value={step.intensity ?? 0.4}
								onChange={(e) => updateStep(idx, { intensity: Number(e.target.value) || 0 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Duration (s)</span>
							<input
								type="number"
								step={0.1}
								value={step.durationSec ?? 0.35}
								onChange={(e) => updateStep(idx, { durationSec: Number(e.target.value) || 0.2 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					</div>
				);

			case "while_loop":
				return (
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-5">
						<div>
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<label>
							<span className="block text-[9px] text-stone-400">Op</span>
							<select
								value={step.operator}
								onChange={(e) =>
									updateStep(idx, { operator: e.target.value as RoutineSystemTypes.RoutineCompareOperator })
								}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="==">==</option>
								<option value="!=">!=</option>
								<option value="<">&lt;</option>
								<option value="<=">&lt;=</option>
								<option value=">">&gt;</option>
								<option value=">=">&gt;=</option>
							</select>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Operand</span>
							<input
								type="text"
								value={String(step.operand)}
								onChange={(e) => updateStep(idx, { operand: parseSignalInput(e.target.value) })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Max Iters</span>
							<input
								type="number"
								min={1}
								max={256}
								value={step.maxIterations ?? 32}
								onChange={(e) => updateStep(idx, { maxIterations: Number(e.target.value) || 32 })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<div>
							<span className="block text-[9px] text-stone-400">Body Routine</span>
							<ComboAutocomplete
								value={step.routineId ?? ""}
								options={routineOptions}
								onChange={(routineId) => updateStep(idx, { routineId })}
							/>
						</div>
					</div>
				);

			case "switch_case":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
						<div>
							<span className="block text-[9px] text-stone-400">Signal</span>
							<ComboAutocomplete
								value={step.signal}
								options={signalOptions}
								onChange={(signal) => updateStep(idx, { signal })}
							/>
						</div>
						<div>
							<span className="block text-[9px] text-stone-400">Default Routine</span>
							<ComboAutocomplete
								value={step.defaultRoutine ?? ""}
								options={routineOptions}
								onChange={(defaultRoutine) => updateStep(idx, { defaultRoutine })}
							/>
						</div>
					</div>
				);

			case "complete_task":
				return (
					<label className="block">
						<span className="block text-[9px] text-stone-400">Task ID</span>
						<input
							type="text"
							value={step.taskId}
							onChange={(e) => updateStep(idx, { taskId: e.target.value })}
							className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
						/>
					</label>
				);

			case "log_debug":
				return (
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
						<label className="sm:col-span-3">
							<span className="block text-[9px] text-stone-400">Log Message</span>
							<input
								type="text"
								value={step.message}
								onChange={(e) => updateStep(idx, { message: e.target.value })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label>
							<span className="block text-[9px] text-stone-400">Channel</span>
							<select
								value={step.channel ?? "info"}
								onChange={(e) => updateStep(idx, { channel: e.target.value as "info" | "warn" | "debug" })}
								className="w-full rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="info">info</option>
								<option value="warn">warn</option>
								<option value="debug">debug</option>
							</select>
						</label>
					</div>
				);
		}
	};

	const statusInfo = useMemo<StudioBridgeTypes.StudioStatusInfo>(
		() => ({
			selectionCount: selectedStepIdx !== null ? 1 : 0,
			targetKind: selectedStepIdx !== null ? `Step #${selectedStepIdx + 1}` : `Routine(${editorMode})`,
			categoryPath: `Routines/${draft.id}`,
			itemId: draft.id,
			progressText: statusMsg,
		}),
		[selectedStepIdx, editorMode, draft.id, statusMsg],
	);

	const onStatusChangeRef = useRef(onStatusChange);
	onStatusChangeRef.current = onStatusChange;
	useEffect(() => {
		if (!isActive) return;
		onStatusChangeRef.current?.(statusInfo);
	}, [isActive, statusInfo]);

	const handleSaveRef = useRef(handleSave);
	handleSaveRef.current = handleSave;
	const handleNewRoutineRef = useRef(handleNewRoutine);
	handleNewRoutineRef.current = handleNewRoutine;
	const selectedStepIdxRef = useRef(selectedStepIdx);
	selectedStepIdxRef.current = selectedStepIdx;

	useEffect(() => {
		if (!bridgeRef) return;
		bridgeRef.current = {
			createNew: () => {
				handleNewRoutineRef.current();
			},
			openItem: (itemId) => {
				const found = new RoutineSystem().listRoutines().find((r) => r.id === itemId);
				if (found) {
					setDraft(structuredClone(found));
					setJsonText(JSON.stringify(found, null, "\t"));
					setSelectedStepIdx(null);
					setStatusMsg(`Loaded routine "${found.id}".`);
				}
			},
			save: () => {
				handleSaveRef.current();
				return {
					ok: true,
					savedId: draftRef.current.id,
					message: `Saved Routines/${draftRef.current.id}`,
				};
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Routines", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(/^Routines\//i, "").replace(/\.(json|ghs)$/i, "");
				const cleanId = leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `routine_${Date.now().toString(36).slice(-4)}`;
				const finalized: RoutineSystemTypes.SubroutineDefinition = {
					...structuredClone(draftRef.current),
					id: cleanId,
					name: name?.trim() || draftRef.current.name || cleanId,
					isCustom: true,
				};
				DeveloperContentStore.saveCustomRoutine(finalized);
				refreshRoutines(cleanId);
				onRoutineSaved?.(cleanId);
				setStatusMsg(`Saved As ${val.normalizedPath} (${cleanId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () =>
				editorMode === "code"
					? {
							defaultFilename: `${draftRef.current.id || "routine"}.rout`,
							content: RoutineSourceCodec.serializeToRoutSource(draftRef.current),
							mimeType: "text/plain",
						}
					: {
							defaultFilename: `${draftRef.current.id || "routine"}.json`,
							content: JSON.stringify(draftRef.current, null, "\t"),
							mimeType: "application/json",
						},
			hasSelection: () => selectedStepIdxRef.current !== null && Boolean(draftRef.current.steps[selectedStepIdxRef.current]),
			getSelectionLabel: () => {
				const i = selectedStepIdxRef.current;
				if (i === null || !draftRef.current.steps[i]) return "Step";
				return `Step #${i + 1} (${draftRef.current.steps[i].type})`;
			},
			copySelection: () => {
				const i = selectedStepIdxRef.current;
				const step = i !== null ? draftRef.current.steps[i] : undefined;
				if (!step) return null;
				return {
					kind: "routine_steps",
					payload: [structuredClone(step)],
					label: `Step #${i! + 1} (${step.type})`,
				};
			},
			cutSelection: () => {
				const i = selectedStepIdxRef.current;
				const step = i !== null ? draftRef.current.steps[i] : undefined;
				if (i === null || !step) return null;
				const clip: StudioBridgeTypes.StudioClipboardItem = {
					kind: "routine_steps",
					payload: [structuredClone(step)],
					label: `Step #${i + 1} (${step.type})`,
				};
				removeStep(i);
				setSelectedStepIdx(null);
				return clip;
			},
			pasteClipboard: (clip) => {
				if (!clip || clip.kind !== "routine_steps" || !Array.isArray(clip.payload) || clip.payload.length === 0) {
					return false;
				}
				const stepsToAdd = clip.payload as RoutineSystemTypes.RoutineStep[];
				applyDraftChange("Paste routine step(s)", (prev) => ({
					...prev,
					steps: [...prev.steps, ...stepsToAdd.map((s) => structuredClone(s))],
				}));
				return true;
			},
			duplicateSelection: () => {
				const i = selectedStepIdxRef.current;
				const step = i !== null ? draftRef.current.steps[i] : undefined;
				if (i === null || !step) return;
				applyDraftChange(`Duplicate step #${i + 1}`, (prev) => {
					const nextSteps = [...prev.steps];
					nextSteps.splice(i + 1, 0, structuredClone(step));
					return { ...prev, steps: nextSteps };
				});
				setSelectedStepIdx(i + 1);
			},
			deleteSelection: () => {
				const i = selectedStepIdxRef.current;
				if (i === null || !draftRef.current.steps[i]) return;
				removeStep(i);
				setSelectedStepIdx(null);
			},
			getViewOptions: () => [
				{ id: "mode_visual", label: "Mode: Visual Steps", checked: editorMode === "visual" },
				{ id: "mode_code", label: "Mode: Code / VM Bytecode", checked: editorMode === "code" },
				{ id: "mode_json", label: "Mode: Raw JSON", checked: editorMode === "json" },
			],
			toggleViewOption: (optId) => {
				if (optId === "mode_visual") setEditorMode("visual");
				else if (optId === "mode_code") setEditorMode("code");
				else if (optId === "mode_json") {
					setJsonText(JSON.stringify(draftRef.current, null, "\t"));
					setEditorMode("json");
				}
			},
			getStatus: () => statusInfo,
		};
	}, [bridgeRef, editorMode, statusInfo, onRoutineSaved]);

	return (
		<ResizableSplitPane
			direction="horizontal"
			defaultRatio={0.23}
			minFirstPx={190}
			minSecondPx={460}
			storageKey="ghr_split_routines_left_v1"
			className="h-full"
			first={
				/* Left Column: Routine Catalog */
				<div className="flex h-full min-h-0 flex-col rounded-none border border-stone-700 bg-[#121720] p-1">
				<div className="mb-1 flex items-center justify-between gap-1">
					<h3 className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-400">
						<Workflow className="h-3 w-3" />
						<span>Subroutines ({routines.length})</span>
					</h3>
					<div className="flex items-center gap-0.5">
						<button
							type="button"
							data-testid="routine-new-btn"
							onClick={handleNewRoutine}
							className="inline-flex items-center gap-0.5 rounded-none border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-900"
						>
							<Plus className="h-3 w-3" />
							<span>New</span>
						</button>
						<button
							type="button"
							onClick={handleCloneRoutine}
							className="inline-flex items-center rounded-none border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-200 hover:bg-stone-700"
							title="Clone selected routine"
						>
							<Copy className="h-3 w-3" />
						</button>
					</div>
				</div>

				<div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
					{routines.map((r) => {
						const active = draft.id === r.id;
						const isCustom = customIds.has(r.id);
						const isLocal = r.contextMode === "part_local";
						return (
							<div
								key={r.id}
								className={`flex items-center justify-between gap-1 rounded-none border px-1.5 py-1 text-[10px] ${
									active
										? "border-amber-400 bg-amber-950/35 text-amber-100"
										: "border-stone-800 bg-stone-900/70 text-stone-300 hover:bg-stone-800/80"
								}`}
							>
								<button
									type="button"
									onClick={() => handleSelectRoutine(r)}
									className="min-w-0 flex-1 text-left"
								>
									<div className="flex items-center gap-1 truncate font-semibold">
										<span className="truncate">{r.name}</span>
										{isLocal && (
											<span className="rounded-none border border-sky-500/40 bg-sky-950/60 px-0.5 font-mono text-[8px] text-sky-300">
												@SELF
											</span>
										)}
										{isCustom && (
											<span className="rounded-none bg-amber-500/20 px-0.5 font-mono text-[8px] text-amber-300">
												CUSTOM
											</span>
										)}
									</div>
									<div className="truncate font-mono text-[9px] text-stone-400">
										{r.id} ·{" "}
										{r.storageMode === "bytecode" || (r.steps.length === 0 && r.bytecodeB64 && !r.sourceCode)
											? ".rb binary"
											: r.storageMode === "source" || (r.steps.length === 0 && r.sourceCode)
												? ".rout source"
												: r.storageMode === "none"
													? "metadata"
													: `${r.steps.length} step${r.steps.length === 1 ? "" : "s"}`}
									</div>
								</button>
								{isCustom && (
									<button
										type="button"
										onClick={() => handleDelete(r.id)}
										className="rounded-none p-0.5 text-rose-400 hover:bg-rose-950/60 hover:text-rose-200"
										title="Delete custom routine"
									>
										<Trash2 className="h-3 w-3" />
									</button>
								)}
							</div>
						);
					})}
				</div>
			</div>
			}
			second={
				<ResizableSplitPane
					direction="horizontal"
					defaultRatio={0.68}
					minFirstPx={320}
					minSecondPx={210}
					storageKey="ghr_split_routines_right_v1"
					className="h-full"
					first={
						/* Center Column: Step Pipeline / JSON Editor */
						<div className="flex h-full min-h-0 flex-col rounded-none border border-stone-700 bg-[#121720] p-1">
				<div className="mb-1 space-y-1 border-b border-stone-800 pb-1">
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						<label className="block">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Routine ID</span>
							<input
								type="text"
								data-testid="routine-id-input"
								value={draft.id}
								onChange={(e) =>
									applyDraftChange(
										"Edit routine ID",
										(prev) => ({ ...prev, id: e.target.value }),
										"routine:id",
									)
								}
								className="w-full rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="block">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Name</span>
							<input
								type="text"
								value={draft.name}
								onChange={(e) =>
									applyDraftChange(
										"Edit routine name",
										(prev) => ({ ...prev, name: e.target.value }),
										"routine:name",
									)
								}
								className="w-full rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label className="block">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Context Mode</span>
							<select
								data-testid="routine-context-mode"
								value={draft.contextMode ?? "global"}
								onChange={(e) =>
									applyDraftChange("Change routine contextMode", (prev) => ({
										...prev,
										contextMode: e.target.value as RoutineSystemTypes.RoutineContextMode,
									}))
								}
								className="w-full rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-sky-200"
							>
								<option value="part_local">part_local (@self)</option>
								<option value="global">global (shared)</option>
							</select>
						</label>
						<div>
							<span className="block text-[9px] font-bold uppercase text-stone-400">Target Part Spec</span>
							<ComboAutocomplete
								testId="routine-context-part"
								value={draft.contextPartId ?? ""}
								options={partOptions}
								onChange={(val) =>
									applyDraftChange("Change routine context part", (prev) => ({
										...prev,
										contextPartId: val || undefined,
									}))
								}
								placeholder="Optional part ID..."
							/>
						</div>
					</div>
					<div className="flex flex-wrap items-end gap-1">
						<label className="block min-w-0 flex-1">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Description</span>
							<input
								type="text"
								value={draft.description ?? ""}
								onChange={(e) =>
									applyDraftChange(
										"Edit routine description",
										(prev) => ({ ...prev, description: e.target.value }),
										"routine:desc",
									)
								}
								className="w-full rounded-none border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							/>
						</label>
						<label
							className="flex shrink-0 items-center gap-1 rounded-none border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] text-emerald-200"
							title="Exclusive routine export format: .rout source OR .rb compiled binary (never both)"
						>
							<span className="font-mono text-[9px] uppercase text-stone-400">Storage</span>
							<select
								data-testid="routine-compile-export-checkbox"
								value={
									draft.storageMode === "none"
										? "none"
										: draft.compileForExport || draft.storageMode === "bytecode"
											? "bytecode"
											: "source"
								}
								onChange={(e) => {
									const mode = e.target.value as RoutineSystemTypes.RoutineStorageMode;
									applyDraftChange("Change routine storage mode", (prev) => ({
										...prev,
										storageMode: mode,
										compileForExport: mode === "bytecode",
									}));
								}}
								className="bg-transparent font-mono text-[10px] text-emerald-200 outline-none"
							>
								<option value="source" className="bg-stone-900">Source (.rout)</option>
								<option value="bytecode" className="bg-stone-900">Compiled (.rb)</option>
								<option value="none" className="bg-stone-900">Metadata Only</option>
							</select>
						</label>
						<div className="flex items-center gap-0.5">
						<button
							type="button"
							data-testid="routine-mode-visual"
							onClick={() => {
								if (editorMode === "json") {
									try {
										setDraft(JSON.parse(jsonText) as RoutineSystemTypes.SubroutineDefinition);
									} catch {
										// keep draft
									}
								}
								setDraft((prev) => ({ ...prev, routineMode: "steps" }));
								setEditorMode("visual");
							}}
							className={`inline-flex items-center gap-0.5 rounded-none border px-1.5 py-0.5 text-[10px] font-semibold ${
								editorMode === "visual"
									? "border-sky-400 bg-sky-950/60 text-sky-200"
									: "border-stone-600 bg-stone-800 text-stone-200 hover:bg-stone-700"
							}`}
						>
							<Workflow className="h-3 w-3" />
							<span>Visual</span>
						</button>
						<button
							type="button"
							data-testid="routine-mode-code"
							onClick={() => {
								if (editorMode === "json") {
									try {
										setDraft(JSON.parse(jsonText) as RoutineSystemTypes.SubroutineDefinition);
									} catch {
										// keep draft
									}
								}
								setDraft((prev) => ({
									...prev,
									routineMode: "bytecode",
									sourceCode:
										prev.sourceCode ||
										RoutineBytecode.SAMPLE_PROGRAMS.part_toggle_rotate.source.replace(
											"part_toggle_rotate",
											prev.id || "custom_routine",
										),
								}));
								setEditorMode("code");
							}}
							className={`inline-flex items-center gap-0.5 rounded-none border px-1.5 py-0.5 text-[10px] font-semibold ${
								editorMode === "code"
									? "border-amber-400 bg-amber-950/60 text-amber-200"
									: "border-stone-600 bg-stone-800 text-stone-200 hover:bg-stone-700"
							}`}
						>
							<Cpu className="h-3 w-3" />
							<span>Code/VM</span>
						</button>
						<button
							type="button"
							data-testid="routine-mode-json"
							onClick={() => {
								setJsonText(JSON.stringify(draft, null, "\t"));
								setEditorMode("json");
							}}
							className={`inline-flex items-center gap-0.5 rounded-none border px-1.5 py-0.5 text-[10px] font-semibold ${
								editorMode === "json"
									? "border-sky-400 bg-sky-950/60 text-sky-200"
									: "border-stone-600 bg-stone-800 text-stone-200 hover:bg-stone-700"
							}`}
						>
							<Code2 className="h-3 w-3" />
							<span>JSON</span>
						</button>
						<button
							type="button"
							data-testid="routine-save-btn"
							onClick={handleSave}
							className="inline-flex items-center gap-0.5 rounded-none bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
						>
							<Save className="h-3 w-3" />
							<span>Save</span>
						</button>
						</div>
					</div>
				</div>

				<div className="mb-1 text-[10px] text-amber-200/90">{statusMsg}</div>

				{editorMode === "json" ? (
					<textarea
						value={jsonText}
						onChange={(e) => setJsonText(e.target.value)}
						className="min-h-0 flex-1 rounded-none border border-stone-700 bg-stone-950 p-1.5 font-mono text-[10px] text-stone-200"
						spellCheck={false}
					/>
				) : editorMode === "code" ? (
					<RoutineCodeEditor
						routineId={draft.id}
						sourceCode={draft.sourceCode ?? ""}
						bytecodeB64={draft.bytecodeB64}
						signalSuggestions={signalOptions.map((o) => o.value)}
						onChangeSource={(sourceCode, bytecodeB64) =>
							applyDraftChange(
								"Edit routine bytecode",
								(prev) => ({
									...prev,
									routineMode: "bytecode",
									sourceCode,
									bytecodeB64,
								}),
								`routine:${draftRef.current.id}:src`,
							)
						}
						onRunBytecode={handleRunSandbox}
					/>
				) : (
					<>
						<div className="mb-1 space-y-0.5 rounded-none border border-stone-800 bg-stone-950/70 p-1">
							{STEP_CATEGORIES.map((grp) => (
								<div key={grp.label} className="flex flex-wrap items-center gap-0.5">
									<span className="w-16 shrink-0 text-[9px] font-bold uppercase text-stone-400">
										{grp.label}:
									</span>
									{grp.steps.map((kind) => (
										<button
											key={kind}
											type="button"
											data-testid={`routine-add-${kind}`}
											onClick={() => handleAddStep(kind)}
											className="rounded-none border border-stone-700 bg-stone-800/90 px-1 py-0 font-mono text-[9px] font-semibold text-stone-200 hover:border-amber-400/60 hover:bg-stone-700"
										>
											+{kind}
										</button>
									))}
								</div>
							))}
						</div>

						<div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
							{draft.steps.map((step, idx) => (
								<div
									key={idx}
									onClick={() => setSelectedStepIdx(idx)}
									className={`rounded-none border p-1 text-[10px] ${
										selectedStepIdx === idx
											? "border-amber-400 bg-stone-900/95"
											: "border-stone-700 bg-stone-900/75"
									}`}
								>
									<div className="mb-1 flex items-center justify-between gap-1">
										<div className="flex items-center gap-1">
											<span className="rounded-none bg-stone-800 px-1 py-0 font-mono text-[9px] text-stone-400">
												#{idx + 1}
											</span>
											<span className="font-mono text-[10px] font-bold text-amber-300">
												{step.type}
											</span>
										</div>
										<div className="flex items-center gap-0.5">
											<button
												type="button"
												onClick={() => moveStep(idx, -1)}
												disabled={idx === 0}
												className="rounded-none border border-stone-700 bg-stone-800 p-0.5 text-stone-300 disabled:opacity-40"
											>
												<ArrowUp className="h-3 w-3" />
											</button>
											<button
												type="button"
												onClick={() => moveStep(idx, 1)}
												disabled={idx === draft.steps.length - 1}
												className="rounded-none border border-stone-700 bg-stone-800 p-0.5 text-stone-300 disabled:opacity-40"
											>
												<ArrowDown className="h-3 w-3" />
											</button>
											<button
												type="button"
												onClick={() => removeStep(idx)}
												className="rounded-none border border-rose-500/40 bg-rose-950/60 p-0.5 text-rose-300 hover:bg-rose-900"
											>
												<Trash2 className="h-3 w-3" />
											</button>
										</div>
									</div>

									{renderStepBody(step, idx)}
								</div>
							))}
							{draft.steps.length === 0 && (
								<div className="rounded-none border border-dashed border-stone-700 p-4 text-center text-[10px] text-stone-500">
									No steps yet. Add a step above.
								</div>
							)}
						</div>
					</>
				)}
			</div>
					}
					second={
						/* Right Column: Sandbox Tester */
						<div className="flex h-full min-h-0 flex-col rounded-none border border-stone-700 bg-[#121720] p-1">
				<div className="mb-1 flex items-center justify-between gap-1">
					<h3 className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
						Sandbox Runner
					</h3>
					<button
						type="button"
						data-testid="routine-test-run-btn"
						onClick={handleRunSandbox}
						className="inline-flex items-center gap-0.5 rounded-none bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-sky-400"
					>
						<Play className="h-3 w-3" />
						<span>Run Test</span>
					</button>
				</div>

				<div className="mb-1 rounded-none border border-stone-700 bg-stone-900/70 p-1">
					<div className="mb-0.5 text-[9px] font-bold uppercase text-sky-300">
						Simulated @self Target
					</div>
					<ComboAutocomplete
						testId="routine-sandbox-target"
						value={simTargetInstance}
						options={targetOptions}
						onChange={setSimTargetInstance}
						placeholder="Simulated part instance..."
					/>
				</div>

				<div className="mb-1 rounded-none border border-stone-700 bg-stone-900/70 p-1">
					<div className="mb-0.5 flex items-center justify-between text-[9px] font-bold uppercase text-stone-400">
						<span>Initial Signals</span>
						<select
							value={newSigScope}
							onChange={(e) => setNewSigScope(e.target.value as "local" | "global")}
							className="rounded-none border border-stone-700 bg-stone-950 px-1 py-0 font-mono text-[9px] text-amber-200"
						>
							<option value="local">Local (@self)</option>
							<option value="global">Global</option>
						</select>
					</div>
					<div className="flex gap-0.5">
						<div className="min-w-0 flex-1">
							<ComboAutocomplete
								value={newSigName}
								options={signalOptions}
								onChange={setNewSigName}
								placeholder="signal"
							/>
						</div>
						<input
							type="text"
							value={newSigVal}
							onChange={(e) => setNewSigVal(e.target.value)}
							placeholder="val"
							className="w-14 rounded-none border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
						/>
						<button
							type="button"
							onClick={() => {
								if (!newSigName.trim()) return;
								const parsed = parseSignalInput(newSigVal);
								if (newSigScope === "local") {
									setSandboxLocalSignals((prev) => ({ ...prev, [newSigName.trim()]: parsed }));
								} else {
									setSandboxGlobalSignals((prev) => ({ ...prev, [newSigName.trim()]: parsed }));
								}
							}}
							className="rounded-none bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-700"
						>
							Set
						</button>
					</div>

					<div className="mt-1 max-h-24 space-y-0.5 overflow-y-auto">
						{Object.entries(sandboxLocalSignals).map(([k, v]) => (
							<div
								key={`loc:${k}`}
								className="flex items-center justify-between bg-sky-950/40 px-1 py-0.5 font-mono text-[9px] text-sky-200"
							>
								<span className="truncate">
									[local] {k} = {JSON.stringify(v)}
								</span>
								<button
									type="button"
									onClick={() =>
										setSandboxLocalSignals((prev) => {
											const copy = { ...prev };
											delete copy[k];
											return copy;
										})
									}
									className="text-rose-400 hover:text-rose-200"
								>
									x
								</button>
							</div>
						))}
						{Object.entries(sandboxGlobalSignals).map(([k, v]) => (
							<div
								key={`glb:${k}`}
								className="flex items-center justify-between bg-stone-950 px-1 py-0.5 font-mono text-[9px] text-stone-300"
							>
								<span className="truncate">
									[global] {k} = {JSON.stringify(v)}
								</span>
								<button
									type="button"
									onClick={() =>
										setSandboxGlobalSignals((prev) => {
											const copy = { ...prev };
											delete copy[k];
											return copy;
										})
									}
									className="text-rose-400 hover:text-rose-200"
								>
									x
								</button>
							</div>
						))}
					</div>
				</div>

				{previewHint && (
					<div className="mb-1 rounded-none border border-sky-500/40 bg-sky-950/60 px-1.5 py-1 text-[10px] text-sky-100">
						<div className="font-mono text-[8px] uppercase text-sky-300">
							Hint ({previewHint.timeoutSec}s)
						</div>
						<div>{previewHint.message}</div>
					</div>
				)}

				{previewContextMsg && (
					<div className="mb-1 rounded-none border border-amber-500/50 bg-amber-950/50 px-1.5 py-1 text-[10px] text-amber-100">
						<div className="font-bold text-amber-300">{previewContextMsg.title}</div>
						<div className="text-[10px]">{previewContextMsg.message}</div>
					</div>
				)}

				<div className="min-h-0 flex-1 overflow-y-auto rounded-none border border-stone-700 bg-stone-950 p-1 font-mono text-[9px] text-stone-300">
					{sandboxLog.length === 0 ? (
						<span className="text-stone-500">Click Run Test to simulate execution.</span>
					) : (
						<div className="space-y-0.5">
							{sandboxLog.map((line, i) => (
								<div key={i}>{line}</div>
							))}
						</div>
					)}
				</div>
			</div>
					}
				/>
			}
		/>
	);
};

