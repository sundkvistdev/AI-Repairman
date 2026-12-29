import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { SoundEngine } from "../../audio/SoundEngine";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorCatalogOptionsTypes } from "../../editor/EditorCatalogOptionsTypes";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { HouseLoader } from "../../simulation/HouseLoader";
import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../../simulation/RoutineSourceCodec";
import { RoutineSystem } from "../../simulation/RoutineSystem";
import { RoutineSystemTypes } from "../../simulation/RoutineSystemTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { AquaSplitPane } from "./AquaSplitPane";
import { RoutineCodeView } from "./RoutineCodeView";
import { StudioUiTypes } from "./StudioUiTypes";

export interface SubroutineEditorWorkspaceOptions {
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onRoutineSaved?: (routineId: string) => void;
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
			"set_ui_prop",
			"close_ui",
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
			return {
				type: "rotate_object",
				targetId: contextMode === "part_local" ? "@self" : "front_door",
				rotDeg: [0, 90, 0],
				mode: "set",
			};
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
		case "set_ui_prop":
			return { type: "set_ui_prop", uiId: "gameHud", elementId: "status_bar", property: "text", value: "Ready" };
		case "close_ui":
			return { type: "close_ui", uiId: "gameHud" };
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

export class SubroutineEditorWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "routines";

	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onRoutineSavedCb?: (routineId: string) => void;

	private routines: RoutineSystemTypes.SubroutineDefinition[];
	private draft: RoutineSystemTypes.SubroutineDefinition;
	private editorMode: "visual" | "code" | "json";
	private jsonText = "";
	private selectedStepIdx: number | null = null;
	private statusMsg =
		"Author part-local (@self) or global routines with Visual Steps, Code/Bytecode VM, and live sandbox runner.";
	private active = false;

	private soundEngine: SoundEngine | null = null;
	private sandboxGlobalSignals: Record<string, RoutineSystemTypes.RoutineSignalValue> = {};
	private sandboxLocalSignals: Record<string, RoutineSystemTypes.RoutineSignalValue> = {};
	private simTargetInstance = "prop_street_light";
	private sandboxLog: string[] = [];
	private previewHint: RoutineSystemTypes.ActiveHintMessage | null = null;
	private previewContextMsg: RoutineSystemTypes.ActiveContextMessage | null = null;
	private newSigScope: "local" | "global" = "local";
	private newSigName = "is_on";
	private newSigVal = "true";

	private readonly leftSplit: AquaSplitPane;
	private readonly rightSplit: AquaSplitPane;
	private readonly codeView: RoutineCodeView;

	private readonly catalogCountEl: HTMLElement;
	private readonly catalogListEl: HTMLElement;

	private readonly idInput: HTMLInputElement;
	private readonly nameInput: HTMLInputElement;
	private readonly contextModeSelect: HTMLSelectElement;
	private readonly contextPartCombo: AquaComboAutocomplete;
	private readonly descInput: HTMLInputElement;
	private readonly storageSelect: HTMLSelectElement;
	private readonly modeVisualBtn: HTMLButtonElement;
	private readonly modeCodeBtn: HTMLButtonElement;
	private readonly modeJsonBtn: HTMLButtonElement;
	private readonly statusEl: HTMLElement;

	private readonly centerBodyHost: HTMLElement;
	private readonly jsonTextarea: HTMLTextAreaElement;
	private readonly visualContainer: HTMLElement;
	private readonly paletteBox: HTMLElement;
	private readonly stepsListEl: HTMLElement;

	private readonly sandboxTargetCombo: AquaComboAutocomplete;
	private readonly sigScopeSelect: HTMLSelectElement;
	private readonly sigNameCombo: AquaComboAutocomplete;
	private readonly sigValInput: HTMLInputElement;
	private readonly sandboxSignalsListEl: HTMLElement;
	private readonly previewHintEl: HTMLElement;
	private readonly previewContextEl: HTMLElement;
	private readonly sandboxLogEl: HTMLElement;

	private readonly stepCombos: AquaComboAutocomplete[] = [];
	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: SubroutineEditorWorkspaceOptions) {
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onRoutineSavedCb = opts.onRoutineSaved;

		this.routines = new RoutineSystem().listRoutines();
		this.draft = this.routines[0]
			? structuredClone(this.routines[0])
			: {
					id: "custom_routine_1",
					name: "Custom Routine",
					description: "Interactable JSON subroutine",
					contextMode: "part_local",
					steps: [createDefaultStep("hint", "part_local")],
					isCustom: true,
				};

		this.editorMode =
			this.draft.steps.length === 0 &&
			(this.draft.storageMode === "source" ||
				this.draft.storageMode === "bytecode" ||
				Boolean(this.draft.sourceCode) ||
				Boolean(this.draft.bytecodeB64))
				? "code"
				: "visual";
		this.jsonText = JSON.stringify(this.draft, null, "\t");

		// Left Column: Routine Catalog
		this.catalogCountEl = DomBuilder.el("span", { text: `Subroutines (${this.routines.length})` });
		this.catalogListEl = DomBuilder.el("div", { className: "min-h-0 flex-1 space-y-0.5 overflow-y-auto" });
		const leftCol = DomBuilder.el(
			"div",
			{ className: "studio-card flex h-full min-h-0 flex-col gap-1" },
			DomBuilder.el(
				"div",
				{ className: "studio-pane-header" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-1" },
					AquaIcons.create("workflow", "h-3 w-3 text-[#2468df]"),
					this.catalogCountEl,
				),
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-0.5" },
					DomBuilder.createAquaButton({
						label: "New",
						icon: "plus",
						variant: "primary",
						size: "xs",
						testId: "routine-new-btn",
						onClick: () => this.handleNewRoutine(),
					}),
					DomBuilder.createAquaButton({
						label: "",
						icon: "copy",
						size: "xs",
						title: "Clone selected routine",
						onClick: () => this.handleCloneRoutine(),
					}),
				),
			),
			this.catalogListEl,
		);

		// Center Column Header Controls
		this.idInput = DomBuilder.el("input", {
			type: "text",
			testId: "routine-id-input",
			value: this.draft.id,
			className: "aqua-input w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				const val = this.idInput.value;
				this.applyDraftChange("Edit routine ID", (prev) => ({ ...prev, id: val }), "routine:id");
			},
		});
		this.nameInput = DomBuilder.el("input", {
			type: "text",
			value: this.draft.name,
			className: "aqua-input w-full py-0.5 text-[10px]",
			onInput: () => {
				const val = this.nameInput.value;
				this.applyDraftChange("Edit routine name", (prev) => ({ ...prev, name: val }), "routine:name");
			},
		});
		this.contextModeSelect = DomBuilder.el(
			"select",
			{
				testId: "routine-context-mode",
				className: "aqua-select w-full py-0.5 font-mono text-[10px]",
				onChange: () => {
					const val = this.contextModeSelect.value as RoutineSystemTypes.RoutineContextMode;
					this.applyDraftChange("Change routine contextMode", (prev) => ({
						...prev,
						contextMode: val,
					}));
					this.renderCatalog();
				},
			},
			DomBuilder.el("option", { value: "part_local", text: "part_local (@self)" }),
			DomBuilder.el("option", { value: "global", text: "global (shared)" }),
		);
		this.contextPartCombo = new AquaComboAutocomplete({
			testId: "routine-context-part",
			value: this.draft.contextPartId ?? "",
			options: EditorCatalogOptions.getCatalogItemOptions(),
			placeholder: "Optional part ID...",
			onChange: (val) => {
				this.applyDraftChange("Change routine context part", (prev) => ({
					...prev,
					contextPartId: val || undefined,
				}));
				this.refreshOptionCombos();
			},
		});

		this.descInput = DomBuilder.el("input", {
			type: "text",
			value: this.draft.description ?? "",
			className: "aqua-input w-full py-0.5 text-[10px]",
			onInput: () => {
				const val = this.descInput.value;
				this.applyDraftChange(
					"Edit routine description",
					(prev) => ({ ...prev, description: val }),
					"routine:desc",
				);
			},
		});
		this.storageSelect = DomBuilder.el(
			"select",
			{
				testId: "routine-compile-export-checkbox",
				className: "bg-transparent font-mono text-[10px] text-[#165e33] outline-none",
				onChange: () => {
					const mode = this.storageSelect.value as RoutineSystemTypes.RoutineStorageMode;
					this.applyDraftChange("Change routine storage mode", (prev) => ({
						...prev,
						storageMode: mode,
						compileForExport: mode === "bytecode",
					}));
				},
			},
			DomBuilder.el("option", { value: "source", text: "Source (.rout)" }),
			DomBuilder.el("option", { value: "bytecode", text: "Compiled (.rb)" }),
			DomBuilder.el("option", { value: "none", text: "Metadata Only" }),
		);

		this.modeVisualBtn = DomBuilder.createAquaButton({
			label: "Visual",
			icon: "workflow",
			variant: "segmented",
			size: "xs",
			testId: "routine-mode-visual",
			onClick: () => {
				if (this.editorMode === "json") {
					try {
						const parsed = JSON.parse(this.jsonTextarea.value) as RoutineSystemTypes.SubroutineDefinition;
						if (parsed && typeof parsed.id === "string") {
							this.setDraftState({ ...parsed, routineMode: "steps" });
						}
					} catch {
						// keep draft
					}
				} else {
					this.setDraftState({ ...this.draft, routineMode: "steps" });
				}
				this.editorMode = "visual";
				this.syncCenterView();
			},
		});
		this.modeCodeBtn = DomBuilder.createAquaButton({
			label: "Code/VM",
			icon: "cpu",
			variant: "segmented",
			size: "xs",
			testId: "routine-mode-code",
			onClick: () => {
				let base = this.draft;
				if (this.editorMode === "json") {
					try {
						const parsed = JSON.parse(this.jsonTextarea.value) as RoutineSystemTypes.SubroutineDefinition;
						if (parsed && typeof parsed.id === "string") base = parsed;
					} catch {
						// keep draft
					}
				}
				this.setDraftState({
					...base,
					routineMode: "bytecode",
					sourceCode:
						base.sourceCode ||
						RoutineBytecode.SAMPLE_PROGRAMS.part_toggle_rotate.source.replace(
							"part_toggle_rotate",
							base.id || "custom_routine",
						),
				});
				this.editorMode = "code";
				this.syncCenterView();
			},
		});
		this.modeJsonBtn = DomBuilder.createAquaButton({
			label: "JSON",
			icon: "code",
			variant: "segmented",
			size: "xs",
			testId: "routine-mode-json",
			onClick: () => {
				this.jsonText = JSON.stringify(this.draft, null, "\t");
				this.jsonTextarea.value = this.jsonText;
				this.editorMode = "json";
				this.syncCenterView();
			},
		});

		const saveBtn = DomBuilder.createAquaButton({
			label: "Save",
			icon: "save",
			variant: "primary",
			size: "xs",
			testId: "routine-save-btn",
			onClick: () => this.handleSave(),
		});

		this.statusEl = DomBuilder.el("div", {
			className: "mb-1 truncate text-[10px] font-medium text-[#1b50a8]",
			text: this.statusMsg,
		});

		this.jsonTextarea = DomBuilder.el("textarea", {
			value: this.jsonText,
			attrs: { spellcheck: "false" },
			className: "studio-code-area min-h-0 flex-1 w-full",
			onInput: () => {
				this.jsonText = this.jsonTextarea.value;
			},
		});

		this.codeView = new RoutineCodeView(
			{
				routineId: this.draft.id,
				sourceCode: this.draft.sourceCode ?? "",
				bytecodeB64: this.draft.bytecodeB64,
				signalSuggestions: this.getSignalOptions().map((o) => o.value),
			},
			{
				onChangeSource: (sourceCode, bytecodeB64) => {
					this.applyDraftChange(
						"Edit routine bytecode",
						(prev) => ({
							...prev,
							routineMode: "bytecode",
							sourceCode,
							bytecodeB64,
						}),
						`routine:${this.draft.id}:src`,
					);
				},
				onRunBytecode: () => this.handleRunSandbox(),
			},
		);

		this.paletteBox = DomBuilder.el("div", {
			className: "mb-1 space-y-0.5 rounded border border-[#c5ccd6] bg-[#f4f6f9] p-1",
		});
		this.buildStepPalette();

		this.stepsListEl = DomBuilder.el("div", {
			className: "min-h-0 flex-1 space-y-1 overflow-y-auto",
		});
		this.visualContainer = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col" },
			this.paletteBox,
			this.stepsListEl,
		);
		this.centerBodyHost = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col" },
			this.visualContainer,
			this.codeView.root,
			this.jsonTextarea,
		);

		const centerCol = DomBuilder.el(
			"div",
			{ className: "studio-card flex h-full min-h-0 flex-col" },
			DomBuilder.el(
				"div",
				{ className: "mb-1 space-y-1 border-b border-[#cfd5df] pb-1" },
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
					DomBuilder.el(
						"label",
						{ className: "block" },
						DomBuilder.el("span", { className: "block text-[9px] font-bold uppercase text-[#4b5563]", text: "Routine ID" }),
						this.idInput,
					),
					DomBuilder.el(
						"label",
						{ className: "block" },
						DomBuilder.el("span", { className: "block text-[9px] font-bold uppercase text-[#4b5563]", text: "Name" }),
						this.nameInput,
					),
					DomBuilder.el(
						"label",
						{ className: "block" },
						DomBuilder.el("span", { className: "block text-[9px] font-bold uppercase text-[#4b5563]", text: "Context Mode" }),
						this.contextModeSelect,
					),
					DomBuilder.el(
						"div",
						{},
						DomBuilder.el("span", { className: "block text-[9px] font-bold uppercase text-[#4b5563]", text: "Target Part Spec" }),
						this.contextPartCombo.root,
					),
				),
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-end gap-1" },
					DomBuilder.el(
						"label",
						{ className: "block min-w-0 flex-1" },
						DomBuilder.el("span", { className: "block text-[9px] font-bold uppercase text-[#4b5563]", text: "Description" }),
						this.descInput,
					),
					DomBuilder.el(
						"label",
						{
							className:
								"flex shrink-0 items-center gap-1 rounded border border-[#b5becb] bg-[#f4f7fb] px-1.5 py-0.5 text-[10px]",
							title: "Exclusive routine export format: .rout source OR .rb compiled binary (never both)",
						},
						DomBuilder.el("span", { className: "font-mono text-[9px] font-bold uppercase text-[#4b5563]", text: "Storage" }),
						this.storageSelect,
					),
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-0.5" },
						this.modeVisualBtn,
						this.modeCodeBtn,
						this.modeJsonBtn,
						saveBtn,
					),
				),
			),
			this.statusEl,
			this.centerBodyHost,
		);

		// Right Column: Sandbox Runner
		this.sandboxTargetCombo = new AquaComboAutocomplete({
			testId: "routine-sandbox-target",
			value: this.simTargetInstance,
			options: this.getTargetOptions(),
			placeholder: "Simulated part instance...",
			onChange: (val) => {
				this.simTargetInstance = val;
			},
		});
		this.sigScopeSelect = DomBuilder.el(
			"select",
			{
				className: "aqua-select py-0 font-mono text-[9px]",
				onChange: () => {
					this.newSigScope = this.sigScopeSelect.value as "local" | "global";
				},
			},
			DomBuilder.el("option", { value: "local", text: "Local (@self)" }),
			DomBuilder.el("option", { value: "global", text: "Global" }),
		);
		this.sigNameCombo = new AquaComboAutocomplete({
			value: this.newSigName,
			options: this.getSignalOptions(),
			placeholder: "signal",
			onChange: (val) => {
				this.newSigName = val;
			},
		});
		this.sigValInput = DomBuilder.el("input", {
			type: "text",
			value: this.newSigVal,
			placeholder: "val",
			className: "aqua-input w-14 py-0.5 font-mono text-[10px]",
			onInput: () => {
				this.newSigVal = this.sigValInput.value;
			},
		});
		const setSigBtn = DomBuilder.createAquaButton({
			label: "Set",
			size: "xs",
			onClick: () => {
				const clean = this.newSigName.trim();
				if (!clean) return;
				const parsed = parseSignalInput(this.newSigVal);
				if (this.newSigScope === "local") {
					this.sandboxLocalSignals[clean] = parsed;
				} else {
					this.sandboxGlobalSignals[clean] = parsed;
				}
				this.renderSandboxSignals();
			},
		});
		this.sandboxSignalsListEl = DomBuilder.el("div", {
			className: "mt-1 max-h-24 space-y-0.5 overflow-y-auto",
		});
		this.previewHintEl = DomBuilder.el("div", { hidden: true });
		this.previewContextEl = DomBuilder.el("div", { hidden: true });
		this.sandboxLogEl = DomBuilder.el("div", {
			className:
				"min-h-0 flex-1 overflow-y-auto rounded border border-[#b8c0cd] bg-[#f9fafc] p-1.5 font-mono text-[9.5px] text-[#1f2937]",
		});

		const rightCol = DomBuilder.el(
			"div",
			{ className: "studio-card flex h-full min-h-0 flex-col gap-1" },
			DomBuilder.el(
				"div",
				{ className: "studio-pane-header" },
				DomBuilder.el("span", { text: "Sandbox Runner" }),
				DomBuilder.createAquaButton({
					label: "Run Test",
					icon: "play",
					variant: "primary",
					size: "xs",
					testId: "routine-test-run-btn",
					onClick: () => this.handleRunSandbox(),
				}),
			),
			DomBuilder.el(
				"div",
				{ className: "rounded border border-[#c5ccd6] bg-[#f4f6f9] p-1" },
				DomBuilder.el("div", {
					className: "mb-0.5 text-[9px] font-bold uppercase text-[#1b50a8]",
					text: "Simulated @self Target",
				}),
				this.sandboxTargetCombo.root,
			),
			DomBuilder.el(
				"div",
				{ className: "rounded border border-[#c5ccd6] bg-[#f4f6f9] p-1" },
				DomBuilder.el(
					"div",
					{ className: "mb-0.5 flex items-center justify-between text-[9px] font-bold uppercase text-[#4b5563]" },
					DomBuilder.el("span", { text: "Initial Signals" }),
					this.sigScopeSelect,
				),
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-0.5" },
					DomBuilder.el("div", { className: "min-w-0 flex-1" }, this.sigNameCombo.root),
					this.sigValInput,
					setSigBtn,
				),
				this.sandboxSignalsListEl,
			),
			this.previewHintEl,
			this.previewContextEl,
			this.sandboxLogEl,
		);

		this.rightSplit = new AquaSplitPane({
			direction: "horizontal",
			defaultRatio: 0.68,
			minFirstPx: 320,
			minSecondPx: 210,
			storageKey: "ghr_split_routines_right_v1",
			className: "h-full",
			first: centerCol,
			second: rightCol,
		});
		this.leftSplit = new AquaSplitPane({
			direction: "horizontal",
			defaultRatio: 0.23,
			minFirstPx: 190,
			minSecondPx: 460,
			storageKey: "ghr_split_routines_left_v1",
			className: "h-full",
			first: leftCol,
			second: this.rightSplit.root,
		});

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-shell flex h-full min-h-0 flex-col p-1" },
			this.leftSplit.root,
		);

		this.handle = {
			createNew: () => this.handleNewRoutine(),
			openItem: (itemId) => {
				const found = new RoutineSystem().listRoutines().find((r) => r.id === itemId);
				if (found) {
					this.selectRoutine(found);
				}
			},
			save: () => {
				this.handleSave();
				return {
					ok: true,
					savedId: this.draft.id,
					message: `Saved Routines/${this.draft.id}`,
				};
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Routines", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(/^Routines\//i, "").replace(/\.(json|ghs)$/i, "");
				const cleanId =
					leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `routine_${Date.now().toString(36).slice(-4)}`;
				const finalized: RoutineSystemTypes.SubroutineDefinition = {
					...structuredClone(this.draft),
					id: cleanId,
					name: name?.trim() || this.draft.name || cleanId,
					isCustom: true,
				};
				DeveloperContentStore.saveCustomRoutine(finalized);
				this.refreshRoutines(cleanId);
				this.onRoutineSavedCb?.(cleanId);
				this.setStatus(`Saved As ${val.normalizedPath} (${cleanId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () =>
				this.editorMode === "code"
					? {
							defaultFilename: `${this.draft.id || "routine"}.rout`,
							content: RoutineSourceCodec.serializeToRoutSource(this.draft),
							mimeType: "text/plain",
						}
					: {
							defaultFilename: `${this.draft.id || "routine"}.json`,
							content: JSON.stringify(this.draft, null, "\t"),
							mimeType: "application/json",
						},
			hasSelection: () =>
				this.selectedStepIdx !== null && Boolean(this.draft.steps[this.selectedStepIdx]),
			getSelectionLabel: () => {
				const i = this.selectedStepIdx;
				if (i === null || !this.draft.steps[i]) return "Step";
				return `Step #${i + 1} (${this.draft.steps[i].type})`;
			},
			copySelection: () => {
				const i = this.selectedStepIdx;
				const step = i !== null ? this.draft.steps[i] : undefined;
				if (i === null || !step) return null;
				return {
					kind: "routine_steps",
					payload: [structuredClone(step)],
					label: `Step #${i + 1} (${step.type})`,
				};
			},
			cutSelection: () => {
				const i = this.selectedStepIdx;
				const step = i !== null ? this.draft.steps[i] : undefined;
				if (i === null || !step) return null;
				const clip: StudioBridgeTypes.StudioClipboardItem = {
					kind: "routine_steps",
					payload: [structuredClone(step)],
					label: `Step #${i + 1} (${step.type})`,
				};
				this.removeStep(i);
				this.selectedStepIdx = null;
				this.renderStepsList();
				return clip;
			},
			pasteClipboard: (clip) => {
				if (!clip || clip.kind !== "routine_steps" || !Array.isArray(clip.payload) || clip.payload.length === 0) {
					return false;
				}
				const stepsToAdd = clip.payload as RoutineSystemTypes.RoutineStep[];
				this.applyDraftChange("Paste routine step(s)", (prev) => ({
					...prev,
					steps: [...prev.steps, ...stepsToAdd.map((s) => structuredClone(s))],
				}));
				return true;
			},
			duplicateSelection: () => {
				const i = this.selectedStepIdx;
				const step = i !== null ? this.draft.steps[i] : undefined;
				if (i === null || !step) return;
				this.applyDraftChange(`Duplicate step #${i + 1}`, (prev) => {
					const nextSteps = [...prev.steps];
					nextSteps.splice(i + 1, 0, structuredClone(step));
					return { ...prev, steps: nextSteps };
				});
				this.selectedStepIdx = i + 1;
				this.renderStepsList();
			},
			deleteSelection: () => {
				const i = this.selectedStepIdx;
				if (i === null || !this.draft.steps[i]) return;
				this.removeStep(i);
				this.selectedStepIdx = null;
				this.renderStepsList();
			},
			getViewOptions: () => [
				{ id: "mode_visual", label: "Mode: Visual Steps", checked: this.editorMode === "visual" },
				{ id: "mode_code", label: "Mode: Code / VM Bytecode", checked: this.editorMode === "code" },
				{ id: "mode_json", label: "Mode: Raw JSON", checked: this.editorMode === "json" },
			],
			toggleViewOption: (optId) => {
				if (optId === "mode_visual") {
					this.editorMode = "visual";
				} else if (optId === "mode_code") {
					this.editorMode = "code";
				} else if (optId === "mode_json") {
					this.jsonText = JSON.stringify(this.draft, null, "\t");
					this.jsonTextarea.value = this.jsonText;
					this.editorMode = "json";
				}
				this.syncCenterView();
			},
			getStatus: () => this.buildStatusInfo(),
		};

		this.renderAll();
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (active) {
			this.emitStatus();
		}
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	public dispose(): void {
		this.disposeStepCombos();
		this.contextPartCombo.dispose();
		this.sandboxTargetCombo.dispose();
		this.sigNameCombo.dispose();
		this.leftSplit.dispose();
		this.rightSplit.dispose();
	}

	private getTargetOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		try {
			const house = HouseLoader.loadHouse();
			return EditorCatalogOptions.getTargetIdOptions(house, this.draft.contextPartId);
		} catch {
			return EditorCatalogOptions.getTargetIdOptions(null, this.draft.contextPartId);
		}
	}

	private getSignalOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return EditorCatalogOptions.getSignalOptions(this.draft.contextPartId, this.draft);
	}

	private getRoutineOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return EditorCatalogOptions.getRoutineOptions();
	}

	private getSoundOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return EditorCatalogOptions.getSoundOptions();
	}

	private getFxOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return EditorCatalogOptions.getFxOptions();
	}

	private getSolverOptions(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		return EditorCatalogOptions.getSolverMetricOptions();
	}

	private setStatus(msg: string): void {
		this.statusMsg = msg;
		DomBuilder.setText(this.statusEl, msg);
		this.emitStatus();
	}

	private buildStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		return {
			selectionCount: this.selectedStepIdx !== null ? 1 : 0,
			targetKind:
				this.selectedStepIdx !== null
					? `Step #${this.selectedStepIdx + 1}`
					: `Routine(${this.editorMode})`,
			categoryPath: `Routines/${this.draft.id}`,
			itemId: this.draft.id,
			progressText: this.statusMsg,
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.buildStatusInfo());
	}

	private setDraftState(next: RoutineSystemTypes.SubroutineDefinition, rerenderSteps = true): void {
		this.draft = next;
		this.syncHeaderFields();
		this.renderCatalog();
		this.refreshOptionCombos();
		if (rerenderSteps) {
			this.renderStepsList();
		}
		if (this.editorMode === "code") {
			this.codeView.update({
				routineId: this.draft.id,
				sourceCode: this.draft.sourceCode ?? "",
				bytecodeB64: this.draft.bytecodeB64,
				signalSuggestions: this.getSignalOptions().map((o) => o.value),
			});
		}
		this.emitStatus();
	}

	private applyDraftChange(
		label: string,
		updater: (prev: RoutineSystemTypes.SubroutineDefinition) => RoutineSystemTypes.SubroutineDefinition,
		mergeKey?: string,
	): void {
		const prev = this.draft;
		const next = updater(prev);
		if (next === prev) return;
		const structural =
			next.steps.length !== prev.steps.length ||
			next.steps.some((st, i) => st.type !== prev.steps[i]?.type);
		this.setDraftState(next, structural || !mergeKey);
		if (this.history && !this.history.isReplaying()) {
			const before = prev;
			const after = next;
			this.history.push({
				tab: "routines",
				label,
				mergeKey,
				undo: () => this.setDraftState(before, true),
				redo: () => this.setDraftState(after, true),
			});
		}
	}

	private syncHeaderFields(): void {
		if (document.activeElement !== this.idInput && this.idInput.value !== this.draft.id) {
			this.idInput.value = this.draft.id;
		}
		if (document.activeElement !== this.nameInput && this.nameInput.value !== this.draft.name) {
			this.nameInput.value = this.draft.name;
		}
		this.contextModeSelect.value = this.draft.contextMode ?? "global";
		this.contextPartCombo.setValue(
			this.draft.contextPartId ?? "",
			EditorCatalogOptions.getCatalogItemOptions(),
		);
		if (
			document.activeElement !== this.descInput &&
			this.descInput.value !== (this.draft.description ?? "")
		) {
			this.descInput.value = this.draft.description ?? "";
		}
		this.storageSelect.value =
			this.draft.storageMode === "none"
				? "none"
				: this.draft.compileForExport || this.draft.storageMode === "bytecode"
					? "bytecode"
					: "source";
	}

	private refreshOptionCombos(): void {
		this.sandboxTargetCombo.setValue(this.simTargetInstance, this.getTargetOptions());
		this.sigNameCombo.setValue(this.newSigName, this.getSignalOptions());
	}

	private renderAll(): void {
		this.syncHeaderFields();
		this.renderCatalog();
		this.syncCenterView();
		this.renderSandboxSignals();
		this.renderSandboxLog();
		this.renderPreviewMessages();
	}

	private renderCatalog(): void {
		DomBuilder.setText(this.catalogCountEl, `Subroutines (${this.routines.length})`);
		const b = DeveloperContentStore.loadBundle();
		const customIds = new Set(Object.keys(b.routines ?? {}));

		DomBuilder.replaceWithFragment(this.catalogListEl, (f) => {
			for (const r of this.routines) {
				const active = this.draft.id === r.id;
				const isCustom = customIds.has(r.id);
				const isLocal = r.contextMode === "part_local";
				const modeSummary =
					r.storageMode === "bytecode" || (r.steps.length === 0 && r.bytecodeB64 && !r.sourceCode)
						? ".rb binary"
						: r.storageMode === "source" || (r.steps.length === 0 && r.sourceCode)
							? ".rout source"
							: r.storageMode === "none"
								? "metadata"
								: `${r.steps.length} step${r.steps.length === 1 ? "" : "s"}`;

				const selBtn = DomBuilder.el(
					"button",
					{
						type: "button",
						className: "min-w-0 flex-1 text-left",
						onClick: () => this.selectRoutine(r),
					},
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1 truncate font-semibold" },
						DomBuilder.el("span", { className: "truncate", text: r.name }),
						isLocal
							? DomBuilder.el("span", { className: "studio-chip-accent", text: "@SELF" })
							: null,
						isCustom
							? DomBuilder.el("span", {
									className:
										"rounded border border-[#d69e2e] bg-[#fef3c7] px-1 font-mono text-[8.5px] font-bold text-[#92400e]",
									text: "CUSTOM",
								})
							: null,
					),
					DomBuilder.el("div", {
						className: "studio-muted truncate font-mono text-[9px]",
						text: `${r.id} · ${modeSummary}`,
					}),
				);

				const row = DomBuilder.el(
					"div",
					{
						className: active ? "studio-row is-active" : "studio-row",
					},
					selBtn,
					isCustom
						? DomBuilder.el(
								"button",
								{
									type: "button",
									title: `Delete custom routine ${r.id}`,
									className: "rounded p-0.5 text-[#c53030] hover:bg-[#fee2e2]",
									onClick: () => this.handleDelete(r.id),
								},
								AquaIcons.create("trash", "h-3 w-3"),
							)
						: null,
				);
				f.appendChild(row);
			}
		});
	}

	private buildStepPalette(): void {
		DomBuilder.replaceWithFragment(this.paletteBox, (f) => {
			for (const grp of STEP_CATEGORIES) {
				const row = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-0.5" },
					DomBuilder.el("span", {
						className: "w-16 shrink-0 text-[9px] font-bold uppercase text-[#4b5563]",
						text: `${grp.label}:`,
					}),
				);
				for (const kind of grp.steps) {
					row.appendChild(
						DomBuilder.el("button", {
							type: "button",
							testId: `routine-add-${kind}`,
							text: `+${kind}`,
							className: "studio-chip cursor-pointer hover:border-[#3b88f2] hover:bg-[#dce6f7]",
							onClick: () => this.handleAddStep(kind),
						}),
					);
				}
				f.appendChild(row);
			}
		});
	}

	private syncCenterView(): void {
		this.modeVisualBtn.classList.toggle("is-active", this.editorMode === "visual");
		this.modeCodeBtn.classList.toggle("is-active", this.editorMode === "code");
		this.modeJsonBtn.classList.toggle("is-active", this.editorMode === "json");

		this.visualContainer.hidden = this.editorMode !== "visual";
		this.codeView.root.hidden = this.editorMode !== "code";
		this.jsonTextarea.hidden = this.editorMode !== "json";

		if (this.editorMode === "visual") {
			this.renderStepsList();
		} else if (this.editorMode === "code") {
			this.codeView.update({
				routineId: this.draft.id,
				sourceCode: this.draft.sourceCode ?? "",
				bytecodeB64: this.draft.bytecodeB64,
				signalSuggestions: this.getSignalOptions().map((o) => o.value),
			});
		} else {
			if (document.activeElement !== this.jsonTextarea) {
				this.jsonTextarea.value = this.jsonText;
			}
		}
		this.emitStatus();
	}

	private selectRoutine(r: RoutineSystemTypes.SubroutineDefinition): void {
		const cloned = structuredClone(r);
		this.selectedStepIdx = null;
		this.jsonText = JSON.stringify(cloned, null, "\t");
		this.editorMode =
			cloned.steps.length === 0 &&
			(cloned.storageMode === "source" ||
				cloned.storageMode === "bytecode" ||
				Boolean(cloned.sourceCode) ||
				Boolean(cloned.bytecodeB64))
				? "code"
				: "visual";
		this.setDraftState(cloned, true);
		this.syncCenterView();
		this.setStatus(`Loaded routine "${r.id}".`);
	}

	private handleNewRoutine(): void {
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
		this.selectedStepIdx = null;
		this.jsonText = JSON.stringify(next, null, "\t");
		this.editorMode = "visual";
		this.setDraftState(next, true);
		this.syncCenterView();
		this.setStatus(`Created draft "${slug}".`);
	}

	private handleCloneRoutine(): void {
		const slug = `${this.draft.id}_copy`;
		const cloned: RoutineSystemTypes.SubroutineDefinition = {
			...structuredClone(this.draft),
			id: slug,
			name: `${this.draft.name} (Copy)`,
			isCustom: true,
		};
		this.selectedStepIdx = null;
		this.jsonText = JSON.stringify(cloned, null, "\t");
		this.setDraftState(cloned, true);
		this.syncCenterView();
		this.setStatus(`Cloned "${this.draft.id}" into draft "${slug}".`);
	}

	private refreshRoutines(selectId?: string): void {
		const next = new RoutineSystem().listRoutines();
		this.routines = next;
		if (selectId) {
			const match = next.find((r) => r.id === selectId);
			if (match) {
				this.setDraftState(structuredClone(match), true);
				return;
			}
		}
		this.renderCatalog();
	}

	private handleSave(): void {
		let toSave = this.draft;
		if (this.editorMode === "json") {
			try {
				const parsed = JSON.parse(this.jsonTextarea.value) as RoutineSystemTypes.SubroutineDefinition;
				if (!parsed || typeof parsed.id !== "string" || !Array.isArray(parsed.steps)) {
					this.setStatus("Invalid JSON: must include string id and steps array.");
					return;
				}
				toSave = parsed;
			} catch (err) {
				this.setStatus(`JSON parse error: ${(err as Error).message}`);
				return;
			}
		} else if (this.editorMode === "code" && this.draft.sourceCode) {
			const compiled = RoutineBytecode.compile(this.draft.sourceCode, this.draft.id || "main", {
				id: this.draft.id,
				name: this.draft.name,
				description: this.draft.description,
				contextMode: this.draft.contextMode,
				contextPartId: this.draft.contextPartId,
				defaultSignals: this.draft.defaultSignals,
			});
			if (!compiled.ok) {
				this.setStatus(
					`Bytecode compile failed: ${compiled.errors.map((e) => `L${e.line}: ${e.message}`).join("; ")}`,
				);
				return;
			}
			toSave = {
				...this.draft,
				routineMode: "bytecode",
				sourceCode: this.draft.sourceCode,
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
		this.refreshRoutines(cleanId);
		this.onRoutineSavedCb?.(cleanId);
		this.setStatus(
			wantMode === "bytecode"
				? `Saved compiled binary routine "${cleanId}" (.rb · ${exclusive.bytecodeB64?.length ?? 0} B64 chars).`
				: wantMode === "none"
					? `Saved metadata-only routine "${cleanId}".`
					: `Saved source routine "${cleanId}" (.rout · ${toSave.steps.length} steps).`,
		);
	}

	private handleDelete(id: string): void {
		DeveloperContentStore.deleteCustomRoutine(id);
		this.routines = new RoutineSystem().listRoutines();
		if (this.draft.id === id && this.routines[0]) {
			this.selectRoutine(this.routines[0]);
		} else {
			this.renderCatalog();
		}
		this.onRoutineSavedCb?.(id);
		this.setStatus(`Deleted custom routine "${id}".`);
	}

	private updateStep(idx: number, patch: Partial<RoutineSystemTypes.RoutineStep>): void {
		this.applyDraftChange(
			`Edit routine step #${idx + 1}`,
			(prev) => ({
				...prev,
				steps: prev.steps.map((st, i) =>
					i === idx ? ({ ...st, ...patch } as RoutineSystemTypes.RoutineStep) : st,
				),
			}),
			`routine:${this.draft.id}:step:${idx}`,
		);
	}

	private moveStep(idx: number, dir: -1 | 1): void {
		this.applyDraftChange(`Reorder routine step #${idx + 1}`, (prev) => {
			const target = idx + dir;
			if (target < 0 || target >= prev.steps.length) return prev;
			const next = [...prev.steps];
			const tmp = next[idx];
			next[idx] = next[target];
			next[target] = tmp;
			return { ...prev, steps: next };
		});
	}

	private removeStep(idx: number): void {
		this.applyDraftChange(`Remove routine step #${idx + 1}`, (prev) => ({
			...prev,
			steps: prev.steps.filter((_, i) => i !== idx),
		}));
	}

	private handleAddStep(kind: RoutineSystemTypes.RoutineStep["type"]): void {
		this.applyDraftChange(`Add ${kind} step`, (prev) => ({
			...prev,
			steps: [...prev.steps, createDefaultStep(kind, prev.contextMode ?? "global")],
		}));
	}

	private previewSound(soundId: string): void {
		if (!this.soundEngine) {
			this.soundEngine = new SoundEngine();
		}
		this.soundEngine.playSoundById(soundId);
	}

	private disposeStepCombos(): void {
		for (const c of this.stepCombos) {
			c.dispose();
		}
		this.stepCombos.length = 0;
	}

	private makeCombo(
		value: string,
		options: EditorCatalogOptionsTypes.AutocompleteOption[],
		onChange: (next: string) => void,
		placeholder?: string,
	): HTMLElement {
		const c = new AquaComboAutocomplete({ value, options, onChange, placeholder });
		this.stepCombos.push(c);
		return c.root;
	}

	private makeScopeSelect(
		scopeVal: RoutineSystemTypes.RoutineSignalScope | undefined,
		onChangeScope: (next: RoutineSystemTypes.RoutineSignalScope) => void,
	): HTMLElement {
		const sel = DomBuilder.el(
			"select",
			{
				className: "aqua-select w-full py-0.5 font-mono text-[10px]",
				onChange: () => onChangeScope(sel.value as RoutineSystemTypes.RoutineSignalScope),
			},
			DomBuilder.el("option", { value: "auto", text: "auto" }),
			DomBuilder.el("option", { value: "local", text: "local" }),
			DomBuilder.el("option", { value: "global", text: "global" }),
		);
		sel.value = scopeVal ?? "auto";
		return DomBuilder.el(
			"label",
			{ className: "block" },
			DomBuilder.el("span", { className: "block text-[9px] text-[#4b5563]", text: "Scope" }),
			sel,
		);
	}

	private makeLabeledField(label: string, control: HTMLElement, extraClass = ""): HTMLElement {
		return DomBuilder.el(
			"div",
			{ className: extraClass },
			DomBuilder.el("span", { className: "block text-[9px] text-[#4b5563]", text: label }),
			control,
		);
	}

	private makeTextInput(value: string, onChangeVal: (val: string) => void, mono = true): HTMLInputElement {
		const inp = DomBuilder.el("input", {
			type: "text",
			value,
			className: `aqua-input w-full py-0.5 text-[10px] ${mono ? "font-mono" : ""}`.trim(),
			onInput: () => onChangeVal(inp.value),
		});
		return inp;
	}

	private makeNumberInput(
		value: number,
		onChangeVal: (val: number) => void,
		step = 1,
		min?: number,
		max?: number,
	): HTMLInputElement {
		const inp = DomBuilder.el("input", {
			type: "number",
			value: String(value),
			attrs: {
				step: String(step),
				min: min !== undefined ? String(min) : undefined,
				max: max !== undefined ? String(max) : undefined,
			},
			className: "aqua-input w-full py-0.5 font-mono text-[10px] tabular-nums",
			onInput: () => onChangeVal(Number(inp.value) || 0),
		});
		return inp;
	}

	private renderStepBody(step: RoutineSystemTypes.RoutineStep, idx: number): HTMLElement {
		const targetOptions = this.getTargetOptions();
		const signalOptions = this.getSignalOptions();
		const routineOptions = this.getRoutineOptions();
		const soundOptions = this.getSoundOptions();
		const fxOptions = this.getFxOptions();
		const solverOptions = this.getSolverOptions();

		switch (step.type) {
			case "rotate_object": {
				const modeSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.updateStep(idx, { mode: modeSel.value as "set" | "add" }),
					},
					DomBuilder.el("option", { value: "set", text: "set" }),
					DomBuilder.el("option", { value: "add", text: "add" }),
				);
				modeSel.value = step.mode ?? "set";
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-6" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(
							step.targetId,
							targetOptions,
							(targetId) => this.updateStep(idx, { targetId }),
							"@self or object ID...",
						),
						"sm:col-span-2",
					),
					...(["X°", "Y°", "Z°"] as const).map((lbl, i) =>
						this.makeLabeledField(
							`Rot ${lbl}`,
							this.makeNumberInput(
								step.rotDeg[i],
								(val) => {
									const nextRot: [number, number, number] = [...step.rotDeg] as [number, number, number];
									nextRot[i] = val;
									this.updateStep(idx, { rotDeg: nextRot });
								},
								5,
							),
						),
					),
					this.makeLabeledField("Mode", modeSel),
				);
			}

			case "move_object": {
				const modeSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.updateStep(idx, { mode: modeSel.value as "set" | "add" }),
					},
					DomBuilder.el("option", { value: "set", text: "set" }),
					DomBuilder.el("option", { value: "add", text: "add" }),
				);
				modeSel.value = step.mode ?? "set";
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-6" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(
							step.targetId,
							targetOptions,
							(targetId) => this.updateStep(idx, { targetId }),
							"@self or ID...",
						),
						"sm:col-span-2",
					),
					...(["X", "Y", "Z"] as const).map((lbl, i) =>
						this.makeLabeledField(
							`Pos ${lbl}`,
							this.makeNumberInput(
								step.pos[i],
								(val) => {
									const nextPos: [number, number, number] = [...step.pos] as [number, number, number];
									nextPos[i] = val;
									this.updateStep(idx, { pos: nextPos });
								},
								0.1,
							),
						),
					),
					this.makeLabeledField("Mode", modeSel),
				);
			}

			case "set_object_visible": {
				const chk = DomBuilder.el("input", {
					type: "checkbox",
					checked: step.visible,
					className: "aqua-checkbox",
					onChange: () => this.updateStep(idx, { visible: chk.checked }),
				});
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
					),
					DomBuilder.el(
						"label",
						{ className: "aqua-checkbox-row flex items-end gap-1.5 pb-0.5 text-[10px]" },
						chk,
						DomBuilder.el("span", { text: "Visible" }),
					),
				);
			}

			case "set_signal":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-5" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
						"sm:col-span-2",
					),
					this.makeLabeledField(
						"Value (bool/num/str)",
						this.makeTextInput(String(step.value), (val) =>
							this.updateStep(idx, { value: parseSignalInput(val) }),
						),
						"sm:col-span-2",
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);

			case "toggle_signal":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Boolean Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
						"sm:col-span-3",
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);

			case "math_op": {
				const ops = [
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
				] as const;
				const opSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, { op: opSel.value as RoutineSystemTypes.MathOperationKind }),
					},
					...ops.map((op) => DomBuilder.el("option", { value: op, text: op })),
				);
				opSel.value = step.op;
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-5" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
						"sm:col-span-2",
					),
					this.makeLabeledField("Op", opSel),
					this.makeLabeledField(
						"Value",
						this.makeNumberInput(step.value ?? 0, (val) => this.updateStep(idx, { value: val }), 0.1),
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);
			}

			case "random": {
				const intChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: step.integer !== false,
					className: "aqua-checkbox",
					onChange: () => this.updateStep(idx, { integer: intChk.checked }),
				});
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-6" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
						"sm:col-span-2",
					),
					this.makeLabeledField(
						"Min",
						this.makeNumberInput(step.min, (min) => this.updateStep(idx, { min })),
					),
					this.makeLabeledField(
						"Max",
						this.makeNumberInput(step.max, (max) => this.updateStep(idx, { max })),
					),
					DomBuilder.el(
						"label",
						{ className: "aqua-checkbox-row flex items-end gap-1 pb-0.5 text-[10px]" },
						intChk,
						DomBuilder.el("span", { text: "Int" }),
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);
			}

			case "read_solver":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Solver Metric",
						this.makeCombo(step.query, solverOptions, (q) =>
							this.updateStep(idx, { query: q as RoutineSystemTypes.SolverQueryKind }),
						),
					),
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(
							step.targetId ?? "",
							targetOptions,
							(val) => this.updateStep(idx, { targetId: val || undefined }),
							"@self or fixture...",
						),
					),
					this.makeLabeledField(
						"Store Signal",
						this.makeCombo(step.storeSignal, signalOptions, (storeSignal) =>
							this.updateStep(idx, { storeSignal }),
						),
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);

			case "repeat":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					this.makeLabeledField(
						"Count",
						this.makeNumberInput(
							step.count,
							(val) => this.updateStep(idx, { count: Math.max(1, val || 1) }),
							1,
							1,
							50,
						),
					),
					this.makeLabeledField(
						"Routine ID to Repeat",
						this.makeCombo(
							step.routineId ?? "",
							routineOptions,
							(val) => this.updateStep(idx, { routineId: val || undefined }),
							"Select routine...",
						),
					),
				);

			case "wait":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					this.makeLabeledField(
						"Delay (sec)",
						this.makeNumberInput(
							step.durationSec,
							(val) => this.updateStep(idx, { durationSec: Math.max(0.1, val || 0.5) }),
							0.25,
							0.1,
						),
					),
					this.makeLabeledField(
						"Then Routine",
						this.makeCombo(
							step.thenRoutine ?? "",
							routineOptions,
							(val) => this.updateStep(idx, { thenRoutine: val || undefined }),
							"Select routine...",
						),
					),
				);

			case "toggle_fixture_switch": {
				const rockerSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, { rocker: rockerSel.value as "left" | "right" | "both" }),
					},
					DomBuilder.el("option", { value: "left", text: "left" }),
					DomBuilder.el("option", { value: "right", text: "right" }),
					DomBuilder.el("option", { value: "both", text: "both" }),
				);
				rockerSel.value = step.rocker ?? "left";

				const forceSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, {
								state: forceSel.value === "toggle" ? undefined : forceSel.value === "on",
							}),
					},
					DomBuilder.el("option", { value: "toggle", text: "toggle" }),
					DomBuilder.el("option", { value: "on", text: "force ON" }),
					DomBuilder.el("option", { value: "off", text: "force OFF" }),
				);
				forceSel.value = step.state === undefined ? "toggle" : step.state ? "on" : "off";

				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					this.makeLabeledField(
						"Fixture / @self",
						this.makeCombo(step.fixtureId, targetOptions, (fixtureId) =>
							this.updateStep(idx, { fixtureId }),
						),
					),
					this.makeLabeledField("Rocker", rockerSel),
					this.makeLabeledField("Force State", forceSel),
				);
			}

			case "set_breaker": {
				const chk = DomBuilder.el("input", {
					type: "checkbox",
					checked: step.on,
					className: "aqua-checkbox",
					onChange: () => this.updateStep(idx, { on: chk.checked }),
				});
				return DomBuilder.el(
					"label",
					{ className: "aqua-checkbox-row flex items-center gap-1.5 text-[10px]" },
					chk,
					DomBuilder.el("span", { text: "Main Breaker ON" }),
				);
			}

			case "set_subpart_signal":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
					),
					this.makeLabeledField(
						"Subpart Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
					),
					this.makeLabeledField(
						"Value",
						this.makeTextInput(String(step.value), (val) =>
							this.updateStep(idx, { value: parseSignalInput(val) }),
						),
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);

			case "set_component_prop":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-5" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
					),
					this.makeLabeledField(
						"Component",
						this.makeCombo(
							step.component,
							[
								{ value: "Transform", label: "Transform", group: "Component" },
								{ value: "Mesh", label: "Mesh", group: "Component" },
								{ value: "Light", label: "Light", group: "Component" },
								{ value: "Collider", label: "Collider", group: "Component" },
								{ value: "Interactable", label: "Interactable", group: "Component" },
								{ value: "Subpart", label: "Subpart", group: "Component" },
								{ value: "Terrain", label: "Terrain", group: "Component" },
								{ value: "Tree", label: "Tree", group: "Component" },
								{ value: "Skybox", label: "Skybox", group: "Component" },
							],
							(component) => this.updateStep(idx, { component }),
							"Light",
						),
					),
					this.makeLabeledField(
						"Property",
						this.makeCombo(
							step.property,
							[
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
							],
							(property) => this.updateStep(idx, { property }),
							"intensity",
						),
					),
					this.makeLabeledField(
						"Value",
						this.makeTextInput(String(step.value), (val) =>
							this.updateStep(idx, { value: parseSignalInput(val) }),
						),
					),
					this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
				);

			case "play_sound":
				return DomBuilder.el(
					"div",
					{ className: "flex items-end gap-1" },
					this.makeLabeledField(
						"Sound Asset ID",
						this.makeCombo(
							step.soundId,
							soundOptions,
							(soundId) => this.updateStep(idx, { soundId }),
							"Select sound...",
						),
						"min-w-0 flex-1",
					),
					DomBuilder.createAquaButton({
						label: "Play",
						icon: "volume",
						size: "xs",
						title: "Audition sound",
						onClick: () => this.previewSound(step.soundId),
					}),
				);

			case "spawn_fx":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					this.makeLabeledField(
						"FX Kind",
						this.makeCombo(step.fxKind, fxOptions, (fxKind) =>
							this.updateStep(idx, { fxKind: fxKind as "sparks" | "smoke" | "flash" }),
						),
					),
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(step.targetId ?? "", targetOptions, (val) =>
							this.updateStep(idx, { targetId: val || undefined }),
						),
					),
				);

			case "set_time_of_day": {
				const sel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.updateStep(idx, { mode: sel.value as "day" | "night" | "toggle" }),
					},
					DomBuilder.el("option", { value: "day", text: "day" }),
					DomBuilder.el("option", { value: "night", text: "night" }),
					DomBuilder.el("option", { value: "toggle", text: "toggle" }),
				);
				sel.value = step.mode;
				return this.makeLabeledField("Time Mode", sel);
			}

			case "give_cash":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1" },
					this.makeLabeledField(
						"Amount ($)",
						this.makeNumberInput(step.amount, (amount) => this.updateStep(idx, { amount })),
					),
					this.makeLabeledField(
						"Reason",
						this.makeTextInput(step.reason ?? "", (reason) => this.updateStep(idx, { reason }), false),
					),
				);

			case "give_item": {
				const kinds = ["bulb", "switch", "lamp_base", "outlet", "appliance"] as const;
				const kindSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => {
							this.updateStep(idx, {
								kind: kindSel.value as "bulb" | "switch" | "lamp_base" | "outlet" | "appliance",
							});
							this.renderStepsList();
						},
					},
					...kinds.map((k) => DomBuilder.el("option", { value: k, text: k })),
				);
				kindSel.value = step.kind;
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-4 gap-1" },
					this.makeLabeledField("Kind", kindSel),
					this.makeLabeledField(
						"Item ID",
						this.makeCombo(
							step.itemId,
							EditorCatalogOptions.getCatalogItemOptions(step.kind),
							(itemId) => this.updateStep(idx, { itemId }),
						),
						"col-span-2",
					),
					this.makeLabeledField(
						"Qty",
						this.makeNumberInput(
							step.quantity ?? 1,
							(val) => this.updateStep(idx, { quantity: Math.max(1, val || 1) }),
							1,
							1,
						),
					),
				);
			}

			case "open_ui": {
				const sel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, {
								screen: sel.value as "shop" | "settings" | "missions" | "developer" | "none",
							}),
					},
					DomBuilder.el("option", { value: "shop", text: "shop" }),
					DomBuilder.el("option", { value: "settings", text: "settings" }),
					DomBuilder.el("option", { value: "missions", text: "missions" }),
					DomBuilder.el("option", { value: "developer", text: "developer" }),
					DomBuilder.el("option", { value: "none", text: "none (close modals)" }),
				);
				sel.value = step.screen;
				return this.makeLabeledField("Screen", sel);
			}

			case "set_ui_prop":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"UI ID",
						this.makeTextInput(step.uiId, (uiId) => this.updateStep(idx, { uiId })),
					),
					this.makeLabeledField(
						"Element ID",
						this.makeTextInput(step.elementId, (elementId) => this.updateStep(idx, { elementId })),
					),
					this.makeLabeledField(
						"Property",
						this.makeTextInput(step.property, (property) => this.updateStep(idx, { property })),
					),
					this.makeLabeledField(
						"Value",
						this.makeTextInput(String(step.value), (val) =>
							this.updateStep(idx, { value: parseSignalInput(val) }),
						),
					),
				);

			case "close_ui":
				return this.makeLabeledField(
					"UI ID",
					this.makeTextInput(step.uiId, (uiId) => this.updateStep(idx, { uiId })),
				);

			case "start_grandma_inspection":
				return DomBuilder.el("div", {
					className: "text-[10px] text-[#4b5563]",
					text: "Triggers Grandma's inspection cutscene & automated walkthrough.",
				});

			case "teleport_player":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					...(["X", "Y", "Z"] as const).map((lbl, i) =>
						this.makeLabeledField(
							`Target ${lbl}`,
							this.makeNumberInput(
								step.pos[i],
								(val) => {
									const nextPos: [number, number, number] = [...step.pos] as [number, number, number];
									nextPos[i] = val;
									this.updateStep(idx, { pos: nextPos });
								},
								0.25,
							),
						),
					),
				);

			case "if": {
				const ops = ["==", "!=", ">", ">=", "<", "<=", "contains"] as const;
				const opSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, {
								operator: opSel.value as RoutineSystemTypes.RoutineCompareOperator,
							}),
					},
					...ops.map((o) => DomBuilder.el("option", { value: o, text: o })),
				);
				opSel.value = step.operator;
				const inlineSummary =
					Boolean(step.thenSteps?.length) || Boolean(step.elseSteps?.length)
						? DomBuilder.el(
								"div",
								{
									className:
										"grid grid-cols-2 gap-1 rounded border border-[#cfd5df] bg-[#f4f6f9] p-1 font-mono text-[9px]",
								},
								DomBuilder.el("div", {
									text: `THEN (${step.thenSteps?.length ?? 0}): ${(step.thenSteps ?? []).map((s) => s.type).join(", ")}`,
								}),
								DomBuilder.el("div", {
									text: `ELSE (${step.elseSteps?.length ?? 0}): ${(step.elseSteps ?? []).map((s) => s.type).join(", ")}`,
								}),
							)
						: null;

				return DomBuilder.el(
					"div",
					{ className: "space-y-1" },
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1 sm:grid-cols-6" },
						this.makeLabeledField(
							"Signal",
							this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
							"sm:col-span-2",
						),
						this.makeLabeledField("Op", opSel),
						this.makeLabeledField(
							"Operand",
							this.makeTextInput(String(step.operand), (val) =>
								this.updateStep(idx, { operand: parseSignalInput(val) }),
							),
						),
						this.makeScopeSelect(step.scope, (scope) => this.updateStep(idx, { scope })),
						this.makeLabeledField(
							"Then Routine",
							this.makeCombo(
								step.thenRoutine ?? "",
								routineOptions,
								(val) => this.updateStep(idx, { thenRoutine: val || undefined }),
								step.thenSteps?.length ? `(${step.thenSteps.length})` : "routine",
							),
						),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-1 gap-1 sm:grid-cols-2" },
						this.makeLabeledField(
							"Else Routine (optional)",
							this.makeCombo(
								step.elseRoutine ?? "",
								routineOptions,
								(val) => this.updateStep(idx, { elseRoutine: val || undefined }),
								step.elseSteps?.length ? `(${step.elseSteps.length} inline)` : "routine_id",
							),
						),
						inlineSummary,
					),
				);
			}

			case "call_subroutine":
				return this.makeLabeledField(
					"Subroutine ID",
					this.makeCombo(step.routineId, routineOptions, (routineId) =>
						this.updateStep(idx, { routineId }),
					),
				);

			case "context_message":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-3" },
					this.makeLabeledField(
						"Title",
						this.makeTextInput(step.title ?? "", (title) => this.updateStep(idx, { title }), false),
					),
					this.makeLabeledField(
						"Button Label",
						this.makeTextInput(
							step.buttonLabel ?? "",
							(buttonLabel) => this.updateStep(idx, { buttonLabel }),
							false,
						),
					),
					this.makeLabeledField(
						"Message (Supports {{@self}}, {{signal}}, {{global:signal}})",
						this.makeTextInput(step.message, (message) => this.updateStep(idx, { message }), false),
						"sm:col-span-3",
					),
				);

			case "hint":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Hint Text (Supports {{signal}} & {{@self}})",
						this.makeTextInput(step.message, (message) => this.updateStep(idx, { message }), false),
						"sm:col-span-3",
					),
					this.makeLabeledField(
						"Timeout (s)",
						this.makeNumberInput(
							step.timeoutSec ?? 4,
							(val) => this.updateStep(idx, { timeoutSec: Math.max(0.5, val || 4) }),
							0.5,
							0.5,
						),
					),
				);

			case "scale_object": {
				const modeSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.updateStep(idx, { mode: modeSel.value as "set" | "add" }),
					},
					DomBuilder.el("option", { value: "set", text: "set" }),
					DomBuilder.el("option", { value: "add", text: "add" }),
				);
				modeSel.value = step.mode ?? "set";
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-6" },
					this.makeLabeledField(
						"Target (@self / ID)",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
						"sm:col-span-2",
					),
					...(["X", "Y", "Z"] as const).map((lbl, i) =>
						this.makeLabeledField(
							`Scale ${lbl}`,
							this.makeNumberInput(
								step.scale[i],
								(val) => {
									const nextScale: [number, number, number] = [...step.scale] as [number, number, number];
									nextScale[i] = val;
									this.updateStep(idx, { scale: nextScale });
								},
								0.1,
							),
						),
					),
					this.makeLabeledField("Mode", modeSel),
				);
			}

			case "lerp_value":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-5" },
					this.makeLabeledField(
						"Target Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
						"sm:col-span-2",
					),
					this.makeLabeledField(
						"From",
						this.makeNumberInput(step.from, (from) => this.updateStep(idx, { from }), 0.1),
					),
					this.makeLabeledField(
						"To",
						this.makeNumberInput(step.to, (to) => this.updateStep(idx, { to }), 0.1),
					),
					this.makeLabeledField(
						"t (0..1)",
						this.makeNumberInput(step.t, (t) => this.updateStep(idx, { t }), 0.05),
					),
				);

			case "string_op": {
				const ops = ["concat", "upper", "lower", "trim", "replace", "len"] as const;
				const opSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, { op: opSel.value as RoutineSystemTypes.StringOperationKind }),
					},
					...ops.map((o) => DomBuilder.el("option", { value: o, text: o })),
				);
				opSel.value = step.op;
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
					),
					this.makeLabeledField("Op", opSel),
					this.makeLabeledField(
						"Arg A",
						this.makeTextInput(step.argA ?? "", (argA) => this.updateStep(idx, { argA })),
					),
					this.makeLabeledField(
						"Replace With",
						this.makeTextInput(step.argB ?? "", (argB) => this.updateStep(idx, { argB })),
					),
				);
			}

			case "set_light_state": {
				const enSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () => this.updateStep(idx, { enabled: enSel.value === "true" }),
					},
					DomBuilder.el("option", { value: "true", text: "on" }),
					DomBuilder.el("option", { value: "false", text: "off" }),
				);
				enSel.value = step.enabled ? "true" : "false";
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Target Light",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
					),
					this.makeLabeledField("Enabled", enSel),
					this.makeLabeledField(
						"Color Hex",
						this.makeTextInput(step.colorHex ?? "", (colorHex) => this.updateStep(idx, { colorHex })),
					),
					this.makeLabeledField(
						"Intensity",
						this.makeNumberInput(
							step.intensity ?? 2.5,
							(intensity) => this.updateStep(idx, { intensity }),
							0.2,
						),
					),
				);
			}

			case "set_material_prop":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-3" },
					this.makeLabeledField(
						"Target Mesh",
						this.makeCombo(step.targetId, targetOptions, (targetId) =>
							this.updateStep(idx, { targetId }),
						),
					),
					this.makeLabeledField(
						"Property",
						this.makeTextInput(step.property, (property) => this.updateStep(idx, { property })),
					),
					this.makeLabeledField(
						"Value",
						this.makeTextInput(String(step.value), (val) =>
							this.updateStep(idx, { value: parseSignalInput(val) }),
						),
					),
				);

			case "emit_event":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-2" },
					this.makeLabeledField(
						"Event Name",
						this.makeTextInput(step.eventName, (eventName) => this.updateStep(idx, { eventName })),
					),
					this.makeLabeledField(
						"Payload",
						this.makeTextInput(
							step.payload !== undefined ? String(step.payload) : "",
							(val) => this.updateStep(idx, { payload: parseSignalInput(val) }),
						),
					),
				);

			case "set_timer": {
				const repChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: Boolean(step.repeat),
					className: "aqua-checkbox",
					onChange: () => this.updateStep(idx, { repeat: repChk.checked }),
				});
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Timer ID",
						this.makeTextInput(step.timerId, (timerId) => this.updateStep(idx, { timerId })),
					),
					this.makeLabeledField(
						"Interval (s)",
						this.makeNumberInput(
							step.intervalSec,
							(val) => this.updateStep(idx, { intervalSec: Math.max(0.05, val || 1) }),
							0.1,
							0.05,
						),
					),
					this.makeLabeledField(
						"Trigger Routine",
						this.makeCombo(step.routineId, routineOptions, (routineId) =>
							this.updateStep(idx, { routineId }),
						),
					),
					DomBuilder.el(
						"label",
						{ className: "aqua-checkbox-row flex items-end gap-1 pb-0.5 text-[10px]" },
						repChk,
						DomBuilder.el("span", { text: "Repeat" }),
					),
				);
			}

			case "cancel_timer":
				return this.makeLabeledField(
					"Timer ID",
					this.makeTextInput(step.timerId, (timerId) => this.updateStep(idx, { timerId })),
				);

			case "stop_sound":
				return this.makeLabeledField(
					"Sound ID (blank = all active sounds)",
					this.makeCombo(step.soundId ?? "", soundOptions, (soundId) =>
						this.updateStep(idx, { soundId }),
					),
				);

			case "camera_fx": {
				const fxSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, {
								fxKind: fxSel.value as RoutineSystemTypes.CameraFxStep["fxKind"],
							}),
					},
					DomBuilder.el("option", { value: "shake", text: "shake" }),
					DomBuilder.el("option", { value: "fov_pulse", text: "fov_pulse" }),
					DomBuilder.el("option", { value: "flash", text: "flash" }),
				);
				fxSel.value = step.fxKind;
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-3 gap-1" },
					this.makeLabeledField("Effect", fxSel),
					this.makeLabeledField(
						"Intensity",
						this.makeNumberInput(
							step.intensity ?? 0.4,
							(intensity) => this.updateStep(idx, { intensity }),
							0.1,
						),
					),
					this.makeLabeledField(
						"Duration (s)",
						this.makeNumberInput(
							step.durationSec ?? 0.35,
							(val) => this.updateStep(idx, { durationSec: val || 0.2 }),
							0.1,
						),
					),
				);
			}

			case "while_loop": {
				const ops = ["==", "!=", "<", "<=", ">", ">="] as const;
				const opSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, {
								operator: opSel.value as RoutineSystemTypes.RoutineCompareOperator,
							}),
					},
					...ops.map((o) => DomBuilder.el("option", { value: o, text: o })),
				);
				opSel.value = step.operator;
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-1 sm:grid-cols-5" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
					),
					this.makeLabeledField("Op", opSel),
					this.makeLabeledField(
						"Operand",
						this.makeTextInput(String(step.operand), (val) =>
							this.updateStep(idx, { operand: parseSignalInput(val) }),
						),
					),
					this.makeLabeledField(
						"Max Iters",
						this.makeNumberInput(
							step.maxIterations ?? 32,
							(val) => this.updateStep(idx, { maxIterations: val || 32 }),
							1,
							1,
							256,
						),
					),
					this.makeLabeledField(
						"Body Routine",
						this.makeCombo(step.routineId ?? "", routineOptions, (routineId) =>
							this.updateStep(idx, { routineId }),
						),
					),
				);
			}

			case "switch_case":
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-2" },
					this.makeLabeledField(
						"Signal",
						this.makeCombo(step.signal, signalOptions, (signal) => this.updateStep(idx, { signal })),
					),
					this.makeLabeledField(
						"Default Routine",
						this.makeCombo(step.defaultRoutine ?? "", routineOptions, (defaultRoutine) =>
							this.updateStep(idx, { defaultRoutine }),
						),
					),
				);

			case "complete_task":
				return this.makeLabeledField(
					"Task ID",
					this.makeTextInput(step.taskId, (taskId) => this.updateStep(idx, { taskId })),
				);

			case "log_debug": {
				const chSel = DomBuilder.el(
					"select",
					{
						className: "aqua-select w-full py-0.5 font-mono text-[10px]",
						onChange: () =>
							this.updateStep(idx, { channel: chSel.value as "info" | "warn" | "debug" }),
					},
					DomBuilder.el("option", { value: "info", text: "info" }),
					DomBuilder.el("option", { value: "warn", text: "warn" }),
					DomBuilder.el("option", { value: "debug", text: "debug" }),
				);
				chSel.value = step.channel ?? "info";
				return DomBuilder.el(
					"div",
					{ className: "grid grid-cols-1 gap-1 sm:grid-cols-4" },
					this.makeLabeledField(
						"Log Message",
						this.makeTextInput(step.message, (message) => this.updateStep(idx, { message })),
						"sm:col-span-3",
					),
					this.makeLabeledField("Channel", chSel),
				);
			}
		}
	}

	private renderStepsList(): void {
		this.disposeStepCombos();
		DomBuilder.replaceWithFragment(this.stepsListEl, (f) => {
			if (this.draft.steps.length === 0) {
				f.appendChild(
					DomBuilder.el("div", {
						className:
							"rounded border border-dashed border-[#b8c0cd] bg-[#f9fafc] p-4 text-center text-[10px] text-[#6b7280]",
						text: "No steps yet. Add a step above.",
					}),
				);
				return;
			}
			for (let idx = 0; idx < this.draft.steps.length; idx++) {
				const step = this.draft.steps[idx];
				const selected = this.selectedStepIdx === idx;
				const card = DomBuilder.el(
					"div",
					{
						className: selected
							? "rounded border border-[#2468df] bg-[#eef5ff] p-1 text-[10px] shadow-xs"
							: "rounded border border-[#c5ccd6] bg-white p-1 text-[10px]",
						onClick: () => {
							if (this.selectedStepIdx !== idx) {
								this.selectedStepIdx = idx;
								this.updateStepSelectionHighlights();
								this.emitStatus();
							}
						},
					},
					DomBuilder.el(
						"div",
						{ className: "mb-1 flex items-center justify-between gap-1" },
						DomBuilder.el(
							"div",
							{ className: "flex items-center gap-1" },
							DomBuilder.el("span", {
								className: "studio-chip",
								text: `#${idx + 1}`,
							}),
							DomBuilder.el("span", {
								className: "font-mono text-[10px] font-bold text-[#1b50a8]",
								text: step.type,
							}),
						),
						DomBuilder.el(
							"div",
							{ className: "flex items-center gap-0.5" },
							DomBuilder.createAquaButton({
								label: "",
								icon: "arrow-up",
								size: "xs",
								disabled: idx === 0,
								title: "Move step up",
								onClick: () => this.moveStep(idx, -1),
							}),
							DomBuilder.createAquaButton({
								label: "",
								icon: "arrow-down",
								size: "xs",
								disabled: idx === this.draft.steps.length - 1,
								title: "Move step down",
								onClick: () => this.moveStep(idx, 1),
							}),
							DomBuilder.createAquaButton({
								label: "",
								icon: "trash",
								variant: "danger",
								size: "xs",
								title: "Delete step",
								onClick: () => this.removeStep(idx),
							}),
						),
					),
					this.renderStepBody(step, idx),
				);
				card.dataset.stepIndex = String(idx);
				f.appendChild(card);
			}
		});
	}

	private updateStepSelectionHighlights(): void {
		const children = this.stepsListEl.children;
		for (let i = 0; i < children.length; i++) {
			const el = children[i] as HTMLElement;
			const idx = Number(el.dataset.stepIndex ?? "-1");
			el.className =
				idx === this.selectedStepIdx
					? "rounded border border-[#2468df] bg-[#eef5ff] p-1 text-[10px] shadow-xs"
					: "rounded border border-[#c5ccd6] bg-white p-1 text-[10px]";
		}
	}

	private renderSandboxSignals(): void {
		DomBuilder.replaceWithFragment(this.sandboxSignalsListEl, (f) => {
			for (const [k, v] of Object.entries(this.sandboxLocalSignals)) {
				f.appendChild(
					DomBuilder.el(
						"div",
						{
							className:
								"flex items-center justify-between rounded border border-[#b4cce8] bg-[#eaf3fe] px-1 py-0.5 font-mono text-[9px] text-[#184486]",
						},
						DomBuilder.el("span", {
							className: "truncate",
							text: `[local] ${k} = ${JSON.stringify(v)}`,
						}),
						DomBuilder.el("button", {
							type: "button",
							text: "×",
							className: "font-bold text-[#c53030] hover:text-[#991b1b]",
							onClick: () => {
								delete this.sandboxLocalSignals[k];
								this.renderSandboxSignals();
							},
						}),
					),
				);
			}
			for (const [k, v] of Object.entries(this.sandboxGlobalSignals)) {
				f.appendChild(
					DomBuilder.el(
						"div",
						{
							className:
								"flex items-center justify-between rounded border border-[#cfd5df] bg-white px-1 py-0.5 font-mono text-[9px] text-[#374151]",
						},
						DomBuilder.el("span", {
							className: "truncate",
							text: `[global] ${k} = ${JSON.stringify(v)}`,
						}),
						DomBuilder.el("button", {
							type: "button",
							text: "×",
							className: "font-bold text-[#c53030] hover:text-[#991b1b]",
							onClick: () => {
								delete this.sandboxGlobalSignals[k];
								this.renderSandboxSignals();
							},
						}),
					),
				);
			}
		});
	}

	private renderPreviewMessages(): void {
		if (this.previewHint) {
			this.previewHintEl.hidden = false;
			this.previewHintEl.className =
				"mb-1 rounded border border-[#8fb7ee] bg-[#e9f3fe] px-1.5 py-1 text-[10px] text-[#143d7d]";
			DomBuilder.replaceWithFragment(this.previewHintEl, (f) => {
				f.appendChild(
					DomBuilder.el("div", {
						className: "font-mono text-[8.5px] font-bold uppercase text-[#1b50a8]",
						text: `Hint (${this.previewHint!.timeoutSec}s)`,
					}),
				);
				f.appendChild(DomBuilder.el("div", { text: this.previewHint!.message }));
			});
		} else {
			this.previewHintEl.hidden = true;
		}

		if (this.previewContextMsg) {
			this.previewContextEl.hidden = false;
			this.previewContextEl.className =
				"mb-1 rounded border border-[#d69e2e] bg-[#fef3c7] px-1.5 py-1 text-[10px] text-[#78350f]";
			DomBuilder.replaceWithFragment(this.previewContextEl, (f) => {
				f.appendChild(
					DomBuilder.el("div", {
						className: "font-bold text-[#92400e]",
						text: this.previewContextMsg!.title,
					}),
				);
				f.appendChild(DomBuilder.el("div", { text: this.previewContextMsg!.message }));
			});
		} else {
			this.previewContextEl.hidden = true;
		}
	}

	private renderSandboxLog(): void {
		DomBuilder.replaceWithFragment(this.sandboxLogEl, (f) => {
			if (this.sandboxLog.length === 0) {
				f.appendChild(
					DomBuilder.el("span", {
						className: "text-[#6b7280]",
						text: "Click Run Test to simulate execution.",
					}),
				);
				return;
			}
			const wrap = DomBuilder.el("div", { className: "space-y-0.5" });
			for (const line of this.sandboxLog) {
				wrap.appendChild(DomBuilder.el("div", { text: line }));
			}
			f.appendChild(wrap);
		});
	}

	private handleRunSandbox(): void {
		const logs: string[] = [];
		this.previewHint = null;
		this.previewContextMsg = null;
		const simContext: RoutineSystemTypes.RoutineExecutionContext = {
			partInstanceId: this.simTargetInstance.trim() || "sim_instance",
			partAssetId: this.draft.contextPartId || undefined,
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
				logs.push(
					`set_light_state -> "${targetId}" enabled=${enabled} color=${colorHex ?? "-"} intensity=${intensity ?? "-"}`,
				),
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
			onDebugLog: (channel, message) => logs.push(`[${channel}] ${message}`),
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
				this.previewHint = hint;
			},
			onContextMessage: (msg) => {
				logs.push(`context_message -> [${msg.title}] "${msg.message}"`);
				this.previewContextMsg = msg;
			},
		});

		for (const [k, v] of Object.entries(this.sandboxGlobalSignals)) {
			sys.setSignal(k, v);
		}
		for (const [k, v] of Object.entries(this.sandboxLocalSignals)) {
			sys.setScopedSignal(scopeKey, k, v, simContext);
		}
		sys.registerInlineRoutine(this.draft);
		const result = sys.executeRoutine(this.draft.id, undefined, 0, simContext);
		this.sandboxGlobalSignals = sys.getAllSignals();
		this.sandboxLocalSignals = sys.getAllScopedSignals(scopeKey);
		logs.push(
			result.ok
				? `Completed "${this.draft.id}" (context="${scopeKey}", ${result.stepsExecuted} step(s)).`
				: `Error: ${result.error ?? "Failed"}`,
		);
		this.sandboxLog = logs;
		sys.disposePendingWaits();

		this.renderSandboxSignals();
		this.renderPreviewMessages();
		this.renderSandboxLog();
	}
}
