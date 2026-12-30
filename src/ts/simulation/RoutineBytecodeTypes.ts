export namespace RoutineBytecodeTypes {
	export type ConstValue = number | boolean | string;

	/**
	 * GHRB v3 Core VM Opcodes.
	 * Game-specific host interactions are externalized via CALL_EXT rather than baked into core opcodes.
	 */
	export enum Opcode {
		NOP = 0x00,
		LOAD_CONST = 0x01,
		LOAD_VAR = 0x02,
		SAVE_VAR = 0x03,
		HAS_VAR = 0x04,
		DEL_VAR = 0x05,
		LOAD_LOCAL = 0x06,
		SAVE_LOCAL = 0x07,
		DUP = 0x08,
		POP = 0x09,
		SWAP = 0x0a,
		ROT = 0x0b,
		OVER = 0x0c,
		STACK_DEPTH = 0x0d,

		NOT = 0x10,
		AND = 0x11,
		OR = 0x12,
		XOR = 0x13,
		ADD = 0x14,
		SUB = 0x15,
		MUL = 0x16,
		DIV = 0x17,
		MOD = 0x18,
		NEG = 0x19,
		POW = 0x1a,
		SQRT = 0x1b,
		ABS = 0x1c,
		ROUND = 0x1d,
		FLOOR = 0x1e,
		CEIL = 0x1f,
		MIN = 0x20,
		MAX = 0x21,
		SIN = 0x22,
		COS = 0x23,
		ATAN2 = 0x24,
		CLAMP = 0x25,
		LERP = 0x26,
		RAND_RANGE = 0x27,

		BIT_AND = 0x28,
		BIT_OR = 0x29,
		BIT_XOR = 0x2a,
		BIT_NOT = 0x2b,
		SHL = 0x2c,
		SHR = 0x2d,

		EQ = 0x30,
		NEQ = 0x31,
		GT = 0x32,
		LT = 0x33,
		GTE = 0x34,
		LTE = 0x35,
		STR_OP = 0x36,
		TO_NUM = 0x37,
		TO_STR = 0x38,
		TO_BOOL = 0x39,

		JMP = 0x40,
		JMP_IF_FALSE = 0x41,
		JMP_IF_TRUE = 0x42,
		CALL_SUB = 0x43,
		CALL_EXT = 0x44,
		RET = 0x45,
		HALT = 0x46,
		PRINT = 0x47,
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
		endOffset?: number;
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

	export interface ExternalCallResult {
		handled: boolean;
		returnValue?: ConstValue;
	}

	export interface VmHostApi {
		loadVar: (key: string) => ConstValue | undefined;
		saveVar: (key: string, value: ConstValue) => void;
		deleteVar?: (key: string) => void;
		print?: (text: string) => void;
		/**
		 * Unified external extension dispatcher for GHRB v3 CALL_EXT opcode.
		 */
		callExternal?: (fnName: string, args: ConstValue[]) => ExternalCallResult;
		/**
		 * Optional typed extension hooks used as fallback when callExternal is not provided directly.
		 */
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
