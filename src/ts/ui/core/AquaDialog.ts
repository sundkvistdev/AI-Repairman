import { AquaDialogTypes } from "./AquaDialogTypes";
import { AquaIcons } from "./AquaIcons";
import { DomBuilder, DomChild } from "./DomBuilder";

const LAYER_BASE_Z: Record<AquaDialogTypes.AquaDialogLayer, number> = {
	title: 22,
	hud: 32,
	overlay: 42,
	studio: 55,
	studioSub: 90,
	notice: 125,
};

const MIN_VISIBLE_X_PX = 96;
const MIN_VISIBLE_TITLEBAR_H_PX = 34;

export class AquaDialog {
	private static readonly activeInstances = new Set<AquaDialog>();
	private static readonly layerCounters = new Map<AquaDialogTypes.AquaDialogLayer, number>();
	private static globalSeq = 0;

	public readonly root: HTMLElement;
	public readonly titleBarEl: HTMLElement;
	public readonly titleText: HTMLSpanElement;
	public readonly toolbarEl: HTMLElement;
	public readonly bodyEl: HTMLElement;
	public readonly statusEl: HTMLElement;
	public readonly closeBtn?: HTMLButtonElement;
	public readonly zoomBtn?: HTMLButtonElement;

	private readonly opts: AquaDialogTypes.AquaDialogOptions;
	private readonly layer: AquaDialogTypes.AquaDialogLayer;
	private readonly seqId: number;
	private readonly draggable: boolean;
	private readonly maximizable: boolean;
	private readonly closeOnEscape: boolean;
	private readonly cascadeOffsetPx: number;
	private readonly centerTopOffsetPx: number;

	private maximized: boolean;
	private hasExplicitPosition = false;
	private posX = 0;
	private posY = 0;
	private currentZIndex: number;
	private disposed = false;

	private dragActive = false;
	private dragStartMouseX = 0;
	private dragStartMouseY = 0;
	private dragStartPosX = 0;
	private dragStartPosY = 0;

	private readonly onTitlePointerDown: (ev: PointerEvent) => void;
	private readonly onWindowPointerMove: (ev: PointerEvent) => void;
	private readonly onWindowPointerUp: () => void;
	private readonly onWindowResize: () => void;
	private readonly onRootPointerDown: () => void;

	public static clampPosition(
		x: number,
		y: number,
		dialogWidth: number,
		viewportWidth: number,
		viewportHeight: number,
	): AquaDialogTypes.AquaDialogPosition {
		const minX = Math.min(8, MIN_VISIBLE_X_PX - Math.max(MIN_VISIBLE_X_PX, dialogWidth));
		const maxX = Math.max(minX, viewportWidth - MIN_VISIBLE_X_PX);
		const maxY = Math.max(0, viewportHeight - MIN_VISIBLE_TITLEBAR_H_PX);
		return {
			x: Math.round(Math.max(minX, Math.min(maxX, x))),
			y: Math.round(Math.max(0, Math.min(maxY, y))),
		};
	}

	public static clampOnResize(
		x: number,
		y: number,
		dialogWidth: number,
		dialogHeight: number,
		viewportWidth: number,
		viewportHeight: number,
	): AquaDialogTypes.AquaDialogPosition {
		const minTop = viewportHeight > dialogHeight + 36 ? 28 : 8;
		const maxFitY = Math.max(minTop, viewportHeight - dialogHeight - 8);
		const clampedY = Math.round(Math.max(minTop, Math.min(y, maxFitY)));
		if (dialogWidth >= viewportWidth - 28) {
			return {
				x: Math.max(8, Math.round((viewportWidth - dialogWidth) / 2)),
				y: clampedY,
			};
		}
		const maxFitX = Math.max(8, viewportWidth - dialogWidth - 8);
		return {
			x: Math.round(Math.max(8, Math.min(x, maxFitX))),
			y: clampedY,
		};
	}

	public static getOpenDialogs(layers?: AquaDialogTypes.AquaDialogLayer[]): AquaDialog[] {
		const layerFilter = layers ? new Set(layers) : null;
		const out: AquaDialog[] = [];
		for (const dlg of AquaDialog.activeInstances) {
			if (!dlg.isVisible()) continue;
			if (!dlg.root.isConnected) continue;
			if (layerFilter && !layerFilter.has(dlg.layer)) continue;
			out.push(dlg);
		}
		out.sort((a, b) => a.currentZIndex - b.currentZIndex || a.seqId - b.seqId);
		return out;
	}

	public static getTopmostClosable(layers?: AquaDialogTypes.AquaDialogLayer[]): AquaDialog | null {
		const open = AquaDialog.getOpenDialogs(layers);
		for (let i = open.length - 1; i >= 0; i--) {
			const dlg = open[i];
			if (dlg.closeOnEscape && dlg.opts.onClose) {
				return dlg;
			}
		}
		return null;
	}

	public static closeTopmostOnEscape(layers?: AquaDialogTypes.AquaDialogLayer[]): boolean {
		const top = AquaDialog.getTopmostClosable(layers);
		if (!top) return false;
		top.close();
		return true;
	}

	private static nextZIndex(layer: AquaDialogTypes.AquaDialogLayer): number {
		const prev = AquaDialog.layerCounters.get(layer) ?? LAYER_BASE_Z[layer];
		const next = prev + 1;
		AquaDialog.layerCounters.set(layer, next);
		return next;
	}

	constructor(options: AquaDialogTypes.AquaDialogOptions) {
		this.opts = options;
		this.seqId = ++AquaDialog.globalSeq;
		this.layer = options.layer ?? "overlay";
		this.draggable = options.draggable !== false;
		this.maximizable = Boolean(options.maximizable);
		this.maximized = Boolean(options.maximized);
		this.closeOnEscape = options.closeOnEscape ?? Boolean(options.onClose);
		this.cascadeOffsetPx = options.cascadeOffsetPx ?? 0;
		this.centerTopOffsetPx = options.centerTopOffsetPx ?? 0;
		this.currentZIndex = AquaDialog.nextZIndex(this.layer);

		const showTitlebar = options.showTitlebar !== false;
		const showTrafficLights = options.showTrafficLights !== false;
		const showClose = options.showCloseButton ?? Boolean(options.onClose);
		const showHeaderCloseText =
			(options.showHeaderCloseTextButton ?? Boolean(options.onClose)) && Boolean(options.onClose);

		this.titleText = DomBuilder.el("span", {
			className: "aqua-titlebar-text",
			text: options.title,
		});

		let lightsEl: HTMLElement;
		let closeBtnRef: HTMLButtonElement | undefined;
		let zoomBtnRef: HTMLButtonElement | undefined;

		if (showTrafficLights) {
			const red = showClose && options.onClose
				? DomBuilder.el("button", {
						type: "button",
						className: "aqua-traffic-dot aqua-traffic-close",
						testId: options.closeTestId,
						ariaLabel: `Close ${options.title}`,
						title: `Close ${options.title}`,
						onClick: (ev) => {
							ev.stopPropagation();
							this.close();
						},
					})
				: DomBuilder.el("span", { className: "aqua-traffic-dot aqua-traffic-close opacity-45" });
			if (showClose && options.onClose) {
				closeBtnRef = red as HTMLButtonElement;
			}
			const yellow = DomBuilder.el("span", { className: "aqua-traffic-dot aqua-traffic-min" });
			const green = this.maximizable
				? DomBuilder.el("button", {
						type: "button",
						className: "aqua-traffic-dot aqua-traffic-zoom cursor-pointer",
						ariaLabel: "Toggle maximize window",
						title: "Maximize / Restore Window",
						onClick: (ev) => {
							ev.stopPropagation();
							this.setMaximized(!this.maximized);
						},
					})
				: DomBuilder.el("span", { className: "aqua-traffic-dot aqua-traffic-zoom" });
			if (this.maximizable) {
				zoomBtnRef = green as HTMLButtonElement;
			}
			lightsEl = DomBuilder.el("div", { className: "aqua-traffic-lights" }, red, yellow, green);
		} else {
			lightsEl = DomBuilder.el("span", { className: "w-10 shrink-0" });
		}

		this.closeBtn = closeBtnRef;
		this.zoomBtn = zoomBtnRef;

		const titleMain = DomBuilder.el(
			"div",
			{ className: "aqua-titlebar-title" },
			options.icon ? AquaIcons.create(options.icon, "aqua-title-icon") : null,
			this.titleText,
		);

		const rightItems: DomChild[] = [...(options.titlebarRightChildren ?? [])];
		if (showHeaderCloseText && options.onClose) {
			rightItems.push(
				DomBuilder.el("button", {
					type: "button",
					className: "aqua-btn aqua-btn-xs",
					text: options.closeText ?? "Close",
					testId: options.closeTestId ? `${options.closeTestId}-text` : undefined,
					onClick: (ev) => {
						ev.stopPropagation();
						this.close();
					},
				}),
			);
		}
		const rightWrap =
			rightItems.length > 0
				? DomBuilder.el("div", { className: "flex shrink-0 items-center gap-1" }, ...rightItems)
				: DomBuilder.el("span", { className: "w-10 shrink-0" });

		this.titleBarEl = DomBuilder.el(
			"div",
			{
				className: `aqua-titlebar ${this.draggable && !this.maximized ? "is-draggable" : ""} ${options.titlebarClassName ?? ""}`.trim(),
				hidden: !showTitlebar,
			},
			lightsEl,
			titleMain,
			rightWrap,
		);

		this.toolbarEl = DomBuilder.el("div", {
			className: options.toolbarChildren?.length ? "aqua-toolbar" : "aqua-toolbar hidden",
		});
		if (options.toolbarChildren?.length) {
			DomBuilder.appendChildren(this.toolbarEl, options.toolbarChildren);
		}

		this.bodyEl = DomBuilder.el(
			"div",
			{ className: options.bodyClassName ?? "aqua-window-body" },
			...(options.bodyChildren ?? []),
		);

		this.statusEl = DomBuilder.el(
			"div",
			{
				className: "aqua-statusbar",
				text: options.statusChildren?.length ? undefined : (options.statusText ?? ""),
			},
			...(options.statusChildren ?? []),
		);

		const rootChildren: DomChild[] = [this.titleBarEl];
		if (options.topChromeChildren?.length) {
			rootChildren.push(...options.topChromeChildren);
		}
		rootChildren.push(this.toolbarEl, this.bodyEl, this.statusEl);
		if (options.extraRootChildren?.length) {
			rootChildren.push(...options.extraRootChildren);
		}

		this.root = DomBuilder.el(
			"div",
			{
				className: `aqua-window aqua-dialog-floating ${this.maximized ? "is-maximized" : ""} ${options.className ?? ""}`.trim(),
				testId: options.testId,
				role: options.role ?? "dialog",
				ariaLabel: options.ariaLabel ?? options.title,
				hidden: options.visible === false,
				attrs: {
					"data-dialog-layer": this.layer,
					"data-non-modal": options.nonModal === false ? "false" : "true",
				},
			},
			...rootChildren,
		);

		if (options.initialPosition && !this.maximized) {
			this.hasExplicitPosition = true;
			this.posX = options.initialPosition.x;
			this.posY = options.initialPosition.y;
		}

		this.applyLayoutStyles();

		this.onRootPointerDown = () => {
			if (!this.disposed) {
				this.bringToFront();
			}
		};
		this.root.addEventListener("pointerdown", this.onRootPointerDown, true);

		this.onTitlePointerDown = (ev: PointerEvent) => {
			if (ev.button !== 0 || !this.draggable || this.maximized) return;
			const target = ev.target as HTMLElement | null;
			if (target?.closest("button, a, input, select, textarea, [data-no-drag='true']")) return;
			ev.preventDefault();
			this.bringToFront();

			if (!this.hasExplicitPosition) {
				const rect = this.root.getBoundingClientRect();
				this.posX = Math.round(rect.left);
				this.posY = Math.round(rect.top);
				this.hasExplicitPosition = true;
				this.applyPositionStyles();
			}

			this.dragActive = true;
			this.dragStartMouseX = ev.clientX;
			this.dragStartMouseY = ev.clientY;
			this.dragStartPosX = this.posX;
			this.dragStartPosY = this.posY;
			this.root.classList.add("is-dragging");
		};
		this.titleBarEl.addEventListener("pointerdown", this.onTitlePointerDown);

		if (this.maximizable) {
			this.titleBarEl.addEventListener("dblclick", (ev) => {
				const target = ev.target as HTMLElement | null;
				if (target?.closest("button, a, input, select, textarea")) return;
				this.setMaximized(!this.maximized);
			});
		}

		this.onWindowPointerMove = (ev: PointerEvent) => {
			if (!this.dragActive || this.disposed) return;
			const dx = ev.clientX - this.dragStartMouseX;
			const dy = ev.clientY - this.dragStartMouseY;
			this.setPosition(this.dragStartPosX + dx, this.dragStartPosY + dy);
		};

		this.onWindowPointerUp = () => {
			if (!this.dragActive) return;
			this.dragActive = false;
			this.root.classList.remove("is-dragging");
		};

		this.onWindowResize = () => {
			if (this.disposed || this.maximized || !this.hasExplicitPosition) return;
			const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
			const vh = typeof window !== "undefined" ? window.innerHeight : 900;
			const rectWidth = this.root.offsetWidth || 360;
			const rectHeight = this.root.offsetHeight || 200;
			const next = AquaDialog.clampOnResize(this.posX, this.posY, rectWidth, rectHeight, vw, vh);
			this.setPosition(next.x, next.y);
		};

		if (typeof window !== "undefined") {
			window.addEventListener("pointermove", this.onWindowPointerMove);
			window.addEventListener("pointerup", this.onWindowPointerUp);
			window.addEventListener("pointercancel", this.onWindowPointerUp);
			window.addEventListener("resize", this.onWindowResize);
		}

		AquaDialog.activeInstances.add(this);
	}

	private applyLayoutStyles(): void {
		const s = this.root.style;
		s.position = "fixed";
		s.pointerEvents = "auto";
		s.zIndex = String(this.currentZIndex);

		if (this.maximized) {
			s.left = "0px";
			s.top = "0px";
			s.width = "100vw";
			s.height = "100vh";
			s.maxWidth = "100vw";
			s.maxHeight = "100vh";
			s.minWidth = "";
			s.minHeight = "";
			s.transform = "none";
			return;
		}

		if (this.opts.width) {
			s.width = this.opts.width;
		} else if (this.opts.maxWidth) {
			s.width = "calc(100vw - 24px)";
		} else {
			s.width = "";
		}
		s.maxWidth = this.opts.maxWidth ?? "calc(100vw - 24px)";
		s.height = this.opts.height ?? "";
		s.maxHeight = this.opts.maxHeight ?? "calc(100vh - 44px)";
		s.minWidth = this.opts.minWidth ?? "";
		s.minHeight = this.opts.minHeight ?? "";
		this.applyPositionStyles();
	}

	private applyPositionStyles(): void {
		if (this.maximized) return;
		const s = this.root.style;
		if (this.hasExplicitPosition) {
			s.left = `${this.posX}px`;
			s.top = `${this.posY}px`;
			s.transform = "none";
		} else {
			const dx = this.cascadeOffsetPx;
			const dy = this.centerTopOffsetPx + this.cascadeOffsetPx;
			s.left = dx === 0 ? "50%" : `calc(50% + ${dx}px)`;
			s.top = dy === 0 ? "50%" : `calc(50% + ${dy}px)`;
			s.transform = "translate(-50%, -50%)";
		}
	}

	public setTitle(title: string): void {
		DomBuilder.setText(this.titleText, title);
		this.root.setAttribute("aria-label", title);
	}

	public setStatus(text: string): void {
		DomBuilder.setText(this.statusEl, text);
	}

	public setPosition(x: number, y: number): void {
		if (this.maximized) return;
		const rectWidth = this.root.offsetWidth || 360;
		const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
		const vh = typeof window !== "undefined" ? window.innerHeight : 900;
		const clamped = AquaDialog.clampPosition(x, y, rectWidth, vw, vh);
		this.posX = clamped.x;
		this.posY = clamped.y;
		this.hasExplicitPosition = true;
		this.applyPositionStyles();
		this.opts.onMove?.({ x: clamped.x, y: clamped.y });
	}

	public center(): void {
		this.hasExplicitPosition = false;
		this.applyPositionStyles();
	}

	public setMaximized(next: boolean): void {
		if (!this.maximizable && next) return;
		if (this.maximized === next) return;
		this.maximized = next;
		this.root.classList.toggle("is-maximized", next);
		this.titleBarEl.classList.toggle("is-draggable", this.draggable && !next);
		this.applyLayoutStyles();
		this.opts.onMaximizeChange?.(next);
	}

	public isMaximized(): boolean {
		return this.maximized;
	}

	public bringToFront(): void {
		const topCurrent = AquaDialog.layerCounters.get(this.layer) ?? LAYER_BASE_Z[this.layer];
		if (this.currentZIndex < topCurrent || topCurrent === LAYER_BASE_Z[this.layer]) {
			this.currentZIndex = AquaDialog.nextZIndex(this.layer);
			this.root.style.zIndex = String(this.currentZIndex);
		}
		this.opts.onFocus?.();
	}

	public setVisible(visible: boolean): void {
		const wasHidden = this.root.hidden;
		this.root.hidden = !visible;
		if (visible && wasHidden) {
			this.bringToFront();
		}
	}

	public isVisible(): boolean {
		return !this.disposed && !this.root.hidden;
	}

	public close(): void {
		this.opts.onClose?.();
	}

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.dragActive = false;
		AquaDialog.activeInstances.delete(this);
		this.root.removeEventListener("pointerdown", this.onRootPointerDown, true);
		this.titleBarEl.removeEventListener("pointerdown", this.onTitlePointerDown);
		if (typeof window !== "undefined") {
			window.removeEventListener("pointermove", this.onWindowPointerMove);
			window.removeEventListener("pointerup", this.onWindowPointerUp);
			window.removeEventListener("pointercancel", this.onWindowPointerUp);
			window.removeEventListener("resize", this.onWindowResize);
		}
		this.root.remove();
	}
}
