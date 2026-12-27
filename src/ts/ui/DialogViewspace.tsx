import React, { useEffect, useRef, useState } from "react";
import { AlertOctagon, AlertTriangle, ChevronDown, ChevronRight, Copy, Info, Move, X } from "lucide-react";
import { DialogViewspaceStore } from "./DialogViewspaceStore";
import { DialogViewspaceStoreTypes } from "./DialogViewspaceStoreTypes";

export const DialogViewspace: React.FC = () => {
	const [dialogs, setDialogs] = useState<DialogViewspaceStoreTypes.ViewspaceDialogEntry[]>(() =>
		DialogViewspaceStore.getDialogs(),
	);
	const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
	const [copiedId, setCopiedId] = useState<string | null>(null);
	const dragRef = useRef<{
		id: string;
		startMouseX: number;
		startMouseY: number;
		startDlgX: number;
		startDlgY: number;
	} | null>(null);

	useEffect(() => {
		DialogViewspaceStore.installGlobalHooks();
		return DialogViewspaceStore.subscribe(setDialogs);
	}, []);

	useEffect(() => {
		const onPointerMove = (e: PointerEvent) => {
			const drag = dragRef.current;
			if (!drag) return;
			const dx = e.clientX - drag.startMouseX;
			const dy = e.clientY - drag.startMouseY;
			DialogViewspaceStore.moveDialog(drag.id, drag.startDlgX + dx, drag.startDlgY + dy);
		};
		const onPointerUp = () => {
			dragRef.current = null;
		};
		window.addEventListener("pointermove", onPointerMove);
		window.addEventListener("pointerup", onPointerUp);
		return () => {
			window.removeEventListener("pointermove", onPointerMove);
			window.removeEventListener("pointerup", onPointerUp);
		};
	}, []);

	if (dialogs.length === 0) {
		return null;
	}

	const sortedByZ = [...dialogs].sort((a, b) => a.zIndex - b.zIndex);

	return (
		<div
			data-testid="dialog-viewspace"
			className="pointer-events-none fixed inset-0 z-[120]"
			role="region"
			aria-label="Dialog Viewspace"
		>
			{dialogs.length > 1 && (
				<div className="pointer-events-auto fixed right-3 top-3 z-[140] flex items-center gap-2 border border-stone-600 bg-[#121720] px-2 py-1 text-[10px] text-stone-200 shadow-lg">
					<span className="font-mono text-stone-400">{dialogs.length} active notices</span>
					<button
						type="button"
						data-testid="dialog-viewspace-dismiss-all"
						onClick={() => DialogViewspaceStore.dismissAll()}
						className="border border-rose-500/50 bg-rose-950/70 px-1.5 py-0.5 font-bold text-rose-200 hover:bg-rose-900"
					>
						Dismiss All
					</button>
				</div>
			)}

			{sortedByZ.map((dlg) => {
				const isExpanded = Boolean(expandedIds[dlg.id]);
				const borderCls =
					dlg.severity === "error"
						? "border-rose-500/80"
						: dlg.severity === "warning"
							? "border-amber-400/80"
							: "border-sky-400/80";
				const headerBg =
					dlg.severity === "error"
						? "bg-rose-950/90 text-rose-100"
						: dlg.severity === "warning"
							? "bg-amber-950/90 text-amber-100"
							: "bg-sky-950/90 text-sky-100";

				return (
					<div
						key={dlg.id}
						data-testid="dialog-viewspace-item"
						onPointerDown={() => DialogViewspaceStore.bringToFront(dlg.id)}
						style={{
							left: `${dlg.x}px`,
							top: `${dlg.y}px`,
							zIndex: 125 + dlg.zIndex,
						}}
						className={`pointer-events-auto fixed w-[440px] max-w-[calc(100vw-24px)] border ${borderCls} bg-[#11151d] text-stone-100 shadow-2xl`}
					>
						{/* Draggable Title Bar */}
						<div
							data-testid="dialog-viewspace-drag-handle"
							onPointerDown={(e) => {
								if ((e.target as HTMLElement).closest("button")) return;
								DialogViewspaceStore.bringToFront(dlg.id);
								dragRef.current = {
									id: dlg.id,
									startMouseX: e.clientX,
									startMouseY: e.clientY,
									startDlgX: dlg.x,
									startDlgY: dlg.y,
								};
							}}
							className={`flex cursor-move select-none items-center justify-between border-b border-stone-700 px-2 py-1 text-[11px] font-bold ${headerBg}`}
						>
							<div className="flex min-w-0 items-center gap-1.5">
								{dlg.severity === "error" ? (
									<AlertOctagon className="h-3.5 w-3.5 shrink-0 text-rose-400" />
								) : dlg.severity === "warning" ? (
									<AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
								) : (
									<Info className="h-3.5 w-3.5 shrink-0 text-sky-300" />
								)}
								<span className="truncate">{dlg.title}</span>
								<span className="shrink-0 font-mono text-[9px] opacity-75">[{dlg.source}]</span>
								{dlg.repeatCount > 1 && (
									<span className="shrink-0 bg-black/40 px-1 font-mono text-[9px]">
										x{dlg.repeatCount}
									</span>
								)}
							</div>
							<div className="flex shrink-0 items-center gap-1">
								<Move className="h-3 w-3 opacity-60" aria-hidden="true" />
								<button
									type="button"
									aria-label={`Close ${dlg.title}`}
									onClick={() => DialogViewspaceStore.dismiss(dlg.id)}
									className="border border-white/20 bg-black/30 p-0.5 hover:bg-black/60"
								>
									<X className="h-3 w-3" />
								</button>
							</div>
						</div>

						{/* Message Body */}
						<div className="space-y-1.5 p-2 text-[11px]">
							<p className="break-words leading-snug text-stone-200">{dlg.message}</p>

							{dlg.details && (
								<div>
									<button
										type="button"
										onClick={() =>
											setExpandedIds((prev) => ({ ...prev, [dlg.id]: !prev[dlg.id] }))
										}
										className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-400 hover:text-stone-200"
									>
										{isExpanded ? (
											<ChevronDown className="h-3 w-3" />
										) : (
											<ChevronRight className="h-3 w-3" />
										)}
										<span>Technical Details</span>
									</button>
									{isExpanded && (
										<pre className="mt-1 max-h-36 overflow-auto border border-stone-800 bg-black/60 p-1.5 font-mono text-[9px] text-stone-300 whitespace-pre-wrap break-all">
											{dlg.details}
										</pre>
									)}
								</div>
							)}
						</div>

						{/* Footer */}
						<div className="flex items-center justify-between border-t border-stone-800 bg-[#0c0f15] px-2 py-1 text-[10px]">
							<button
								type="button"
								onClick={() => {
									const text = `${dlg.title} [${dlg.source}]\n${dlg.message}${dlg.details ? `\n\n${dlg.details}` : ""}`;
									void navigator.clipboard?.writeText(text);
									setCopiedId(dlg.id);
									window.setTimeout(() => setCopiedId((cur) => (cur === dlg.id ? null : cur)), 1500);
								}}
								className="inline-flex items-center gap-1 border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-stone-300 hover:bg-stone-800"
							>
								<Copy className="h-3 w-3" />
								<span>{copiedId === dlg.id ? "Copied" : "Copy"}</span>
							</button>
							<button
								type="button"
								data-testid="dialog-viewspace-ok"
								onClick={() => DialogViewspaceStore.dismiss(dlg.id)}
								className="border border-stone-600 bg-stone-800 px-2.5 py-0.5 font-bold text-stone-100 hover:bg-stone-700"
							>
								OK
							</button>
						</div>
					</div>
				);
			})}
		</div>
	);
};
