import { DialogViewspaceStore } from "../DialogViewspaceStore";
import { DialogViewspaceStoreTypes } from "../DialogViewspaceStoreTypes";
import { AquaDialog } from "../core/AquaDialog";
import { DomBuilder, DomChild } from "../core/DomBuilder";

interface ViewspaceCardRecord {
	dialog: AquaDialog;
	msgEl: HTMLParagraphElement;
	detailsToggleBtn: HTMLButtonElement | null;
	detailsPreEl: HTMLPreElement | null;
	lastPosX: number;
	lastPosY: number;
	isSyncingMove: boolean;
	isSyncingFocus: boolean;
}

export class DialogViewspacePanel {
	public readonly root: HTMLElement;
	private readonly dismissBar: HTMLElement;
	private readonly countLabel: HTMLElement;
	private readonly listContainer: HTMLElement;
	private readonly expandedIds = new Set<string>();
	private readonly cards = new Map<string, ViewspaceCardRecord>();
	private readonly unsub: () => void;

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

		this.unsub = DialogViewspaceStore.subscribe((dialogs) => this.render(dialogs));
	}

	private formatTitle(dlg: DialogViewspaceStoreTypes.ViewspaceDialogEntry): string {
		return `${dlg.title} [${dlg.source}]${dlg.repeatCount > 1 ? ` ×${dlg.repeatCount}` : ""}`;
	}

	private render(dialogs: DialogViewspaceStoreTypes.ViewspaceDialogEntry[]): void {
		if (dialogs.length === 0) {
			this.root.hidden = true;
			for (const entry of this.cards.values()) {
				entry.dialog.dispose();
			}
			this.cards.clear();
			this.listContainer.replaceChildren();
			return;
		}
		this.root.hidden = false;
		this.dismissBar.hidden = dialogs.length <= 1;
		DomBuilder.setText(this.countLabel, `${dialogs.length} active notices`);

		const activeIds = new Set(dialogs.map((d) => d.id));
		for (const [id, entry] of this.cards) {
			if (!activeIds.has(id)) {
				entry.dialog.dispose();
				this.cards.delete(id);
			}
		}

		const sorted = [...dialogs].sort((a, b) => a.zIndex - b.zIndex);
		let needsAppend = false;
		for (const dlg of sorted) {
			const existing = this.cards.get(dlg.id);
			if (existing) {
				existing.dialog.setTitle(this.formatTitle(dlg));
				DomBuilder.setText(existing.msgEl, dlg.message);
				if (existing.detailsPreEl && dlg.details !== undefined) {
					DomBuilder.setText(existing.detailsPreEl, dlg.details);
				}
				const targetX = Math.round(dlg.x);
				const targetY = Math.round(dlg.y);
				if (targetX !== existing.lastPosX || targetY !== existing.lastPosY) {
					existing.isSyncingMove = true;
					existing.dialog.setPosition(targetX, targetY);
					existing.lastPosX = targetX;
					existing.lastPosY = targetY;
					existing.isSyncingMove = false;
				}
			} else {
				needsAppend = true;
			}
		}

		if (needsAppend) {
			const frag = document.createDocumentFragment();
			for (const dlg of sorted) {
				if (!this.cards.has(dlg.id)) {
					const created = this.createCardEntry(dlg);
					this.cards.set(dlg.id, created);
					frag.appendChild(created.dialog.root);
				}
			}
			if (frag.childNodes.length > 0) {
				this.listContainer.appendChild(frag);
			}
		}
	}

	private createCardEntry(dlg: DialogViewspaceStoreTypes.ViewspaceDialogEntry): ViewspaceCardRecord {
		const isExpanded = this.expandedIds.has(dlg.id);
		const msgEl = DomBuilder.el("p", {
			className: "break-words leading-snug text-[#1c2026]",
			text: dlg.message,
		});

		let detailsToggleBtn: HTMLButtonElement | null = null;
		let detailsPreEl: HTMLPreElement | null = null;
		const bodyChildren: DomChild[] = [msgEl];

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
			detailsToggleBtn = toggleBtn;
			detailsPreEl = preEl;
			bodyChildren.push(toggleBtn, preEl);
		}

		const copyBtn = DomBuilder.createAquaButton({
			label: "Copy",
			variant: "silver",
			size: "xs",
			onClick: () => {
				const latest = DialogViewspaceStore.getDialogs().find((d) => d.id === dlg.id) ?? dlg;
				const text = `${latest.title} [${latest.source}]\n${latest.message}${latest.details ? `\n\n${latest.details}` : ""}`;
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

		const record: ViewspaceCardRecord = {
			dialog: null as unknown as AquaDialog,
			msgEl,
			detailsToggleBtn,
			detailsPreEl,
			lastPosX: Math.round(dlg.x),
			lastPosY: Math.round(dlg.y),
			isSyncingMove: false,
			isSyncingFocus: false,
		};

		const dialog = new AquaDialog({
			title: this.formatTitle(dlg),
			icon: dlg.severity === "info" ? "settings" : "alert",
			testId: "dialog-viewspace-item",
			layer: "notice",
			width: "min(440px, calc(100vw - 24px))",
			initialPosition: { x: dlg.x, y: dlg.y },
			showHeaderCloseTextButton: false,
			bodyClassName: "aqua-panel p-2.5 space-y-1.5 text-[11.5px]",
			bodyChildren,
			statusChildren: [copyBtn, okBtn],
			onClose: () => DialogViewspaceStore.dismiss(dlg.id),
			onMove: (pos) => {
				if (record.isSyncingMove) return;
				record.lastPosX = Math.round(pos.x);
				record.lastPosY = Math.round(pos.y);
				DialogViewspaceStore.moveDialog(dlg.id, pos.x, pos.y);
			},
			onFocus: () => {
				if (record.isSyncingFocus) return;
				record.isSyncingFocus = true;
				DialogViewspaceStore.bringToFront(dlg.id);
				record.isSyncingFocus = false;
			},
		});
		dialog.titleBarEl.dataset.testid = "dialog-viewspace-drag-handle";
		record.dialog = dialog;
		return record;
	}

	public dispose(): void {
		this.unsub();
		for (const entry of this.cards.values()) {
			entry.dialog.dispose();
		}
		this.cards.clear();
		this.root.remove();
	}
}
