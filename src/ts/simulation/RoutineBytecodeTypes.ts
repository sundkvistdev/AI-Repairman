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

		JMP = 0x20,
		JMP_IF_FALSE = 0x21,
		CALL_LOCAL = 0x22,
		CALL_EXT = 0x23,
		RET = 0x24,
		HALT = 0x25,

		PRINT = 0x30,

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
		setObjectVisible?: (targetId: string, visible: boolean) => void;
		playSound?: (soundId: string) => void;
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
