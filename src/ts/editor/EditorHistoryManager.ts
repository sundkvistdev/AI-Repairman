import { LargeDataAllocator } from "../memory/LargeDataAllocator";
import { EditorHistoryManagerTypes } from "./EditorHistoryManagerTypes";

type HistoryListener = (snapshot: EditorHistoryManagerTypes.EditorHistorySnapshot) => void;

export class EditorHistoryManager {
	private undoStack: EditorHistoryManagerTypes.EditorHistoryEntry[] = [];
	private redoStack: EditorHistoryManagerTypes.EditorHistoryEntry[] = [];
	private readonly allocIds = new Map<string, string>();
	private listeners: Set<HistoryListener> = new Set();
	private readonly maxEntries: number;
	private readonly mergeWindowMs: number;
	private nextId: number = 1;
	private replaying: boolean = false;

	public constructor(maxEntries: number = 48, mergeWindowMs: number = 450) {
		this.maxEntries = Math.max(8, Math.floor(maxEntries));
		this.mergeWindowMs = Math.max(0, Math.floor(mergeWindowMs));
	}

	private trackSnapshot(entryId: string, label: string): void {
		const allocId = LargeDataAllocator.getShared().allocate(
			`history:${entryId}`,
			"history_snapshot",
			4096,
			undefined,
			label,
		);
		this.allocIds.set(entryId, allocId);
	}

	private releaseSnapshot(entryId: string): void {
		const allocId = this.allocIds.get(entryId);
		if (allocId) {
			LargeDataAllocator.getShared().release(allocId);
			this.allocIds.delete(entryId);
		}
	}

	public isReplaying(): boolean {
		return this.replaying;
	}

	public push(entry: Omit<EditorHistoryManagerTypes.EditorHistoryEntry, "id" | "timestamp"> & { timestamp?: number }): void {
		if (this.replaying) {
			return;
		}
		const timestamp = entry.timestamp ?? Date.now();
		const top = this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1] : null;
		if (
			top &&
			entry.mergeKey &&
			top.mergeKey === entry.mergeKey &&
			top.tab === entry.tab &&
			timestamp - top.timestamp <= this.mergeWindowMs
		) {
			this.undoStack[this.undoStack.length - 1] = {
				...top,
				label: entry.label,
				timestamp,
				redo: entry.redo,
			};
			for (const r of this.redoStack) {
				this.releaseSnapshot(r.id);
			}
			this.redoStack = [];
			this.emit();
			return;
		}
		const item: EditorHistoryManagerTypes.EditorHistoryEntry = {
			id: `hist_${this.nextId++}`,
			label: entry.label,
			tab: entry.tab,
			timestamp,
			mergeKey: entry.mergeKey,
			undo: entry.undo,
			redo: entry.redo,
		};
		this.trackSnapshot(item.id, item.label);
		this.undoStack.push(item);
		if (this.undoStack.length > this.maxEntries) {
			const removed = this.undoStack.splice(0, this.undoStack.length - this.maxEntries);
			for (const rem of removed) {
				this.releaseSnapshot(rem.id);
			}
		}
		for (const r of this.redoStack) {
			this.releaseSnapshot(r.id);
		}
		this.redoStack = [];
		this.emit();
	}

	public canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	public canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	public undo(): EditorHistoryManagerTypes.EditorHistoryEntry | null {
		const entry = this.undoStack.pop();
		if (!entry) {
			return null;
		}
		this.replaying = true;
		try {
			entry.undo();
		} finally {
			this.replaying = false;
		}
		this.redoStack.push(entry);
		this.emit();
		return entry;
	}

	public redo(): EditorHistoryManagerTypes.EditorHistoryEntry | null {
		const entry = this.redoStack.pop();
		if (!entry) {
			return null;
		}
		this.replaying = true;
		try {
			entry.redo();
		} finally {
			this.replaying = false;
		}
		this.undoStack.push(entry);
		this.emit();
		return entry;
	}

	public clear(): void {
		this.undoStack = [];
		this.redoStack = [];
		this.emit();
	}

	public getSnapshot(): EditorHistoryManagerTypes.EditorHistorySnapshot {
		const topUndo = this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1] : null;
		const topRedo = this.redoStack.length > 0 ? this.redoStack[this.redoStack.length - 1] : null;
		return {
			canUndo: this.undoStack.length > 0,
			canRedo: this.redoStack.length > 0,
			undoLabel: topUndo ? topUndo.label : null,
			redoLabel: topRedo ? topRedo.label : null,
			undoCount: this.undoStack.length,
			redoCount: this.redoStack.length,
			undoStack: this.undoStack.slice().reverse().map((e) => ({
				id: e.id,
				label: e.label,
				tab: e.tab,
				timestamp: e.timestamp,
			})),
			redoStack: this.redoStack.slice().reverse().map((e) => ({
				id: e.id,
				label: e.label,
				tab: e.tab,
				timestamp: e.timestamp,
			})),
		};
	}

	public subscribe(listener: HistoryListener): () => void {
		this.listeners.add(listener);
		listener(this.getSnapshot());
		return () => {
			this.listeners.delete(listener);
		};
	}

	private emit(): void {
		const snapshot = this.getSnapshot();
		for (const listener of this.listeners) {
			listener(snapshot);
		}
	}
}

