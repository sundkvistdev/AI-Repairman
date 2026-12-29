import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder, DomChild } from "../core/DomBuilder";

export interface AquaCompactSectionOptions {
	title: string;
	icon?: string;
	defaultOpen?: boolean;
	rightBadge?: string;
	testId?: string;
	children?: DomChild[];
}

export class AquaCompactSection {
	public readonly root: HTMLElement;
	public readonly bodyEl: HTMLElement;
	private readonly chevronHost: HTMLElement;
	private readonly badgeEl: HTMLSpanElement;
	private open: boolean;

	constructor(opts: AquaCompactSectionOptions) {
		this.open = opts.defaultOpen ?? true;
		this.chevronHost = DomBuilder.el(
			"span",
			{ className: "inline-flex items-center" },
			AquaIcons.create(this.open ? "chevron-down" : "chevron-right", "h-3 w-3 shrink-0"),
		);
		this.badgeEl = DomBuilder.el("span", {
			className: "font-mono text-[9.5px] text-[#555f6e]",
			text: opts.rightBadge ?? "",
		});

		const headBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				className: "studio-section-head",
				onClick: () => this.setOpen(!this.open),
			},
			DomBuilder.el(
				"span",
				{ className: "flex items-center gap-1 uppercase tracking-wide" },
				this.chevronHost,
				opts.icon ? AquaIcons.create(opts.icon, "h-3 w-3 text-[#2468df]") : null,
				DomBuilder.el("span", { text: opts.title }),
			),
			this.badgeEl,
		);

		this.bodyEl = DomBuilder.el("div", {
			className: "studio-section-body",
			hidden: !this.open,
		});
		if (opts.children?.length) {
			DomBuilder.appendChildren(this.bodyEl, opts.children);
		}

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-section", testId: opts.testId },
			headBtn,
			this.bodyEl,
		);
	}

	public setOpen(next: boolean): void {
		this.open = next;
		this.bodyEl.hidden = !next;
		this.chevronHost.replaceChildren(
			AquaIcons.create(next ? "chevron-down" : "chevron-right", "h-3 w-3 shrink-0"),
		);
	}

	public setBadge(text: string): void {
		DomBuilder.setText(this.badgeEl, text);
	}
}
