export namespace EditorHistoryManagerTypes {
	export type EditorHistoryTab =
		| "house"
		| "navmesh"
		| "parts"
		| "assets"
		| "missions"
		| "routines"
		| "baseGameEditor";

	export interface EditorHistoryEntry {
		id: string;
		label: string;
		tab: EditorHistoryTab;
		timestamp: number;
		mergeKey?: string;
		undo: () => void;
		redo: () => void;
	}

	export interface EditorHistorySummaryItem {
		id: string;
		label: string;
		tab: EditorHistoryTab;
		timestamp: number;
	}

	export interface EditorHistorySnapshot {
		canUndo: boolean;
		canRedo: boolean;
		undoLabel: string | null;
		redoLabel: string | null;
		undoCount: number;
		redoCount: number;
		undoStack: EditorHistorySummaryItem[];
		redoStack: EditorHistorySummaryItem[];
	}
}

