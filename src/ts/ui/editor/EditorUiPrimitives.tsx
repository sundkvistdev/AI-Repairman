import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { EditorCatalogOptionsTypes } from "../../editor/EditorCatalogOptionsTypes";
import { EditorSettings } from "../../editor/EditorSettings";

export interface CompactSectionProps {
	title: string;
	icon?: React.ReactNode;
	accentClass?: string;
	defaultOpen?: boolean;
	rightBadge?: React.ReactNode;
	children: React.ReactNode;
}

export const CompactSection: React.FC<CompactSectionProps> = ({
	title,
	icon,
	accentClass = "text-stone-200",
	defaultOpen = true,
	rightBadge,
	children,
}) => {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<div className="rounded-none border border-stone-700/90 bg-[#0b0e14]">
			<button
				type="button"
				onClick={() => setOpen((o) => !o)}
				className="flex w-full items-center justify-between gap-1 border-b border-stone-800/80 bg-[#111620] px-1 py-0.5 text-left hover:bg-stone-800/70"
			>
				<span className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${accentClass}`}>
					{open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
					{icon}
					<span>{title}</span>
				</span>
				{rightBadge && <span className="font-mono text-[9px] text-stone-400">{rightBadge}</span>}
			</button>
			{open && <div className="space-y-1 p-1">{children}</div>}
		</div>
	);
};

export interface CompactVec3RowProps {
	label?: string;
	axes?: [string, string, string];
	value: [number, number, number];
	step?: number;
	min?: number;
	max?: number;
	onChange: (next: [number, number, number]) => void;
}

export const CompactVec3Row: React.FC<CompactVec3RowProps> = ({
	label,
	axes = ["X", "Y", "Z"],
	value,
	step = 0.05,
	min,
	max,
	onChange,
}) => {
	return (
		<div className="space-y-0.5">
			{label && <div className="text-[9px] font-bold uppercase text-stone-400">{label}</div>}
			<div className="grid grid-cols-3 gap-0.5">
				{[0, 1, 2].map((i) => (
					<label key={i} className="flex items-center gap-0.5 border border-stone-700 bg-stone-950 px-1 py-0.2">
						<span className="font-mono text-[9px] text-stone-500">{axes[i]}</span>
						<input
							type="number"
							step={step}
							min={min}
							max={max}
							value={Number.isFinite(value[i]) ? value[i] : 0}
							onChange={(e) => {
								const next: [number, number, number] = [value[0], value[1], value[2]];
								next[i] = Number(e.target.value) || 0;
								onChange(next);
							}}
							className="min-w-0 flex-1 bg-transparent py-0.5 font-mono text-[10px] text-stone-100 tabular-nums focus:outline-none"
						/>
					</label>
				))}
			</div>
		</div>
	);
};

export interface ComboAutocompleteProps {
	value: string;
	onChange: (next: string) => void;
	options: EditorCatalogOptionsTypes.AutocompleteOption[];
	placeholder?: string;
	allowCustom?: boolean;
	className?: string;
	testId?: string;
	ariaLabel?: string;
}

export const ComboAutocomplete: React.FC<ComboAutocompleteProps> = ({
	value,
	onChange,
	options,
	placeholder = "Select or type...",
	allowCustom = true,
	className = "",
	testId,
	ariaLabel,
}) => {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState(value);
	const [showPreviews, setShowPreviews] = useState(() => EditorSettings.get().showDropdownPreviews);
	const wrapRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		setQuery(value);
	}, [value]);

	useEffect(() => {
		return EditorSettings.subscribe(() => {
			setShowPreviews(EditorSettings.get().showDropdownPreviews);
		});
	}, []);

	useEffect(() => {
		if (!open) return;
		const onDocDown = (e: MouseEvent) => {
			if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
				setOpen(false);
			}
		};
		window.addEventListener("mousedown", onDocDown);
		return () => window.removeEventListener("mousedown", onDocDown);
	}, [open]);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q || q === value.trim().toLowerCase()) return options.slice(0, 64);
		return options
			.filter(
				(o) =>
					o.value.toLowerCase().includes(q) ||
					o.label.toLowerCase().includes(q) ||
					o.group.toLowerCase().includes(q) ||
					(o.detail?.toLowerCase().includes(q) ?? false),
			)
			.slice(0, 64);
	}, [options, query, value]);

	return (
		<div ref={wrapRef} className={`relative ${className}`}>
			<div className="flex items-stretch border border-stone-700 bg-stone-950 focus-within:border-amber-500">
				<input
					type="text"
					data-testid={testId}
					aria-label={ariaLabel}
					value={query}
					placeholder={placeholder}
					onFocus={() => setOpen(true)}
					onChange={(e) => {
						const v = e.target.value;
						setQuery(v);
						setOpen(true);
						if (allowCustom) {
							onChange(v);
						}
					}}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							setOpen(false);
						} else if (e.key === "Enter" && filtered.length > 0 && open) {
							e.preventDefault();
							onChange(filtered[0].value);
							setQuery(filtered[0].value);
							setOpen(false);
						}
					}}
					className="min-w-0 flex-1 bg-transparent px-1 py-0.5 font-mono text-[10px] text-stone-100 focus:outline-none"
				/>
				<button
					type="button"
					tabIndex={-1}
					onClick={() => setOpen((o) => !o)}
					className="border-l border-stone-800 bg-stone-900 px-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
					title="Browse options"
				>
					<ChevronDown className="h-3 w-3" />
				</button>
			</div>

			{open && (
				<div className="absolute left-0 right-0 top-full z-50 mt-px max-h-48 overflow-y-auto border border-amber-500/60 bg-[#0b0e15] shadow-lg">
					{filtered.length === 0 ? (
						<div className="px-1.5 py-1 text-[10px] text-stone-500">
							{allowCustom ? `Use "${query}"` : "No matching entry"}
						</div>
					) : (
						filtered.map((opt) => {
							const active = opt.value === value;
							return (
								<button
									key={`${opt.group}:${opt.value}`}
									type="button"
									onMouseDown={(e) => {
										e.preventDefault();
										onChange(opt.value);
										setQuery(opt.value);
										setOpen(false);
									}}
									className={`flex w-full items-center justify-between gap-1 border-b border-stone-800/70 px-1 py-0.5 text-left text-[10px] ${
										active
											? "bg-amber-500/20 text-amber-100"
											: "text-stone-200 hover:bg-stone-800"
									}`}
								>
									<div className="flex min-w-0 flex-1 items-center gap-1.5">
										{showPreviews && (opt.previewDataUrl || opt.previewColor) && (
											<span
												className="inline-block h-4 w-4 shrink-0 border border-stone-600 bg-stone-950"
												style={{
													backgroundColor: opt.previewColor ?? undefined,
													backgroundImage: opt.previewDataUrl
														? `url(${opt.previewDataUrl})`
														: undefined,
													backgroundSize: "cover",
												}}
											/>
										)}
										<div className="min-w-0 flex-1">
											<div className="truncate font-mono text-[10px]">{opt.value}</div>
											{opt.label !== opt.value && (
												<div className="truncate text-[9px] text-stone-400">{opt.label}</div>
											)}
										</div>
									</div>
									<div className="shrink-0 text-right">
										<span className="border border-stone-700 bg-stone-900 px-1 py-0 text-[8px] uppercase text-sky-300">
											{opt.group}
										</span>
										{opt.detail && (
											<div className="truncate font-mono text-[8px] text-stone-500">{opt.detail}</div>
										)}
									</div>
								</button>
							);
						})
					)}
				</div>
			)}
		</div>
	);
};

export interface CompactListRowProps {
	selected?: boolean;
	title: string;
	badge?: string;
	subtitle?: string;
	onClick?: () => void;
	actions?: React.ReactNode;
	testId?: string;
}

export const CompactListRow: React.FC<CompactListRowProps> = ({
	selected = false,
	title,
	badge,
	subtitle,
	onClick,
	actions,
	testId,
}) => (
	<div
		data-testid={testId}
		onClick={onClick}
		className={`flex cursor-pointer items-center justify-between gap-1 border px-1 py-0.5 text-[10px] ${
			selected
				? "border-amber-500 bg-amber-500/15 text-amber-100"
				: "border-stone-800 bg-[#0d1118] text-stone-200 hover:border-stone-600"
		}`}
	>
		<div className="min-w-0 flex-1">
			<div className="flex items-center gap-1">
				<span className="truncate font-semibold">{title}</span>
				{badge && (
					<span className="shrink-0 border border-stone-700 bg-stone-900 px-1 font-mono text-[8px] text-stone-400">
						{badge}
					</span>
				)}
			</div>
			{subtitle && <div className="truncate font-mono text-[9px] text-stone-400">{subtitle}</div>}
		</div>
		{actions && <div className="flex shrink-0 items-center gap-0.5">{actions}</div>}
	</div>
);

export const EditorUiPrimitives = {
	CompactSection,
	CompactVec3Row,
	ComboAutocomplete,
	CompactListRow,
};
