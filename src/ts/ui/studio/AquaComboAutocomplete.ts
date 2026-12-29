import { EditorCatalogOptionsTypes } from "../../editor/EditorCatalogOptionsTypes";
import { EditorSettings } from "../../editor/EditorSettings";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";

export interface AquaComboAutocompleteOptions {
	value: string;
	options: EditorCatalogOptionsTypes.AutocompleteOption[];
	placeholder?: string;
	allowCustom?: boolean;
	className?: string;
	testId?: string;
	ariaLabel?: string;
	onChange: (next: string) => void;
}

export class AquaComboAutocomplete {
	public readonly root: HTMLElement;
	private readonly inputEl: HTMLInputElement;
	private readonly toggleBtn: HTMLButtonElement;
	private readonly dropdownEl: HTMLElement;
	private currentValue: string;
	private queryText: string;
	private allOptions: EditorCatalogOptionsTypes.AutocompleteOption[];
	private allowCustom: boolean;
	private isOpen = false;
	private showPreviews: boolean;
	private readonly onChangeCb: (next: string) => void;
	private readonly unsubscribeSettings: () => void;
	private readonly docMouseDownHandler: (ev: MouseEvent) => void;

	constructor(opts: AquaComboAutocompleteOptions) {
		this.currentValue = opts.value;
		this.queryText = opts.value;
		this.allOptions = opts.options;
		this.allowCustom = opts.allowCustom ?? true;
		this.onChangeCb = opts.onChange;
		this.showPreviews = EditorSettings.get().showDropdownPreviews;

		this.inputEl = DomBuilder.el("input", {
			type: "text",
			value: opts.value,
			placeholder: opts.placeholder ?? "Select or type...",
			testId: opts.testId,
			ariaLabel: opts.ariaLabel,
			className: "min-w-0 flex-1 bg-transparent px-1 py-0.5 font-mono text-[10px] text-[#181c22] outline-none",
		});

		this.toggleBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Browse options",
				className: "border-l border-[#b8c0cd] bg-[#eceff4] px-1 text-[#333c4a] hover:bg-[#dfe5ee]",
				attrs: { tabindex: "-1" },
				onClick: () => this.setOpen(!this.isOpen),
			},
			AquaIcons.create("chevron-down", "h-3 w-3"),
		);

		const inputRow = DomBuilder.el(
			"div",
			{
				className:
					"flex items-stretch rounded border border-[#aeb4bf] bg-white focus-within:border-[#3b88f2]",
			},
			this.inputEl,
			this.toggleBtn,
		);

		this.dropdownEl = DomBuilder.el("div", {
			hidden: true,
			className:
				"absolute left-0 right-0 top-full z-50 mt-0.5 max-h-48 overflow-y-auto rounded border border-[#969fae] bg-white shadow-lg",
		});

		this.root = DomBuilder.el(
			"div",
			{ className: `relative ${opts.className ?? ""}`.trim() },
			inputRow,
			this.dropdownEl,
		);

		this.inputEl.addEventListener("focus", () => this.setOpen(true));
		this.inputEl.addEventListener("input", () => {
			this.queryText = this.inputEl.value;
			this.setOpen(true);
			if (this.allowCustom) {
				this.currentValue = this.queryText;
				this.onChangeCb(this.queryText);
			} else {
				this.renderDropdown();
			}
		});
		this.inputEl.addEventListener("keydown", (ev) => {
			if (ev.key === "Escape") {
				this.setOpen(false);
			} else if (ev.key === "Enter" && this.isOpen) {
				const filtered = this.getFiltered();
				if (filtered.length > 0) {
					ev.preventDefault();
					this.selectOption(filtered[0].value);
				}
			}
		});

		this.unsubscribeSettings = EditorSettings.subscribe(() => {
			this.showPreviews = EditorSettings.get().showDropdownPreviews;
			if (this.isOpen) this.renderDropdown();
		});

		this.docMouseDownHandler = (ev: MouseEvent) => {
			if (this.isOpen && !this.root.contains(ev.target as Node)) {
				this.setOpen(false);
			}
		};
		window.addEventListener("mousedown", this.docMouseDownHandler);
	}

	public setValue(next: string, options?: EditorCatalogOptionsTypes.AutocompleteOption[]): void {
		this.currentValue = next;
		this.queryText = next;
		this.inputEl.value = next;
		if (options) {
			this.allOptions = options;
		}
		if (this.isOpen) {
			this.renderDropdown();
		}
	}

	private setOpen(open: boolean): void {
		this.isOpen = open;
		this.dropdownEl.hidden = !open;
		if (open) {
			this.renderDropdown();
		}
	}

	private selectOption(val: string): void {
		this.currentValue = val;
		this.queryText = val;
		this.inputEl.value = val;
		this.setOpen(false);
		this.onChangeCb(val);
	}

	private getFiltered(): EditorCatalogOptionsTypes.AutocompleteOption[] {
		const q = this.queryText.trim().toLowerCase();
		if (!q || q === this.currentValue.trim().toLowerCase()) {
			return this.allOptions.slice(0, 64);
		}
		return this.allOptions
			.filter(
				(o) =>
					o.value.toLowerCase().includes(q) ||
					o.label.toLowerCase().includes(q) ||
					o.group.toLowerCase().includes(q) ||
					(o.detail?.toLowerCase().includes(q) ?? false),
			)
			.slice(0, 64);
	}

	private renderDropdown(): void {
		const filtered = this.getFiltered();
		DomBuilder.replaceWithFragment(this.dropdownEl, (f) => {
			if (filtered.length === 0) {
				f.appendChild(
					DomBuilder.el("div", {
						className: "px-1.5 py-1 text-[10px] text-[#6b7280]",
						text: this.allowCustom ? `Use "${this.queryText}"` : "No matching entry",
					}),
				);
				return;
			}
			for (const opt of filtered) {
				const active = opt.value === this.currentValue;
				const swatch =
					this.showPreviews && (opt.previewDataUrl || opt.previewColor)
						? DomBuilder.el("span", {
								className: "inline-block h-4 w-4 shrink-0 rounded-sm border border-[#9aa2af] bg-[#edf0f4]",
								style: {
									backgroundColor: opt.previewColor ?? "",
									backgroundImage: opt.previewDataUrl ? `url(${opt.previewDataUrl})` : "",
									backgroundSize: "cover",
								},
							})
						: null;

				const row = DomBuilder.el(
					"button",
					{
						type: "button",
						className: active
							? "studio-row is-active w-full rounded-none border-x-0 border-t-0"
							: "studio-row w-full rounded-none border-x-0 border-t-0",
					},
					DomBuilder.el(
						"div",
						{ className: "flex min-w-0 flex-1 items-center gap-1.5 text-left" },
						swatch,
						DomBuilder.el(
							"div",
							{ className: "min-w-0 flex-1" },
							DomBuilder.el("div", { className: "truncate font-mono text-[10px]", text: opt.value }),
							opt.label !== opt.value
								? DomBuilder.el("div", {
										className: "studio-muted truncate text-[9px]",
										text: opt.label,
									})
								: null,
						),
					),
					DomBuilder.el(
						"div",
						{ className: "shrink-0 text-right" },
						DomBuilder.el("span", { className: "studio-chip uppercase", text: opt.group }),
						opt.detail
							? DomBuilder.el("div", {
									className: "studio-muted truncate font-mono text-[8.5px]",
									text: opt.detail,
								})
							: null,
					),
				);
				row.addEventListener("mousedown", (ev) => {
					ev.preventDefault();
					this.selectOption(opt.value);
				});
				f.appendChild(row);
			}
		});
	}

	public dispose(): void {
		this.unsubscribeSettings();
		window.removeEventListener("mousedown", this.docMouseDownHandler);
	}
}
