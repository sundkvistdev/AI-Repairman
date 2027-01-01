import { CheatCodeEngine } from "../../simulation/CheatCodeEngine";
import { AquaDialog } from "../core/AquaDialog";
import { DomBuilder } from "../core/DomBuilder";

export interface CheatHistoryEntry {
	id: string;
	command: string;
	message: string;
	ok: boolean;
}

export interface CheatConsolePanelOptions {
	godMode: boolean;
	history: CheatHistoryEntry[];
	onExecuteCheat: (rawCode: string) => void;
	onClose: () => void;
}

const PRESET_CODES = [
	"MOTHERLODE",
	"GIVEALL",
	"GODMODE",
	"TP bedroom",
	"TP basement",
	"TP kitchen",
	"FIXCOVERS",
	"REPAIRALL",
];

export class CheatConsolePanel {
	public readonly root: HTMLElement;
	private readonly dialog: AquaDialog;
	private godBadge: HTMLElement;
	private historyBox: HTMLElement;
	private inputEl: HTMLInputElement;

	constructor(opts: CheatConsolePanelOptions) {
		this.dialog = new AquaDialog({
			title: "Command Console",
			icon: "wrench",
			testId: "cheat-modal-window",
			ariaLabel: "Command Console",
			layer: "overlay",
			onClose: opts.onClose,
			closeTestId: "cheat-close-btn",
			width: "min(660px, calc(100vw - 32px))",
			cascadeOffsetPx: 18,
			statusText: "Press [~] or [Esc] to close console",
		});

		this.godBadge = DomBuilder.el("span", {
			className: "aqua-text-badge is-active",
			text: "INSULATED PPE",
			hidden: !opts.godMode,
		});
		this.dialog.toolbarEl.classList.remove("hidden");
		this.dialog.toolbarEl.appendChild(
			DomBuilder.el("span", { className: "aqua-text-caption font-semibold", text: "Command Console" }),
		);
		this.dialog.toolbarEl.appendChild(this.godBadge);

		this.inputEl = DomBuilder.el("input", {
			id: "cheat-code-input",
			type: "text",
			className: "aqua-input flex-1 font-mono",
			placeholder: "Enter code (e.g. MOTHERLODE, GIVEALL, GODMODE, TP basement)",
		});

		const submitCode = (raw: string) => {
			if (!raw.trim()) return;
			opts.onExecuteCheat(raw);
			this.inputEl.value = "";
		};

		const form = DomBuilder.el(
			"form",
			{ className: "flex gap-2" },
			this.inputEl,
			DomBuilder.el(
				"button",
				{
					type: "submit",
					className: "aqua-btn-primary",
					testId: "cheat-run-btn",
				},
				"Run Code",
			),
		);
		form.addEventListener("submit", (ev) => {
			ev.preventDefault();
			submitCode(this.inputEl.value);
		});

		const presetsRow = DomBuilder.el("div", { className: "flex flex-wrap gap-1.5" });
		for (const preset of PRESET_CODES) {
			presetsRow.appendChild(
				DomBuilder.createAquaButton({
					label: preset,
					variant: "silver",
					size: "xs",
					onClick: () => submitCode(preset),
				}),
			);
		}

		this.historyBox = DomBuilder.el("div", {
			className: "aqua-inset max-h-32 overflow-y-auto aqua-scroll p-2.5 font-mono text-[11px] space-y-1",
			hidden: opts.history.length === 0,
		});

		const refGrid = DomBuilder.el("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-2" });
		for (const item of CheatCodeEngine.CHEAT_REFERENCE) {
			refGrid.appendChild(
				DomBuilder.el(
					"div",
					{ className: "aqua-inset px-2.5 py-1.5" },
					DomBuilder.el("div", { className: "font-mono text-[11px] font-bold text-[#1d4ed8]", text: item.code }),
					DomBuilder.el("div", { className: "text-[10.5px] text-[#4b5563]", text: item.desc }),
				),
			);
		}

		const body = DomBuilder.el(
			"div",
			{ className: "aqua-panel p-4 space-y-3" },
			form,
			presetsRow,
			this.historyBox,
			refGrid,
		);
		this.dialog.bodyEl.appendChild(body);
		this.root = this.dialog.root;

		this.update(opts.godMode, opts.history);
		window.setTimeout(() => this.inputEl.focus(), 10);
	}

	public bringToFront(): void {
		this.dialog.bringToFront();
		this.inputEl.focus();
	}

	public update(godMode: boolean, history: CheatHistoryEntry[]): void {
		this.godBadge.hidden = !godMode;
		this.historyBox.hidden = history.length === 0;
		const f = document.createDocumentFragment();
		for (const entry of history) {
			f.appendChild(
				DomBuilder.el(
					"div",
					{ className: entry.ok ? "text-[#15803d]" : "text-[#b91c1c]" },
					DomBuilder.el("span", { className: "text-[#6b7280]", text: `> ${entry.command}: ` }),
					DomBuilder.el("span", { text: entry.message }),
				),
			);
		}
		this.historyBox.replaceChildren(f);
	}

	public dispose(): void {
		this.dialog.dispose();
	}
}
