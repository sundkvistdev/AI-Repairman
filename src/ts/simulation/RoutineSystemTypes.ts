export namespace RoutineSystemTypes {
	export type RoutineSignalValue = number | boolean | string;

	export type RoutineCompareOperator = "==" | "!=" | ">" | ">=" | "<" | "<=" | "contains";

	export type SolverQueryKind =
		| "mains_on"
		| "total_watts"
		| "total_amps"
		| "short_circuit"
		| "hazard_count"
		| "fixture_voltage"
		| "fixture_current"
		| "fixture_lit"
		| "fixture_switch_on"
		| "fixture_cover_removed"
		| "room_name"
		| "player_cash"
		| "tasks_completed"
		| "time_of_day"
		| "player_pos_x"
		| "player_pos_y"
		| "player_pos_z"
		| "distance_to_self"
		| "grandma_passed"
		| "grandma_active"
		| "elapsed_sec"
		| "signal_exists";

	export type MathOperationKind =
		| "add"
		| "sub"
		| "mul"
		| "div"
		| "mod"
		| "round"
		| "floor"
		| "ceil"
		| "abs"
		| "clamp"
		| "min"
		| "max"
		| "pow"
		| "sqrt"
		| "sin"
		| "cos";

	export type StringOperationKind = "concat" | "upper" | "lower" | "trim" | "replace" | "len";

	export type RoutineContextMode = "global" | "part_local";

	export type RoutineSignalScope = "auto" | "local" | "global";

	export type RoutineStorageMode = "source" | "bytecode" | "none";

	export interface RoutineExecutionContext {
		scopeId?: string;
		partInstanceId?: string;
		partAssetId?: string;
		fixtureId?: string;
		subpartId?: string;
		subpartPath?: string;
		room?: string;
	}

	export interface RotateObjectStep {
		type: "rotate_object";
		targetId: string;
		rotDeg: [number, number, number];
		mode?: "set" | "add";
	}

	export interface MoveObjectStep {
		type: "move_object";
		targetId: string;
		pos: [number, number, number];
		mode?: "set" | "add";
	}

	export interface ScaleObjectStep {
		type: "scale_object";
		targetId: string;
		scale: [number, number, number];
		mode?: "set" | "add";
	}

	export interface SetObjectVisibleStep {
		type: "set_object_visible";
		targetId: string;
		visible: boolean;
	}

	export interface SetSignalStep {
		type: "set_signal";
		signal: string;
		value: RoutineSignalValue;
		scope?: RoutineSignalScope;
	}

	export interface ToggleSignalStep {
		type: "toggle_signal";
		signal: string;
		scope?: RoutineSignalScope;
	}

	export interface MathOpStep {
		type: "math_op";
		signal: string;
		op: MathOperationKind;
		value?: number;
		min?: number;
		max?: number;
		scope?: RoutineSignalScope;
	}

	export interface LerpValueStep {
		type: "lerp_value";
		signal: string;
		from: number;
		to: number;
		t: number;
		scope?: RoutineSignalScope;
	}

	export interface StringOpStep {
		type: "string_op";
		signal: string;
		op: StringOperationKind;
		argA?: string;
		argB?: string;
		storeSignal?: string;
		scope?: RoutineSignalScope;
	}

	export interface RandomStep {
		type: "random";
		signal: string;
		min: number;
		max: number;
		integer?: boolean;
		scope?: RoutineSignalScope;
	}

	export interface ReadSolverStep {
		type: "read_solver";
		query: SolverQueryKind;
		targetId?: string;
		storeSignal: string;
		scope?: RoutineSignalScope;
	}

	export interface RepeatStep {
		type: "repeat";
		count: number;
		routineId?: string;
		steps?: RoutineStep[];
	}

	export interface WhileLoopStep {
		type: "while_loop";
		signal: string;
		operator: RoutineCompareOperator;
		operand: RoutineSignalValue;
		maxIterations?: number;
		scope?: RoutineSignalScope;
		steps?: RoutineStep[];
		routineId?: string;
	}

	export interface SwitchCaseBranch {
		value: RoutineSignalValue;
		steps?: RoutineStep[];
		routineId?: string;
	}

	export interface SwitchCaseStep {
		type: "switch_case";
		signal: string;
		scope?: RoutineSignalScope;
		cases: SwitchCaseBranch[];
		defaultSteps?: RoutineStep[];
		defaultRoutine?: string;
	}

	export interface WaitStep {
		type: "wait";
		durationSec: number;
		thenRoutine?: string;
		thenSteps?: RoutineStep[];
	}

	export interface SetTimerStep {
		type: "set_timer";
		timerId: string;
		intervalSec: number;
		routineId: string;
		repeat?: boolean;
	}

	export interface CancelTimerStep {
		type: "cancel_timer";
		timerId: string;
	}

	export interface ToggleFixtureSwitchStep {
		type: "toggle_fixture_switch";
		fixtureId: string;
		rocker?: "left" | "right" | "both";
		state?: boolean;
	}

	export interface SetBreakerStep {
		type: "set_breaker";
		on: boolean;
	}

	export interface SetSubpartSignalStep {
		type: "set_subpart_signal";
		targetId: string;
		signal: string;
		value: RoutineSignalValue;
		scope?: RoutineSignalScope;
	}

	export interface SetComponentPropStep {
		type: "set_component_prop";
		targetId: string;
		component: string;
		property: string;
		value: RoutineSignalValue;
		scope?: RoutineSignalScope;
	}

	export interface SetLightStateStep {
		type: "set_light_state";
		targetId: string;
		enabled: boolean;
		colorHex?: string;
		intensity?: number;
	}

	export interface SetMaterialPropStep {
		type: "set_material_prop";
		targetId: string;
		property: string;
		value: RoutineSignalValue;
	}

	export interface PlaySoundStep {
		type: "play_sound";
		soundId: string;
	}

	export interface StopSoundStep {
		type: "stop_sound";
		soundId: string;
	}

	export interface SpawnFxStep {
		type: "spawn_fx";
		fxKind: "sparks" | "smoke" | "flash";
		targetId?: string;
		pos?: [number, number, number];
	}

	export interface CameraFxStep {
		type: "camera_fx";
		fxKind: "shake" | "flash" | "fov_pulse";
		intensity?: number;
		durationSec?: number;
	}

	export interface SetTimeOfDayStep {
		type: "set_time_of_day";
		mode: "day" | "night" | "toggle";
	}

	export interface EmitEventStep {
		type: "emit_event";
		eventName: string;
		payload?: RoutineSignalValue;
	}

	export interface GiveCashStep {
		type: "give_cash";
		amount: number;
		reason?: string;
	}

	export interface GiveItemStep {
		type: "give_item";
		kind: "bulb" | "switch" | "lamp_base" | "outlet" | "appliance";
		itemId: string;
		quantity?: number;
	}

	export interface CompleteTaskStep {
		type: "complete_task";
		taskId: string;
	}

	export interface OpenUiStep {
		type: "open_ui";
		screen: "shop" | "settings" | "missions" | "developer" | "saves" | "cheats" | "none" | string;
	}

	export interface SetUiPropStep {
		type: "set_ui_prop";
		uiId: string;
		elementId: string;
		property: string;
		value: RoutineSignalValue;
	}

	export interface CloseUiStep {
		type: "close_ui";
		uiId: string;
	}

	export interface StartGrandmaInspectionStep {
		type: "start_grandma_inspection";
	}

	export interface TeleportPlayerStep {
		type: "teleport_player";
		pos: [number, number, number];
	}

	export interface IfStep {
		type: "if";
		signal: string;
		operator: RoutineCompareOperator;
		operand: RoutineSignalValue;
		scope?: RoutineSignalScope;
		thenRoutine?: string;
		elseRoutine?: string;
		thenSteps?: RoutineStep[];
		elseSteps?: RoutineStep[];
	}

	export interface CallSubroutineStep {
		type: "call_subroutine";
		routineId: string;
	}

	export interface ContextMessageStep {
		type: "context_message";
		title?: string;
		message: string;
		buttonLabel?: string;
	}

	export interface HintStep {
		type: "hint";
		message: string;
		timeoutSec?: number;
	}

	export interface LogDebugStep {
		type: "log_debug";
		message: string;
		channel?: string;
	}

	export type RoutineStep =
		| RotateObjectStep
		| MoveObjectStep
		| ScaleObjectStep
		| SetObjectVisibleStep
		| SetSignalStep
		| ToggleSignalStep
		| MathOpStep
		| LerpValueStep
		| StringOpStep
		| RandomStep
		| ReadSolverStep
		| RepeatStep
		| WhileLoopStep
		| SwitchCaseStep
		| WaitStep
		| SetTimerStep
		| CancelTimerStep
		| ToggleFixtureSwitchStep
		| SetBreakerStep
		| SetSubpartSignalStep
		| SetComponentPropStep
		| SetLightStateStep
		| SetMaterialPropStep
		| PlaySoundStep
		| StopSoundStep
		| SpawnFxStep
		| CameraFxStep
		| SetTimeOfDayStep
		| EmitEventStep
		| GiveCashStep
		| GiveItemStep
		| CompleteTaskStep
		| OpenUiStep
		| SetUiPropStep
		| CloseUiStep
		| StartGrandmaInspectionStep
		| TeleportPlayerStep
		| IfStep
		| CallSubroutineStep
		| ContextMessageStep
		| HintStep
		| LogDebugStep;

	export interface SubroutineDefinition {
		type?: "samsoft.ghr.Routine";
		id: string;
		packageId?: string;
		name: string;
		description?: string;
		contextMode?: RoutineContextMode;
		contextPartId?: string;
		defaultSignals?: Record<string, RoutineSignalValue>;
		steps: RoutineStep[];
		routineMode?: "steps" | "bytecode";
		storageMode?: RoutineStorageMode;
		sourceCode?: string;
		bytecodeB64?: string;
		compileForExport?: boolean;
		isCustom?: boolean;
	}

	export interface SubroutineListFile {
		subroutines: string[];
	}

	export interface ActiveContextMessage {
		id: string;
		title: string;
		message: string;
		buttonLabel: string;
	}

	export interface ActiveHintMessage {
		id: string;
		message: string;
		timeoutSec: number;
		expiresAtMs: number;
	}

	export interface RoutineExecutionHandlers {
		rotateObject?: (
			targetId: string,
			rotDeg: [number, number, number],
			mode: "set" | "add",
			context?: RoutineExecutionContext,
		) => void;
		moveObject?: (
			targetId: string,
			pos: [number, number, number],
			mode: "set" | "add",
			context?: RoutineExecutionContext,
		) => void;
		scaleObject?: (
			targetId: string,
			scale: [number, number, number],
			mode: "set" | "add",
			context?: RoutineExecutionContext,
		) => void;
		setObjectVisible?: (
			targetId: string,
			visible: boolean,
			context?: RoutineExecutionContext,
		) => void;
		querySolver?: (
			query: SolverQueryKind,
			targetId?: string,
			context?: RoutineExecutionContext,
		) => RoutineSignalValue;
		toggleFixtureSwitch?: (
			fixtureId: string,
			rocker: "left" | "right" | "both",
			state?: boolean,
			context?: RoutineExecutionContext,
		) => void;
		setBreaker?: (on: boolean) => void;
		setSubpartSignal?: (
			targetId: string,
			signal: string,
			value: RoutineSignalValue,
			context?: RoutineExecutionContext,
		) => void;
		setComponentProp?: (
			targetId: string,
			component: string,
			property: string,
			value: RoutineSignalValue,
			context?: RoutineExecutionContext,
		) => void;
		setLightState?: (
			targetId: string,
			enabled: boolean,
			colorHex?: string,
			intensity?: number,
			context?: RoutineExecutionContext,
		) => void;
		setMaterialProp?: (
			targetId: string,
			property: string,
			value: RoutineSignalValue,
			context?: RoutineExecutionContext,
		) => void;
		playSound?: (soundId: string) => void;
		stopSound?: (soundId: string) => void;
		spawnFx?: (
			fxKind: "sparks" | "smoke" | "flash",
			targetId?: string,
			pos?: [number, number, number],
			context?: RoutineExecutionContext,
		) => void;
		cameraFx?: (
			fxKind: "shake" | "flash" | "fov_pulse",
			intensity: number,
			durationSec: number,
		) => void;
		setTimeOfDay?: (mode: "day" | "night" | "toggle") => void;
		emitEvent?: (
			eventName: string,
			payload?: RoutineSignalValue,
			context?: RoutineExecutionContext,
		) => void;
		giveCash?: (amount: number, reason?: string) => void;
		giveItem?: (
			kind: "bulb" | "switch" | "lamp_base" | "outlet" | "appliance",
			itemId: string,
			quantity: number,
		) => void;
		completeTask?: (taskId: string) => void;
		openUi?: (screen: string) => void;
		setUiProp?: (
			uiId: string,
			elementId: string,
			property: string,
			value: RoutineSignalValue,
		) => void;
		closeUi?: (uiId: string) => void;
		startGrandmaInspection?: () => void;
		teleportPlayer?: (pos: [number, number, number]) => void;
		onContextMessage?: (msg: ActiveContextMessage) => void;
		onHint?: (hint: ActiveHintMessage) => void;
		onDebugLog?: (channel: string, message: string) => void;
		onSignalChange?: (
			signal: string,
			value: RoutineSignalValue,
			scopeId?: string,
			context?: RoutineExecutionContext,
		) => void;
	}
}
