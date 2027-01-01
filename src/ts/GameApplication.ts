import { SoundEngine } from "./audio/SoundEngine";
import { KeybindManager } from "./input/KeybindManager";
import { CheatCodeEngine } from "./simulation/CheatCodeEngine";
import { CircuitSolver } from "./simulation/CircuitSolver";
import { CircuitSolverTypes } from "./simulation/CircuitSolverTypes";
import { DeveloperContentStore } from "./simulation/DeveloperContentStore";
import { ElectricalCatalog } from "./simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "./simulation/ElectricalCatalogTypes";
import { GrandmaPathfinder } from "./simulation/GrandmaPathfinder";
import { GraphicsSettings } from "./simulation/GraphicsSettings";
import { GraphicsSettingsTypes } from "./simulation/GraphicsSettingsTypes";
import { HouseLayout } from "./simulation/HouseLayout";
import { HouseLoaderTypes } from "./simulation/HouseLoaderTypes";
import { InventoryManager } from "./simulation/InventoryManager";
import { MissionCatalog } from "./simulation/MissionCatalog";
import { MissionCatalogTypes } from "./simulation/MissionCatalogTypes";
import { PartSubpartUtils } from "./simulation/PartSubpartUtils";
import { RoutineSystem } from "./simulation/RoutineSystem";
import { RoutineSystemTypes } from "./simulation/RoutineSystemTypes";
import { SaveGameManager } from "./simulation/SaveGameManager";
import { SaveGameManagerTypes } from "./simulation/SaveGameManagerTypes";
import { ScrewMinigameEngine } from "./simulation/ScrewMinigameEngine";
import { ScrewMinigameEngineTypes } from "./simulation/ScrewMinigameEngineTypes";
import { WireColorConventions } from "./simulation/WireColorConventions";
import { AquaDialog } from "./ui/core/AquaDialog";
import { DomBuilder } from "./ui/core/DomBuilder";
import { JsonUiManager } from "./ui/core/JsonUiManager";
import { CableTaggerPanel } from "./ui/panels/CableTaggerPanel";
import { CheatConsolePanel, CheatHistoryEntry } from "./ui/panels/CheatConsolePanel";
import { DialogViewspacePanel } from "./ui/panels/DialogViewspacePanel";
import { SaveLoadPanel } from "./ui/panels/SaveLoadPanel";
import { ScrewMinigamePanel } from "./ui/panels/ScrewMinigamePanel";
import { SettingsPanel } from "./ui/panels/SettingsPanel";
import { SupplyShopPanel } from "./ui/panels/SupplyShopPanel";
import { WiringCadPanel } from "./ui/panels/WiringCadPanel";
import { CrosshairTargetInfo, HouseViewport } from "./world/HouseViewport";

type BaseGameState = "title" | "playing" | "paused" | "gameover";

const TOOL_ORDER: ElectricalCatalogTypes.ToolMode[] = [
	"hand",
	"screwdriver",
	"hammer",
	"wire",
	"multimeter",
	"tagger",
];

function mapViewportToolToUiSignal(tool: ElectricalCatalogTypes.ToolMode): string {
	if (tool === "hand") return "select";
	if (tool === "hammer") return "toggle";
	return tool;
}

function mapUiToolEventToViewportTool(raw: string): ElectricalCatalogTypes.ToolMode {
	if (raw === "select") return "hand";
	if (raw === "toggle") return "hammer";
	if (
		raw === "hand" ||
		raw === "screwdriver" ||
		raw === "hammer" ||
		raw === "wire" ||
		raw === "multimeter" ||
		raw === "tagger"
	) {
		return raw;
	}
	return "hand";
}

function createInitialFixtures(): ElectricalCatalogTypes.PlacedFixture[] {
	const initBrk = HouseLayout.getHouseBundle().meta.initialBreaker;
	return [
		{
			id: initBrk.id,
			kind: "breaker",
			subType: initBrk.subType,
			room: initBrk.room,
			position: { ...initBrk.position },
			normal: { ...initBrk.normal },
			coverRemoved: false,
			leftRockerOn: true,
			rightRockerOn: false,
			installedBulb: null,
			exploded: false,
			charred: false,
			internalConnections: [],
		},
	];
}

export interface DeveloperStudioHost {
	readonly root: HTMLElement;
	setOpen: (open: boolean, activeHouseId?: string) => void;
	dispose: () => void;
}

export class GameApplication {
	private readonly mountContainer: HTMLElement;
	private readonly appRoot: HTMLElement;
	private readonly canvasContainer: HTMLElement;
	private readonly uiLayer: HTMLElement;
	private readonly modalLayer: HTMLElement;
	private readonly studioLayer: HTMLElement;
	private readonly fadeCurtain: HTMLElement;

	private readonly sound: SoundEngine;
	private readonly routineSystem: RoutineSystem;
	private readonly uiManager: JsonUiManager;
	private readonly dialogViewspace: DialogViewspacePanel;
	private viewport: HouseViewport | null = null;

	private uidCounter = 100;
	private missionId: MissionCatalogTypes.MissionId;
	private missionDef: MissionCatalogTypes.MissionDefinition;
	private missionTasks: ElectricalCatalogTypes.MissionTaskDefinition[];

	private gameState: BaseGameState;
	private room: ElectricalCatalogTypes.RoomId = "vestibule";
	private cash: number;
	private tool: ElectricalCatalogTypes.ToolMode = "hand";
	private inventory: ElectricalCatalogTypes.InventoryItem[];
	private selectedInventoryUid: string | null;
	private fixtures: ElectricalCatalogTypes.PlacedFixture[];
	private cables: ElectricalCatalogTypes.PlacedCable[] = [];
	private draftCable: {
		startFixtureId: string;
		cableInventoryUid: string;
		spec: ElectricalCatalogTypes.CableSpec;
		points: ElectricalCatalogTypes.Vec3[];
	} | null = null;

	private catalogRevision = 0;
	private houseRevision = 0;

	private wiringFixtureId: string | null = null;
	private taggerTarget: { cableId: string | null; fixtureId: string | null } | null = null;
	private screwMinigameTarget: {
		fixtureId: string;
		mode: ScrewMinigameEngineTypes.ScrewOperationMode;
	} | null = null;
	private shopOpen = false;
	private settingsOpen = false;
	private saveLoadOpen = false;
	private cheatConsoleOpen = false;
	private devEditorOpen = false;

	private saveNotice: string | null = null;
	private godMode = false;
	private cheatHistory: CheatHistoryEntry[] = [];
	private wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
	private graphicsSettings: GraphicsSettingsTypes.GraphicsSettings;
	private altPointerUnlocked = false;
	private headlampOn = true;
	private timeOfDay: ElectricalCatalogTypes.TimeOfDayMode = "night";
	private muted = false;
	private cutsceneActive = false;
	private grandmaDialogue = "";
	private grandmaShocked = false;
	private grandmaPassed = false;
	private elapsedSec = 0;
	private activeContextMessage: RoutineSystemTypes.ActiveContextMessage | null = null;
	private activeHint: RoutineSystemTypes.ActiveHintMessage | null = null;
	private outcomeResult: {
		victory: boolean;
		reason: string;
		completedCount: number;
		totalCount: number;
		elapsedSec: number;
		cashRemaining: number;
	} | null = null;

	private routineSignals: Record<string, RoutineSystemTypes.RoutineSignalValue> = {
		streetLightOn: true,
		frontDoorOpen: false,
		mainsOn: true,
	};
	private scopedRoutineSignals: Record<string, Record<string, RoutineSystemTypes.RoutineSignalValue>> = {};

	private crosshair: CrosshairTargetInfo = {
		label: "",
		subLabel: "",
		warning: null,
		fixtureId: null,
		cableId: null,
		grandmaHovered: false,
		meterReadout: null,
	};
	private transientWarning: { text: string; expiresAt: number } | null = null;

	private mainsBreakerOn = true;
	private simResult: CircuitSolverTypes.CircuitSimulationResult;
	private taskStatuses: CircuitSolverTypes.TaskCompletionStatus[];
	private prevCompletedTasks = 0;

	private hintTimer: number | null = null;
	private fadeTimers: number[] = [];
	private disposed = false;

	// Mounted Aqua Modal Instances
	private shopPanel: SupplyShopPanel | null = null;
	private wiringPanel: WiringCadPanel | null = null;
	private taggerPanel: CableTaggerPanel | null = null;
	private screwMinigamePanel: ScrewMinigamePanel | null = null;
	private saveLoadPanel: SaveLoadPanel | null = null;
	private cheatPanel: CheatConsolePanel | null = null;
	private settingsPanel: SettingsPanel | null = null;
	private studioWindow: DeveloperStudioHost | null = null;
	private studioLoading = false;

	// Cached serialized signal hashes to avoid redundant JSON.stringify calls every frame
	private lastMissionsJsonKey = "";
	private lastMissionsJson = "[]";
	private lastTasksJsonKey = "";
	private lastTasksJson = "[]";
	private lastInventoryJsonKey = "";
	private lastInventoryJson = "[]";

	private readonly keydownHandler: (e: KeyboardEvent) => void;

	constructor(container: HTMLElement) {
		this.mountContainer = container;

		const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
		const initialAutostart = urlParams?.get("autostart") === "1";
		const urlMissionParam = urlParams?.get("mission");
		const initialMissionId: MissionCatalogTypes.MissionId =
			urlMissionParam && urlMissionParam.length > 0 ? urlMissionParam : "mission0";
		const initialMission = MissionCatalog.getById(initialMissionId);
		if (initialMission.houseId && HouseLayout.getActiveHouseId() !== initialMission.houseId) {
			HouseLayout.setActiveHouse(initialMission.houseId);
		}

		this.missionId = initialMissionId;
		this.missionDef = initialMission;
		this.missionTasks = initialMission.tasks;
		this.gameState = initialAutostart ? "playing" : "title";
		this.cash = initialMission.startingCash;
		this.inventory = InventoryManager.createStarterInventory(initialMissionId);
		this.selectedInventoryUid = this.inventory[0]?.uid ?? null;
		this.fixtures = createInitialFixtures();
		this.wireColorConvention = WireColorConventions.loadSavedId();
		this.graphicsSettings = GraphicsSettings.load();

		this.mainsBreakerOn = this.computeMainsBreakerOn();
		this.simResult = CircuitSolver.solve(
			this.fixtures,
			this.cables,
			this.mainsBreakerOn,
			this.wireColorConvention,
		);
		this.taskStatuses = CircuitSolver.evaluateMissionTasks(
			this.missionTasks,
			this.fixtures,
			this.cables,
			this.grandmaPassed,
		);

		this.canvasContainer = DomBuilder.el("div", {
			className: "h-full w-full",
			testId: "game-canvas-container",
		});
		this.uiLayer = DomBuilder.el("div", {
			className: "pointer-events-none fixed inset-0 z-20",
			testId: "json-ui-layer",
		});
		this.modalLayer = DomBuilder.el("div", {
			className: "pointer-events-none fixed inset-0 z-40",
			testId: "aqua-modal-layer",
		});
		this.studioLayer = DomBuilder.el("div", {
			className: "pointer-events-none fixed inset-0 z-[45]",
			testId: "aqua-studio-layer",
		});
		this.dialogViewspace = new DialogViewspacePanel();
		this.fadeCurtain = DomBuilder.el("div", {
			className: "pointer-events-none fixed inset-0 z-50 bg-black transition-opacity duration-300 opacity-0",
		});

		this.appRoot = DomBuilder.el(
			"div",
			{
				className: "relative h-screen w-screen overflow-hidden bg-[#222831]",
				testId: "app-root",
				attrs: { "data-state": this.gameState },
			},
			this.canvasContainer,
			this.uiLayer,
			this.modalLayer,
			this.studioLayer,
			this.dialogViewspace.root,
			this.fadeCurtain,
		);
		this.mountContainer.replaceChildren(this.appRoot);

		this.sound = new SoundEngine();
		this.routineSystem = new RoutineSystem();
		this.uiManager = new JsonUiManager(this.uiLayer, this.routineSystem);

		this.setupRoutineSystem();
		this.uiManager.openUi("titleScreen");
		this.uiManager.openUi("gameHud");

		this.mountViewport();
		this.syncAllState();

		this.keydownHandler = (e) => this.handleKeyDown(e);
		window.addEventListener("keydown", this.keydownHandler);

		void DeveloperContentStore.hydrateFromIndexedDb().then((res) => {
			if (this.disposed || !res.hasContent) return;
			ElectricalCatalog.reloadRegistry();
			HouseLayout.setActiveHouse(HouseLayout.getActiveHouseId());
			GrandmaPathfinder.invalidateCache();
			this.routineSystem.reloadRoutines();
			this.catalogRevision++;
			this.houseRevision++;
			this.missionDef = MissionCatalog.getById(this.missionId);
			this.missionTasks = this.missionDef.tasks;
			this.viewport?.reloadHouseBundle();
			this.uiManager.reloadMountedUis();
			this.syncAllState();
		});
	}

	private nextUid = (prefix = "id"): string => `${prefix}_${++this.uidCounter}`;

	private computeMainsBreakerOn(): boolean {
		const brk = this.fixtures.find((f) => f.kind === "breaker");
		return Boolean(brk?.leftRockerOn && !brk?.exploded);
	}

	private recomputeCircuit(): void {
		this.mainsBreakerOn = this.computeMainsBreakerOn();
		this.simResult = CircuitSolver.solve(
			this.fixtures,
			this.cables,
			this.mainsBreakerOn,
			this.wireColorConvention,
		);
		this.taskStatuses = CircuitSolver.evaluateMissionTasks(
			this.missionTasks,
			this.fixtures,
			this.cables,
			this.grandmaPassed,
		);

		const completedCount = this.taskStatuses.filter((t) => t.completed).length;
		if (this.gameState === "playing" && completedCount > this.prevCompletedTasks) {
			this.routineSystem.executeRoutine("on_task_completed");
		}
		this.prevCompletedTasks = completedCount;
	}

	private hasAnyModalOpen(): boolean {
		return (
			this.shopOpen ||
			this.wiringFixtureId !== null ||
			this.taggerTarget !== null ||
			this.screwMinigameTarget !== null ||
			this.settingsOpen ||
			this.saveLoadOpen ||
			this.cheatConsoleOpen ||
			this.devEditorOpen ||
			this.activeContextMessage !== null
		);
	}

	private setupRoutineSystem(): void {
		const rs = this.routineSystem;
		rs.batchSetSignals({
			streetLightOn: true,
			frontDoorOpen: false,
			mainsOn: true,
			titleMenuOpen: "",
			hudTasksOpen: true,
			hudInventoryOpen: false,
		});

		rs.setHandlers({
			rotateObject: (targetId, rotDeg, mode, context) => {
				this.viewport?.rotateTargetObjectDegrees(targetId, rotDeg, mode, context);
			},
			moveObject: (targetId, pos, mode, context) => {
				this.viewport?.moveTargetObject(targetId, pos, mode, context);
			},
			setObjectVisible: (targetId, visible, context) => {
				this.viewport?.setTargetObjectVisible(targetId, visible, context);
			},
			scaleObject: (targetId, scale, mode, context) => {
				this.viewport?.scaleTargetObject(targetId, scale, mode, context);
			},
			querySolver: (query, targetId) => {
				const brk = this.fixtures.find((f) => f.kind === "breaker");
				const mainsLive = Boolean(brk?.leftRockerOn && !brk?.exploded);
				if (query === "mainsOn") return mainsLive;
				if (query === "totalWatts") return Number(this.simResult.totalLoadWatts.toFixed(1));
				if (query === "totalAmps") {
					let totalA = 0;
					for (const ls of Object.values(this.simResult.lamps)) totalA += ls.currentA;
					for (const ap of Object.values(this.simResult.appliances)) totalA += ap.currentA;
					return Number(totalA.toFixed(2));
				}
				if (query === "shortCircuit") return this.simResult.shortCircuitDetected;
				if (query === "hazardCount") return this.simResult.hazards.length;
				if (query === "roomName") return this.room;
				if (query === "playerCash") return Number(this.cash.toFixed(0));
				if (query === "tasksCompleted") {
					return this.taskStatuses.filter((t) => t.completed).length;
				}
				if (query === "timeOfDay") return this.timeOfDay;
				if (query === "playerPosX") return Number((this.viewport?.getPlayerPose().position.x ?? 0).toFixed(2));
				if (query === "playerPosY") return Number((this.viewport?.getPlayerPose().position.y ?? 0).toFixed(2));
				if (query === "playerPosZ") return Number((this.viewport?.getPlayerPose().position.z ?? 0).toFixed(2));
				if (query === "distanceToSelf") {
					const pose = this.viewport?.getPlayerPose().position;
					const fx = targetId ? this.fixtures.find((f) => f.id === targetId) : null;
					if (!pose || !fx) return 0;
					return Number(
						Math.hypot(
							pose.x - fx.position.x,
							pose.y - fx.position.y,
							pose.z - fx.position.z,
						).toFixed(2),
					);
				}
				if (query === "grandmaPassed") return this.grandmaPassed;
				if (query === "grandmaActive") return this.cutsceneActive;
				if (query === "elapsedSec") return Number(this.elapsedSec.toFixed(1));
				if (targetId) {
					const fx = this.fixtures.find((f) => f.id === targetId);
					if (query === "fixtureVoltage") {
						return (
							this.simResult.lamps[targetId]?.terminalVoltageDiffV ??
							this.simResult.appliances[targetId]?.terminalVoltageDiffV ??
							this.simResult.outlets[targetId]?.terminalVoltageDiffV ??
							(this.simResult.switches[targetId]?.livePresent ? 230 : 0)
						);
					}
					if (query === "fixtureCurrent") {
						return (
							this.simResult.lamps[targetId]?.currentA ??
							this.simResult.appliances[targetId]?.currentA ??
							0
						);
					}
					if (query === "fixtureLit") return Boolean(this.simResult.lamps[targetId]?.lit);
					if (query === "fixtureSwitchOn") return Boolean(fx?.leftRockerOn);
					if (query === "fixtureCoverRemoved") return Boolean(fx?.coverRemoved);
				}
				return 0;
			},
			toggleFixtureSwitch: (fixtureId, rocker, state) => {
				this.fixtures = this.fixtures.map((f) => {
					if (f.id !== fixtureId) return f;
					const nextL = rocker === "right" ? f.leftRockerOn : (state ?? !f.leftRockerOn);
					const nextR = rocker === "left" ? f.rightRockerOn : (state ?? !f.rightRockerOn);
					return { ...f, leftRockerOn: nextL, rightRockerOn: nextR };
				});
				this.sound.playSwitchClick(true);
				this.onWorldMutated();
			},
			setBreaker: (on) => {
				this.fixtures = this.fixtures.map((f) =>
					f.kind === "breaker" ? { ...f, leftRockerOn: on } : f,
				);
				this.sound.playBreakerPop();
				this.onWorldMutated();
			},
			setSubpartSignal: (targetId, signal, value, context) => {
				this.viewport?.setPropSubpartSignal(targetId, signal, value, context);
			},
			setComponentProp: (targetId, component, property, value, context) => {
				this.viewport?.setTargetComponentProp(targetId, component, property, value, context);
			},
			setLightState: (targetId, enabled, colorHex, intensity, context) => {
				this.viewport?.setTargetLightState(targetId, enabled, colorHex, intensity, context);
			},
			setMaterialProp: (targetId, property, value, context) => {
				this.viewport?.setTargetMaterialProp(targetId, property, value, context);
			},
			playSound: (soundId) => {
				this.sound.playSoundById(soundId);
			},
			stopSound: (soundId) => {
				this.sound.playSoundById(soundId);
			},
			spawnFx: (fxKind, targetId, pos) => {
				const targetFx = targetId ? this.fixtures.find((f) => f.id === targetId) : null;
				const fxPos = pos
					? { x: pos[0], y: pos[1], z: pos[2] }
					: targetFx?.position ?? this.viewport?.getPlayerPose().position;
				if (fxPos) {
					if (fxKind === "sparks") this.viewport?.triggerShockFx(fxPos);
					else this.viewport?.triggerExplosionFx(fxPos);
				}
			},
			cameraFx: (fxKind, intensity, durationSec) => {
				this.viewport?.applyCameraEffect(fxKind, intensity, durationSec);
			},
			setTimeOfDay: (mode) => {
				this.timeOfDay = mode === "toggle" ? (this.timeOfDay === "night" ? "day" : "night") : mode;
				this.syncAllState();
			},
			giveCash: (amount) => {
				this.cash = Math.max(0, this.cash + amount);
				this.syncAllState();
			},
			giveItem: (kind, itemId, quantity) => {
				this.inventory = InventoryManager.addItem(
					this.inventory,
					{ kind, itemId, label: itemId, quantity, wear: 0 },
					() => this.nextUid(kind),
				);
				this.syncAllState();
			},
			openUi: (screen) => {
				if (screen === "shop") this.openShop();
				else if (screen === "settings") this.openSettings();
				else if (screen === "saves") this.openSaveLoad();
				else if (screen === "developer") this.openDevEditor();
				else if (screen === "cheats") this.openCheats();
				else if (screen === "none") this.closeAllModals();
				else this.uiManager.openUi(screen);
			},
			setUiProp: (uiId, elementId, property, value) => {
				this.uiManager.setUiProp(uiId, elementId, property, value);
			},
			closeUi: (uiId) => {
				if (uiId === "shop") this.closeShop();
				else if (uiId === "settings") this.closeSettings();
				else if (uiId === "saves") this.closeSaveLoad();
				else if (uiId === "developer") this.closeDevEditor();
				else if (uiId === "cheats") this.closeCheats();
				else this.uiManager.closeUi(uiId);
			},
			startGrandmaInspection: () => {
				this.triggerGrandmaInspection();
			},
			emitEvent: (eventName, payload) => {
				if (eventName === "ui_start_shift") {
					this.startShift();
				} else if (eventName === "ui_select_mission") {
					const nextId = String(payload ?? this.routineSystem.getSignal("selectedMissionId") ?? "");
					if (nextId) this.selectMission(nextId);
				} else if (eventName === "ui_toggle_pause") {
					this.togglePause();
				} else if (eventName === "ui_select_tool" && typeof payload === "string") {
					this.setTool(mapUiToolEventToViewportTool(payload));
				} else if (eventName === "ui_toggle_headlamp") {
					this.headlampOn = !this.headlampOn;
					this.sound.playSwitchClick(this.headlampOn);
					this.syncAllState();
				} else if (eventName === "ui_toggle_mute") {
					this.toggleMute();
				} else if (eventName === "ui_skip_cutscene") {
					this.finalizeGrandmaInspection();
				} else if (eventName === "ui_restart_shift") {
					this.restartHouse();
				} else if (eventName === "ui_return_title") {
					this.returnToTitle();
				} else if (eventName === "ui_dismiss_context_message") {
					this.activeContextMessage = null;
					this.syncAllState();
					if (this.gameState === "playing") {
						window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
					}
				}
			},
			teleportPlayer: (pos) => {
				const pose = this.viewport?.getPlayerPose();
				this.viewport?.setPlayerPose({
					position: { x: pos[0], y: pos[1], z: pos[2] },
					yaw: pose?.yaw ?? 0,
					pitch: pose?.pitch ?? 0,
				});
			},
			onSignalChange: (sig, val, scopeId) => {
				if (scopeId) {
					this.scopedRoutineSignals = {
						...this.scopedRoutineSignals,
						[scopeId]: {
							...(this.scopedRoutineSignals[scopeId] ?? {}),
							[sig]: val,
						},
					};
				} else {
					this.routineSignals = { ...this.routineSignals, [sig]: val };
				}
			},
			onContextMessage: (msg) => {
				this.activeContextMessage = msg;
				this.syncAllState();
			},
			onHint: (hint) => {
				this.activeHint = hint;
				if (this.hintTimer !== null) {
					window.clearTimeout(this.hintTimer);
				}
				this.syncRoutineSignals();
				this.hintTimer = window.setTimeout(() => {
					if (this.activeHint?.id === hint.id) {
						this.activeHint = null;
						this.syncRoutineSignals();
					}
				}, Math.max(250, hint.timeoutSec * 1000));
			},
		});
	}

	private mountViewport(): void {
		const selItem = this.inventory.find((i) => i.uid === this.selectedInventoryUid) ?? null;
		this.viewport = new HouseViewport(
			this.canvasContainer,
			{
				gameState: this.gameState,
				overlayOpen: this.hasAnyModalOpen(),
				tool: this.tool,
				timeOfDay: this.timeOfDay,
				selectedInventoryItem: selItem,
				fixtures: this.fixtures,
				cables: this.cables,
				simResult: this.simResult,
				draftCablePoints: this.draftCable?.points ?? [],
				headlampOn: this.headlampOn,
				cutsceneActive: this.cutsceneActive,
				grandmaShocked: this.grandmaShocked,
				graphicsSettings: this.graphicsSettings,
				houseRevision: this.houseRevision,
				routineSignals: this.routineSignals,
				scopedRoutineSignals: this.scopedRoutineSignals,
			},
			{
				onCrosshairTargetChange: (info) => {
					const tr = this.transientWarning;
					if (tr && performance.now() < tr.expiresAt && !info.warning) {
						this.crosshair = { ...info, warning: tr.text };
					} else {
						this.crosshair = info;
					}
					this.syncCrosshairSignals();
				},
				onRoomChange: (newRoom) => {
					if (this.room !== newRoom) {
						this.room = newRoom;
						this.routineSystem.setSignal("room", newRoom);
					}
				},
				onToggleHeadlamp: () => {
					this.headlampOn = !this.headlampOn;
					this.sound.playSwitchClick(this.headlampOn);
					this.syncAllState();
				},
				onToggleTimeOfDay: () => {
					this.timeOfDay = this.timeOfDay === "night" ? "day" : "night";
					this.sound.playSwitchClick(this.timeOfDay === "day");
					this.syncAllState();
				},
				onCycleTool: (delta) => {
					const idx = TOOL_ORDER.indexOf(this.tool);
					const nextIdx = (idx + delta + TOOL_ORDER.length) % TOOL_ORDER.length;
					this.setTool(TOOL_ORDER[nextIdx]);
				},
				onCycleInventory: (delta) => {
					if (this.inventory.length === 0) return;
					const idx = this.inventory.findIndex((i) => i.uid === this.selectedInventoryUid);
					const base = idx === -1 ? 0 : idx;
					const nextIdx = (base + delta + this.inventory.length) % this.inventory.length;
					this.selectedInventoryUid = this.inventory[nextIdx].uid;
					this.syncAllState();
				},
				onAltPointerUnlockChange: (unlocked) => {
					this.altPointerUnlocked = unlocked;
					if (unlocked) document.exitPointerLock?.();
				},
				onGrandmaFootstep: () => this.sound.playFootstep(),
				onGrandmaDoorOpen: () => this.sound.playDoorOpen(),
				onInteractGrandma: () => this.triggerGrandmaInspection(),
				onInteractRoutineTarget: (routineId, context) => {
					this.routineSystem.executeRoutine(routineId, undefined, 0, context);
				},
				onInteractCable: (cableId, button) => this.handleInteractCable(cableId, button),
				onGrandmaStepUpdate: (wpIdx, dialogue) => this.handleGrandmaStepUpdate(wpIdx, dialogue),
				onGrandmaTourFinished: () => this.finalizeGrandmaInspection(),
				onFrameSimTick: (dt) => this.handleFrameSimTick(dt),
				onInteractWall: (point, normal, hitRoom, slotId, button) =>
					this.handleInteractWall(point, normal, hitRoom, slotId, button),
				onInteractFixture: (fixtureId, button) => this.handleInteractFixture(fixtureId, button),
			},
		);
	}

	private showWarningToast(text: string): void {
		this.transientWarning = { text, expiresAt: performance.now() + 2400 };
		this.crosshair = { ...this.crosshair, warning: text };
		this.syncCrosshairSignals();
	}

	private setTool(next: ElectricalCatalogTypes.ToolMode): void {
		const changed = this.tool !== next;
		this.tool = next;
		if (changed && this.gameState === "playing") {
			this.sound.playRatchetAdjustMode();
		}
		this.syncAllState();
	}

	private toggleMute(): void {
		this.muted = !this.muted;
		this.sound.setMuted(this.muted);
		this.syncRoutineSignals();
	}

	private togglePause(): void {
		if (this.gameState === "playing") {
			this.gameState = "paused";
		} else if (this.gameState === "paused") {
			this.gameState = "playing";
			window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
		}
		this.syncAllState();
	}

	private returnToTitle(): void {
		this.closeAllModals();
		this.cutsceneActive = false;
		this.outcomeResult = null;
		this.gameState = "title";
		this.syncAllState();
	}

	private startShift(): void {
		document.body.dataset.state = "playing";
		this.appRoot.dataset.state = "playing";
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
		this.closeAllModals();
		this.gameState = "playing";
		this.routineSystem.setSignal("titleMenuOpen", "");
		this.routineSystem.executeRoutine("on_shift_start");
		this.syncAllState();
		window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
	}

	private selectMission(nextMissionId: MissionCatalogTypes.MissionId): void {
		const m = MissionCatalog.getById(nextMissionId);
		const targetHouseId = m.houseId ?? "house0";
		if (HouseLayout.getActiveHouseId() !== targetHouseId) {
			HouseLayout.setActiveHouse(targetHouseId);
			GrandmaPathfinder.invalidateCache();
			this.houseRevision++;
			this.viewport?.reloadHouseBundle();
			this.viewport?.resetPlayerSpawn();
		}
		const starter = InventoryManager.createStarterInventory(nextMissionId);
		this.missionId = nextMissionId;
		this.missionDef = m;
		this.missionTasks = m.tasks;
		this.cash = m.startingCash;
		this.inventory = starter;
		this.selectedInventoryUid = starter[0]?.uid ?? null;
		this.fixtures = createInitialFixtures();
		this.cables = [];
		this.draftCable = null;
		this.grandmaPassed = false;
		this.grandmaShocked = false;
		this.outcomeResult = null;
		this.elapsedSec = 0;
		this.prevCompletedTasks = 0;
		this.onWorldMutated();
	}

	private restartHouse(): void {
		for (const id of this.fadeTimers) window.clearTimeout(id);
		this.fadeTimers = [];
		this.fadeCurtain.classList.remove("opacity-100");
		this.fadeCurtain.classList.add("opacity-0");

		const activeMission = MissionCatalog.getById(this.missionId);
		this.missionDef = activeMission;
		this.missionTasks = activeMission.tasks;
		const targetHouseId = activeMission.houseId ?? "house0";
		if (HouseLayout.getActiveHouseId() !== targetHouseId) {
			HouseLayout.setActiveHouse(targetHouseId);
			GrandmaPathfinder.invalidateCache();
			this.houseRevision++;
			this.viewport?.reloadHouseBundle();
		}
		const starter = InventoryManager.createStarterInventory(activeMission.missionId);
		this.fixtures = createInitialFixtures();
		this.cables = [];
		this.draftCable = null;
		this.inventory = starter;
		this.selectedInventoryUid = starter[0]?.uid ?? null;
		this.cash = activeMission.startingCash;
		this.tool = "hand";
		this.closeAllModals();
		this.cutsceneActive = false;
		this.grandmaShocked = false;
		this.grandmaPassed = false;
		this.outcomeResult = null;
		this.elapsedSec = 0;
		this.prevCompletedTasks = 0;
		this.viewport?.resetPlayerSpawn();
		this.gameState = "playing";
		this.onWorldMutated();
		window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
	}

	private saveToSlot(slotId: SaveGameManagerTypes.SaveSlotId, silent = false): void {
		const cam = this.viewport?.getCameraState() ?? {
			position: HouseLayout.getHouseBundle().meta.playerSpawn,
			yaw: 0,
			pitch: -0.05,
		};
		const activeMission = MissionCatalog.getById(this.missionId);
		const saved = SaveGameManager.saveToSlot(slotId, {
			label: activeMission.title,
			missionId: this.missionId,
			cash: this.cash,
			elapsedSec: this.elapsedSec,
			tool: this.tool,
			timeOfDay: this.timeOfDay,
			headlampOn: this.headlampOn,
			godMode: this.godMode,
			inventory: this.inventory,
			selectedInventoryUid: this.selectedInventoryUid,
			fixtures: this.fixtures,
			cables: this.cables,
			playerPose: {
				position: cam.position,
				yaw: cam.yaw,
				pitch: cam.pitch,
				room: this.room,
			},
			grandmaPassed: this.grandmaPassed,
		});
		if (saved) {
			const slotTitle = SaveGameManager.SLOT_DEFS.find((d) => d.slotId === slotId)?.defaultName ?? slotId;
			this.saveNotice = `Saved shift to ${slotTitle}.`;
			this.saveLoadPanel?.update({
				canSave: this.gameState === "playing" || this.gameState === "paused",
				slots: SaveGameManager.listSlots(),
				statusNotice: this.saveNotice,
			});
			if (!silent) {
				this.showWarningToast(`Saved to ${slotTitle}!`);
			}
		}
	}

	private loadFromSlot(slotId: SaveGameManagerTypes.SaveSlotId): void {
		const save = SaveGameManager.loadFromSlot(slotId);
		if (!save) {
			this.showWarningToast("Selected save slot is empty.");
			return;
		}
		for (const id of this.fadeTimers) window.clearTimeout(id);
		this.fadeTimers = [];
		this.fadeCurtain.classList.remove("opacity-100");
		this.fadeCurtain.classList.add("opacity-0");

		const loadedMission = MissionCatalog.getById(save.missionId);
		const targetHouseId = loadedMission.houseId ?? "house0";
		if (HouseLayout.getActiveHouseId() !== targetHouseId) {
			HouseLayout.setActiveHouse(targetHouseId);
			GrandmaPathfinder.invalidateCache();
			this.houseRevision++;
			this.viewport?.reloadHouseBundle();
		}
		this.missionId = save.missionId;
		this.missionDef = loadedMission;
		this.missionTasks = loadedMission.tasks;
		this.cash = save.cash;
		this.elapsedSec = save.elapsedSec;
		this.tool = save.tool;
		this.timeOfDay = save.timeOfDay;
		this.headlampOn = save.headlampOn;
		this.godMode = save.godMode;
		this.inventory = save.inventory;
		this.selectedInventoryUid = save.selectedInventoryUid;
		this.fixtures = save.fixtures;
		this.cables = save.cables;
		this.draftCable = null;
		this.grandmaPassed = save.grandmaPassed;
		this.grandmaShocked = false;
		this.cutsceneActive = false;
		this.outcomeResult = null;
		this.closeAllModals();
		this.saveNotice = null;
		this.viewport?.setCameraState(
			save.playerPose.position,
			save.playerPose.yaw,
			save.playerPose.pitch,
		);
		this.room = save.playerPose.room;
		this.gameState = "playing";
		this.sound.playSuccessChime();
		this.onWorldMutated();
		this.showWarningToast(`Loaded ${slotId}.`);
		window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
	}

	private finalizeGrandmaInspection(forcedFailure?: { reason: string; shocked?: boolean }): void {
		this.cutsceneActive = false;
		if (forcedFailure) {
			if (forcedFailure.shocked) {
				this.grandmaShocked = true;
				this.sound.playElectricShock();
			}
			const statuses = CircuitSolver.evaluateMissionTasks(
				this.missionTasks,
				this.fixtures,
				this.cables,
				false,
			);
			this.outcomeResult = {
				victory: false,
				reason: forcedFailure.reason,
				completedCount: statuses.filter((t) => t.completed).length,
				totalCount: this.missionTasks.length,
				elapsedSec: this.elapsedSec,
				cashRemaining: this.cash,
			};
			this.gameState = "gameover";
			this.syncAllState();
			return;
		}

		const preStatuses = CircuitSolver.evaluateMissionTasks(
			this.missionTasks,
			this.fixtures,
			this.cables,
			false,
		);
		const wiringTasks = preStatuses.filter((t) => t.taskId !== "task_grandma");
		const firstFailure = wiringTasks.find((t) => !t.completed);

		if (this.simResult.hazards.some((h) => h.severity === "critical")) {
			const crit = this.simResult.hazards.find((h) => h.severity === "critical")!;
			this.sound.playElectricShock();
			this.outcomeResult = {
				victory: false,
				reason: crit.message,
				completedCount: wiringTasks.filter((t) => t.completed).length,
				totalCount: this.missionTasks.length,
				elapsedSec: this.elapsedSec,
				cashRemaining: this.cash,
			};
			this.gameState = "gameover";
			this.syncAllState();
			return;
		}

		if (firstFailure) {
			this.outcomeResult = {
				victory: false,
				reason: `Grandma stumbled in the dark! ${firstFailure.reason}`,
				completedCount: wiringTasks.filter((t) => t.completed).length,
				totalCount: this.missionTasks.length,
				elapsedSec: this.elapsedSec,
				cashRemaining: this.cash,
			};
			this.gameState = "gameover";
			this.syncAllState();
			return;
		}

		this.grandmaPassed = true;
		this.sound.playSuccessChime();
		this.outcomeResult = {
			victory: true,
			reason:
				this.missionId === "mission1"
					? "Outlets grounded, bedroom convector warm, and basement boiler steaming safely at 3:00 AM!"
					: "Every switch, brass dome, and stairwell circuit lit up safely at 3:00 AM. Grandma made it to bed without a single spark!",
			completedCount: this.missionTasks.length,
			totalCount: this.missionTasks.length,
			elapsedSec: this.elapsedSec,
			cashRemaining: this.cash,
		};
		this.gameState = "gameover";
		this.recomputeCircuit();
		this.syncAllState();
	}

	private triggerGrandmaInspection(): void {
		for (const id of this.fadeTimers) window.clearTimeout(id);
		this.fadeTimers = [];
		this.saveToSlot("autosave", true);
		this.closeAllModals();
		this.grandmaShocked = false;
		this.fadeCurtain.classList.remove("opacity-0");
		this.fadeCurtain.classList.add("opacity-100");

		const t1 = window.setTimeout(() => {
			this.grandmaDialogue = "3:00 AM — Grandma unlocks the front door and steps into the vestibule...";
			this.cutsceneActive = true;
			this.syncAllState();
			const t2 = window.setTimeout(() => {
				this.fadeCurtain.classList.remove("opacity-100");
				this.fadeCurtain.classList.add("opacity-0");
			}, 120);
			this.fadeTimers.push(t2);
		}, 420);
		this.fadeTimers.push(t1);
	}

	private handleGrandmaStepUpdate(wpIdx: number, dialogue: string): void {
		this.grandmaDialogue = dialogue;
		this.routineSystem.setSignal("grandmaCommentary", dialogue);
		const waypoints = HouseLayout.getGrandmaTourWaypoints();
		const wp = waypoints[wpIdx];
		if (!wp) return;

		const roomFixes = this.fixtures.filter((f) => f.room === wp.room && !f.exploded);
		const roomSwitch = roomFixes.find((f) => f.kind === "switch");
		if (roomSwitch) {
			if (roomSwitch.coverRemoved) {
				this.viewport?.triggerShockFx(roomSwitch.position);
				this.finalizeGrandmaInspection({
					reason: `Grandma touched exposed live terminals on the uncovered ${wp.room} switch!`,
					shocked: true,
				});
				return;
			}
			this.fixtures = this.fixtures.map((f) =>
				f.id === roomSwitch.id ? { ...f, leftRockerOn: !f.leftRockerOn } : f,
			);
			this.sound.playSwitchClick(!roomSwitch.leftRockerOn);
			this.onWorldMutated();
		}

		for (const rf of roomFixes) {
			const lampState = this.simResult.lamps[rf.id];
			const outState = this.simResult.outlets[rf.id];
			const appState = this.simResult.appliances[rf.id];
			const haz = lampState?.shockHazard
				? lampState.chassisVoltageV
				: outState?.shockHazard
					? outState.chassisVoltageV
					: appState?.shockHazard
						? appState.chassisVoltageV
						: null;
			if (haz !== null) {
				this.viewport?.triggerShockFx(rf.position);
				this.finalizeGrandmaInspection({
					reason: `Grandma brushed the ungrounded ${wp.room} fixture (${haz.toFixed(0)}V)!`,
					shocked: true,
				});
				return;
			}
		}
	}

	private handleFrameSimTick(dt: number): void {
		if (this.activeContextMessage) return;
		this.elapsedSec += dt;

		let mutated = false;
		if (this.simResult.shortCircuitDetected) {
			const breaker = this.fixtures.find((f) => f.kind === "breaker");
			if (breaker && breaker.leftRockerOn) {
				this.sound.playBreakerPop();
				this.sound.playExplosion();
				this.viewport?.triggerExplosionFx(breaker.position);
				this.showWarningToast("SHORT CIRCUIT! Main Breaker Tripped!");
				this.fixtures = this.fixtures.map((f) =>
					f.kind === "breaker" ? { ...f, leftRockerOn: false } : f,
				);
				this.routineSystem.executeRoutine("on_short_circuit");
				mutated = true;
			}
		}

		const meltHazards = this.simResult.hazards.filter((h) => h.kind === "wire_melt" && h.cableId);
		if (meltHazards.length > 0) {
			const meltedIds = new Set(meltHazards.map((h) => h.cableId!));
			const activeMelts = this.cables.filter((c) => meltedIds.has(c.id) && !c.melted);
			if (activeMelts.length > 0) {
				this.sound.playExplosion();
				const pt = activeMelts[0].points[0];
				if (pt) this.viewport?.triggerExplosionFx(pt);
				this.showWarningToast(meltHazards[0].message);
				this.cables = this.cables.map((c) => (meltedIds.has(c.id) ? { ...c, melted: true } : c));
				mutated = true;
			}
		}

		let anyBulbChanged = false;
		for (const f of this.fixtures) {
			if (f.kind !== "lamp" || !f.installedBulb || f.installedBulb.burnedOut) continue;
			const lampSim = this.simResult.lamps[f.id];
			if (lampSim?.lit && f.installedBulb.warmupProgress < 1) {
				anyBulbChanged = true;
				break;
			}
		}
		if (anyBulbChanged) {
			this.fixtures = this.fixtures.map((f) => {
				if (f.kind !== "lamp" || !f.installedBulb || f.installedBulb.burnedOut) return f;
				const lampSim = this.simResult.lamps[f.id];
				if (!lampSim?.lit) return f;
				const def = ElectricalCatalog.BULBS[f.installedBulb.bulbType];
				const nextWarmup = Math.min(
					1,
					f.installedBulb.warmupProgress + dt / Math.max(0.05, def.warmupSeconds),
				);
				const nextWear = Math.min(100, f.installedBulb.wear + dt * 0.08);
				return {
					...f,
					installedBulb: {
						...f.installedBulb,
						warmupProgress: nextWarmup,
						wear: nextWear,
					},
				};
			});
			mutated = true;
		}

		if (mutated) {
			this.onWorldMutated();
		}
	}

	private handleInteractCable(cableId: string, button: "left" | "right"): void {
		if (this.tool === "tagger" && button === "left") {
			this.openTagger(cableId, null);
			this.sound.playCableTag();
		} else if ((this.tool === "tagger" || this.tool === "wire") && button === "right") {
			this.cables = this.cables.filter((c) => c.id !== cableId);
			this.showWarningToast("Removed cable run.");
			this.sound.playPliersCut();
			this.onWorldMutated();
		} else if (this.tool === "multimeter") {
			this.sound.playMultimeterBeep();
		}
	}

	private handleInteractWall(
		point: ElectricalCatalogTypes.Vec3,
		normal: ElectricalCatalogTypes.Vec3,
		hitRoom: ElectricalCatalogTypes.RoomId,
		slotId: string | undefined,
		button: "left" | "right",
	): void {
		if (this.tool === "hammer" && button === "left") {
			const sel = this.inventory.find((i) => i.uid === this.selectedInventoryUid);
			const canMount =
				sel &&
				(sel.kind === "switch" ||
					sel.kind === "lamp_base" ||
					sel.kind === "outlet" ||
					sel.kind === "appliance");
			if (!canMount) {
				this.showWarningToast("Select a Switch, Lamp, Outlet, or Appliance from inventory first!");
				return;
			}
			if (hitRoom === "exterior") {
				this.showWarningToast("Mount fixtures inside the house!");
				return;
			}
			const { items: nextInv, consumed } = InventoryManager.consumeOne(this.inventory, sel.uid);
			if (!consumed) return;
			const placedKind: ElectricalCatalogTypes.PlacedFixture["kind"] =
				consumed.kind === "switch"
					? "switch"
					: consumed.kind === "outlet"
						? "outlet"
						: consumed.kind === "appliance"
							? "appliance"
							: "lamp";
			const newFixture: ElectricalCatalogTypes.PlacedFixture = {
				id: this.nextUid("fix"),
				kind: placedKind,
				subType: consumed.itemId,
				room: hitRoom,
				position: point,
				normal,
				coverRemoved: false,
				leftRockerOn: false,
				rightRockerOn: false,
				installedBulb: null,
				exploded: false,
				charred: false,
				slotId,
			};
			this.inventory = nextInv;
			if (!nextInv.some((i) => i.uid === this.selectedInventoryUid)) {
				this.selectedInventoryUid = nextInv[0]?.uid ?? null;
			}
			this.fixtures = [...this.fixtures, newFixture];
			this.sound.playHammerThud();
			this.onWorldMutated();
		} else if (this.tool === "wire") {
			if (button === "left" && this.draftCable) {
				this.draftCable = {
					...this.draftCable,
					points: [...this.draftCable.points, point],
				};
				this.sound.playWireSnap();
				this.syncViewportState();
			} else if (button === "right" && this.draftCable) {
				if (this.draftCable.points.length > 1) {
					this.draftCable = {
						...this.draftCable,
						points: this.draftCable.points.slice(0, -1),
					};
				} else {
					this.draftCable = null;
				}
				this.sound.playWireSnap();
				this.syncViewportState();
			}
		}
	}

	private handleInteractFixture(fixtureId: string, button: "left" | "right"): void {
		const fx = this.fixtures.find((f) => f.id === fixtureId);
		if (!fx) return;

		if (this.tool === "screwdriver") {
			const geoDef = ElectricalCatalog.getGeometryForFixture(fx);
			if (!ScrewMinigameEngine.hasRemovableCover(geoDef)) {
				this.showWarningToast("This part has no removable screw cover.");
				return;
			}
			if (button === "right") {
				if (fx.coverRemoved) {
					this.showWarningToast("Cover is already removed.");
					return;
				}
				this.openScrewMinigame(fx, "loosen");
			} else {
				if (!fx.coverRemoved) {
					this.showWarningToast("Use RMB to unscrew the lid.");
					return;
				}
				const lidItem =
					this.inventory.find((i) => i.kind === "lid" && i.lidFixtureId === fx.id) ??
					this.inventory.find((i) => i.kind === "lid" && i.itemId === fx.subType);
				if (!lidItem) {
					this.showWarningToast("No matching lid in inventory!");
					return;
				}
				this.openScrewMinigame(fx, "tighten");
			}
			return;
		}

		if (this.tool === "hammer" && button === "right") {
			if (fx.kind === "breaker") {
				this.showWarningToast("Cannot remove the main house breaker panel.");
				return;
			}
			if (!fx.coverRemoved) {
				this.showWarningToast("Unscrew lid with Screwdriver (RMB) before pulling fixture out!");
				return;
			}
			const hasCables = this.cables.some(
				(c) => c.start.fixtureId === fx.id || c.end.fixtureId === fx.id,
			);
			if (hasCables) {
				this.showWarningToast("Disconnect/remove cables attached to this fixture first!");
				return;
			}
			this.fixtures = this.fixtures.filter((f) => f.id !== fx.id);
			const itemKind: ElectricalCatalogTypes.InventoryItem["kind"] =
				fx.kind === "switch"
					? "switch"
					: fx.kind === "outlet"
						? "outlet"
						: fx.kind === "appliance"
							? "appliance"
							: "lamp_base";
			const label =
				fx.kind === "switch"
					? ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId]?.name ?? fx.subType
					: fx.kind === "outlet"
						? ElectricalCatalog.OUTLETS[fx.subType as ElectricalCatalogTypes.OutletTypeId]?.name ?? fx.subType
						: fx.kind === "appliance"
							? ElectricalCatalog.APPLIANCES[fx.subType as ElectricalCatalogTypes.ApplianceTypeId]?.name ?? fx.subType
							: ElectricalCatalog.LAMP_BASES[fx.subType as ElectricalCatalogTypes.LampBaseTypeId]?.name ?? fx.subType;
			this.inventory = InventoryManager.addItem(
				this.inventory,
				{ kind: itemKind, itemId: fx.subType, label, quantity: 1, wear: 0 },
				() => this.nextUid("fx"),
			);
			this.sound.playHammerThud();
			this.onWorldMutated();
			return;
		}

		if (this.tool === "wire") {
			if (button === "right") {
				if (this.draftCable) {
					if (this.draftCable.points.length > 1) {
						this.draftCable = {
							...this.draftCable,
							points: this.draftCable.points.slice(0, -1),
						};
					} else {
						this.draftCable = null;
					}
					this.sound.playWireSnap();
					this.syncViewportState();
				} else {
					const attached = this.cables.find(
						(c) => c.end.fixtureId === fx.id || c.start.fixtureId === fx.id,
					);
					if (attached) {
						this.cables = this.cables.filter((c) => c.id !== attached.id);
						this.showWarningToast("Removed attached cable.");
						this.sound.playPliersCut();
						this.onWorldMutated();
					}
				}
				return;
			}

			const anchorPt = {
				x: fx.position.x + fx.normal.x * 0.04,
				y: fx.position.y + fx.normal.y * 0.04,
				z: fx.position.z + fx.normal.z * 0.04,
			};

			if (!this.draftCable) {
				const sel = this.inventory.find((i) => i.uid === this.selectedInventoryUid && i.kind === "cable");
				const cableItem = sel ?? this.inventory.find((i) => i.kind === "cable");
				if (!cableItem || !cableItem.cableSpec) {
					this.showWarningToast("Out of cable! Buy a reel in Shop [B].");
					return;
				}
				this.draftCable = {
					startFixtureId: fx.id,
					cableInventoryUid: cableItem.uid,
					spec: cableItem.cableSpec,
					points: [anchorPt],
				};
				this.sound.playWireSnap();
				this.syncViewportState();
			} else {
				if (this.draftCable.startFixtureId === fx.id) {
					this.showWarningToast("Pick a different fixture to finish the cable run.");
					return;
				}
				const finalPts = [...this.draftCable.points, anchorPt];
				const lengthMeters = ElectricalCatalog.computeCableLengthMeters(finalPts);
				const { items: nextInv, ok } = InventoryManager.consumeCableMeters(
					this.inventory,
					this.draftCable.cableInventoryUid,
					lengthMeters,
				);
				if (!ok) {
					this.showWarningToast(`Need ${Math.ceil(lengthMeters)}m on reel! Buy more cable in Shop [B].`);
					return;
				}

				const resPerCore = ElectricalCatalog.computeCoreResistanceOhm(
					this.draftCable.spec,
					lengthMeters,
				);
				const newCable: ElectricalCatalogTypes.PlacedCable = {
					id: this.nextUid("cab"),
					spec: this.draftCable.spec,
					points: finalPts,
					lengthMeters,
					resistancePerCoreOhm: resPerCore,
					start: { fixtureId: this.draftCable.startFixtureId },
					end: { fixtureId: fx.id },
					coreConnections: {},
					cores: [],
					melted: false,
				};
				this.inventory = nextInv;
				this.cables = [...this.cables, newCable];
				this.draftCable = null;
				this.sound.playWireSnap();
				if (fx.coverRemoved) {
					this.openWiringCad(fx.id);
				}
				this.onWorldMutated();
			}
			return;
		}

		if (this.tool === "multimeter") {
			this.sound.playMultimeterBeep();
			return;
		}

		if (this.tool === "tagger") {
			const attached = this.cables.filter(
				(c) => c.start.fixtureId === fx.id || c.end.fixtureId === fx.id,
			);
			if (attached.length === 0) {
				this.showWarningToast("No cables attached to this fixture yet.");
				return;
			}
			this.openTagger(attached[0].id, fx.id);
			this.sound.playWireSnap();
			return;
		}

		if (this.tool === "hand") {
			if (fx.coverRemoved) {
				this.openWiringCad(fx.id);
				return;
			}
			if (button === "left") {
				const partMeta = ElectricalCatalog.getMetaForFixture(fx);
				const partGeo = ElectricalCatalog.getGeometryForFixture(fx);
				const interactInfo = PartSubpartUtils.extractPartInteractableInfo(partMeta, partGeo);
				if (interactInfo?.enabled && interactInfo.routineId) {
					this.routineSystem.executeRoutine(interactInfo.routineId, undefined, 0, {
						scopeId: `fixture:${fx.id}`,
						partInstanceId: fx.id,
						fixtureId: fx.id,
						partAssetId: fx.subType,
						room: fx.room,
					});
				}
			}
			if (fx.kind === "breaker") {
				const nextOn = !fx.leftRockerOn;
				this.fixtures = this.fixtures.map((f) => (f.id === fx.id ? { ...f, leftRockerOn: nextOn } : f));
				this.sound.playBreakerPop();
				this.routineSystem.setSignal("mainsOn", nextOn);
				this.routineSystem.executeRoutine("on_breaker_toggle");
				this.onWorldMutated();
				return;
			}
			if (fx.kind === "switch") {
				const swDef = ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId];
				if (button === "right" && swDef?.hasRightRocker) {
					this.fixtures = this.fixtures.map((f) =>
						f.id === fx.id ? { ...f, rightRockerOn: !f.rightRockerOn } : f,
					);
					this.sound.playSwitchClick(!fx.rightRockerOn);
				} else {
					this.fixtures = this.fixtures.map((f) =>
						f.id === fx.id ? { ...f, leftRockerOn: !f.leftRockerOn } : f,
					);
					this.sound.playSwitchClick(!fx.leftRockerOn);
				}
				this.onWorldMutated();
				return;
			}
			if (fx.kind === "appliance") {
				const nextOn = !fx.leftRockerOn;
				this.fixtures = this.fixtures.map((f) => (f.id === fx.id ? { ...f, leftRockerOn: nextOn } : f));
				this.sound.playSwitchClick(nextOn);
				this.onWorldMutated();
				return;
			}
			if (fx.kind === "outlet") {
				this.showWarningToast("Use Screwdriver (RMB) to remove faceplate & wire L/N/PE.");
				return;
			}
			if (fx.kind === "lamp") {
				if (fx.installedBulb) {
					const removed = fx.installedBulb;
					const bulbDef = ElectricalCatalog.BULBS[removed.bulbType];
					this.fixtures = this.fixtures.map((f) => (f.id === fx.id ? { ...f, installedBulb: null } : f));
					this.inventory = InventoryManager.addItem(
						this.inventory,
						{
							kind: "bulb",
							itemId: removed.bulbType,
							label: removed.wear > 0 ? `${bulbDef.name} (Used)` : bulbDef.name,
							quantity: 1,
							wear: Math.round(Math.max(1, removed.wear)),
						},
						() => this.nextUid("bulb"),
					);
					this.sound.playRatchetLoosen(false);
					this.onWorldMutated();
				} else {
					const selBulb =
						this.inventory.find((i) => i.uid === this.selectedInventoryUid && i.kind === "bulb") ??
						this.inventory.find((i) => i.kind === "bulb");
					if (!selBulb) {
						this.showWarningToast("No bulb in inventory! Buy a bulb in Shop [B].");
						return;
					}
					const { items: nextInv, consumed } = InventoryManager.consumeOne(this.inventory, selBulb.uid);
					if (!consumed) return;
					this.inventory = nextInv;
					this.fixtures = this.fixtures.map((f) =>
						f.id === fx.id
							? {
									...f,
									installedBulb: {
										bulbType: consumed.itemId as ElectricalCatalogTypes.BulbTypeId,
										wear: consumed.wear,
										burnedOut: false,
										warmupProgress: 0,
									},
								}
							: f,
					);
					this.sound.playRatchetTighten(false);
					this.onWorldMutated();
				}
			}
		}
	}

	private handleLiveWireShock = (voltageV: number, detail: string): void => {
		if (this.godMode) {
			this.showWarningToast(`GODMODE PPE absorbed ${voltageV.toFixed(0)}V AC shock!`);
			return;
		}
		const fx = this.fixtures.find((f) => f.id === this.wiringFixtureId);
		this.closeWiringCad();
		this.sound.playElectricShock();
		if (fx) this.viewport?.triggerShockFx(fx.position);
		const statuses = CircuitSolver.evaluateMissionTasks(
			this.missionTasks,
			this.fixtures,
			this.cables,
			false,
		);
		this.outcomeResult = {
			victory: false,
			reason: detail,
			completedCount: statuses.filter((t) => t.completed).length,
			totalCount: this.missionTasks.length,
			elapsedSec: this.elapsedSec,
			cashRemaining: this.cash,
		};
		this.gameState = "gameover";
		this.syncAllState();
	};

	private handleConnectNodes = (nodeA: string, nodeB: string): void => {
		if (!this.wiringFixtureId) return;
		const vA = CircuitSolver.getNodeVoltage(this.simResult, this.wiringFixtureId, nodeA);
		const vB = CircuitSolver.getNodeVoltage(this.simResult, this.wiringFixtureId, nodeB);
		if (Math.max(vA, vB) > 45 && !this.godMode) {
			this.handleLiveWireShock(
				Math.max(vA, vB),
				`Electrocuted! You connected energized ${Math.max(vA, vB).toFixed(0)}V AC wiring without isolating the Main Breaker first.`,
			);
			return;
		}

		const isCoreA = nodeA.startsWith("core:");
		const isCoreB = nodeB.startsWith("core:");
		const isTermA = nodeA.startsWith("term:");
		const isTermB = nodeB.startsWith("term:");

		if ((isCoreA && isTermB) || (isCoreB && isTermA)) {
			const coreTok = isCoreA ? nodeA : nodeB;
			const termTok = isTermA ? nodeA : nodeB;
			const [, cabId, idxStr] = coreTok.split(":");
			const termId = termTok.slice(5);
			const key = `${this.wiringFixtureId}:${idxStr}`;
			this.cables = this.cables.map((c) => {
				if (c.id !== cabId) return c;
				return {
					...c,
					coreConnections: {
						...c.coreConnections,
						[key]: termId,
					},
				};
			});
			this.sound.playWireSnap();
			this.onWorldMutated();
			return;
		}

		this.fixtures = this.fixtures.map((f) => {
			if (f.id !== this.wiringFixtureId) return f;
			const existing = f.internalConnections ?? [];
			const dup = existing.some(
				(ic) => (ic.from === nodeA && ic.to === nodeB) || (ic.from === nodeB && ic.to === nodeA),
			);
			if (dup) return f;
			return { ...f, internalConnections: [...existing, { from: nodeA, to: nodeB }] };
		});
		this.sound.playWireSnap();
		this.onWorldMutated();
	};

	private handleDisconnectNodes = (nodeA: string, nodeB: string): void => {
		if (!this.wiringFixtureId) return;
		const vA = CircuitSolver.getNodeVoltage(this.simResult, this.wiringFixtureId, nodeA);
		const vB = CircuitSolver.getNodeVoltage(this.simResult, this.wiringFixtureId, nodeB);
		if (Math.max(vA, vB) > 45 && !this.godMode) {
			this.handleLiveWireShock(
				Math.max(vA, vB),
				`Electrocuted! You detached energized ${Math.max(vA, vB).toFixed(0)}V AC conductors without isolating the Main Breaker first.`,
			);
			return;
		}

		const isCoreA = nodeA.startsWith("core:");
		const isCoreB = nodeB.startsWith("core:");
		const isTermA = nodeA.startsWith("term:");
		const isTermB = nodeB.startsWith("term:");

		if ((isCoreA && isTermB) || (isCoreB && isTermA)) {
			const coreTok = isCoreA ? nodeA : nodeB;
			const termTok = isTermA ? nodeA : nodeB;
			const [, cabId, idxStr] = coreTok.split(":");
			const termId = termTok.slice(5);
			const key = `${this.wiringFixtureId}:${idxStr}`;
			this.cables = this.cables.map((c) => {
				if (c.id !== cabId) return c;
				if (c.coreConnections[key] !== termId) return c;
				const nextConns = { ...c.coreConnections };
				delete nextConns[key];
				return { ...c, coreConnections: nextConns };
			});
		}

		this.fixtures = this.fixtures.map((f) => {
			if (f.id !== this.wiringFixtureId || !f.internalConnections) return f;
			return {
				...f,
				internalConnections: f.internalConnections.filter(
					(ic) => !((ic.from === nodeA && ic.to === nodeB) || (ic.from === nodeB && ic.to === nodeA)),
				),
			};
		});
		this.sound.playPliersCut();
		this.onWorldMutated();
	};

	private handleUpdateCableTag = (cableId: string, tag: string): void => {
		const trimmed = tag.trim();
		this.cables = this.cables.map((c) =>
			c.id === cableId ? { ...c, tag: trimmed.length > 0 ? trimmed : undefined } : c,
		);
		this.sound.playCableTag();
		this.onWorldMutated();
	};

	private handleExecuteCheat = (rawCommand: string): void => {
		const res = CheatCodeEngine.execute(
			rawCommand,
			{
				cash: this.cash,
				godMode: this.godMode,
				timeOfDay: this.timeOfDay,
				inventory: this.inventory,
				fixtures: this.fixtures,
				cables: this.cables,
			},
			this.nextUid,
		);
		this.cheatHistory = [
			{
				id: this.nextUid("cmd"),
				command: rawCommand.trim(),
				message: res.message,
				ok: res.ok,
			},
			...this.cheatHistory.slice(0, 14),
		];
		if (!res.ok) {
			this.cheatPanel?.update(this.godMode, this.cheatHistory);
			return;
		}
		if (res.cashDelta) this.cash += res.cashDelta;
		if (res.nextGodMode !== undefined) this.godMode = res.nextGodMode;
		if (res.nextTimeOfDay) this.timeOfDay = res.nextTimeOfDay;
		if (res.nextInventory) {
			this.inventory = res.nextInventory;
			if (!res.nextInventory.some((i) => i.uid === this.selectedInventoryUid)) {
				this.selectedInventoryUid = res.nextInventory[0]?.uid ?? null;
			}
		}
		if (res.nextFixtures) this.fixtures = res.nextFixtures;
		if (res.nextCables) this.cables = res.nextCables;
		if (res.teleport) {
			this.viewport?.setCameraState(res.teleport.position, res.teleport.yaw, res.teleport.pitch);
			this.room = res.teleport.room;
		}
		if (res.triggerInstantVictory) {
			this.closeCheats();
			this.grandmaPassed = true;
			this.sound.playSuccessChime();
			this.outcomeResult = {
				victory: true,
				reason: "Grandma inspection passed via apprentice override.",
				completedCount: this.missionTasks.length,
				totalCount: this.missionTasks.length,
				elapsedSec: this.elapsedSec,
				cashRemaining: this.cash,
			};
			this.gameState = "gameover";
		} else {
			this.sound.playCableTag();
		}
		this.onWorldMutated();
		this.cheatPanel?.update(this.godMode, this.cheatHistory);
	};

	private handleKeyDown(e: KeyboardEvent): void {
		if (e.defaultPrevented) return;

		if (this.devEditorOpen && e.code === "Escape") {
			e.preventDefault();
			this.closeDevEditor();
			return;
		}

		const allowCheatToggleInInput =
			this.cheatConsoleOpen &&
			e.code === "Backquote" &&
			!e.shiftKey &&
			!e.ctrlKey &&
			!e.metaKey &&
			!e.altKey;
		const match = KeybindManager.resolveEvent(e, { allowInEditable: allowCheatToggleInInput });
		const act = match?.binding.action;

		if (act === "toggle_dev_editor") {
			e.preventDefault();
			if (this.devEditorOpen) {
				this.closeDevEditor();
			} else {
				this.closeAllModals();
				this.openDevEditor();
			}
			return;
		}

		if (this.devEditorOpen) return;

		if (act === "quick_save" && (this.gameState === "playing" || this.gameState === "paused")) {
			e.preventDefault();
			this.saveToSlot("slot1");
			return;
		}
		if (act === "quick_load" && this.gameState !== "gameover") {
			e.preventDefault();
			this.loadFromSlot("slot1");
			return;
		}

		if (this.gameState === "title") {
			if (act === "modal_close" || e.code === "Escape") {
				if (AquaDialog.closeTopmostOnEscape(["notice", "overlay"])) {
					e.preventDefault();
					return;
				}
			}
			if (this.saveLoadOpen || this.settingsOpen) {
				return;
			}
			if (e.code === "Enter" || e.code === "Space") {
				e.preventDefault();
				this.startShift();
			} else if (act === "toggle_settings") {
				e.preventDefault();
				this.openSettings();
			}
			return;
		}

		if (this.gameState === "gameover") return;

		if (act === "modal_close" || e.code === "Escape") {
			e.preventDefault();
			if (this.activeContextMessage) {
				this.activeContextMessage = null;
				this.syncAllState();
				if (this.gameState === "playing") {
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				}
			} else if (AquaDialog.closeTopmostOnEscape(["notice", "overlay"])) {
				if (!this.hasAnyModalOpen() && this.gameState === "playing") {
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				}
			} else {
				this.togglePause();
			}
			return;
		}

		if (act === "toggle_cheat_console") {
			e.preventDefault();
			if (this.cheatConsoleOpen) this.closeCheats();
			else this.openCheats();
			return;
		}

		if (this.taggerTarget || this.screwMinigameTarget || this.cheatConsoleOpen || this.saveLoadOpen) return;

		if (act === "toggle_settings" && !this.wiringFixtureId) {
			e.preventDefault();
			if (this.settingsOpen) this.closeSettings();
			else this.openSettings();
			return;
		}

		if (act === "toggle_pause" && !this.shopOpen && !this.wiringFixtureId && !this.settingsOpen) {
			e.preventDefault();
			this.togglePause();
			return;
		}

		if (act === "toggle_mute") {
			e.preventDefault();
			this.toggleMute();
			return;
		}

		if (this.gameState !== "playing") return;

		if (this.cutsceneActive) {
			if (act === "skip_cutscene") {
				e.preventDefault();
				this.finalizeGrandmaInspection();
			}
			return;
		}

		if (act === "open_shop") {
			e.preventDefault();
			if (this.shopOpen) this.closeShop();
			else this.openShop();
			return;
		}

		if (act === "toggle_tasks") {
			e.preventDefault();
			const cur = Boolean(this.routineSystem.getSignal("hudTasksOpen"));
			this.routineSystem.setSignal("hudTasksOpen", !cur);
			return;
		}

		if (this.shopOpen || this.wiringFixtureId || this.settingsOpen) return;

		if (act === "tool_hand") this.setTool("hand");
		else if (act === "tool_screwdriver") this.setTool("screwdriver");
		else if (act === "tool_hammer") this.setTool("hammer");
		else if (act === "tool_wire") this.setTool("wire");
		else if (act === "tool_multimeter") this.setTool("multimeter");
		else if (act === "tool_tagger") this.setTool("tagger");
	}

	// =========================================================================
	// Modal Open / Close / In-Place Sync Helpers (Pure-TS Aqua Panels)
	// =========================================================================

	private closeAllModals(): void {
		this.closeShop();
		this.closeWiringCad();
		this.closeTagger();
		this.closeScrewMinigame();
		this.closeSaveLoad();
		this.closeCheats();
		this.closeSettings();
		this.closeDevEditor();
	}

	private openShop(): void {
		if (this.gameState !== "playing") return;
		this.shopOpen = true;
		if (!this.shopPanel) {
			this.shopPanel = new SupplyShopPanel({
				cash: this.cash,
				onBuySwitch: (id) => {
					const item = ElectricalCatalog.SWITCHES[id];
					if (this.cash < item.price) return;
					this.cash -= item.price;
					const updated = InventoryManager.addItem(
						this.inventory,
						{ kind: "switch", itemId: id, label: item.name, quantity: 1, wear: 0 },
						() => this.nextUid("sw"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "switch" && u.itemId === id);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onBuyLampBase: (id) => {
					const item = ElectricalCatalog.LAMP_BASES[id];
					if (this.cash < item.price) return;
					this.cash -= item.price;
					const updated = InventoryManager.addItem(
						this.inventory,
						{ kind: "lamp_base", itemId: id, label: item.name, quantity: 1, wear: 0 },
						() => this.nextUid("lamp"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "lamp_base" && u.itemId === id);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onBuyBulb: (id) => {
					const item = ElectricalCatalog.BULBS[id];
					if (this.cash < item.price) return;
					this.cash -= item.price;
					const updated = InventoryManager.addItem(
						this.inventory,
						{ kind: "bulb", itemId: id, label: item.name, quantity: 1, wear: 0 },
						() => this.nextUid("bulb"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "bulb" && u.itemId === id && u.wear === 0);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onBuyOutlet: (id) => {
					const item = ElectricalCatalog.OUTLETS[id];
					if (this.cash < item.price) return;
					this.cash -= item.price;
					const updated = InventoryManager.addItem(
						this.inventory,
						{ kind: "outlet", itemId: id, label: item.name, quantity: 1, wear: 0 },
						() => this.nextUid("out"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "outlet" && u.itemId === id);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onBuyAppliance: (id) => {
					const item = ElectricalCatalog.APPLIANCES[id];
					if (this.cash < item.price) return;
					this.cash -= item.price;
					const updated = InventoryManager.addItem(
						this.inventory,
						{ kind: "appliance", itemId: id, label: item.name, quantity: 1, wear: 0 },
						() => this.nextUid("app"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "appliance" && u.itemId === id);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onBuyCable: (spec, meters) => {
					const cost = Number((spec.pricePerMeter * meters).toFixed(2));
					if (this.cash < cost) return;
					this.cash -= cost;
					const updated = InventoryManager.addItem(
						this.inventory,
						{
							kind: "cable",
							itemId: spec.id,
							label: spec.name,
							quantity: meters,
							wear: 0,
							cableSpec: spec,
						},
						() => this.nextUid("cab"),
					);
					this.inventory = updated;
					const match = updated.find((u) => u.kind === "cable" && u.cableSpec?.id === spec.id);
					if (match) this.selectedInventoryUid = match.uid;
					this.syncAllState();
				},
				onClose: () => {
					this.closeShop();
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				},
			});
			this.modalLayer.appendChild(this.shopPanel.root);
		} else {
			this.shopPanel.setCash(this.cash);
			this.shopPanel.bringToFront();
		}
		this.syncAllState();
	}

	private closeShop(): void {
		this.shopOpen = false;
		if (this.shopPanel) {
			this.shopPanel.dispose();
			this.shopPanel = null;
		}
		this.syncAllState();
	}

	private openWiringCad(fixtureId: string): void {
		const fx = this.fixtures.find((f) => f.id === fixtureId);
		if (!fx || this.gameState !== "playing") return;
		this.wiringFixtureId = fixtureId;
		if (!this.wiringPanel) {
			this.wiringPanel = new WiringCadPanel({
				fixture: fx,
				fixtures: this.fixtures,
				cables: this.cables,
				simResult: this.simResult,
				wireColorConvention: this.wireColorConvention,
				onConnectNodes: this.handleConnectNodes,
				onDisconnectNodes: this.handleDisconnectNodes,
				onUpdateCableTag: this.handleUpdateCableTag,
				onProbeBeep: () => this.sound.playMultimeterBeep(),
				onLiveWireShock: this.handleLiveWireShock,
				onClose: () => {
					this.closeWiringCad();
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				},
			});
			this.modalLayer.appendChild(this.wiringPanel.root);
		} else {
			this.wiringPanel.update({
				fixture: fx,
				fixtures: this.fixtures,
				cables: this.cables,
				simResult: this.simResult,
				wireColorConvention: this.wireColorConvention,
			});
			this.wiringPanel.bringToFront();
		}
		this.syncAllState();
	}

	private closeWiringCad(): void {
		this.wiringFixtureId = null;
		if (this.wiringPanel) {
			this.wiringPanel.dispose();
			this.wiringPanel = null;
		}
		this.syncAllState();
	}

	private openTagger(cableId: string | null, fixtureId: string | null): void {
		this.taggerTarget = { cableId, fixtureId };
		this.taggerPanel?.dispose();
		this.taggerPanel = new CableTaggerPanel({
			cables: this.cables,
			fixtures: this.fixtures,
			initialCableId: cableId,
			fixtureId,
			onSaveTag: this.handleUpdateCableTag,
			onClose: () => {
				this.closeTagger();
				window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
			},
		});
		this.modalLayer.appendChild(this.taggerPanel.root);
		this.syncAllState();
	}

	private closeTagger(): void {
		this.taggerTarget = null;
		if (this.taggerPanel) {
			this.taggerPanel.dispose();
			this.taggerPanel = null;
		}
		this.syncAllState();
	}

	private resolveFixtureLabels(fx: ElectricalCatalogTypes.PlacedFixture): {
		fixtureLabel: string;
		lidLabel: string;
	} {
		const meta = ElectricalCatalog.getMetaForFixture(fx);
		const fixtureLabel =
			meta?.name ??
			(fx.kind === "breaker"
				? "Main Breaker Panel"
				: fx.kind === "switch"
					? ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId]?.name ?? fx.subType
					: fx.kind === "outlet"
						? ElectricalCatalog.OUTLETS[fx.subType as ElectricalCatalogTypes.OutletTypeId]?.name ?? fx.subType
						: fx.kind === "appliance"
							? ElectricalCatalog.APPLIANCES[fx.subType as ElectricalCatalogTypes.ApplianceTypeId]?.name ?? fx.subType
							: ElectricalCatalog.LAMP_BASES[fx.subType as ElectricalCatalogTypes.LampBaseTypeId]?.name ?? fx.subType);

		const lidLabel =
			meta?.lidName ??
			(fx.kind === "breaker"
				? "Breaker Door"
				: fx.kind === "switch"
					? ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId]?.lidName ?? "Switch Lid"
					: fx.kind === "outlet"
						? ElectricalCatalog.OUTLETS[fx.subType as ElectricalCatalogTypes.OutletTypeId]?.lidName ?? "Outlet Faceplate"
						: fx.kind === "appliance"
							? ElectricalCatalog.APPLIANCES[fx.subType as ElectricalCatalogTypes.ApplianceTypeId]?.lidName ?? "Appliance Cover"
							: ElectricalCatalog.LAMP_BASES[fx.subType as ElectricalCatalogTypes.LampBaseTypeId]?.lidName ?? "Lamp Cover");

		return { fixtureLabel, lidLabel };
	}

	private openScrewMinigame(
		fx: ElectricalCatalogTypes.PlacedFixture,
		mode: ScrewMinigameEngineTypes.ScrewOperationMode,
	): void {
		const geoDef = ElectricalCatalog.getGeometryForFixture(fx);
		const { fixtureLabel, lidLabel } = this.resolveFixtureLabels(fx);

		this.screwMinigameTarget = { fixtureId: fx.id, mode };
		this.screwMinigamePanel?.dispose();
		this.sound.playRatchetAdjustMode();

		this.screwMinigamePanel = new ScrewMinigamePanel({
			fixtureId: fx.id,
			fixtureLabel,
			lidLabel,
			mode,
			geoDef,
			onRatchetTurn: (opMode, isFinalSound) => {
				if (opMode === "loosen") {
					this.sound.playRatchetLoosen(isFinalSound);
				} else {
					this.sound.playRatchetTighten(isFinalSound);
				}
			},
			onComplete: (opMode) => {
				this.completeScrewMinigame(fx.id, opMode, lidLabel);
				window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
			},
			onClose: () => {
				this.closeScrewMinigame();
				window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
			},
		});
		this.modalLayer.appendChild(this.screwMinigamePanel.root);
		this.syncAllState();
	}

	private completeScrewMinigame(
		fixtureId: string,
		mode: ScrewMinigameEngineTypes.ScrewOperationMode,
		lidLabel: string,
	): void {
		const fx = this.fixtures.find((f) => f.id === fixtureId);
		this.closeScrewMinigame();
		if (!fx) return;

		if (mode === "loosen") {
			if (!fx.coverRemoved) {
				this.fixtures = this.fixtures.map((f) => (f.id === fx.id ? { ...f, coverRemoved: true } : f));
				this.inventory = InventoryManager.addItem(
					this.inventory,
					{
						kind: "lid",
						itemId: fx.subType,
						label: lidLabel,
						quantity: 1,
						wear: 0,
						lidFixtureId: fx.id,
					},
					() => this.nextUid("lid"),
				);
				this.onWorldMutated();
			}
		} else {
			if (fx.coverRemoved) {
				const lidItem =
					this.inventory.find((i) => i.kind === "lid" && i.lidFixtureId === fx.id) ??
					this.inventory.find((i) => i.kind === "lid" && i.itemId === fx.subType);
				if (!lidItem) {
					this.showWarningToast("No matching lid in inventory!");
					return;
				}
				const { items: nextInv } = InventoryManager.consumeOne(this.inventory, lidItem.uid);
				this.inventory = nextInv;
				this.fixtures = this.fixtures.map((f) => (f.id === fx.id ? { ...f, coverRemoved: false } : f));
				this.onWorldMutated();
			}
		}
	}

	private closeScrewMinigame(): void {
		this.screwMinigameTarget = null;
		if (this.screwMinigamePanel) {
			this.screwMinigamePanel.dispose();
			this.screwMinigamePanel = null;
		}
		this.syncAllState();
	}

	private openSaveLoad(): void {
		this.saveNotice = null;
		this.saveLoadOpen = true;
		if (!this.saveLoadPanel) {
			this.saveLoadPanel = new SaveLoadPanel({
				canSave: this.gameState === "playing" || this.gameState === "paused",
				slots: SaveGameManager.listSlots(),
				statusNotice: this.saveNotice,
				onSaveSlot: (slotId) => this.saveToSlot(slotId),
				onLoadSlot: (slotId) => this.loadFromSlot(slotId),
				onDeleteSlot: (slotId) => {
					SaveGameManager.deleteSlot(slotId);
					this.saveNotice = `Deleted ${slotId}.`;
					this.saveLoadPanel?.update({
						canSave: this.gameState === "playing" || this.gameState === "paused",
						slots: SaveGameManager.listSlots(),
						statusNotice: this.saveNotice,
					});
				},
				onClose: () => {
					this.closeSaveLoad();
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				},
			});
			this.modalLayer.appendChild(this.saveLoadPanel.root);
		} else {
			this.saveLoadPanel.update({
				canSave: this.gameState === "playing" || this.gameState === "paused",
				slots: SaveGameManager.listSlots(),
				statusNotice: this.saveNotice,
			});
			this.saveLoadPanel.bringToFront();
		}
		this.syncAllState();
	}

	private closeSaveLoad(): void {
		this.saveLoadOpen = false;
		if (this.saveLoadPanel) {
			this.saveLoadPanel.dispose();
			this.saveLoadPanel = null;
		}
		this.syncAllState();
	}

	private openCheats(): void {
		if (this.gameState === "title" || this.gameState === "gameover") return;
		this.cheatConsoleOpen = true;
		if (!this.cheatPanel) {
			this.cheatPanel = new CheatConsolePanel({
				godMode: this.godMode,
				history: this.cheatHistory,
				onExecuteCheat: this.handleExecuteCheat,
				onClose: () => {
					this.closeCheats();
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				},
			});
			this.modalLayer.appendChild(this.cheatPanel.root);
		} else {
			this.cheatPanel.update(this.godMode, this.cheatHistory);
			this.cheatPanel.bringToFront();
		}
		this.syncAllState();
	}

	private closeCheats(): void {
		this.cheatConsoleOpen = false;
		if (this.cheatPanel) {
			this.cheatPanel.dispose();
			this.cheatPanel = null;
		}
		this.syncAllState();
	}

	private openSettings(): void {
		this.settingsOpen = true;
		if (!this.settingsPanel) {
			this.settingsPanel = new SettingsPanel({
				wireColorConvention: this.wireColorConvention,
				onChangeWireColorConvention: (id) => {
					this.wireColorConvention = id;
					WireColorConventions.saveId(id);
					this.onWorldMutated();
				},
				graphicsSettings: this.graphicsSettings,
				onChangeGraphicsSettings: (next) => {
					this.graphicsSettings = next;
					GraphicsSettings.save(next);
					this.syncAllState();
				},
				onClose: () => {
					this.closeSettings();
					window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
				},
			});
			this.modalLayer.appendChild(this.settingsPanel.root);
		} else {
			this.settingsPanel.update({
				wireColorConvention: this.wireColorConvention,
				graphicsSettings: this.graphicsSettings,
			});
			this.settingsPanel.bringToFront();
		}
		this.syncAllState();
	}

	private closeSettings(): void {
		this.settingsOpen = false;
		if (this.settingsPanel) {
			this.settingsPanel.dispose();
			this.settingsPanel = null;
		}
		this.syncAllState();
	}

	private openDevEditor(): void {
		this.closeShop();
		this.closeSettings();
		this.closeSaveLoad();
		this.closeCheats();
		this.closeWiringCad();
		this.closeTagger();
		this.devEditorOpen = true;
		this.syncAllState();

		if (this.studioWindow) {
			this.studioWindow.setOpen(true, HouseLayout.getActiveHouseId());
			return;
		}
		if (this.studioLoading) return;
		this.studioLoading = true;
		void import("./ui/studio/DeveloperStudioWindow")
			.then(({ DeveloperStudioWindow }) => {
				this.studioLoading = false;
				if (this.disposed) return;
				const studio = new DeveloperStudioWindow({
					activeHouseId: HouseLayout.getActiveHouseId(),
					onHouseSaved: (bundle: HouseLoaderTypes.LoadedHouseBundle) => {
						HouseLayout.setActiveHouse(bundle.meta.id, bundle);
						GrandmaPathfinder.invalidateCache();
						this.houseRevision++;
						this.viewport?.reloadHouseBundle();
						this.syncAllState();
					},
					onPartSaved: () => {
						ElectricalCatalog.reloadRegistry();
						this.catalogRevision++;
						this.houseRevision++;
						this.viewport?.reloadHouseBundle();
						this.syncAllState();
					},
					onMissionSaved: () => {
						this.catalogRevision++;
						this.missionDef = MissionCatalog.getById(this.missionId);
						this.missionTasks = this.missionDef.tasks;
						this.onWorldMutated();
					},
					onRoutineSaved: () => {
						this.routineSystem.reloadRoutines();
					},
					onUiSaved: () => {
						this.uiManager.reloadMountedUis();
					},
					onBundleImported: () => {
						ElectricalCatalog.reloadRegistry();
						this.routineSystem.reloadRoutines();
						HouseLayout.setActiveHouse(HouseLayout.getActiveHouseId());
						GrandmaPathfinder.invalidateCache();
						this.catalogRevision++;
						this.houseRevision++;
						this.missionDef = MissionCatalog.getById(this.missionId);
						this.missionTasks = this.missionDef.tasks;
						this.viewport?.reloadHouseBundle();
						this.uiManager.reloadMountedUis();
						this.onWorldMutated();
					},
					onPlaytestMission: (targetMissionId: string) => {
						this.closeDevEditor();
						this.catalogRevision++;
						this.selectMission(targetMissionId);
						this.gameState = "playing";
						this.syncAllState();
						window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 40);
					},
					onClearCustomContent: () => {
						DeveloperContentStore.clearAllCustomContent();
						ElectricalCatalog.reloadRegistry();
						this.routineSystem.reloadRoutines();
						HouseLayout.setActiveHouse("house0");
						GrandmaPathfinder.invalidateCache();
						this.catalogRevision++;
						this.houseRevision++;
						this.missionDef = MissionCatalog.getById(this.missionId);
						this.missionTasks = this.missionDef.tasks;
						this.viewport?.reloadHouseBundle();
						this.viewport?.resetPlayerSpawn();
						this.uiManager.reloadMountedUis();
						this.onWorldMutated();
					},
					onClose: () => {
						this.closeDevEditor();
						if (this.gameState === "playing") {
							window.setTimeout(() => this.viewport?.requestPointerLockSafe(), 30);
						}
					},
					onExitToTitle: () => {
						this.closeDevEditor();
						this.returnToTitle();
					},
				});
				this.studioWindow = studio;
				this.studioLayer.appendChild(studio.root);
				studio.setOpen(this.devEditorOpen, HouseLayout.getActiveHouseId());
			})
			.catch((err) => {
				this.studioLoading = false;
				console.error("Failed to open Developer Studio:", err);
			});
	}

	private closeDevEditor(): void {
		this.devEditorOpen = false;
		this.studioWindow?.setOpen(false);
		this.syncAllState();
	}

	// =========================================================================
	// State Synchronization (Circuit, Viewport, Keybinds, Routine Signals)
	// =========================================================================

	private onWorldMutated(): void {
		this.recomputeCircuit();
		if (this.wiringFixtureId && this.wiringPanel) {
			const fx = this.fixtures.find((f) => f.id === this.wiringFixtureId);
			if (fx) {
				this.wiringPanel.update({
					fixture: fx,
					fixtures: this.fixtures,
					cables: this.cables,
					simResult: this.simResult,
					wireColorConvention: this.wireColorConvention,
				});
			}
		}
		this.syncAllState();
	}

	private syncAllState(): void {
		document.body.dataset.state = this.gameState;
		this.appRoot.dataset.state = this.gameState;

		if (this.gameState !== "playing" || this.hasAnyModalOpen() || this.altPointerUnlocked) {
			document.exitPointerLock?.();
		}

		KeybindManager.setRuntimeLayerEnabled("cutscene_override", this.cutsceneActive);
		if (!this.devEditorOpen) {
			if (this.wiringFixtureId) {
				KeybindManager.setActiveGroup("cad_wiring");
			} else if (
				this.shopOpen ||
				this.settingsOpen ||
				this.saveLoadOpen ||
				this.taggerTarget ||
				this.cheatConsoleOpen ||
				this.activeContextMessage
			) {
				KeybindManager.setActiveGroup("modal_ui");
			} else {
				KeybindManager.setActiveGroup("gameplay");
			}
		}

		if (this.shopPanel) {
			this.shopPanel.setCash(this.cash);
		}
		if (this.settingsPanel) {
			this.settingsPanel.update({
				wireColorConvention: this.wireColorConvention,
				graphicsSettings: this.graphicsSettings,
			});
		}

		this.syncViewportState();
		this.syncRoutineSignals();
	}

	private syncViewportState(): void {
		const selItem = this.inventory.find((i) => i.uid === this.selectedInventoryUid) ?? null;
		this.viewport?.syncExternalState({
			gameState: this.gameState,
			overlayOpen: this.hasAnyModalOpen(),
			tool: this.tool,
			timeOfDay: this.timeOfDay,
			selectedInventoryItem: selItem,
			fixtures: this.fixtures,
			cables: this.cables,
			simResult: this.simResult,
			draftCablePoints: this.draftCable?.points ?? [],
			headlampOn: this.headlampOn,
			cutsceneActive: this.cutsceneActive,
			grandmaShocked: this.grandmaShocked,
			graphicsSettings: this.graphicsSettings,
			houseRevision: this.houseRevision,
			routineSignals: this.routineSignals,
			scopedRoutineSignals: this.scopedRoutineSignals,
		});
	}

	private syncCrosshairSignals(): void {
		const hasTarget = Boolean(this.crosshair.label || this.crosshair.warning || this.crosshair.meterReadout);
		const targetText = this.crosshair.label || "";
		const statusText =
			this.crosshair.warning ||
			this.crosshair.meterReadout ||
			this.crosshair.subLabel ||
			this.crosshair.interactLabel ||
			"";
		this.routineSystem.batchSetSignals({
			hasCrosshairTarget: hasTarget,
			crosshairTarget: targetText,
			crosshairStatus: statusText,
		});
	}

	private syncRoutineSignals(): void {
		const missions = MissionCatalog.getAll();
		const mKey = `${this.catalogRevision}:${this.missionId}:${missions.map((m) => `${m.missionId}:${m.title}:${m.startingCash}`).join("|")}`;
		if (mKey !== this.lastMissionsJsonKey) {
			this.lastMissionsJsonKey = mKey;
			this.lastMissionsJson = JSON.stringify(
				missions.map((m) => ({
					id: m.missionId,
					title: m.title,
					subtitle: `$${m.startingCash} · ${m.tasks.length} tasks`,
					icon: "folder",
					active: m.missionId === this.missionId,
				})),
			);
		}

		const tKey = this.taskStatuses
			.map((t) => `${t.taskId}:${t.completed ? 1 : 0}:${t.reason ?? ""}`)
			.join("|");
		if (tKey !== this.lastTasksJsonKey) {
			this.lastTasksJsonKey = tKey;
			this.lastTasksJson = JSON.stringify(
				this.missionTasks.map((task) => {
					const st = this.taskStatuses.find((s) => s.taskId === task.id);
					return {
						id: task.id,
						title: task.title,
						subtitle: st?.completed ? "Verified" : st?.reason ?? task.description,
						badge: st?.completed ? "OK" : "TODO",
						done: Boolean(st?.completed),
					};
				}),
			);
		}

		const iKey = `${this.selectedInventoryUid ?? ""}|${this.inventory
			.map((i) => `${i.uid}:${i.label}:${i.quantity.toFixed(1)}`)
			.join("|")}`;
		if (iKey !== this.lastInventoryJsonKey) {
			this.lastInventoryJsonKey = iKey;
			this.lastInventoryJson = JSON.stringify(
				this.inventory.map((i) => ({
					id: i.uid,
					title: i.label,
					subtitle: i.kind === "cable" ? `${i.quantity.toFixed(1)} m reel` : `Qty: ${i.quantity}`,
					badge: i.kind === "cable" ? `${i.quantity.toFixed(0)}m` : `x${i.quantity}`,
					active: i.uid === this.selectedInventoryUid,
				})),
			);
		}

		let totalA = 0;
		for (const ls of Object.values(this.simResult.lamps)) totalA += ls.currentA;
		for (const ap of Object.values(this.simResult.appliances)) totalA += ap.currentA;

		const uiGameState = this.cutsceneActive
			? "cutscene"
			: this.gameState === "gameover" && this.outcomeResult?.victory
				? "victory"
				: this.gameState;

		const doneCount = this.taskStatuses.filter((t) => t.completed).length;

		this.routineSystem.batchSetSignals({
			gameState: uiGameState,
			wiringConventionLabel: WireColorConventions.getPreset(this.wireColorConvention).name,
			missionsJson: this.lastMissionsJson,
			missionsCount: missions.length,
			selectedMissionId: this.missionId,
			selectedMissionTitle: this.missionDef.title,
			selectedMissionCash: this.missionDef.startingCash,
			selectedMissionDesc: this.missionDef.subtitle || this.missionDef.title,
			selectedMissionHouse: this.missionDef.houseId ?? "house0",
			selectedMissionTaskCount: this.missionTasks.length,
			tasksDone: doneCount,
			tasksTotal: this.missionTasks.length,
			tasksJson: this.lastTasksJson,
			inventoryCount: this.inventory.length,
			inventoryJson: this.lastInventoryJson,
			room: this.room,
			mainsOn: this.mainsBreakerOn,
			totalWatts: Number(this.simResult.totalLoadWatts.toFixed(0)),
			totalAmps: Number(totalA.toFixed(2)),
			cash: Number(this.cash.toFixed(2)),
			timeOfDayLabel: this.timeOfDay === "day" ? "Daylight" : "3:00 AM",
			hasActiveHint: Boolean(this.activeHint),
			activeHint: this.activeHint?.message ?? "",
			grandmaCommentary: this.grandmaDialogue,
			hasContextMessage: Boolean(this.activeContextMessage),
			ctxMsgTitle: this.activeContextMessage?.title ?? "",
			ctxMsgBody: this.activeContextMessage?.message ?? "",
			ctxMsgBtn: this.activeContextMessage?.buttonLabel ?? "OK",
			endTitle: this.outcomeResult?.victory ? "Grandma Passed!" : "Inspection Failed",
			endSummary: this.outcomeResult?.reason ?? "",
			tool: mapViewportToolToUiSignal(this.tool),
			headlampOn: this.headlampOn,
			audioEnabled: !this.muted,
		});
		this.syncCrosshairSignals();
	}

	public dispose(): void {
		this.disposed = true;
		window.removeEventListener("keydown", this.keydownHandler);
		for (const id of this.fadeTimers) window.clearTimeout(id);
		this.fadeTimers = [];
		if (this.hintTimer !== null) {
			window.clearTimeout(this.hintTimer);
			this.hintTimer = null;
		}
		this.routineSystem.disposePendingWaits();
		this.closeAllModals();
		this.studioWindow?.dispose();
		this.studioWindow = null;
		this.uiManager.dispose();
		this.dialogViewspace.dispose();
		this.viewport?.dispose();
		this.viewport = null;
		this.appRoot.remove();
	}
}
