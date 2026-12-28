import React, { useMemo, useState } from "react";
import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { RoutineBytecodeTypes } from "../../simulation/RoutineBytecodeTypes";
import { Cpu, Eye, Play, Sparkles, Terminal } from "lucide-react";

export interface RoutineCodeEditorProps {
	routineId: string;
	sourceCode: string;
	bytecodeB64?: string;
	signalSuggestions?: string[];
	onChangeSource: (nextSource: string, compiledB64?: string) => void;
	onRunBytecode?: () => void;
}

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

export const RoutineCodeEditor: React.FC<RoutineCodeEditorProps> = ({
	routineId,
	sourceCode,
	bytecodeB64,
	signalSuggestions = [],
	onChangeSource,
	onRunBytecode,
}) => {
	const [showDisassembly, setShowDisassembly] = useState(true);
	const [selectedSample, setSelectedSample] = useState<string>("part_toggle_rotate");

	const compileRes: RoutineBytecodeTypes.CompileResult = useMemo(() => {
		const effectiveSource =
			sourceCode.trim().length > 0
				? sourceCode
				: `// Empty routine template\n#routine ${routineId || "custom_routine"}\nhint "Executed ${routineId || "routine"}" 3\nreturn_value`;
		return RoutineBytecode.compile(effectiveSource, routineId || "main");
	}, [sourceCode, routineId]);

	const lineNumbers = useMemo(() => {
		const count = Math.max(1, sourceCode.split(/\r?\n/).length);
		return Array.from({ length: count }, (_, idx) => idx + 1);
	}, [sourceCode]);

	const hexPreview = useMemo(() => {
		const bytes = compileRes.bytecode;
		const head = Array.from(bytes.slice(0, 32))
			.map((b) => b.toString(16).padStart(2, "0").toUpperCase())
			.join(" ");
		return bytes.length > 32 ? `${head} ... (${bytes.length} bytes)` : `${head} (${bytes.length} bytes)`;
	}, [compileRes.bytecode]);

	const handleCompileApply = () => {
		const effective =
			sourceCode.trim().length > 0
				? sourceCode
				: RoutineBytecode.SAMPLE_PROGRAMS.part_toggle_rotate.source;
		const res = RoutineBytecode.compile(effective, routineId || "main");
		onChangeSource(effective, res.ok ? res.bytecodeB64 : bytecodeB64);
	};

	const appendSnippet = (snippet: string) => {
		const sep = sourceCode.endsWith("\n") || sourceCode.length === 0 ? "" : "\n";
		const next = `${sourceCode}${sep}${snippet}\n`;
		const compiled = RoutineBytecode.compile(next, routineId || "main");
		onChangeSource(next, compiled.ok ? compiled.bytecodeB64 : bytecodeB64);
	};

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-1">
			{/* Top Toolbar: Compile, Disasm Toggle, Templates */}
			<div className="flex flex-wrap items-center justify-between gap-1 border border-stone-800 bg-stone-950/90 p-1">
				<div className="flex flex-wrap items-center gap-1">
					<button
						type="button"
						data-testid="routine-compile-bytecode-btn"
						onClick={handleCompileApply}
						className="inline-flex items-center gap-1 bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
					>
						<Cpu className="h-3 w-3" />
						<span>Compile .rb Binary</span>
					</button>
					{onRunBytecode && (
						<button
							type="button"
							data-testid="routine-run-bytecode-btn"
							onClick={onRunBytecode}
							disabled={!compileRes.ok}
							className="inline-flex items-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500 disabled:opacity-40"
						>
							<Play className="h-3 w-3" />
							<span>Run VM</span>
						</button>
					)}
					<button
						type="button"
						data-testid="routine-toggle-disasm-btn"
						onClick={() => setShowDisassembly((v) => !v)}
						className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-semibold ${
							showDisassembly
								? "border-cyan-500 bg-cyan-950/60 text-cyan-200"
								: "border-stone-700 bg-stone-900 text-stone-300"
						}`}
					>
						<Eye className="h-3 w-3" />
						<span>{showDisassembly ? "Hide Disasm" : "Show Disasm"}</span>
					</button>
				</div>

				<div className="flex items-center gap-1">
					<select
						value={selectedSample}
						onChange={(e) => setSelectedSample(e.target.value)}
						className="border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[9px] text-stone-200"
					>
						{Object.entries(RoutineBytecode.SAMPLE_PROGRAMS).map(([key, item]) => (
							<option key={key} value={key}>
								{item.label}
							</option>
						))}
					</select>
					<button
						type="button"
						onClick={() => {
							const tpl = RoutineBytecode.SAMPLE_PROGRAMS[selectedSample];
							if (!tpl) return;
							const compiled = RoutineBytecode.compile(tpl.source, routineId || "main");
							onChangeSource(tpl.source, compiled.ok ? compiled.bytecodeB64 : undefined);
						}}
						className="inline-flex items-center gap-0.5 border border-stone-700 bg-stone-800 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 hover:bg-stone-700"
					>
						<Sparkles className="h-2.5 w-2.5" />
						<span>Load Sample</span>
					</button>
				</div>
			</div>

			{/* Opcode & Variable Quick-Insert / Autocomplete Bar */}
			<div className="flex flex-wrap items-center gap-0.5 border border-stone-800 bg-stone-950/70 p-1">
				<span className="mr-1 font-mono text-[9px] font-bold uppercase text-stone-400">Opcodes:</span>
				{OPCODE_SNIPPETS.map((item) => (
					<button
						key={item.label}
						type="button"
						onClick={() => appendSnippet(item.snippet)}
						className="border border-stone-700 bg-stone-900 px-1 py-0 font-mono text-[9px] text-sky-200 hover:border-sky-400"
					>
						+{item.label}
					</button>
				))}
				{signalSuggestions.slice(0, 8).map((sig) => {
					const expr =
						sig.startsWith("@self.") ||
						sig.startsWith("@part.") ||
						sig.startsWith("@fixture.") ||
						sig.startsWith("local.") ||
						sig.startsWith("global.")
							? sig
							: `@self.${sig}`;
					return (
						<button
							key={sig}
							type="button"
							onClick={() => appendSnippet(`load_value ${expr}`)}
							className="border border-emerald-800/70 bg-emerald-950/40 px-1 py-0 font-mono text-[9px] text-emerald-200 hover:border-emerald-500"
						>
							{expr}
						</button>
					);
				})}
			</div>

			{/* Diagnostics Banner */}
			<div
				className={`flex items-center justify-between border px-1.5 py-0.5 font-mono text-[9px] ${
					compileRes.ok
						? "border-emerald-600/40 bg-emerald-950/30 text-emerald-200"
						: "border-rose-600/50 bg-rose-950/40 text-rose-200"
				}`}
			>
				<div className="flex items-center gap-1">
					<Terminal className="h-3 w-3" />
					{compileRes.ok ? (
						<span>
							Compiled OK · {compileRes.program?.code.length ?? 0}B code ·{" "}
							{compileRes.program?.constants.length ?? 0} consts ·{" "}
							{compileRes.program?.exports.length ?? 0} exports
						</span>
					) : (
						<span>
							{compileRes.errors.map((e) => `L${e.line}: ${e.message}`).join(" | ")}
						</span>
					)}
				</div>
				<span className="hidden truncate text-[8px] text-stone-400 xl:inline">{hexPreview}</span>
			</div>

			{/* Split Code + Disassembly View */}
			<div
				className={`grid min-h-0 flex-1 gap-1 ${showDisassembly ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}
			>
				{/* Line-Numbered Source Editor */}
				<div className="flex min-h-0 overflow-hidden border border-stone-700 bg-[#0b0e14]">
					<div className="select-none border-r border-stone-800 bg-stone-950 px-1.5 py-1.5 text-right font-mono text-[10px] leading-4 text-stone-500">
						{lineNumbers.map((num) => (
							<div key={num}>{num}</div>
						))}
					</div>
					<textarea
						data-testid="routine-code-textarea"
						value={sourceCode}
						onChange={(e) => {
							const next = e.target.value;
							const compiled = RoutineBytecode.compile(next, routineId || "main");
							onChangeSource(next, compiled.ok ? compiled.bytecodeB64 : bytecodeB64);
						}}
						placeholder={`// Write routine assembly here...\n#routine ${routineId || "my_routine"}\nload_value @self.is_on\nnot\nsave_value @self.is_on\nreturn_value`}
						className="min-h-0 w-full flex-1 resize-none bg-transparent p-1.5 font-mono text-[10px] leading-4 text-amber-100 outline-none"
						spellCheck={false}
					/>
				</div>

				{/* Disassembler View */}
				{showDisassembly && (
					<div className="flex min-h-0 flex-col border border-stone-700 bg-[#090c11]">
						<div className="flex items-center justify-between border-b border-stone-800 bg-stone-950 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-300">
							<span>GHRB v2 Disassembly</span>
							<span className="text-[8px] font-normal text-stone-400">
								entry: {compileRes.program?.entryName ?? "none"}
							</span>
						</div>
						<pre
							data-testid="routine-disassembly-view"
							className="min-h-0 flex-1 overflow-auto p-1.5 font-mono text-[9px] leading-4 text-cyan-100"
						>
							{compileRes.disassembly}
						</pre>
					</div>
				)}
			</div>
		</div>
	);
};
