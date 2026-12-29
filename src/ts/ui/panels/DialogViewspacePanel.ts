import { DialogViewspaceStore } from "../DialogViewspaceStore";
import { DialogViewspaceStoreTypes } from "../DialogViewspaceStoreTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";

interface DragState {
	id: string;
	startMouseX: number;
	startMouseY: number;
	startDlgX: number;
	startDlgY: number;
}

export class DialogViewspacePanel {
	public readonly root: HTMLElement;
	private dismissBar: HTMLElement;
	private countLabel: HTMLElement;
	private listContainer: HTMLElement;
	private expandedIds = new Set<string>();
	private drag: DragState | null = null;
	private unsub: () => void;
	private readonly onPointerMove: (e: PointerEvent) => void;
	private readonly onPointerUp: () => void;

	constructor() {
		DialogViewspaceStore.installGlobalHooks();

		this.countLabel = DomBuilder.el("span", { className: "font-mono text-[10.5px] text-[#454d59]" });
		const dismissAllBtn = DomBuilder.createAquaButton({
			label: "Dismiss All",
			variant: "danger",
			size: "xs",
			testId: "dialog-viewspace-dismiss-all",
			onClick: () => DialogViewspaceStore.dismissAll(),
		});

		this.dismissBar = DomBuilder.el(
			"div",
			{
				className: "aqua-hud-card pointer-events-auto fixed right-3 top-8 z-[140] flex items-center gap-2 px-2.5 py-1",
				hidden: true,
			},
			this.countLabel,
			dismissAllBtn,
		);

		this.listContainer = DomBuilder.el("div", { className: "contents" });

		this.root = DomBuilder.el(
			"div",
			{
				className: "pointer-events-none fixed inset-0 z-[120]",
				testId: "dialog-viewspace",
				role: "region",
				ariaLabel: "Dialog Viewspace",
				hidden: true,
			},
			this.dismissBar,
			this.listContainer,
		);

		this.onPointerMove = (e: PointerEvent) => {
			if (!this.drag) return;
			const dx = e.clientX - this.drag.startMouseX;
			const dy = e.clientY - this.drag.startMouseY;
			DialogViewspaceStore.moveDialog(this.drag.id, this.drag.startDlgX + dx, this.drag.startDlgY + dy);
		};
		this.onPointerUp = () => {
			this.drag = null;
		};
		window.addEventListener("pointermove", this.onPointerMove);
		window.addEventListener("pointerup", this.onPointerUp);

		this.unsub = DialogViewspaceStore.subscribe((dialogs) => this.render(dialogs));
	}

	private render(dialogs: DialogViewspaceStoreTypes.ViewspaceDialogEntry[]): void {
		if (dialogs.length === 0) {
			this.root.hidden = true;
			this.listContainer.replaceChildren();
			return;
		}
		this.root.hidden = false;
		this.dismissBar.hidden = dialogs.length <= 1;
		DomBuilder.setText(this.countLabel, `${dialogs.length} active notices`);

		const sorted = [...dialogs].sort((a, b) => a.zIndex - b.zIndex);
		const f = document.createDocumentFragment();
		for (const dlg of sorted) {
			f.appendChild(this.buildDialogCard(dlg));
		}
		this.listContainer.replaceChildren(f);
	}

	private buildDialogCard(dlg: DialogViewspaceStoreTypes.ViewspaceDialogEntry): HTMLElement {
		const isExpanded = this.expandedIds.has(dlg.id);
		const titleEl = DomBuilder.el(
			"div",
			{
				className: "aqua-titlebar cursor-move",
				testId: "dialog-viewspace-drag-handle",
			},
			DomBuilder.createTrafficLights(() => DialogViewspaceStore.dismiss(dlg.id), `Close ${dlg.title}`),
			DomBuilder.el(
				"div",
				{ className: "aqua-titlebar-title" },
				AquaIcons.create(dlg.severity === "info" ? "settings" : "alert", "aqua-title-icon"),
				DomBuilder.el("span", {
					className: "aqua-titlebar-text",
					text: `${dlg.title} [${dlg.source}]${dlg.repeatCount > 1 ? ` ×${dlg.repeatCount}` : ""}`,
				}),
			),
			DomBuilder.el("span", { className: "w-6" }),
		);

		titleEl.addEventListener("pointerdown", (e) => {
			if ((e.target as HTMLElement).closest("button")) return;
			DialogViewspaceStore.bringToFront(dlg.id);
			this.drag = {
				id: dlg.id,
				startMouseX: e.clientX,
				startMouseY: e.clientY,
				startDlgX: dlg.x,
				startDlgY: dlg.y,
			};
		});

		const body = DomBuilder.el("div", { className: "aqua-panel p-2.5 space-y-1.5 text-[11.5px]" });
		body.appendChild(DomBuilder.el("p", { className: "break-words leading-snug text-[#1c2026]", text: dlg.message }));

		if (dlg.details) {
			const preEl = DomBuilder.el("pre", {
				className: "aqua-inset mt-1 max-h-36 overflow-auto p-1.5 font-mono text-[9.5px] text-[#333c48] whitespace-pre-wrap break-all",
				text: dlg.details,
				hidden: !isExpanded,
			});
			const toggleBtn = DomBuilder.createAquaButton({
				label: isExpanded ? "Hide Technical Details" : "Show Technical Details",
				variant: "plain",
				size: "xs",
				onClick: () => {
					if (this.expandedIds.has(dlg.id)) {
						this.expandedIds.delete(dlg.id);
					} else {
						this.expandedIds.add(dlg.id);
					}
					const nextExp = this.expandedIds.has(dlg.id);
					preEl.hidden = !nextExp;
					const lbl = toggleBtn.querySelector("span");
					if (lbl) DomBuilder.setText(lbl, nextExp ? "Hide Technical Details" : "Show Technical Details");
				},
			});
			body.appendChild(toggleBtn);
			body.appendChild(preEl);
		}

		const copyBtn = DomBuilder.createAquaButton({
			label: "Copy",
			variant: "silver",
			size: "xs",
			onClick: () => {
				const text = `${dlg.title} [${dlg.source}]\n${dlg.message}${dlg.details ? `\n\n${dlg.details}` : ""}`;
				void navigator.clipboard?.writeText(text);
				const lbl = copyBtn.querySelector("span");
				if (lbl) {
					DomBuilder.setText(lbl, "Copied");
					window.setTimeout(() => DomBuilder.setText(lbl, "Copy"), 1400);
				}
			},
		});
		const okBtn = DomBuilder.createAquaButton({
			label: "OK",
			variant: "primary",
			size: "xs",
			testId: "dialog-viewspace-ok",
			onClick: () => DialogViewspaceStore.dismiss(dlg.id),
		});

		const footer = DomBuilder.el("div", { className: "aqua-statusbar" }, copyBtn, okBtn);

		const card = DomBuilder.el(
			"div",
			{
				className: "aqua-window pointer-events-auto fixed w-[440px] max-w-[calc(100vw-24px)]",
				testId: "dialog-viewspace-item",
				style: {
					left: `${dlg.x}px`,
					top: `${dlg.y}px`,
					zIndex: String(125 + dlg.zIndex),
				},
			},
			titleEl,
			body,
			footer,
		);
		card.addEventListener("pointerdown", () => DialogViewspaceStore.bringToFront(dlg.id));
		return card;
	}

	public dispose(): void {
		this.unsub();
		window.removeEventListener("pointermove", this.onPointerMove);
		window.removeEventListener("pointerup", this.onPointerUp);
		this.root.remove();
	}
}
