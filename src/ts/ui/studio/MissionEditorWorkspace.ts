import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { HouseLoader } from "../../simulation/HouseLoader";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { MissionCatalog } from "../../simulation/MissionCatalog";
import { MissionCatalogTypes } from "../../simulation/MissionCatalogTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { StudioUiTypes } from "./StudioUiTypes";

export interface MissionEditorWorkspaceOptions {
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onMissionSaved: (missionId: string) => void;
	onPlaytestMission: (missionId: string) => void;
}

function appendCsvId(existing: string[] | undefined, nextId: string): string[] {
	const cur = existing ?? [];
	const clean = nextId.trim();
	if (!clean || cur.includes(clean)) return cur;
	return [...cur, clean];
}

export class MissionEditorWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "missions";

	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onMissionSavedCb: (missionId: string) => void;
	private readonly onPlaytestMissionCb: (missionId: string) => void;

	private missions: MissionCatalogTypes.MissionDefinition[];
	private mission: MissionCatalogTypes.MissionDefinition;
	private statusMsg = "Edit or create missions and launch directly into playtest.";
	private active = false;

	private readonly missionSelect: HTMLSelectElement;
	private readonly statusEl: HTMLElement;
	private readonly leftPane: HTMLElement;
	private readonly rightPane: HTMLElement;
	private readonly jsonDialog: HTMLElement;
	private readonly jsonPre: HTMLTextAreaElement;
	private readonly jsonTitle: HTMLElement;
	private readonly combos: AquaComboAutocomplete[] = [];

	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: MissionEditorWorkspaceOptions) {
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onMissionSavedCb = opts.onMissionSaved;
		this.onPlaytestMissionCb = opts.onPlaytestMission;

		this.missions = MissionCatalog.getAll();
		this.mission = structuredClone(this.missions[0]);

		this.missionSelect = DomBuilder.el("select", {
			testId: "mission-editor-select",
			className: "aqua-select py-0.5 text-[10.5px] font-semibold",
			onChange: () => {
				const found = this.missions.find((m) => m.missionId === this.missionSelect.value);
				if (found) {
					this.setMissionWithHistory(structuredClone(found));
					this.setStatus(`Loaded mission "${found.title}".`);
				}
			},
		});

		this.statusEl = DomBuilder.el("div", {
			className: "px-1 text-[10px] text-[#4b5563]",
			text: this.statusMsg,
		});
		this.leftPane = DomBuilder.el("div", {
			className: "studio-card space-y-1.5 lg:col-span-5",
		});
		this.rightPane = DomBuilder.el("div", {
			className: "studio-card space-y-1.5 lg:col-span-7",
		});

		this.jsonTitle = DomBuilder.el("span", { className: "aqua-titlebar-text" });
		this.jsonPre = DomBuilder.el("textarea", {
			attrs: { readonly: "true" },
			className: "studio-code-area h-80 w-full",
		});
		this.jsonDialog = DomBuilder.el("div", {
			hidden: true,
			className: "aqua-overlay-backdrop",
		});
		const jsonWin = DomBuilder.createAquaWindow({
			title: "Exported Mission JSON",
			icon: "code",
			maxWidth: "680px",
			onClose: () => {
				this.jsonDialog.hidden = true;
			},
		});
		jsonWin.bodyEl.className = "aqua-window-body space-y-2 p-3";
		jsonWin.bodyEl.append(this.jsonTitle, this.jsonPre);
		this.jsonDialog.appendChild(jsonWin.root);

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-shell flex h-full min-h-0 flex-col gap-1 p-1" },
			DomBuilder.el(
				"div",
				{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-1" },
					this.missionSelect,
					DomBuilder.createAquaButton({
						label: "New Mission",
						icon: "plus",
						size: "xs",
						testId: "btn-new-mission",
						onClick: () => this.handleNewMission(),
					}),
				),
				DomBuilder.el(
					"div",
					{ className: "flex flex-wrap items-center gap-1" },
					DomBuilder.createAquaButton({
						label: "Save Mission",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "btn-save-mission",
						onClick: () => this.handleSave(),
					}),
					DomBuilder.createAquaButton({
						label: "Save & Playtest",
						icon: "play",
						variant: "primary",
						size: "xs",
						testId: "btn-playtest-mission",
						onClick: () => {
							const id = this.handleSave();
							this.onPlaytestMissionCb(id);
						},
					}),
					DomBuilder.createAquaButton({
						label: "JSON",
						icon: "download",
						size: "xs",
						onClick: () => {
							DomBuilder.setText(this.jsonTitle, `Exported Mission JSON (${this.mission.missionId})`);
							this.jsonPre.value = JSON.stringify(this.mission, null, "\t");
							this.jsonDialog.hidden = false;
						},
					}),
				),
			),
			this.statusEl,
			DomBuilder.el(
				"div",
				{ className: "grid min-h-0 flex-1 grid-cols-1 gap-1.5 overflow-y-auto lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]" },
				this.leftPane,
				this.rightPane,
			),
			this.jsonDialog,
		);

		this.handle = {
			createNew: () => this.handleNewMission(),
			openItem: (itemId) => {
				const found = MissionCatalog.getAll().find((m) => m.missionId === itemId);
				if (found) {
					this.setMissionWithHistory(structuredClone(found));
					this.setStatus(`Loaded mission "${found.title}".`);
				}
			},
			save: () => {
				const savedId = this.handleSave();
				return { ok: true, savedId, message: `Saved Missions/${savedId}` };
			},
			saveAsPath: (categoryPath, name) => {
				const val = ContentPackageSystem.validateSaveCategoryPath("Missions", categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(/^Missions\//i, "").replace(/\.json$/i, "");
				const cleanId =
					leafRaw.replace(/[^a-zA-Z0-9_-]+/g, "_") || `custom_mission_${Date.now().toString(36).slice(-4)}`;
				const toSave: MissionCatalogTypes.MissionDefinition = {
					...structuredClone(this.mission),
					missionId: cleanId,
					title: name?.trim() || this.mission.title || cleanId,
					isCustom: true,
				};
				DeveloperContentStore.saveCustomMission(toSave);
				this.missions = MissionCatalog.getAll();
				this.setMissionWithHistory(toSave);
				this.onMissionSavedCb(cleanId);
				this.setStatus(`Saved As ${val.normalizedPath} (${cleanId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => ({
				defaultFilename: `${this.mission.missionId || "mission"}.json`,
				content: JSON.stringify(this.mission, null, "\t"),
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
			getStatus: () => this.buildStatusInfo(),
		};

		this.renderAll();
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (active) this.emitStatus();
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	private buildStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		return {
			selectionCount: 0,
			targetKind: `Mission(${this.mission.tasks.length} tasks)`,
			categoryPath: `Missions/${this.mission.missionId}`,
			itemId: this.mission.missionId,
			progressText: this.statusMsg,
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.buildStatusInfo());
	}

	private setStatus(msg: string): void {
		this.statusMsg = msg;
		DomBuilder.setText(this.statusEl, msg);
		this.emitStatus();
	}

	private setMissionWithHistory(next: MissionCatalogTypes.MissionDefinition, skipRender = false): void {
		const prev = this.mission;
		if (next === prev) return;
		this.mission = next;
		if (this.history && !this.history.isReplaying()) {
			const before = prev;
			const after = next;
			this.history.push({
				tab: "missions",
				label: `Edit Mission (${after.missionId})`,
				mergeKey: `missions:${before.missionId}`,
				undo: () => {
					this.mission = before;
					this.renderAll();
				},
				redo: () => {
					this.mission = after;
					this.renderAll();
				},
			});
		}
		if (!skipRender) {
			this.renderAll();
		} else {
			this.emitStatus();
		}
	}

	private handleNewMission(): void {
		const houseIds = HouseLoader.listHouseIds();
		let houseRooms: HouseLoaderTypes.RoomBoundsDef[] = [];
		try {
			houseRooms = HouseLoader.loadHouse(houseIds[0] ?? "house0").meta.rooms;
		} catch {
			houseRooms = [];
		}
		const slug = `custom_mission_${Date.now().toString(36).slice(-4)}`;
		this.setMissionWithHistory({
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
		this.setStatus(`Created draft "${slug}". Click Save Mission to persist.`);
	}

	private handleSave(): string {
		const cleanId =
			this.mission.missionId.trim().replace(/\s+/g, "_") ||
			`custom_mission_${Date.now().toString(36).slice(-4)}`;
		const toSave: MissionCatalogTypes.MissionDefinition = {
			...this.mission,
			missionId: cleanId,
			isCustom: true,
		};
		DeveloperContentStore.saveCustomMission(toSave);
		this.missions = MissionCatalog.getAll();
		this.setMissionWithHistory(toSave);
		this.onMissionSavedCb(cleanId);
		this.setStatus(`Saved mission "${toSave.title}" (${cleanId}).`);
		return cleanId;
	}

	private clearCombos(): void {
		for (const c of this.combos) c.dispose();
		this.combos.length = 0;
	}

	private renderAll(): void {
		this.clearCombos();
		this.missions = MissionCatalog.getAll();
		this.missionSelect.replaceChildren(
			...this.missions.map((m) =>
				DomBuilder.el("option", { value: m.missionId, text: `${m.title} (${m.missionId})` }),
			),
		);
		this.missionSelect.value = this.mission.missionId;

		const houseIds = HouseLoader.listHouseIds();
		let houseBundle: HouseLoaderTypes.LoadedHouseBundle | null = null;
		try {
			houseBundle = HouseLoader.loadHouse(this.mission.houseId ?? "house0");
		} catch {
			houseBundle = null;
		}
		const houseRooms = houseBundle?.meta.rooms ?? [];
		const roomOptions = EditorCatalogOptions.getRoomOptions(houseBundle);
		const switchOptions = EditorCatalogOptions.getCatalogItemOptions("switch");
		const lampOptions = EditorCatalogOptions.getCatalogItemOptions("lamp_base");
		const outletOptions = EditorCatalogOptions.getCatalogItemOptions("outlet");
		const applianceOptions = EditorCatalogOptions.getCatalogItemOptions("appliance");

		// Left Pane: Mission Parameters + Starter Inventory
		const idIn = DomBuilder.el("input", {
			type: "text",
			testId: "mission-id-input",
			value: this.mission.missionId,
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => this.setMissionWithHistory({ ...this.mission, missionId: idIn.value }, true),
		});
		const houseSel = DomBuilder.el(
			"select",
			{
				className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => this.setMissionWithHistory({ ...this.mission, houseId: houseSel.value }),
			},
			...houseIds.map((hid) => DomBuilder.el("option", { value: hid, text: hid })),
		);
		houseSel.value = this.mission.houseId ?? "house0";

		const titleIn = DomBuilder.el("input", {
			type: "text",
			testId: "mission-title-input",
			value: this.mission.title,
			className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
			onChange: () => this.setMissionWithHistory({ ...this.mission, title: titleIn.value }, true),
		});
		const subIn = DomBuilder.el("input", {
			type: "text",
			value: this.mission.subtitle,
			className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
			onChange: () => this.setMissionWithHistory({ ...this.mission, subtitle: subIn.value }, true),
		});
		const cashIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.mission.startingCash),
			attrs: { min: "0" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => this.setMissionWithHistory({ ...this.mission, startingCash: Number(cashIn.value) || 0 }, true),
		});
		const reelIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.mission.cableMeters ?? 25),
			attrs: { min: "0" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => this.setMissionWithHistory({ ...this.mission, cableMeters: Number(reelIn.value) || 0 }, true),
		});
		const secSel = DomBuilder.el(
			"select",
			{
				className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => this.setMissionWithHistory({ ...this.mission, cableCrossSectionMm2: Number(secSel.value) }, true),
			},
			DomBuilder.el("option", { value: "0.75", text: "0.75 mm²" }),
			DomBuilder.el("option", { value: "1.5", text: "1.5 mm²" }),
			DomBuilder.el("option", { value: "2.5", text: "2.5 mm²" }),
		);
		secSel.value = String(this.mission.cableCrossSectionMm2 ?? 1.5);

		const starterListEl = DomBuilder.el("div", { className: "mt-1 space-y-1" });
		(this.mission.starterItems ?? []).forEach((item, idx) => {
			const kindSel = DomBuilder.el(
				"select",
				{
					className: "aqua-select py-0.5 text-[10px]",
					onChange: () => {
						const k = kindSel.value as MissionCatalogTypes.MissionStarterItemDef["kind"];
						const nextList = structuredClone(this.mission.starterItems ?? []);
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
						this.setMissionWithHistory({ ...this.mission, starterItems: nextList });
					},
				},
				...["switch", "lamp_base", "outlet", "appliance", "bulb"].map((k) =>
					DomBuilder.el("option", { value: k, text: k }),
				),
			);
			kindSel.value = item.kind;

			const itemCombo = new AquaComboAutocomplete({
				value: item.itemId,
				options: EditorCatalogOptions.getCatalogItemOptions(item.kind),
				placeholder: "Pick part ID...",
				onChange: (val) => {
					const nextList = structuredClone(this.mission.starterItems ?? []);
					nextList[idx].itemId = val;
					this.setMissionWithHistory({ ...this.mission, starterItems: nextList }, true);
				},
			});
			this.combos.push(itemCombo);

			const qtyIn = DomBuilder.el("input", {
				type: "number",
				value: String(item.quantity),
				attrs: { min: "1", max: "20" },
				className: "aqua-input w-12 py-0.5 font-mono text-[10px]",
				onChange: () => {
					const nextList = structuredClone(this.mission.starterItems ?? []);
					nextList[idx].quantity = Math.max(1, Number(qtyIn.value) || 1);
					this.setMissionWithHistory({ ...this.mission, starterItems: nextList }, true);
				},
			});

			starterListEl.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-center gap-1 text-[10px]" },
					kindSel,
					DomBuilder.el("div", { className: "min-w-0 flex-1" }, itemCombo.root),
					qtyIn,
					DomBuilder.el(
						"button",
						{
							type: "button",
							className: "aqua-btn aqua-btn-xs p-0.5 text-[#c72f28]",
							onClick: () =>
								this.setMissionWithHistory({
									...this.mission,
									starterItems: (this.mission.starterItems ?? []).filter((_, i) => i !== idx),
								}),
						},
						AquaIcons.create("trash", "h-3 w-3"),
					),
				),
			);
		});

		this.leftPane.replaceChildren(
			DomBuilder.el("h3", {
				className: "text-[10px] font-bold uppercase tracking-wider text-[#1b50b5]",
				text: "Mission Parameters",
			}),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1 text-[10px]" },
				DomBuilder.el("label", { className: "text-[#4b5563]" }, "Mission ID", idIn),
				DomBuilder.el("label", { className: "text-[#4b5563]" }, "Target House", houseSel),
			),
			DomBuilder.el("label", { className: "block text-[10px] text-[#4b5563]" }, "Mission Title", titleIn),
			DomBuilder.el("label", { className: "block text-[10px] text-[#4b5563]" }, "Subtitle / Briefing", subIn),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-3 gap-1 text-[10px]" },
				DomBuilder.el("label", { className: "text-[#4b5563]" }, "Starting Cash ($)", cashIn),
				DomBuilder.el("label", { className: "text-[#4b5563]" }, "Cable Reel (m)", reelIn),
				DomBuilder.el("label", { className: "text-[#4b5563]" }, "Section (mm²)", secSel),
			),
			DomBuilder.el(
				"div",
				{ className: "border-t border-[#d8dde6] pt-1.5" },
				DomBuilder.el(
					"div",
					{ className: "flex items-center justify-between" },
					DomBuilder.el("h4", {
						className: "text-[10px] font-bold uppercase tracking-wider text-[#4b5563]",
						text: "Starter Inventory",
					}),
					DomBuilder.createAquaButton({
						label: "Add Part",
						icon: "plus",
						variant: "primary",
						size: "xs",
						onClick: () =>
							this.setMissionWithHistory({
								...this.mission,
								starterItems: [
									...(this.mission.starterItems ?? []),
									{ kind: "switch", itemId: "type1_spst", quantity: 1 },
								],
							}),
					}),
				),
				starterListEl,
			),
		);

		// Right Pane: Tasks
		const tasksHost = DomBuilder.el("div", { className: "space-y-1.5" });
		this.mission.tasks.forEach((task, idx) => {
			const updateTask = (patch: Partial<ElectricalCatalogTypes.MissionTaskDefinition>, skip = false) => {
				const next = structuredClone(this.mission);
				Object.assign(next.tasks[idx], patch);
				this.setMissionWithHistory(next, skip);
			};

			const tidIn = DomBuilder.el("input", {
				type: "text",
				value: task.id,
				className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
				onChange: () => updateTask({ id: tidIn.value }, true),
			});
			const roomCombo = new AquaComboAutocomplete({
				value: task.room,
				options: roomOptions,
				placeholder: "Select room...",
				onChange: (r) => updateTask({ room: r }, true),
			});
			this.combos.push(roomCombo);

			const ttitleIn = DomBuilder.el("input", {
				type: "text",
				value: task.title,
				className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => updateTask({ title: ttitleIn.value }, true),
			});
			const tdescIn = DomBuilder.el("input", {
				type: "text",
				value: task.description,
				className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
				onChange: () => updateTask({ description: tdescIn.value }, true),
			});

			const makeCsvField = (
				label: string,
				valList: string[] | undefined,
				optsList: ReturnType<typeof EditorCatalogOptions.getCatalogItemOptions>,
				placeholder: string,
				addPlaceholder: string,
				field: "requiredSwitchTypes" | "requiredLampTypes" | "requiredOutletTypes" | "requiredApplianceTypes",
			) => {
				const csvIn = DomBuilder.el("input", {
					type: "text",
					value: (valList ?? []).join(","),
					placeholder,
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						const arr = csvIn.value.split(",").map((s) => s.trim()).filter(Boolean);
						updateTask({ [field]: arr.length ? arr : undefined }, true);
					},
				});
				const combo = new AquaComboAutocomplete({
					value: "",
					options: optsList,
					placeholder: addPlaceholder,
					onChange: (id) => {
						const nextArr = appendCsvId(this.mission.tasks[idx]?.[field], id);
						csvIn.value = nextArr.join(",");
						updateTask({ [field]: nextArr }, true);
					},
				});
				this.combos.push(combo);
				return DomBuilder.el(
					"div",
					{ className: "space-y-0.5" },
					DomBuilder.el("span", { className: "block text-[9px] text-[#4b5563]", text: label }),
					csvIn,
					combo.root,
				);
			};

			const mkCheck = (
				lbl: string,
				checked: boolean,
				onChk: (v: boolean) => void,
			) => {
				const cb = DomBuilder.el("input", {
					type: "checkbox",
					checked,
					className: "aqua-checkbox",
					onChange: () => onChk(cb.checked),
				});
				return DomBuilder.el("label", { className: "aqua-checkbox-row text-[10px]" }, cb, lbl);
			};

			tasksHost.appendChild(
				DomBuilder.el(
					"div",
					{ className: "space-y-1 rounded border border-[#cfd5df] bg-white p-1.5 text-[10px]" },
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between gap-1" },
						DomBuilder.el("span", {
							className: "font-mono text-[10px] font-bold text-[#1b50b5]",
							text: `Task #${idx + 1} · ${task.id}`,
						}),
						DomBuilder.el(
							"button",
							{
								type: "button",
								className: "aqua-btn aqua-btn-xs p-0.5 text-[#c72f28]",
								onClick: () =>
									this.setMissionWithHistory({
										...this.mission,
										tasks: this.mission.tasks.filter((_, i) => i !== idx),
									}),
							},
							AquaIcons.create("trash", "h-3 w-3"),
						),
					),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-1 gap-1 sm:grid-cols-3" },
						DomBuilder.el("label", { className: "text-[10px] text-[#4b5563]" }, "Task ID", tidIn),
						DomBuilder.el("div", {}, DomBuilder.el("span", { className: "block text-[10px] text-[#4b5563]", text: "Room" }), roomCombo.root),
						DomBuilder.el("label", { className: "text-[10px] text-[#4b5563]" }, "Title", ttitleIn),
					),
					DomBuilder.el("label", { className: "block text-[10px] text-[#4b5563]" }, "Description", tdescIn),
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
						makeCsvField("Switch IDs (csv)", task.requiredSwitchTypes, switchOptions, "type1_spst", "+ Add switch", "requiredSwitchTypes"),
						makeCsvField("Lamp IDs (csv)", task.requiredLampTypes, lampOptions, "fixed_brass", "+ Add lamp", "requiredLampTypes"),
						makeCsvField("Outlet IDs (csv)", task.requiredOutletTypes, outletOptions, "outlet_double", "+ Add outlet", "requiredOutletTypes"),
						makeCsvField("Appliance IDs (csv)", task.requiredApplianceTypes, applianceOptions, "radiator_electric", "+ Add appliance", "requiredApplianceTypes"),
					),
					DomBuilder.el(
						"div",
						{ className: "flex flex-wrap gap-3 pt-0.5 text-[10px]" },
						mkCheck("Require 2-Way Toggle", Boolean(task.requireTwoWayToggle), (v) => updateTask({ requireTwoWayToggle: v }, true)),
						mkCheck("Require Grounded PE", Boolean(task.requireGroundedOutlet), (v) => updateTask({ requireGroundedOutlet: v }, true)),
						mkCheck("Grandma Inspection Gate", Boolean(task.isGrandmaInspection), (v) => updateTask({ isGrandmaInspection: v }, true)),
					),
				),
			);
		});

		this.rightPane.replaceChildren(
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between" },
				DomBuilder.el("h3", {
					className: "text-[10px] font-bold uppercase tracking-wider text-[#1b50b5]",
					text: `Work Order Tasks (${this.mission.tasks.length})`,
				}),
				DomBuilder.createAquaButton({
					label: "Add Task",
					icon: "plus",
					variant: "primary",
					size: "xs",
					testId: "btn-add-mission-task",
					onClick: () => {
						const idx = this.mission.tasks.length + 1;
						this.setMissionWithHistory({
							...this.mission,
							tasks: [
								...this.mission.tasks,
								{
									id: `task_step_${idx}`,
									room: houseRooms[0]?.id ?? "vestibule",
									title: `Wire Circuit #${idx}`,
									description: "Mount and wire circuit safely.",
								},
							],
						});
					},
				}),
			),
			tasksHost,
		);

		this.emitStatus();
	}

	public dispose(): void {
		this.clearCombos();
	}
}
