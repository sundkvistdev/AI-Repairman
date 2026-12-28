import { RoutineSystemTypes } from "./RoutineSystemTypes";

export namespace RoutineSourceCodecTypes {
	export interface ParsedRoutHeader {
		id?: string;
		name?: string;
		description?: string;
		contextMode?: RoutineSystemTypes.RoutineContextMode;
		contextPartId?: string;
		routineMode?: "steps" | "bytecode";
		defaultSignals: Record<string, RoutineSystemTypes.RoutineSignalValue>;
	}
}
