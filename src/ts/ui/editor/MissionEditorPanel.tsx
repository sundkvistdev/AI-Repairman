import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { MissionCatalog } from "../../simulation/MissionCatalog";
import { MissionCatalogTypes } from "../../simulation/MissionCatalogTypes";
import { HouseLoader } from "../../simulation/HouseLoader";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { ComboAutocomplete } from "./EditorUiPrimitives";
import { Download, Play, Plus, Save, Trash2 } from "lucide-react";

export interface MissionEditorPanelProps {
	isActive?: boolean;
	history?: EditorHistoryManager;
	bridgeRef?: React.MutableRefObject<StudioBridgeTypes.StudioWorkspaceHandle | null>;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onMissionSaved: (missionId: string) => void;
	onPlaytestMission: (missionId: string) => void;
}

export const MissionEditorPanel: React.FC<MissionEditorPanelProps> = ({
	isActive = true,
	history,
	bridgeRef,
	onStatusChange,
	onMissionSaved,
	onPlaytestMission,
}) => {
	const [missions, setMissions] = useState<MissionCatalogTypes.MissionDefinition[]>(() =>
		MissionCatalog.getAll(),
	);
	const houseIds = useMemo(() => HouseLoader.listHouseIds(), []);
	const [mission, setMissionRaw] = useState<MissionCatalogTypes.MissionDefinition>(() =>
		structuredClone(MissionCatalog.getAll()[0]),
	);
	const missionRef = useRef(mission);
	missionRef.current = mission;
	const historyRef = useRef(history);
	historyRef.current = history;
	const setMission = useCallback(
		(updater: React.SetStateAction<MissionCatalogTypes.MissionDefinition>) => {
			const prev = missionRef.current;
			const next = typeof updater === "function" ? updater(prev) : updater;
			if (next === prev) return;
			missionRef.current = next;
			setMissionRaw(next);
			const h = historyRef.current;
			if (h && !h.isReplaying()) {
				const before = prev;
				const after = next;
				h.push({
					tab: "missions",
					label: `Edit Mission (${after.missionId})`,
					mergeKey: `missions:${before.missionId}`,
					undo: () => {
						missionRef.current = before;
						setMissionRaw(before);
					},
					redo: () => {
						missionRef.current = after;
						setMissionRaw(after);
					},
				});
			}
		},
		[],
	);
	const [statusMsg, setStatusMsg] = useState<string>("Edit or create missions and launch directly into playtest.");
	const [exportJson, setExportJson] = useState<string | null>(null);

	const houseBundle = useMemo(() => {
		try {
			return HouseLoader.loadHouse(mission.houseId ?? "house0");
		} catch {
			return null;
		}
	}, [mission.houseId]);

	const houseRooms = useMemo(() => houseBundle?.meta.rooms ?? [], [houseBundle]);
	const roomOptions = useMemo(() => EditorCatalogOptions.getRoomOptions(houseBundle), [houseBundle]);
	const switchOptions = useMemo(() => EditorCatalogOptions.getCatalogItemOptions("switch"), []);
	const lampOptions = useMemo(() => EditorCatalogOptions.getCatalogItemOptions("lamp_base"), []);
	const outletOptions = useMemo(() => EditorCatalogOptions.getCatalogItemOptions("outlet"), []);
	const applianceOptions = useMemo(() => EditorCatalogOptions.getCatalogItemOptions("appliance"), []);

	const handleNewMission = () => {
		const slug = `custom_mission_${Date.now().toString(36).slice(-4)}`;
		setMission({
			missionId: slug,
			title: "New Custom Work Order",
			subtitle: "Wire fixtures safely before Grandma arrives.",
			houseId: houseIds[0] ?? "house0",
			startingCash: 450,
			cableMeters: 25,
			cableCrossSectionMm2: 1.5,
			starterItems: [
				{ kind: "switch", itemId: "type1_spst", quantity: 1 },
				{ kind: "lamp_base", itemId: "fixed_brass", quantity: 1 },
				{ kind: "bulb", itemId: "led_warm", quantity: 1 },
			],
			tasks: [
				{
					id: "task_custom_1",
					room: houseRooms[0]?.id ?? "vestibule",
					title: "Light the Room",
					description: "Mount and wire the switch and lamp to 230V AC.",
					requiredSwitchTypes: ["type1_spst"],
					requiredLampTypes: ["fixed_brass"],
				},
				{
					id: "task_grandma",
					room: "bedroom",
					title: "Survive Grandma's 3 AM Inspection",
					description: "Ensure zero live-wire shocks or short circuits during walkthrough.",
					isGrandmaInspection: true,
				},
			],
			isCustom: true,
		});
		setStatusMsg(`Created draft "${slug}". Click Save Mission to persist.`);
	};

	const handleSave = (): string => {
		const cleanId =
			mission.missionId.trim().replace(/\s+/g, "_") ||
			`custom_mission_${Date.now().toString(36).slice(-4)}`;
		const toSave: MissionCatalogTypes.MissionDefinition = {
			...mission,
			missionId: cleanId,
			isCustom: true,
		};
		DeveloperContentStore.saveCustomMission(toSave);
		setMissions(MissionCatalog.getAll());
		setMission(toSave);
		onMissionSaved(cleanId);
		setStatusMsg(`Saved mission "${toSave.title}" (${cleanId}).`);
		return cleanId;
	};

	const handlePlaytest = () => {
		const savedId = handleSave();
		onPlaytestMission(savedId);
	};

	const handleAddStarterItem = () => {
		setMission((prev) => ({
			...prev,
			starterItems: [
				...(prev.starterItems ?? []),
				{ kind: "switch", itemId: "type1_spst", quantity: 1 },
			],
		}));
	};

	const handleAddTask = () => {
		const idx = mission.tasks.length + 1;
		setMission((prev) => ({
			...prev,
			tasks: [
				...prev.tasks,
				{
					id: `task_step_${idx}`,
					room: houseRooms[0]?.id ?? "vestibule",
					title: `Wire Circuit #${idx}`,
					description: "Mount and wire circuit safely.",
				},
			],
		}));
	};

	const appendCsvId = (existing: string[] | undefined, nextId: string): string[] => {
		const cur = existing ?? [];
		const clean = nextId.trim();
		if (!clean || cur.includes(clean)) return cur;
		return [...cur, clean];
	};

	const statusInfo = useMemo<StudioBridgeTypes.StudioStatusInfo>(
		() => ({
			selectionCount: 0,
			targetKind: `Mission(${mission.tasks.length} tasks)`,
			categoryPath: `Missions/${mission.missionId}`,
			itemId: mission.missionId,
			progressText: statusMsg,
		}),
		[mission.tasks.length, mission.missionId, statusMsg],
	);

	const onStatusChangeRef = useRef(onStatusChange);
	onStatusChangeRef.current = onStatusChange;
	useEffect(() => {
		if (!isActive) return;
		onStatusChangeRef.current?.(statusInfo);
	}, [isActive, statusInfo]);

	useEffect(() => {
		if (!bridgeRef) return;
		bridgeRef.current = {
			createNew: () => handleNewMission(),
			openItem: (itemId) => {
				const found = MissionCatalog.getAll().find((m) => m.missionId === itemId);
				if (found) {
					setMission(structuredClone(found));
					setStatusMsg(`Loaded mission "${found.title}".`);
				}
			},
			save: () => {
				const savedId = handleSave();
				return { ok: true, savedId, message: `Saved Missions/${savedId}` };
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Missions", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(/^Missions\//i, "").replace(/\.json$/i, "");
				const cleanId =
					leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `custom_mission_${Date.now().toString(36).slice(-4)}`;
				const toSave: MissionCatalogTypes.MissionDefinition = {
					...structuredClone(missionRef.current),
					missionId: cleanId,
					title: name?.trim() || missionRef.current.title || cleanId,
					isCustom: true,
				};
				DeveloperContentStore.saveCustomMission(toSave);
				setMissions(MissionCatalog.getAll());
				setMission(toSave);
				onMissionSaved(cleanId);
				setStatusMsg(`Saved As ${val.normalizedPath} (${cleanId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: `${missionRef.current.missionId || "mission"}.json`,
				content: JSON.stringify(missionRef.current, null, "\t"),
				mimeType: "application/json",
			}),
			hasSelection: () => false,
			getSelectionLabel: () => "",
			copySelection: () => null,
			cutSelection: () => null,
			pasteClipboard: () => false,
			duplicateSelection: () => {},
			deleteSelection: () => {},
			getViewOptions: () => [],
			toggleViewOption: () => {},
			getStatus: () => statusInfo,
		};
	}, [bridgeRef, statusInfo, onMissionSaved]);

	return (
		<div className="flex h-full min-h-0 flex-col gap-1">
			{/* Top Bar */}
			<div className="flex flex-wrap items-center justify-between gap-1 rounded-none border border-stone-700 bg-[#10141b] px-1.5 py-1">
				<div className="flex flex-wrap items-center gap-1">
					<select
						data-testid="mission-editor-select"
						value={mission.missionId}
						onChange={(e) => {
							const found = missions.find((m) => m.missionId === e.target.value);
							if (found) {
								setMission(structuredClone(found));
								setStatusMsg(`Loaded mission "${found.title}".`);
							}
						}}
						className="rounded-none border border-stone-600 bg-stone-900 px-1.5 py-0.5 text-[10px] font-semibold text-stone-100"
					>
						{missions.map((m) => (
							<option key={m.missionId} value={m.missionId}>
								{m.title} ({m.missionId})
							</option>
						))}
					</select>
					<button
						type="button"
						data-testid="btn-new-mission"
						onClick={handleNewMission}
						className="inline-flex items-center gap-1 rounded-none border border-sky-500/50 bg-sky-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-900"
					>
						<Plus className="h-3 w-3" />
						<span>New Mission</span>
					</button>
				</div>

				<div className="flex flex-wrap items-center gap-1">
					<button
						type="button"
						data-testid="btn-save-mission"
						onClick={handleSave}
						className="inline-flex items-center gap-1 rounded-none bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
					>
						<Save className="h-3 w-3" />
						<span>Save Mission</span>
					</button>
					<button
						type="button"
						data-testid="btn-playtest-mission"
						onClick={handlePlaytest}
						className="inline-flex items-center gap-1 rounded-none bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 hover:bg-emerald-400"
					>
						<Play className="h-3 w-3" />
						<span>Save &amp; Playtest</span>
					</button>
					<button
						type="button"
						onClick={() => setExportJson(JSON.stringify(mission, null, "\t"))}
						className="inline-flex items-center gap-0.5 rounded-none border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-700"
					>
						<Download className="h-3 w-3" />
						<span>JSON</span>
					</button>
				</div>
			</div>

			<div className="px-1 text-[10px] text-stone-400">{statusMsg}</div>

			{/* Main Content */}
			<div className="grid min-h-0 flex-1 grid-cols-1 gap-1.5 overflow-y-auto lg:grid-cols-12">
				{/* Left Column: Mission Metadata & Starter Items */}
				<div className="space-y-1.5 rounded-none border border-stone-700 bg-[#10141b] p-1.5 lg:col-span-5">
					<h3 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
						Mission Parameters
					</h3>

					<div className="grid grid-cols-2 gap-1 text-[10px]">
						<label className="text-[10px] text-stone-400">
							Mission ID
							<input
								type="text"
								data-testid="mission-id-input"
								value={mission.missionId}
								onChange={(e) => setMission({ ...mission, missionId: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Target House
							<select
								value={mission.houseId ?? "house0"}
								onChange={(e) => setMission({ ...mission, houseId: e.target.value })}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							>
								{houseIds.map((hid) => (
									<option key={hid} value={hid}>
										{hid}
									</option>
								))}
							</select>
						</label>
					</div>

					<label className="block text-[10px] text-stone-400">
						Mission Title
						<input
							type="text"
							data-testid="mission-title-input"
							value={mission.title}
							onChange={(e) => setMission({ ...mission, title: e.target.value })}
							className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
						/>
					</label>

					<label className="block text-[10px] text-stone-400">
						Subtitle / Briefing
						<input
							type="text"
							value={mission.subtitle}
							onChange={(e) => setMission({ ...mission, subtitle: e.target.value })}
							className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
						/>
					</label>

					<div className="grid grid-cols-3 gap-1 text-[10px]">
						<label className="text-[10px] text-stone-400">
							Starting Cash ($)
							<input
								type="number"
								min={0}
								value={mission.startingCash}
								onChange={(e) =>
									setMission({ ...mission, startingCash: Number(e.target.value) || 0 })
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Cable Reel (m)
							<input
								type="number"
								min={0}
								value={mission.cableMeters ?? 25}
								onChange={(e) =>
									setMission({ ...mission, cableMeters: Number(e.target.value) || 0 })
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="text-[10px] text-stone-400">
							Section (mm²)
							<select
								value={mission.cableCrossSectionMm2 ?? 1.5}
								onChange={(e) =>
									setMission({ ...mission, cableCrossSectionMm2: Number(e.target.value) })
								}
								className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
							>
								<option value={0.75}>0.75 mm²</option>
								<option value={1.5}>1.5 mm²</option>
								<option value={2.5}>2.5 mm²</option>
							</select>
						</label>
					</div>

					<div className="border-t border-stone-800 pt-1.5">
						<div className="flex items-center justify-between">
							<h4 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
								Starter Inventory
							</h4>
							<button
								type="button"
								onClick={handleAddStarterItem}
								className="inline-flex items-center gap-0.5 rounded-none bg-sky-700 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-600"
							>
								<Plus className="h-3 w-3" />
								<span>Add Part</span>
							</button>
						</div>
						<div className="mt-1 space-y-1">
							{(mission.starterItems ?? []).map((item, idx) => (
								<div key={idx} className="flex items-center gap-1 text-[10px]">
									<select
										value={item.kind}
										onChange={(e) => {
											const k = e.target.value as MissionCatalogTypes.MissionStarterItemDef["kind"];
											const nextList = structuredClone(mission.starterItems ?? []);
											const defaultItem =
												k === "switch"
													? Object.keys(ElectricalCatalog.SWITCHES)[0]
													: k === "lamp_base"
														? Object.keys(ElectricalCatalog.LAMP_BASES)[0]
														: k === "outlet"
															? Object.keys(ElectricalCatalog.OUTLETS)[0]
															: k === "appliance"
																? Object.keys(ElectricalCatalog.APPLIANCES)[0]
																: Object.keys(ElectricalCatalog.BULBS)[0];
											nextList[idx] = { kind: k, itemId: defaultItem ?? "", quantity: item.quantity };
											setMission({ ...mission, starterItems: nextList });
										}}
										className="rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
									>
										<option value="switch">switch</option>
										<option value="lamp_base">lamp_base</option>
										<option value="outlet">outlet</option>
										<option value="appliance">appliance</option>
										<option value="bulb">bulb</option>
									</select>
									<div className="min-w-0 flex-1">
										<ComboAutocomplete
											value={item.itemId}
											options={EditorCatalogOptions.getCatalogItemOptions(item.kind)}
											onChange={(val) => {
												const nextList = structuredClone(mission.starterItems ?? []);
												nextList[idx].itemId = val;
												setMission({ ...mission, starterItems: nextList });
											}}
											placeholder="Pick part ID..."
										/>
									</div>
									<input
										type="number"
										min={1}
										max={20}
										value={item.quantity}
										onChange={(e) => {
											const nextList = structuredClone(mission.starterItems ?? []);
											nextList[idx].quantity = Math.max(1, Number(e.target.value) || 1);
											setMission({ ...mission, starterItems: nextList });
										}}
										className="w-10 rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
									<button
										type="button"
										onClick={() =>
											setMission({
												...mission,
												starterItems: (mission.starterItems ?? []).filter((_, i) => i !== idx),
											})
										}
										className="text-rose-400 hover:text-rose-300"
									>
										<Trash2 className="h-3 w-3" />
									</button>
								</div>
							))}
						</div>
					</div>
				</div>

				{/* Right Column: Mission Tasks */}
				<div className="space-y-1.5 rounded-none border border-stone-700 bg-[#10141b] p-1.5 lg:col-span-7">
					<div className="flex items-center justify-between">
						<h3 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
							Work Order Tasks ({mission.tasks.length})
						</h3>
						<button
							type="button"
							data-testid="btn-add-mission-task"
							onClick={handleAddTask}
							className="inline-flex items-center gap-0.5 rounded-none bg-sky-700 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-600"
						>
							<Plus className="h-3 w-3" />
							<span>Add Task</span>
						</button>
					</div>

					<div className="space-y-1">
						{mission.tasks.map((task, idx) => {
							const updateTask = (patch: Partial<ElectricalCatalogTypes.MissionTaskDefinition>) => {
								setMission((prev) => {
									const next = structuredClone(prev);
									Object.assign(next.tasks[idx], patch);
									return next;
								});
							};

							return (
								<div key={idx} className="space-y-1 rounded-none border border-stone-700/80 bg-[#0b0e14] p-1.5 text-[10px]">
									<div className="flex items-center justify-between gap-1">
										<span className="font-mono text-[10px] font-bold text-amber-300">
											Task #{idx + 1} · {task.id}
										</span>
										<button
											type="button"
											onClick={() =>
												setMission({
													...mission,
													tasks: mission.tasks.filter((_, i) => i !== idx),
												})
											}
											className="text-rose-400 hover:text-rose-300"
										>
											<Trash2 className="h-3 w-3" />
										</button>
									</div>

									<div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
										<label className="text-[10px] text-stone-400">
											Task ID
											<input
												type="text"
												value={task.id}
												onChange={(e) => updateTask({ id: e.target.value })}
												className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
										<div>
											<span className="block text-[10px] text-stone-400">Room</span>
											<ComboAutocomplete
												value={task.room}
												options={roomOptions}
												onChange={(room) => updateTask({ room })}
												placeholder="Select room..."
											/>
										</div>
										<label className="text-[10px] text-stone-400">
											Title
											<input
												type="text"
												value={task.title}
												onChange={(e) => updateTask({ title: e.target.value })}
												className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
											/>
										</label>
									</div>

									<label className="block text-[10px] text-stone-400">
										Description
										<input
											type="text"
											value={task.description}
											onChange={(e) => updateTask({ description: e.target.value })}
											className="mt-0.5 w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 text-[10px] text-stone-100"
										/>
									</label>

									<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
										<div className="space-y-0.5">
											<span className="block text-[9px] text-stone-400">Switch IDs (csv)</span>
											<input
												type="text"
												value={(task.requiredSwitchTypes ?? []).join(",")}
												onChange={(e) => {
													const arr = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
													updateTask({ requiredSwitchTypes: arr.length ? arr : undefined });
												}}
												placeholder="type1_spst"
												className="w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
											<ComboAutocomplete
												value=""
												options={switchOptions}
												onChange={(id) =>
													updateTask({ requiredSwitchTypes: appendCsvId(task.requiredSwitchTypes, id) })
												}
												placeholder="+ Add switch"
											/>
										</div>
										<div className="space-y-0.5">
											<span className="block text-[9px] text-stone-400">Lamp IDs (csv)</span>
											<input
												type="text"
												value={(task.requiredLampTypes ?? []).join(",")}
												onChange={(e) => {
													const arr = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
													updateTask({ requiredLampTypes: arr.length ? arr : undefined });
												}}
												placeholder="fixed_brass"
												className="w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
											<ComboAutocomplete
												value=""
												options={lampOptions}
												onChange={(id) =>
													updateTask({ requiredLampTypes: appendCsvId(task.requiredLampTypes, id) })
												}
												placeholder="+ Add lamp"
											/>
										</div>
										<div className="space-y-0.5">
											<span className="block text-[9px] text-stone-400">Outlet IDs (csv)</span>
											<input
												type="text"
												value={(task.requiredOutletTypes ?? []).join(",")}
												onChange={(e) => {
													const arr = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
													updateTask({ requiredOutletTypes: arr.length ? arr : undefined });
												}}
												placeholder="outlet_double"
												className="w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
											<ComboAutocomplete
												value=""
												options={outletOptions}
												onChange={(id) =>
													updateTask({ requiredOutletTypes: appendCsvId(task.requiredOutletTypes, id) })
												}
												placeholder="+ Add outlet"
											/>
										</div>
										<div className="space-y-0.5">
											<span className="block text-[9px] text-stone-400">Appliance IDs (csv)</span>
											<input
												type="text"
												value={(task.requiredApplianceTypes ?? []).join(",")}
												onChange={(e) => {
													const arr = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
													updateTask({ requiredApplianceTypes: arr.length ? arr : undefined });
												}}
												placeholder="radiator_electric"
												className="w-full rounded-none border border-stone-600 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
											<ComboAutocomplete
												value=""
												options={applianceOptions}
												onChange={(id) =>
													updateTask({ requiredApplianceTypes: appendCsvId(task.requiredApplianceTypes, id) })
												}
												placeholder="+ Add appliance"
											/>
										</div>
									</div>

									<div className="flex flex-wrap gap-3 pt-0.5 text-[10px] text-stone-300">
										<label className="flex items-center gap-1">
											<input
												type="checkbox"
												checked={Boolean(task.requireTwoWayToggle)}
												onChange={(e) => updateTask({ requireTwoWayToggle: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>Require 2-Way Toggle</span>
										</label>
										<label className="flex items-center gap-1">
											<input
												type="checkbox"
												checked={Boolean(task.requireGroundedOutlet)}
												onChange={(e) => updateTask({ requireGroundedOutlet: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>Require Grounded PE</span>
										</label>
										<label className="flex items-center gap-1">
											<input
												type="checkbox"
												checked={Boolean(task.isGrandmaInspection)}
												onChange={(e) => updateTask({ isGrandmaInspection: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>Grandma Inspection Gate</span>
										</label>
									</div>
								</div>
							);
						})}
					</div>
				</div>
			</div>

			{exportJson !== null && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2">
					<div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-none border border-stone-700 bg-[#151a22] p-2 text-stone-100 shadow-2xl">
						<div className="flex items-center justify-between pb-1">
							<h3 className="text-xs font-bold">Exported Mission JSON ({mission.missionId})</h3>
							<button
								type="button"
								onClick={() => setExportJson(null)}
								className="rounded-none bg-stone-800 px-2 py-0.5 text-[10px] hover:bg-stone-700"
							>
								Close
							</button>
						</div>
						<textarea
							readOnly
							value={exportJson}
							className="h-80 w-full rounded-none border border-stone-700 bg-[#0b0e13] p-1.5 font-mono text-[10px] text-emerald-300"
						/>
					</div>
				</div>
			)}
		</div>
	);
};

