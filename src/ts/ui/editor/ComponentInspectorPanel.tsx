import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { PropertySystem } from "../../editor/PropertySystem";
import { UnifiedSceneModelTypes } from "../../editor/UnifiedSceneModelTypes";

export interface ComponentInspectorPanelProps {
	entities: UnifiedSceneModelTypes.UnifiedEntity[];
	selectedKeys: string[];
	targetKind: UnifiedSceneModelTypes.EditorTargetKind;
	onUpdateEntities: (next: UnifiedSceneModelTypes.UnifiedEntity[], actionLabel: string) => void;
}

export const ComponentInspectorPanel: React.FC<ComponentInspectorPanelProps> = ({
	entities,
	selectedKeys,
	targetKind,
	onUpdateEntities,
}) => {
	const [addType, setAddType] = useState<string>("");
	const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

	const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
	const selectedEntities = useMemo(
		() => entities.filter((e) => selectedSet.has(e.key)),
		[entities, selectedSet],
	);

	const view = useMemo(
		() => PropertySystem.buildInspectorView(selectedEntities, targetKind),
		[selectedEntities, targetKind],
	);

	if (!view.visible) {
		return null;
	}

	return (
		<aside
			data-testid="studio-property-inspector"
			aria-label="Property Inspector"
			className="flex h-full w-64 shrink-0 flex-col border-l border-stone-700 bg-[#10141c] text-[10px] text-stone-200"
		>
			<div className="flex items-center justify-between border-b border-stone-700 bg-[#141a24] px-1.5 py-1">
				<span className="font-bold uppercase tracking-wide text-amber-300">
					Inspector ({view.selectionCount})
				</span>
				<span className="font-mono text-[9px] text-stone-400">
					{view.selectionCount === 1 ? selectedEntities[0].objectKind : "multi-select"}
				</span>
			</div>

			<div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-1.5">
				{/* Core Identity Section */}
				<div className="space-y-1 border border-stone-800 bg-stone-950/60 p-1.5">
					{view.singleIdVisible && (
						<label className="block">
							<span className="block text-[9px] font-semibold uppercase text-stone-400">ID (unique)</span>
							<input
								type="text"
								data-testid="inspector-identity-id"
								value={view.singleIdValue}
								onChange={(e) =>
									onUpdateEntities(
										PropertySystem.applyIdentityFieldChange(entities, selectedSet, "id", e.target.value),
										"Rename entity ID",
									)
								}
								className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
					)}

					<label className="block">
						<span className="block text-[9px] font-semibold uppercase text-stone-400">Label</span>
						<input
							type="text"
							data-testid="inspector-identity-label"
							value={view.labelState === "mixed" ? "" : view.labelValue}
							placeholder={view.labelState === "mixed" ? "Mixed" : ""}
							onChange={(e) =>
								onUpdateEntities(
									PropertySystem.applyIdentityFieldChange(entities, selectedSet, "label", e.target.value),
									"Update label",
								)
							}
							className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100 placeholder:italic placeholder:text-amber-300/70"
						/>
					</label>

					<label className="block">
						<span className="block text-[9px] font-semibold uppercase text-stone-400">Description</span>
						<input
							type="text"
							value={view.descriptionState === "mixed" ? "" : view.descriptionValue}
							placeholder={view.descriptionState === "mixed" ? "Mixed" : ""}
							onChange={(e) =>
								onUpdateEntities(
									PropertySystem.applyIdentityFieldChange(
										entities,
										selectedSet,
										"description",
										e.target.value,
									),
									"Update description",
								)
							}
							className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100 placeholder:italic placeholder:text-amber-300/70"
						/>
					</label>

					<label className="block">
						<span className="block text-[9px] font-semibold uppercase text-stone-400">Layer</span>
						<input
							type="text"
							value={view.layerState === "mixed" ? "" : view.layerValue}
							placeholder={view.layerState === "mixed" ? "Mixed" : ""}
							onChange={(e) =>
								onUpdateEntities(
									PropertySystem.applyIdentityFieldChange(entities, selectedSet, "layerId", e.target.value),
									"Change layer",
								)
							}
							className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100 placeholder:italic placeholder:text-amber-300/70"
						/>
					</label>
				</div>

				{/* Shared Components */}
				{view.components.map((comp) => {
					const isCollapsed = Boolean(collapsed[comp.type]);
					return (
						<div key={comp.type} className="border border-stone-800 bg-stone-950/70">
							<div className="flex items-center justify-between border-b border-stone-800 bg-[#151b26] px-1.5 py-0.5">
								<button
									type="button"
									onClick={() => setCollapsed((p) => ({ ...p, [comp.type]: !p[comp.type] }))}
									className="flex items-center gap-1 font-bold text-stone-100 hover:text-amber-300"
								>
									{isCollapsed ? (
										<ChevronRight className="h-3 w-3" />
									) : (
										<ChevronDown className="h-3 w-3" />
									)}
									<span>{comp.type}</span>
								</button>
								{comp.removable && (
									<button
										type="button"
										aria-label={`Remove ${comp.type}`}
										onClick={() =>
											onUpdateEntities(
												PropertySystem.removeComponentFromSelection(entities, selectedSet, comp.type),
												`Remove ${comp.type}`,
											)
										}
										className="text-stone-400 hover:text-rose-400"
									>
										<Trash2 className="h-3 w-3" />
									</button>
								)}
							</div>

							{!isCollapsed && (
								<div className="space-y-1 p-1.5">
									{comp.fields.map((field) => (
										<div key={field.key} className="flex items-center justify-between gap-1.5">
											<span className="shrink-0 text-[9px] text-stone-400">{field.label}</span>
											{field.kind === "boolean" ? (
												<input
													type="checkbox"
													checked={field.state === "uniform" && Boolean(field.value)}
													ref={(el) => {
														if (el) el.indeterminate = field.state === "mixed";
													}}
													onChange={(e) =>
														onUpdateEntities(
															PropertySystem.applyComponentPropChange(
																entities,
																selectedSet,
																comp.type,
																field.key,
																e.target.checked,
															),
															`Edit ${comp.type}.${field.key}`,
														)
													}
													className="h-3.5 w-3.5 accent-amber-500"
												/>
											) : field.kind === "select" ? (
												<select
													value={field.state === "mixed" ? "" : String(field.value ?? "")}
													onChange={(e) => {
														if (!e.target.value) return;
														onUpdateEntities(
															PropertySystem.applyComponentPropChange(
																entities,
																selectedSet,
																comp.type,
																field.key,
																e.target.value,
															),
															`Edit ${comp.type}.${field.key}`,
														);
													}}
													className="w-28 border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
												>
													{field.state === "mixed" && <option value="">Mixed</option>}
													{(field.options ?? []).map((opt) => (
														<option key={opt} value={opt}>
															{opt}
														</option>
													))}
												</select>
											) : field.kind === "color" ? (
												<input
													type="color"
													value={
														field.state === "mixed"
															? "#888888"
															: String(field.value ?? "#ffffff")
													}
													onChange={(e) =>
														onUpdateEntities(
															PropertySystem.applyComponentPropChange(
																entities,
																selectedSet,
																comp.type,
																field.key,
																e.target.value,
															),
															`Edit ${comp.type}.${field.key}`,
														)
													}
													className="h-5 w-14 border border-stone-700 bg-stone-900"
												/>
											) : field.kind === "number" ? (
												<input
													type="number"
													step={field.step ?? 0.05}
													min={field.min}
													max={field.max}
													value={field.state === "mixed" ? "" : String(field.value ?? "")}
													placeholder={field.state === "mixed" ? "Mixed" : ""}
													onChange={(e) => {
														const v = Number(e.target.value);
														if (!Number.isFinite(v)) return;
														onUpdateEntities(
															PropertySystem.applyComponentPropChange(
																entities,
																selectedSet,
																comp.type,
																field.key,
																v,
															),
															`Edit ${comp.type}.${field.key}`,
														);
													}}
													className="w-24 border border-stone-700 bg-stone-900 px-1 py-0.5 text-right font-mono text-[10px] text-stone-100 placeholder:italic placeholder:text-amber-300/70"
												/>
											) : (
												<input
													type="text"
													value={field.state === "mixed" ? "" : String(field.value ?? "")}
													placeholder={field.state === "mixed" ? "Mixed" : ""}
													onChange={(e) =>
														onUpdateEntities(
															PropertySystem.applyComponentPropChange(
																entities,
																selectedSet,
																comp.type,
																field.key,
																e.target.value,
															),
															`Edit ${comp.type}.${field.key}`,
														)
													}
													className="w-28 border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100 placeholder:italic placeholder:text-amber-300/70"
												/>
											)}
										</div>
									))}
								</div>
							)}
						</div>
					);
				})}

				{/* Add Component Bar */}
				{view.addableComponents.length > 0 && (
					<div className="flex items-center gap-1 border border-stone-800 bg-stone-950/60 p-1">
						<select
							data-testid="inspector-add-component-select"
							value={addType || view.addableComponents[0]}
							onChange={(e) => setAddType(e.target.value)}
							className="min-w-0 flex-1 border border-stone-700 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-200"
						>
							{view.addableComponents.map((ct) => (
								<option key={ct} value={ct}>
									{ct}
								</option>
							))}
						</select>
						<button
							type="button"
							data-testid="inspector-add-component-btn"
							onClick={() => {
								const chosen = (addType ||
									view.addableComponents[0]) as UnifiedSceneModelTypes.UnifiedComponentType;
								if (!chosen) return;
								onUpdateEntities(
									PropertySystem.addComponentToSelection(entities, selectedSet, chosen),
									`Add ${chosen}`,
								);
							}}
							className="inline-flex items-center gap-0.5 border border-amber-500/60 bg-amber-950/60 px-1.5 py-0.5 font-bold text-amber-200 hover:bg-amber-900"
						>
							<Plus className="h-3 w-3" />
							<span>Add</span>
						</button>
					</div>
				)}
			</div>
		</aside>
	);
};
