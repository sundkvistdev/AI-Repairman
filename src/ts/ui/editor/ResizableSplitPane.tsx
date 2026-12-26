import React, { useEffect, useRef, useState } from "react";

export interface ResizableSplitPaneProps {
	direction?: "horizontal" | "vertical";
	defaultRatio?: number;
	minFirstPx?: number;
	minSecondPx?: number;
	storageKey?: string;
	className?: string;
	firstPaneClassName?: string;
	secondPaneClassName?: string;
	first: React.ReactNode;
	second: React.ReactNode;
	onResize?: () => void;
}

export function ResizableSplitPane({
	direction = "horizontal",
	defaultRatio = 0.65,
	minFirstPx = 180,
	minSecondPx = 180,
	storageKey,
	className = "",
	firstPaneClassName = "",
	secondPaneClassName = "",
	first,
	second,
	onResize,
}: ResizableSplitPaneProps): React.ReactElement {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const [ratio, setRatio] = useState<number>(() => {
		if (storageKey && typeof localStorage !== "undefined") {
			try {
				const raw = localStorage.getItem(storageKey);
				if (raw !== null) {
					const parsed = Number(raw);
					if (Number.isFinite(parsed) && parsed > 0.05 && parsed < 0.95) {
						return parsed;
					}
				}
			} catch {
				// Ignore storage access errors
			}
		}
		return defaultRatio;
	});
	const [dragging, setDragging] = useState<boolean>(false);

	useEffect(() => {
		if (!dragging) {
			return;
		}
		const handleMove = (ev: PointerEvent) => {
			const container = containerRef.current;
			if (!container) {
				return;
			}
			const rect = container.getBoundingClientRect();
			const total = direction === "horizontal" ? rect.width : rect.height;
			if (total <= 20) {
				return;
			}
			const rawOffset = direction === "horizontal" ? ev.clientX - rect.left : ev.clientY - rect.top;
			const clampedPx = Math.max(minFirstPx, Math.min(total - minSecondPx, rawOffset));
			const nextRatio = Math.max(0.1, Math.min(0.9, clampedPx / total));
			setRatio(nextRatio);
			if (storageKey && typeof localStorage !== "undefined") {
				try {
					localStorage.setItem(storageKey, nextRatio.toFixed(4));
				} catch {
					// Ignore storage errors
				}
			}
			onResize?.();
		};
		const handleUp = () => {
			setDragging(false);
			onResize?.();
		};
		window.addEventListener("pointermove", handleMove);
		window.addEventListener("pointerup", handleUp);
		return () => {
			window.removeEventListener("pointermove", handleMove);
			window.removeEventListener("pointerup", handleUp);
		};
	}, [direction, dragging, minFirstPx, minSecondPx, onResize, storageKey]);

	const isHorizontal = direction === "horizontal";
	const pct = `${(ratio * 100).toFixed(2)}%`;

	return (
		<div
			ref={containerRef}
			className={`flex min-h-0 min-w-0 flex-1 ${isHorizontal ? "flex-row" : "flex-col"} ${className}`}
		>
			<div
				className={`min-h-0 min-w-0 flex flex-col ${firstPaneClassName}`}
				style={isHorizontal ? { width: pct, flexShrink: 0 } : { height: pct, flexShrink: 0 }}
			>
				{first}
			</div>
			<div
				role="separator"
				aria-orientation={isHorizontal ? "vertical" : "horizontal"}
				data-testid={storageKey ? `split-handle-${storageKey}` : "split-handle"}
				onPointerDown={(ev) => {
					ev.preventDefault();
					setDragging(true);
				}}
				onDoubleClick={() => {
					setRatio(defaultRatio);
					if (storageKey && typeof localStorage !== "undefined") {
						try {
							localStorage.setItem(storageKey, defaultRatio.toFixed(4));
						} catch {
							// Ignore storage errors
						}
					}
					onResize?.();
				}}
				title="Drag to resize panels (double-click to reset)"
				className={`${isHorizontal ? "w-1.5 cursor-col-resize border-x" : "h-1.5 cursor-row-resize border-y"} shrink-0 select-none border-zinc-800 bg-zinc-900/90 transition-colors hover:bg-amber-500/70 ${dragging ? "bg-amber-400" : ""}`}
			/>
			<div className={`flex min-h-0 min-w-0 flex-1 flex-col ${secondPaneClassName}`}>
				{second}
			</div>
		</div>
	);
}

