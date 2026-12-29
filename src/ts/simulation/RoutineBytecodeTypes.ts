export namespace RoutineBytecodeTypes {
	export type ConstValue = number | boolean | string;

	export enum Opcode {
		NOP = 0x00,
		LOAD_CONST = 0x01,
		LOAD_VAR = 0x02,
		SAVE_VAR = 0x03,
		DUP = 0x04,
		POP = 0x05,

		NOT = 0x10,
		AND = 0x11,
		OR = 0x12,
		ADD = 0x13,
		SUB = 0x14,
		MUL = 0x15,
		DIV = 0x16,
		EQ = 0x17,
		NEQ = 0x18,
		GT = 0x19,
		LT = 0x1a,
		GTE = 0x1b,
		LTE = 0x1c,
		MOD = 0x1d,
		POW = 0x1e,
		SQRT = 0x1f,

		JMP = 0x20,
		JMP_IF_FALSE = 0x21,
		CALL_LOCAL = 0x22,
		CALL_EXT = 0x23,
		RET = 0x24,
		HALT = 0x25,
		ABS = 0x26,
		ROUND = 0x27,
		FLOOR = 0x28,
		CEIL = 0x29,
		MIN = 0x2a,
		MAX = 0x2b,
		SIN = 0x2c,
		COS = 0x2d,
		CLAMP = 0x2e,
		LERP = 0x2f,

		PRINT = 0x30,
		STR_OP = 0x31,

		ROTATE_OBJ = 0x40,
		MOVE_OBJ = 0x41,
		SET_VISIBLE = 0x42,
		PLAY_SOUND = 0x43,
		SET_BREAKER = 0x44,
		TOGGLE_FIXTURE = 0x45,
		HINT = 0x46,
		CONTEXT_MSG = 0x47,
		READ_SOLVER = 0x48,
		SET_COMP_PROP = 0x49,
		SCALE_OBJ = 0x4a,
		SET_LIGHT_STATE = 0x4b,
		SET_MAT_PROP = 0x4c,
		EMIT_EVENT = 0x4d,
		STOP_SOUND = 0x4e,
		SET_TIMER = 0x4f,
		CANCEL_TIMER = 0x50,
		CAMERA_FX = 0x51,
		COMPLETE_TASK = 0x52,
		LOG_DEBUG = 0x53,
		OPEN_UI = 0x54,
		SET_UI_PROP = 0x55,
		CLOSE_UI = 0x56,
		SET_TIME_OF_DAY = 0x57,
		START_GRANDMA = 0x58,
	}

	export interface CompiledMetadata {
		id?: string;
		name?: string;
		description?: string;
		contextMode?: "global" | "part_local";
		contextPartId?: string;
		defaultSignals?: Record<string, ConstValue>;
	}

	export interface CompiledExport {
		name: string;
		kind: "routine" | "subroutine";
		offset: number;
	}

	export interface CompiledProgram {
		version: number;
		entryName: string;
		constants: ConstValue[];
		code: Uint8Array;
		labels: Record<string, number>;
		exports: CompiledExport[];
		metadata?: CompiledMetadata;
	}

	export interface CompileDiagnostic {
		line: number;
		message: string;
		severity: "error" | "warning";
	}

	export interface CompileResult {
		ok: boolean;
		program: CompiledProgram | null;
		bytecode: Uint8Array;
		bytecodeB64: string;
		errors: CompileDiagnostic[];
		disassembly: string;
	}

	export interface VmHostApi {
		loadVar: (key: string) => ConstValue | undefined;
		saveVar: (key: string, value: ConstValue) => void;
		print?: (text: string) => void;
		logDebug?: (channel: string, message: string) => void;
		callExternalRoutine?: (routineId: string) => { ok: boolean; returnValue?: ConstValue };
		rotateObject?: (
			targetId: string,
			rotDeg: [number, number, number],
			mode: "set" | "add",
		) => void;
		moveObject?: (
			targetId: string,
			pos: [number, number, number],
			mode: "set" | "add",
		) => void;
		scaleObject?: (
			targetId: string,
			scale: [number, number, number],
			mode: "set" | "add",
		) => void;
		setObjectVisible?: (targetId: string, visible: boolean) => void;
		setLightState?: (
			targetId: string,
			enabled: boolean,
			colorHex?: string,
			intensity?: number,
		) => void;
		setMaterialProp?: (targetId: string, property: string, value: ConstValue) => void;
		playSound?: (soundId: string) => void;
		stopSound?: (soundId: string) => void;
		setBreaker?: (on: boolean) => void;
		toggleFixtureSwitch?: (
			fixtureId: string,
			rocker: "left" | "right" | "both",
			state?: boolean,
		) => void;
		hint?: (message: string, timeoutSec: number) => void;
		contextMessage?: (title: string, message: string, buttonLabel: string) => void;
		readSolver?: (query: string, targetId?: string) => ConstValue;
		setComponentProp?: (
			targetId: string,
			component: string,
			property: string,
			value: ConstValue,
		) => void;
		emitEvent?: (eventName: string, payload?: ConstValue) => void;
		setTimer?: (timerId: string, intervalMs: number, routineId: string, repeat: boolean) => void;
		cancelTimer?: (timerId: string) => void;
		cameraFx?: (
			fxKind: "shake" | "flash" | "fov_pulse",
			intensity: number,
			durationSec: number,
		) => void;
		completeTask?: (taskId: string) => void;
		openUi?: (screen: string) => void;
		setUiProp?: (uiId: string, elementId: string, property: string, value: ConstValue) => void;
		closeUi?: (uiId: string) => void;
		setTimeOfDay?: (mode: "day" | "night" | "toggle") => void;
		startGrandmaInspection?: () => void;
	}

	export interface VmExecutionResult {
		ok: boolean;
		cycles: number;
		stepsExecuted: number;
		returnValue?: ConstValue;
		stackTop?: ConstValue;
		trace: string[];
		error?: string;
	}
}
