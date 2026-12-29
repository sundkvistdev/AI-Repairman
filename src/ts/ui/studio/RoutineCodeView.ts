import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

const OPCODE_SNIPPETS: Array<{ label: string; snippet: string }> = [
	{ label: "#routine", snippet: "#routine my_routine" },
	{ label: "#subroutine", snippet: "#subroutine helper_fn" },
	{ label: "load_value", snippet: "load_value @self.is_on" },
	{ label: "save_value", snippet: "save_value @self.is_on" },
	{ label: "not", snippet: "not" },
	{ label: "eq / gt / lt", snippet: "load_value 10\ngt" },
	{ label: "jmp_if_false", snippet: "jmp_if_false @else_branch" },
	{ label: "call_routine", snippet: "call_routine helper_fn" },
	{ label: "rotate_object", snippet: 'rotate_object "@self" 0 90 0 set' },
	{ label: "scale_object", snippet: 'scale_object "@self" 1.2 1.2 1.2 set' },
	{ label: "set_light_state", snippet: 'set_light_state "@self" true "#ffdd88" 2.5' },
	{ label: "set_material_prop", snippet: 'set_material_prop "@self" "color" "#ff8844"' },
	{ label: "str_op", snippet: 'str_op "upper" @self.label' },
	{ label: "lerp", snippet: "load_value 0\nload_value 10\nload_value 0.5\nlerp" },
	{ label: "play_sound", snippet: 'play_sound "switch_on"' },
	{ label: "stop_sound", snippet: 'stop_sound ""' },
	{ label: "emit_event", snippet: 'emit_event "door_opened" true' },
	{ label: "set_timer", snippet: 'set_timer "pulse" 1.0 "on_pulse" false' },
	{ label: "camera_fx", snippet: 'camera_fx "shake" 0.4 0.35' },
	{ label: "read_solver", snippet: 'read_solver "total_watts" ""' },
	{ label: "complete_task", snippet: 'complete_task "task_vestibule"' },
	{ label: "hint", snippet: 'hint "Action complete" 3' },
	{ label: "log_debug", snippet: 'log_debug "Checkpoint reached" "info"' },
	{ label: "return_value", snippet: "return_value" },
];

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
	private readonly textareaEl: HTMLTextAreaElement;
	private readonly disasmPane: HTMLElement;
	private readonly disasmEntryEl: HTMLSpanElement;
	private readonly disasmPreEl: HTMLPreElement;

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
				const compiled = RoutineBytecode.compile(tpl.source, this.state.routineId || "main");
				this.cb.onChangeSource(tpl.source, compiled.ok ? compiled.bytecodeB64 : undefined);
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
				"select-none border-r border-[#cfd5df] bg-[#edf0f4] px-1.5 py-1.5 text-right font-mono text-[10px] leading-4 text-[#555f6e]",
		});
		this.textareaEl = DomBuilder.el("textarea", {
			testId: "routine-code-textarea",
			value: initial.sourceCode,
			attrs: { spellcheck: "false" },
			className:
				"min-h-0 w-full flex-1 resize-none bg-white p-1.5 font-mono text-[10.5px] leading-4 text-[#161b22] outline-none",
			onInput: () => {
				const next = this.textareaEl.value;
				const compiled = RoutineBytecode.compile(next, this.state.routineId || "main");
				this.state = {
					...this.state,
					sourceCode: next,
					bytecodeB64: compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64,
				};
				this.refreshAnalysisOnly();
				this.cb.onChangeSource(next, compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64);
			},
		});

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
				DomBuilder.el("span", { text: "GHRB v2 Disassembly" }),
				this.disasmEntryEl,
			),
			this.disasmPreEl,
		);

		this.splitHost = DomBuilder.el(
			"div",
			{ className: "grid min-h-0 flex-1 gap-1 grid-cols-1 lg:grid-cols-2" },
			DomBuilder.el(
				"div",
				{ className: "flex min-h-0 overflow-hidden rounded border border-[#b8c0cd] bg-white" },
				this.lineNumEl,
				this.textareaEl,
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
		this.textareaEl.placeholder = `// Write routine assembly here...\n#routine ${next.routineId || "my_routine"}\nload_value @self.is_on\nnot\nsave_value @self.is_on\nreturn_value`;
		this.renderSnippets();
		this.refreshAnalysisOnly();
		this.syncDisasmVisibility();
	}

	private appendSnippet(snippet: string): void {
		const sep = this.state.sourceCode.endsWith("\n") || this.state.sourceCode.length === 0 ? "" : "\n";
		const next = `${this.state.sourceCode}${sep}${snippet}\n`;
		const compiled = RoutineBytecode.compile(next, this.state.routineId || "main");
		this.state = {
			...this.state,
			sourceCode: next,
			bytecodeB64: compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64,
		};
		this.textareaEl.value = next;
		this.refreshAnalysisOnly();
		this.cb.onChangeSource(next, compiled.ok ? compiled.bytecodeB64 : this.state.bytecodeB64);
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
						onClick: () => this.appendSnippet(`load_value ${expr}`),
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
			? "grid min-h-0 flex-1 gap-1 grid-cols-1 lg:grid-cols-2"
			: "grid min-h-0 flex-1 gap-1 grid-cols-1";
	}

	private refreshAnalysisOnly(): void {
		const effectiveSource =
			this.state.sourceCode.trim().length > 0
				? this.state.sourceCode
				: `// Empty routine template\n#routine ${this.state.routineId || "custom_routine"}\nhint "Executed ${this.state.routineId || "routine"}" 3\nreturn_value`;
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

		const lineCount = Math.max(1, this.state.sourceCode.split(/\r?\n/).length);
		DomBuilder.replaceWithFragment(this.lineNumEl, (f) => {
			for (let i = 1; i <= lineCount; i++) {
				f.appendChild(DomBuilder.el("div", { text: String(i) }));
			}
		});

		DomBuilder.setText(this.disasmEntryEl, `entry: ${compileRes.program?.entryName ?? "none"}`);
		DomBuilder.setText(this.disasmPreEl, compileRes.disassembly);
	}
}
