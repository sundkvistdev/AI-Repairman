import { DomBuilder } from "../core/DomBuilder";

export interface AquaVec3RowOptions {
	label?: string;
	axes?: [string, string, string];
	value: [number, number, number];
	step?: number;
	min?: number;
	max?: number;
	onChange: (next: [number, number, number]) => void;
}

export class AquaVec3Row {
	public readonly root: HTMLElement;
	private readonly inputs: [HTMLInputElement, HTMLInputElement, HTMLInputElement];
	private value: [number, number, number];

	constructor(opts: AquaVec3RowOptions) {
		this.value = [...opts.value] as [number, number, number];
		const axes = opts.axes ?? ["X", "Y", "Z"];
		const inputsList: HTMLInputElement[] = [];

		const grid = DomBuilder.el("div", { className: "grid grid-cols-3 gap-0.5" });
		for (let i = 0; i < 3; i++) {
			const inp = DomBuilder.el("input", {
				type: "number",
				value: String(Number.isFinite(this.value[i]) ? this.value[i] : 0),
				attrs: {
					step: String(opts.step ?? 0.05),
					min: opts.min !== undefined ? String(opts.min) : undefined,
					max: opts.max !== undefined ? String(opts.max) : undefined,
				},
				className: "min-w-0 flex-1 bg-transparent py-0.5 font-mono text-[10px] text-[#181c22] tabular-nums outline-none",
				onChange: () => {
					const next: [number, number, number] = [this.value[0], this.value[1], this.value[2]];
					next[i] = Number(inp.value) || 0;
					this.value = next;
					opts.onChange(next);
				},
			});
			inputsList.push(inp);
			grid.appendChild(
				DomBuilder.el(
					"label",
					{ className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-1" },
					DomBuilder.el("span", { className: "font-mono text-[9px] font-bold text-[#5b6676]", text: axes[i] }),
					inp,
				),
			);
		}
		this.inputs = inputsList as [HTMLInputElement, HTMLInputElement, HTMLInputElement];

		this.root = DomBuilder.el(
			"div",
			{ className: "space-y-0.5" },
			opts.label
				? DomBuilder.el("div", { className: "text-[9.5px] font-bold uppercase text-[#4b5563]", text: opts.label })
				: null,
			grid,
		);
	}

	public setValue(next: [number, number, number]): void {
		this.value = [...next] as [number, number, number];
		for (let i = 0; i < 3; i++) {
			const str = String(Number.isFinite(next[i]) ? next[i] : 0);
			if (this.inputs[i].value !== str && document.activeElement !== this.inputs[i]) {
				this.inputs[i].value = str;
			}
		}
	}
}
