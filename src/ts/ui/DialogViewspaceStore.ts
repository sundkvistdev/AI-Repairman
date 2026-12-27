import { LargeDataAllocator } from "../memory/LargeDataAllocator";
import { LargeDataAllocatorTypes } from "../memory/LargeDataAllocatorTypes";
import { DialogViewspaceStoreTypes } from "./DialogViewspaceStoreTypes";

const MAX_ACTIVE_DIALOGS = 10;
const DEDUPE_WINDOW_MS = 1500;

let activeDialogs: DialogViewspaceStoreTypes.ViewspaceDialogEntry[] = [];
let nextZIndex = 10;
let seqCounter = 0;
let globalHooksInstalled = false;
const listeners = new Set<(dialogs: DialogViewspaceStoreTypes.ViewspaceDialogEntry[]) => void>();

function notify(): void {
	const snap = [...activeDialogs];
	for (const fn of listeners) {
		fn(snap);
	}
}

export const DialogViewspaceStore = {
	getDialogs(): DialogViewspaceStoreTypes.ViewspaceDialogEntry[] {
		return [...activeDialogs];
	},

	subscribe(fn: (dialogs: DialogViewspaceStoreTypes.ViewspaceDialogEntry[]) => void): () => void {
		listeners.add(fn);
		fn([...activeDialogs]);
		return () => {
			listeners.delete(fn);
		};
	},

	report(input: DialogViewspaceStoreTypes.DialogReportInput): string {
		const now = Date.now();
		const severity = input.severity ?? "error";
		const source = input.source ?? "Engine";
		const existing = activeDialogs.find(
			(d) =>
				d.title === input.title &&
				d.message === input.message &&
				d.severity === severity &&
				now - d.timestampMs <= DEDUPE_WINDOW_MS,
		);
		if (existing) {
			existing.timestampMs = now;
			existing.repeatCount += 1;
			notify();
			return existing.id;
		}

		const id = `dlg_${++seqCounter}_${now.toString(36)}`;
		const cascadeIdx = activeDialogs.length % 6;
		const baseX = typeof window !== "undefined" ? Math.max(24, Math.round(window.innerWidth * 0.5 - 230)) : 80;
		const baseY = typeof window !== "undefined" ? Math.max(24, Math.round(window.innerHeight * 0.22)) : 60;
		const entry: DialogViewspaceStoreTypes.ViewspaceDialogEntry = {
			id,
			title: input.title,
			severity,
			source,
			message: input.message,
			details: input.details,
			timestampMs: now,
			x: baseX + cascadeIdx * 28,
			y: baseY + cascadeIdx * 26,
			zIndex: ++nextZIndex,
			repeatCount: 1,
		};

		activeDialogs = [...activeDialogs.slice(-(MAX_ACTIVE_DIALOGS - 1)), entry];
		notify();
		return id;
	},

	reportError(title: string, err: unknown, source = "Runtime"): string {
		const message = err instanceof Error ? err.message : String(err);
		const details = err instanceof Error ? err.stack : undefined;
		return DialogViewspaceStore.report({
			title,
			severity: "error",
			source,
			message,
			details,
		});
	},

	reportWarning(title: string, message: string, details?: string, source = "Engine"): string {
		return DialogViewspaceStore.report({
			title,
			severity: "warning",
			source,
			message,
			details,
		});
	},

	reportInfo(title: string, message: string, details?: string, source = "Engine"): string {
		return DialogViewspaceStore.report({
			title,
			severity: "info",
			source,
			message,
			details,
		});
	},

	bringToFront(id: string): void {
		const target = activeDialogs.find((d) => d.id === id);
		if (!target) return;
		target.zIndex = ++nextZIndex;
		notify();
	},

	moveDialog(id: string, x: number, y: number): void {
		const target = activeDialogs.find((d) => d.id === id);
		if (!target) return;
		const maxX = typeof window !== "undefined" ? Math.max(40, window.innerWidth - 160) : 1200;
		const maxY = typeof window !== "undefined" ? Math.max(40, window.innerHeight - 60) : 800;
		target.x = Math.max(8, Math.min(maxX, Math.round(x)));
		target.y = Math.max(8, Math.min(maxY, Math.round(y)));
		notify();
	},

	dismiss(id: string): void {
		const next = activeDialogs.filter((d) => d.id !== id);
		if (next.length === activeDialogs.length) return;
		activeDialogs = next;
		notify();
	},

	dismissAll(): void {
		if (activeDialogs.length === 0) return;
		activeDialogs = [];
		notify();
	},

	installGlobalHooks(): void {
		if (globalHooksInstalled) return;
		globalHooksInstalled = true;

		LargeDataAllocator.getShared().subscribeWarnings((warn: LargeDataAllocatorTypes.AllocatorWarning) => {
			DialogViewspaceStore.report({
				title: warn.title,
				severity: warn.severity,
				source: "LargeDataAllocator",
				message: warn.message,
				details: `Total allocated: ${(warn.totalBytes / (1024 * 1024)).toFixed(2)} MB / Limit: ${(warn.limitBytes / (1024 * 1024)).toFixed(2)} MB`,
			});
		});

		if (typeof window !== "undefined") {
			window.addEventListener("error", (ev) => {
				if (!ev.error && !ev.message) return;
				const msg = ev.error instanceof Error ? ev.error.message : ev.message || "Uncaught runtime error";
				const stack = ev.error instanceof Error ? ev.error.stack : `${ev.filename ?? ""}:${ev.lineno ?? 0}:${ev.colno ?? 0}`;
				DialogViewspaceStore.report({
					title: "Unhandled Runtime Error",
					severity: "error",
					source: "Window",
					message: msg,
					details: stack,
				});
			});

			window.addEventListener("unhandledrejection", (ev) => {
				const reason = ev.reason;
				const msg = reason instanceof Error ? reason.message : String(reason ?? "Unhandled promise rejection");
				const stack = reason instanceof Error ? reason.stack : undefined;
				DialogViewspaceStore.report({
					title: "Unhandled Async Rejection",
					severity: "error",
					source: "Promise",
					message: msg,
					details: stack,
				});
			});
		}
	},
};
