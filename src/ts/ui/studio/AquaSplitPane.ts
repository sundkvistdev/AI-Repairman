import { DomBuilder } from "../core/DomBuilder";

export interface AquaSplitPaneOptions {
	direction?: "horizontal" | "vertical";
	defaultRatio?: number;
	minFirstPx?: number;
	minSecondPx?: number;
	storageKey?: string;
	className?: string;
	firstPaneClassName?: string;
	secondPaneClassName?: string;
	first: HTMLElement;
	second: HTMLElement;
	onResize?: () => void;
}

export class AquaSplitPane {
	public readonly root: HTMLElement;
	public readonly firstPane: HTMLElement;
	public readonly secondPane: HTMLElement;
	private readonly handleEl: HTMLElement;
	private readonly direction: "horizontal" | "vertical";
	private readonly defaultRatio: number;
	private readonly minFirstPx: number;
	private readonly minSecondPx: number;
	private readonly storageKey?: string;
	private readonly onResize?: () => void;
	private ratio: number;
	private dragging = false;

	private readonly moveHandler: (ev: PointerEvent) => void;
	private readonly upHandler: () => void;

	constructor(opts: AquaSplitPaneOptions) {
		this.direction = opts.direction ?? "horizontal";
		this.defaultRatio = opts.defaultRatio ?? 0.65;
		this.minFirstPx = opts.minFirstPx ?? 160;
		this.minSecondPx = opts.minSecondPx ?? 160;
		this.storageKey = opts.storageKey;
		this.onResize = opts.onResize;

		let initial = this.defaultRatio;
		if (this.storageKey && typeof localStorage !== "undefined") {
			try {
				const raw = localStorage.getItem(this.storageKey);
				if (raw !== null) {
					const parsed = Number(raw);
					if (Number.isFinite(parsed) && parsed > 0.05 && parsed < 0.95) {
						initial = parsed;
					}
				}
			} catch {
				// ignore
			}
		}
		this.ratio = initial;

		const isHoriz = this.direction === "horizontal";
		this.firstPane = DomBuilder.el(
			"div",
			{
				className: `flex min-h-0 min-w-0 flex-col shrink-0 ${opts.firstPaneClassName ?? ""}`.trim(),
			},
			opts.first,
		);
		this.secondPane = DomBuilder.el(
			"div",
			{
				className: `flex min-h-0 min-w-0 flex-1 flex-col ${opts.secondPaneClassName ?? ""}`.trim(),
			},
			opts.second,
		);
		this.handleEl = DomBuilder.el("div", {
			role: "separator",
			title: "Drag to resize panels (double-click to reset)",
			testId: this.storageKey ? `split-handle-${this.storageKey}` : "split-handle",
			className: isHoriz ? "studio-split-handle-v" : "studio-split-handle-h",
			attrs: { "aria-orientation": isHoriz ? "vertical" : "horizontal" },
		});

		this.root = DomBuilder.el(
			"div",
			{
				className: `flex min-h-0 min-w-0 flex-1 ${isHoriz ? "flex-row" : "flex-col"} ${opts.className ?? ""}`.trim(),
			},
			this.firstPane,
			this.handleEl,
			this.secondPane,
		);

		this.applyRatio();

		this.moveHandler = (ev: PointerEvent) => {
			if (!this.dragging) return;
			const rect = this.root.getBoundingClientRect();
			const total = isHoriz ? rect.width : rect.height;
			if (total <= 20) return;
			const rawOffset = isHoriz ? ev.clientX - rect.left : ev.clientY - rect.top;
			const clamped = Math.max(this.minFirstPx, Math.min(total - this.minSecondPx, rawOffset));
			this.ratio = Math.max(0.1, Math.min(0.9, clamped / total));
			this.applyRatio();
			this.persistRatio();
			this.onResize?.();
		};
		this.upHandler = () => {
			if (!this.dragging) return;
			this.dragging = false;
			this.handleEl.classList.remove("is-dragging");
			this.onResize?.();
		};

		this.handleEl.addEventListener("pointerdown", (ev) => {
			ev.preventDefault();
			this.dragging = true;
			this.handleEl.classList.add("is-dragging");
		});
		this.handleEl.addEventListener("dblclick", () => {
			this.ratio = this.defaultRatio;
			this.applyRatio();
			this.persistRatio();
			this.onResize?.();
		});
		window.addEventListener("pointermove", this.moveHandler);
		window.addEventListener("pointerup", this.upHandler);
	}

	private applyRatio(): void {
		const pct = `${(this.ratio * 100).toFixed(2)}%`;
		if (this.direction === "horizontal") {
			this.firstPane.style.width = pct;
			this.firstPane.style.height = "";
		} else {
			this.firstPane.style.height = pct;
			this.firstPane.style.width = "";
		}
	}

	private persistRatio(): void {
		if (!this.storageKey || typeof localStorage === "undefined") return;
		try {
			localStorage.setItem(this.storageKey, this.ratio.toFixed(4));
		} catch {
			// ignore
		}
	}

	public dispose(): void {
		window.removeEventListener("pointermove", this.moveHandler);
		window.removeEventListener("pointerup", this.upHandler);
	}
}
