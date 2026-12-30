import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

interface AutocompleteCandidate {
	label: string;
	detail: string;
	kind: "directive" | "opcode" | "host" | "signal" | "label" | "subroutine";
	insertText: string;
}

const OPCODE_SNIPPETS: Array<{ label: string; snippet: string }> = [
	{ label: "#entry", snippet: "#entry mainEntry" },
	{ label: "#subroutine", snippet: "#subroutine helperFn\n\tret\n#end" },
	{ label: "load_const", snippet: "load_const 1" },
	{ label: "load_var", snippet: "load_var @self.isOn" },
	{ label: "save_var", snippet: "save_var @self.isOn" },
	{ label: "not", snippet: "not" },
	{ label: "gt / eq", snippet: "load_const 10\ngt" },
	{ label: "jmp_if_false", snippet: "jmp_if_false @elseBranch" },
	{ label: "call_sub", snippet: "call_sub helperFn" },
	{ label: "rotateObject", snippet: 'call_ext "rotateObject" "@self" 0 90 0 "set"' },
	{ label: "setLightState", snippet: 'call_ext "setLightState" "@self" true "#ffdd88" 2.5' },
	{ label: "setMaterialProp", snippet: 'call_ext "setMaterialProp" "@self" "color" "#ff8844"' },
	{ label: "playSound", snippet: 'call_ext "playSound" "switch_on"' },
	{ label: "readSolver", snippet: 'call_ext "readSolver" "totalWatts" ""' },
	{ label: "completeTask", snippet: 'call_ext "completeTask" "task_vestibule"' },
	{ label: "hint", snippet: 'call_ext "hint" "Action complete" 3' },
	{ label: "ret", snippet: "ret" },
];

const DIRECTIVE_SET = new Set(["#entry", "#subroutine", "#end", "#meta", "#default", "#var"]);
const CORE_OPCODE_SET = new Set(RoutineBytecode.CORE_MNEMONICS);
const HOST_FN_SET = new Set(RoutineBytecode.HOST_FUNCTIONS.map((h) => h.name));

function isWhitespaceChar(ch: string): boolean {
	return ch === " " || ch === "\t" || ch === "\r";
}

function appendTokenSpan(parent: DocumentFragment, text: string, className?: string): void {
	if (!className) {
		parent.appendChild(document.createTextNode(text));
		return;
	}
	const span = document.createElement("span");
	span.className = className;
	span.textContent = text;
	parent.appendChild(span);
}

function appendHighlightedLine(frag: DocumentFragment, line: string): void {
	let i = 0;
	const n = line.length;
	while (i < n) {
		const ch = line[i];

		if (isWhitespaceChar(ch)) {
			let j = i + 1;
			while (j < n && isWhitespaceChar(line[j])) j++;
			appendTokenSpan(frag, line.slice(i, j));
			i = j;
			continue;
		}

		if (ch === "/" && line[i + 1] === "/") {
			appendTokenSpan(frag, line.slice(i), "rtok-comment");
			break;
		}

		if (ch === '"') {
			let j = i + 1;
			while (j < n) {
				if (line[j] === "\\" && j + 1 < n) {
					j += 2;
					continue;
				}
				if (line[j] === '"') {
					j += 1;
					break;
				}
				j += 1;
			}
			const strTok = line.slice(i, j);
			const unquoted = strTok.length >= 2 && strTok.endsWith('"') ? strTok.slice(1, -1) : "";
			appendTokenSpan(frag, strTok, HOST_FN_SET.has(unquoted) ? "rtok-host" : "rtok-string");
			i = j;
			continue;
		}

		let j = i + 1;
		while (j < n && !isWhitespaceChar(line[j]) && line[j] !== '"' && !(line[j] === "/" && line[j + 1] === "/")) {
			j++;
		}
		const tok = line.slice(i, j);

		if (DIRECTIVE_SET.has(tok) || tok.startsWith("#")) {
			appendTokenSpan(frag, tok, "rtok-directive");
		} else if (tok.endsWith(":") && /^[A-Za-z_][A-Za-z0-9_]*:$/.test(tok)) {
			appendTokenSpan(frag, tok, "rtok-label");
		} else if (
			tok.startsWith("@self.") ||
			tok.startsWith("@part.") ||
			tok.startsWith("@fixture.") ||
			tok.startsWith("local.") ||
			tok.startsWith("global.")
		) {
			appendTokenSpan(frag, tok, "rtok-signal");
		} else if (tok.startsWith("@")) {
			appendTokenSpan(frag, tok, tok === "@self" ? "rtok-signal" : "rtok-label");
		} else if (CORE_OPCODE_SET.has(tok.toLowerCase())) {
			appendTokenSpan(frag, tok, "rtok-opcode");
		} else if (HOST_FN_SET.has(tok)) {
			appendTokenSpan(frag, tok, "rtok-host");
		} else if (tok === "true" || tok === "false" || tok === "null") {
			appendTokenSpan(frag, tok, "rtok-bool");
		} else if (/^-?(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)$/.test(tok)) {
			appendTokenSpan(frag, tok, "rtok-number");
		} else {
			appendTokenSpan(frag, tok);
		}
		i = j;
	}
}

export class RoutineCodeView {
	public readonly root: HTMLElement;
	private state: StudioUiTypes.RoutineCodeState;
	private readonly cb: StudioUiTypes.RoutineCodeCallbacks;

	private showDisassembly = true;
	private selectedSample = "part_toggle_rotate";

	private readonly runBtn: HTMLButtonElement | null = null;
	private readonly toggleDisasmBtn: HTMLButtonElement;
	private readonly snippetHost: HTMLElement;
	private readonly diagBanner: HTMLElement;
	private readonly diagTextEl: HTMLSpanElement;
	private readonly hexPreviewEl: HTMLSpanElement;
	private readonly splitHost: HTMLElement;
	private readonly lineNumEl: HTMLElement;
	private readonly surfaceEl: HTMLElement;
	private readonly highlightPreEl: HTMLPreElement;
	private readonly textareaEl: HTMLTextAreaElement;
	private readonly acPopupEl: HTMLElement;
	private readonly disasmPane: HTMLElement;
	private readonly disasmEntryEl: HTMLSpanElement;
	private readonly disasmPreEl: HTMLPreElement;

	private acItems: AutocompleteCandidate[] = [];
	private acIndex = 0;
	private acReplaceStart = 0;
	private acReplaceEnd = 0;

	constructor(
		initial: StudioUiTypes.RoutineCodeState,
		callbacks: StudioUiTypes.RoutineCodeCallbacks,
	) {
		this.state = initial;
		this.cb = callbacks;

		const compileBtn = DomBuilder.createAquaButton({
			label: "Compile .rb Binary",
			icon: "cpu",
			variant: "primary",
			size: "xs",
			testId: "routine-compile-bytecode-btn",
			onClick: () => {
				const effective =
					this.state.sourceCode.trim().length > 0
						? this.state.sourceCode
						: RoutineBytecode.SAMPLE_PROGRAMS.part_toggle_rotate.source;
				const res = RoutineBytecode.compile(effective, this.state.routineId || "main");
				this.cb.onChangeSource(effective, res.ok ? res.bytecodeB64 : this.state.bytecodeB64);
			},
		});

		if (callbacks.onRunBytecode) {
			this.runBtn = DomBuilder.createAquaButton({
				label: "Run VM",
				icon: "play",
				variant: "primary",
				size: "xs",
				testId: "routine-run-bytecode-btn",
				onClick: () => callbacks.onRunBytecode?.(),
			});
		}

		this.toggleDisasmBtn = DomBuilder.createAquaButton({
			label: "Hide Disasm",
			icon: "eye",
			variant: "segmented",
			size: "xs",
			testId: "routine-toggle-disasm-btn",
			onClick: () => {
				this.showDisassembly = !this.showDisassembly;
				this.syncDisasmVisibility();
			},
		});

		const sampleSel = DomBuilder.el("select", {
			className: "aqua-select py-0.5 font-mono text-[9.5px]",
			onChange: () => {
				this.selectedSample = sampleSel.value;
			},
		});
		for (const [key, item] of Object.entries(RoutineBytecode.SAMPLE_PROGRAMS)) {
			sampleSel.appendChild(DomBuilder.el("option", { value: key, text: item.label }));
		}
		sampleSel.value = this.selectedSample;

		const loadSampleBtn = DomBuilder.createAquaButton({
			label: "Load Sample",
			icon: "sparkles",
			size: "xs",
			onClick: () => {
				const tpl = RoutineBytecode.SAMPLE_PROGRAMS[this.selectedSample];
				if (!tpl) return;
				this.textareaEl.value = tpl.source;
				this.commitSourceChange(tpl.source);
			},
		});

		this.snippetHost = DomBuilder.el("div", {
			className: "studio-card flex flex-wrap items-center gap-0.5",
		});

		this.diagTextEl = DomBuilder.el("span");
		this.hexPreviewEl = DomBuilder.el("span", {
			className: "hidden truncate text-[8.5px] text-[#555f6e] xl:inline",
		});
		this.diagBanner = DomBuilder.el(
			"div",
			{
				className:
					"flex items-center justify-between rounded border px-1.5 py-0.5 font-mono text-[9.5px]",
			},
			DomBuilder.el("div", { className: "flex items-center gap-1" }, this.diagTextEl),
			this.hexPreviewEl,
		);

		this.lineNumEl = DomBuilder.el("div", {
			className:
				"routine-editor-linenums border-r border-[#cfd5df] bg-[#edf0f4] text-right text-[#555f6e]",
		});
		this.highlightPreEl = DomBuilder.el("pre", {
			className: "routine-editor-highlight",
			attrs: { "aria-hidden": "true" },
		});
		this.textareaEl = DomBuilder.el("textarea", {
			testId: "routine-code-textarea",
			value: initial.sourceCode,
			attrs: { spellcheck: "false", autocomplete: "off", autocorrect: "off", autocapitalize: "off" },
			className: "routine-editor-textarea",
			onInput: () => {
				this.commitSourceChange(this.textareaEl.value);
				this.refreshAutocomplete(false);
			},
		});
		this.acPopupEl = DomBuilder.el("div", {
			hidden: true,
			testId: "routine-autocomplete-popup",
			className: "routine-ac-popup",
		});
		this.surfaceEl = DomBuilder.el(
			"div",
			{ className: "routine-editor-surface" },
			this.highlightPreEl,
			this.textareaEl,
			this.acPopupEl,
		);

		this.textareaEl.addEventListener("scroll", () => this.syncScrollPositions());
		this.textareaEl.addEventListener("blur", () => {
			window.setTimeout(() => this.hideAutocomplete(), 100);
		});
		this.textareaEl.addEventListener("keydown", (ev) => this.handleTextareaKeyDown(ev));

		this.disasmEntryEl = DomBuilder.el("span", { className: "text-[8.5px] font-normal text-[#555f6e]" });
		this.disasmPreEl = DomBuilder.el("pre", {
			testId: "routine-disassembly-view",
			className: "min-h-0 flex-1 overflow-auto bg-[#f9fafc] p-1.5 font-mono text-[9.5px] leading-4 text-[#181c22]",
		});
		this.disasmPane = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-col overflow-hidden rounded border border-[#b8c0cd] bg-white" },
			DomBuilder.el(
				"div",
				{ className: "studio-pane-header font-mono text-[9.5px] uppercase" },
				DomBuilder.el("span", { text: "GHRB v3 Disassembly" }),
				this.disasmEntryEl,
			),
			this.disasmPreEl,
		);

		this.splitHost = DomBuilder.el(
			"div",
			{ className: "grid min-h-0 flex-1 gap-1 grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]" },
			DomBuilder.el(
				"div",
				{ className: "flex min-h-0 overflow-hidden rounded border border-[#b8c0cd] bg-white" },
				this.lineNumEl,
				this.surfaceEl,
			),
			this.disasmPane,
		);

		this.root = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 flex-col gap-1" },
			DomBuilder.el(
				"div",
				{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-1" },
					compileBtn,
					this.runBtn,
					this.toggleDisasmBtn,
				),
				DomBuilder.el("div", { className: "flex items-center gap-1" }, sampleSel, loadSampleBtn),
			),
			this.snippetHost,
			this.diagBanner,
			this.splitHost,
		);

		this.update(initial);
	}

	public update(next: StudioUiTypes.RoutineCodeState): void {
		this.state = next;
		if (document.activeElement !== this.textareaEl && this.textareaEl.value !== next.sourceCode) {
			this.textareaEl.value = next.sourceCode;
		}
		const rid = next.routineId || "myRoutine";
		this.textareaEl.placeholder = `// GHRB v3 assembly\n#entry ${rid}\n#subroutine ${rid}\n\tload_var @self.isOn\n\tnot\n\tsave_var @self.isOn\n\tret\n#end`;
		this.renderSnippets();
		this.refreshAnalysisOnly();
		this.syncDisasmVisibility();
	}

	private commitSourceChange(next: string): void {
		const compiled = RoutineBytecode.compile(next, this.state.routineId || "main");
		this.state = {
			...this.state,
			sourceCode: next,
			bytecodeB64: compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64,
		};
		this.refreshAnalysisOnly();
		this.cb.onChangeSource(next, compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64);
	}

	private appendSnippet(snippet: string): void {
		const sep = this.state.sourceCode.endsWith("\n") || this.state.sourceCode.length === 0 ? "" : "\n";
		const next = `${this.state.sourceCode}${sep}${snippet}\n`;
		this.textareaEl.value = next;
		this.commitSourceChange(next);
	}

	private renderSnippets(): void {
		DomBuilder.replaceWithFragment(this.snippetHost, (f) => {
			f.appendChild(
				DomBuilder.el("span", {
					className: "mr-1 font-mono text-[9px] font-bold uppercase text-[#4b5563]",
					text: "Opcodes:",
				}),
			);
			for (const item of OPCODE_SNIPPETS) {
				f.appendChild(
					DomBuilder.el("button", {
						type: "button",
						text: `+${item.label}`,
						className: "studio-chip cursor-pointer hover:bg-[#dce6f7]",
						onClick: () => this.appendSnippet(item.snippet),
					}),
				);
			}
			for (const sig of (this.state.signalSuggestions ?? []).slice(0, 8)) {
				const expr =
					sig.startsWith("@self.") ||
					sig.startsWith("@part.") ||
					sig.startsWith("@fixture.") ||
					sig.startsWith("local.") ||
					sig.startsWith("global.")
						? sig
						: `@self.${sig}`;
				f.appendChild(
					DomBuilder.el("button", {
						type: "button",
						text: expr,
						className:
							"rounded border border-[#8ab89d] bg-[#e9f8ef] px-1 font-mono text-[9px] font-semibold text-[#166534] hover:bg-[#d5f2e1]",
						onClick: () => this.appendSnippet(`\tload_var ${expr}`),
					}),
				);
			}
		});
	}

	private syncDisasmVisibility(): void {
		this.disasmPane.hidden = !this.showDisassembly;
		this.toggleDisasmBtn.classList.toggle("is-active", this.showDisassembly);
		const sp = this.toggleDisasmBtn.querySelector("span");
		if (sp) DomBuilder.setText(sp, this.showDisassembly ? "Hide Disasm" : "Show Disasm");
		this.splitHost.className = this.showDisassembly
			? "grid min-h-0 flex-1 gap-1 grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]"
			: "grid min-h-0 flex-1 gap-1 grid-cols-1 grid-rows-[minmax(0,1fr)]";
	}

	private syncScrollPositions(): void {
		const top = this.textareaEl.scrollTop;
		const left = this.textareaEl.scrollLeft;
		this.highlightPreEl.scrollTop = top;
		this.highlightPreEl.scrollLeft = left;
		this.lineNumEl.scrollTop = top;
	}

	private renderHighlightedCode(source: string): void {
		const lines = source.split(/\r?\n/);
		DomBuilder.replaceWithFragment(this.highlightPreEl, (f) => {
			for (let idx = 0; idx < lines.length; idx++) {
				appendHighlightedLine(f, lines[idx]);
				if (idx < lines.length - 1 || source.endsWith("\n")) {
					f.appendChild(document.createTextNode("\n"));
				}
			}
		});
		this.syncScrollPositions();
	}

	private handleTextareaKeyDown(ev: KeyboardEvent): void {
		if (!this.acPopupEl.hidden && this.acItems.length > 0) {
			if (ev.key === "ArrowDown") {
				ev.preventDefault();
				this.acIndex = (this.acIndex + 1) % this.acItems.length;
				this.renderAutocompletePopup();
				return;
			}
			if (ev.key === "ArrowUp") {
				ev.preventDefault();
				this.acIndex = (this.acIndex - 1 + this.acItems.length) % this.acItems.length;
				this.renderAutocompletePopup();
				return;
			}
			if (ev.key === "Enter" || ev.key === "Tab") {
				ev.preventDefault();
				this.acceptAutocompleteItem(this.acItems[this.acIndex]);
				return;
			}
			if (ev.key === "Escape") {
				ev.preventDefault();
				ev.stopImmediatePropagation();
				this.hideAutocomplete();
				return;
			}
		}

		if (ev.ctrlKey && ev.code === "Space") {
			ev.preventDefault();
			this.refreshAutocomplete(true);
			return;
		}

		if (ev.key === "Tab") {
			ev.preventDefault();
			this.handleTabIndent(ev.shiftKey);
		}
	}

	private handleTabIndent(unindent: boolean): void {
		const val = this.textareaEl.value;
		const start = this.textareaEl.selectionStart;
		const end = this.textareaEl.selectionEnd;
		const hasSelection = end > start;
		const selectedSlice = val.slice(start, end);

		if (!hasSelection && !unindent) {
			this.textareaEl.setRangeText("\t", start, end, "end");
			this.commitSourceChange(this.textareaEl.value);
			return;
		}

		if (!selectedSlice.includes("\n") && !unindent) {
			this.textareaEl.setRangeText("\t", start, end, "end");
			this.commitSourceChange(this.textareaEl.value);
			return;
		}

		const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
		const rawLineEnd = val.indexOf("\n", end);
		const lineEnd = rawLineEnd === -1 ? val.length : rawLineEnd;
		const block = val.slice(lineStart, lineEnd);
		const lines = block.split("\n");

		let firstDelta = 0;
		let totalDelta = 0;
		const nextLines = lines.map((line, idx) => {
			if (unindent) {
				let removed = 0;
				if (line.startsWith("\t")) {
					removed = 1;
				} else {
					const m = /^( {1,4})/.exec(line);
					removed = m ? m[1].length : 0;
				}
				if (idx === 0) firstDelta = -removed;
				totalDelta -= removed;
				return line.slice(removed);
			}
			if (idx === 0) firstDelta = 1;
			totalDelta += 1;
			return `\t${line}`;
		});

		const replaced = nextLines.join("\n");
		const nextVal = `${val.slice(0, lineStart)}${replaced}${val.slice(lineEnd)}`;
		this.textareaEl.value = nextVal;
		const nextSelStart = Math.max(lineStart, start + firstDelta);
		const nextSelEnd = Math.max(nextSelStart, end + totalDelta);
		this.textareaEl.setSelectionRange(nextSelStart, nextSelEnd);
		this.commitSourceChange(nextVal);
	}

	private buildAutocompleteCandidates(lineBeforeCursor: string): AutocompleteCandidate[] {
		const out: AutocompleteCandidate[] = [];
		const seen = new Set<string>();
		const push = (item: AutocompleteCandidate) => {
			const k = `${item.kind}:${item.label}`;
			if (seen.has(k)) return;
			seen.add(k);
			out.push(item);
		};

		const inCallExtString = /\bcall_ext\s+"[^"]*$/i.test(lineBeforeCursor);
		if (inCallExtString) {
			for (const host of RoutineBytecode.HOST_FUNCTIONS) {
				push({
					label: host.name,
					detail: host.params,
					kind: "host",
					insertText: host.params ? `${host.name}" ${host.params}` : `${host.name}"`,
				});
			}
			return out;
		}

		for (const d of ["#entry", "#subroutine", "#end", "#meta", "#default"]) {
			push({ label: d, detail: "directive", kind: "directive", insertText: `${d} ` });
		}
		for (const op of RoutineBytecode.CORE_MNEMONICS) {
			push({ label: op, detail: "core op", kind: "opcode", insertText: op });
		}
		for (const host of RoutineBytecode.HOST_FUNCTIONS) {
			push({
				label: `call_ext "${host.name}"`,
				detail: host.params,
				kind: "host",
				insertText: host.params ? `call_ext "${host.name}" ${host.params}` : `call_ext "${host.name}"`,
			});
		}

		// Labels and subroutines declared in the current source buffer
		const lines = this.textareaEl.value.split(/\r?\n/);
		for (const line of lines) {
			const subMatch = /^\s*#subroutine\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
			if (subMatch) {
				push({
					label: subMatch[1],
					detail: "subroutine",
					kind: "subroutine",
					insertText: subMatch[1],
				});
			}
			const lblMatch = /^\s*([A-Za-z_][A-Za-z0-9_]*):/.exec(line);
			if (lblMatch) {
				push({
					label: `@${lblMatch[1]}`,
					detail: "label",
					kind: "label",
					insertText: `@${lblMatch[1]}`,
				});
			}
		}

		for (const sig of this.state.signalSuggestions ?? []) {
			const expr =
				sig.startsWith("@self.") ||
				sig.startsWith("@part.") ||
				sig.startsWith("@fixture.") ||
				sig.startsWith("local.") ||
				sig.startsWith("global.")
					? sig
					: `@self.${sig}`;
			push({ label: expr, detail: "signal", kind: "signal", insertText: expr });
		}
		return out;
	}

	private refreshAutocomplete(manualTrigger: boolean): void {
		const cursor = this.textareaEl.selectionStart;
		const val = this.textareaEl.value;
		const lineStart = val.lastIndexOf("\n", Math.max(0, cursor - 1)) + 1;
		const lineBefore = val.slice(lineStart, cursor);

		// Suppress inside comments
		if (lineBefore.includes("//")) {
			this.hideAutocomplete();
			return;
		}

		const tokMatch = /([A-Za-z0-9_#.@]+)$/.exec(lineBefore);
		const prefix = tokMatch ? tokMatch[1] : "";
		if (!manualTrigger && prefix.length === 0) {
			this.hideAutocomplete();
			return;
		}

		const candidates = this.buildAutocompleteCandidates(lineBefore);
		const lower = prefix.toLowerCase();
		const filtered = candidates
			.filter((c) => (lower ? c.label.toLowerCase().includes(lower) : true))
			.sort((a, b) => {
				const aStarts = a.label.toLowerCase().startsWith(lower) ? 0 : 1;
				const bStarts = b.label.toLowerCase().startsWith(lower) ? 0 : 1;
				return aStarts - bStarts || a.label.localeCompare(b.label);
			})
			.slice(0, 14);

		if (filtered.length === 0 || (filtered.length === 1 && filtered[0].insertText === prefix)) {
			this.hideAutocomplete();
			return;
		}

		this.acItems = filtered;
		this.acIndex = 0;
		this.acReplaceStart = cursor - prefix.length;
		this.acReplaceEnd = cursor;
		this.positionAutocompletePopup(val, lineStart, cursor);
		this.renderAutocompletePopup();
		this.acPopupEl.hidden = false;
	}

	private positionAutocompletePopup(val: string, lineStart: number, cursor: number): void {
		const lineNumber = val.slice(0, lineStart).split("\n").length - 1;
		const colChars = cursor - lineStart;
		const topPx = Math.max(
			24,
			Math.min(this.surfaceEl.clientHeight - 160, (lineNumber + 1) * 17 - this.textareaEl.scrollTop + 6),
		);
		const leftPx = Math.max(
			8,
			Math.min(this.surfaceEl.clientWidth - 250, colChars * 6.6 - this.textareaEl.scrollLeft + 8),
		);
		this.acPopupEl.style.top = `${Math.round(topPx)}px`;
		this.acPopupEl.style.left = `${Math.round(leftPx)}px`;
	}

	private renderAutocompletePopup(): void {
		DomBuilder.replaceWithFragment(this.acPopupEl, (f) => {
			this.acItems.forEach((item, idx) => {
				const row = DomBuilder.el(
					"button",
					{
						type: "button",
						className: `routine-ac-item ${idx === this.acIndex ? "is-selected" : ""}`.trim(),
					},
					DomBuilder.el("span", { className: "truncate", text: item.label }),
					DomBuilder.el("span", {
						className: "routine-ac-kind",
						text: item.detail ? `${item.kind} · ${item.detail}` : item.kind,
					}),
				);
				row.addEventListener("mousedown", (ev) => {
					ev.preventDefault();
					this.acceptAutocompleteItem(item);
				});
				f.appendChild(row);
			});
		});
		const activeEl = this.acPopupEl.children[this.acIndex] as HTMLElement | undefined;
		activeEl?.scrollIntoView({ block: "nearest" });
	}

	private acceptAutocompleteItem(item: AutocompleteCandidate | undefined): void {
		if (!item) return;
		this.textareaEl.setRangeText(item.insertText, this.acReplaceStart, this.acReplaceEnd, "end");
		this.hideAutocomplete();
		this.commitSourceChange(this.textareaEl.value);
		this.textareaEl.focus();
	}

	private hideAutocomplete(): void {
		this.acPopupEl.hidden = true;
		this.acItems = [];
	}

	private refreshAnalysisOnly(): void {
		const rawSource = this.textareaEl.value || this.state.sourceCode;
		this.renderHighlightedCode(rawSource);

		const fallbackId = this.state.routineId || "customRoutine";
		const effectiveSource =
			rawSource.trim().length > 0
				? rawSource
				: `// Empty routine template\n#entry ${fallbackId}\n#subroutine ${fallbackId}\n\tcall_ext "hint" "Executed ${fallbackId}" 3\n\tret\n#end`;
		const compileRes = RoutineBytecode.compile(effectiveSource, this.state.routineId || "main");

		if (this.runBtn) this.runBtn.disabled = !compileRes.ok;

		const bytes = compileRes.bytecode;
		const head = Array.from(bytes.slice(0, 32))
			.map((b) => b.toString(16).padStart(2, "0").toUpperCase())
			.join(" ");
		DomBuilder.setText(
			this.hexPreviewEl,
			bytes.length > 32 ? `${head} ... (${bytes.length} bytes)` : `${head} (${bytes.length} bytes)`,
		);

		this.diagBanner.className = compileRes.ok
			? "flex items-center justify-between rounded border border-[#72c48c] bg-[#eaf8ef] px-1.5 py-0.5 font-mono text-[9.5px] text-[#14532d]"
			: "flex items-center justify-between rounded border border-[#dc3e37] bg-[#fee2e2] px-1.5 py-0.5 font-mono text-[9.5px] text-[#991b1b]";

		DomBuilder.setText(
			this.diagTextEl,
			compileRes.ok
				? `Compiled OK · ${compileRes.program?.code.length ?? 0}B code · ${compileRes.program?.constants.length ?? 0} consts · ${compileRes.program?.exports.length ?? 0} exports`
				: compileRes.errors.map((e) => `L${e.line}: ${e.message}`).join(" | "),
		);

		const lineCount = Math.max(1, rawSource.split(/\r?\n/).length);
		DomBuilder.replaceWithFragment(this.lineNumEl, (f) => {
			for (let i = 1; i <= lineCount; i++) {
				f.appendChild(DomBuilder.el("div", { text: String(i) }));
			}
		});

		DomBuilder.setText(this.disasmEntryEl, `entry: ${compileRes.program?.entryName ?? "none"}`);
		DomBuilder.setText(this.disasmPreEl, compileRes.disassembly);
	}
}
