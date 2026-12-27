export namespace DialogViewspaceStoreTypes {
	export type DialogSeverity = "error" | "warning" | "info";

	export interface ViewspaceDialogEntry {
		id: string;
		title: string;
		severity: DialogSeverity;
		source: string;
		message: string;
		details?: string;
		timestampMs: number;
		x: number;
		y: number;
		zIndex: number;
		repeatCount: number;
	}

	export interface DialogReportInput {
		title: string;
		severity?: DialogSeverity;
		source?: string;
		message: string;
		details?: string;
	}
}
