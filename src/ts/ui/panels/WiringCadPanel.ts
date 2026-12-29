import { KeybindManager } from "../../input/KeybindManager";
import { CircuitSolver } from "../../simulation/CircuitSolver";
import { CircuitSolverTypes } from "../../simulation/CircuitSolverTypes";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { ElectricalCatalogTypes } from "../../simulation/ElectricalCatalogTypes";
import { WireColorConventions } from "../../simulation/WireColorConventions";
import { DomBuilder } from "../core/DomBuilder";

export interface WiringCadPanelOptions {
	fixture: ElectricalCatalogTypes.PlacedFixture;
	fixtures: ElectricalCatalogTypes.PlacedFixture[];
	cables: ElectricalCatalogTypes.PlacedCable[];
	simResult: CircuitSolverTypes.CircuitSimulationResult;
	wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
	onConnectNodes: (nodeA: string, nodeB: string) => void;
	onDisconnectNodes: (nodeA: string, nodeB: string) => void;
	onUpdateCableTag: (cableId: string, tag: string) => void;
	onProbeBeep: () => void;
	onLiveWireShock: (voltageV: number, detail: string) => void;
	onClose: () => void;
}

interface CadPin {
	nodeId: string;
	kind: "core" | "term";
	label: string;
	subLabel: string;
	x: number;
	y: number;
	primaryHex: string;
	stripeHex?: string;
	voltageV: number;
	currentA: number;
	resistanceOhm?: number;
	cableId?: string;
	coreIndex?: number;
	terminalId?: string;
	connectedCount: number;
}

interface CadWireLink {
	id: string;
	from: string;
	to: string;
	kind: "core_to_term" | "core_splice" | "term_jumper";
	primaryHex: string;
	stripeHex?: string;
	label: string;
}

interface CableVisualGroup {
	cable: ElectricalCatalogTypes.PlacedCable;
	index: number;
	displayName: string;
	peerLabel: string;
	accentHex: string;
	boxY: number;
	boxHeight: number;
	pins: CadPin[];
}

const SVG_NS = "http://www.w3.org/2000/svg";
const CABLE_GROUP_ACCENTS = ["#d97706", "#0284c7", "#059669", "#7c3aed", "#e11d48", "#65a30d"];

function svgEl<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number | undefined> = {},
	text?: string,
): SVGElementTagNameMap[K] {
	const el = document.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (v !== undefined) el.setAttribute(k, String(v));
	}
	if (text !== undefined) el.textContent = text;
	return el;
}

function getFixtureShortName(fx: ElectricalCatalogTypes.PlacedFixture | undefined): string {
	if (!fx) return "Fixture";
	if (fx.kind === "breaker") return "Main Breaker";
	if (fx.kind === "switch") {
		const def = ElectricalCatalog.SWITCHES[fx.subType as ElectricalCatalogTypes.SwitchTypeId];
		return `${def?.codeName ?? fx.subType} (${fx.room})`;
	}
	if (fx.kind === "outlet") {
		const def = ElectricalCatalog.OUTLETS[fx.subType as ElectricalCatalogTypes.OutletTypeId];
		return `${def?.name ?? fx.subType} (${fx.room})`;
	}
	if (fx.kind === "appliance") {
		const def = ElectricalCatalog.APPLIANCES[fx.subType as ElectricalCatalogTypes.ApplianceTypeId];
		return `${def?.name ?? fx.subType} (${fx.room})`;
	}
	const def = ElectricalCatalog.LAMP_BASES[fx.subType as ElectricalCatalogTypes.LampBaseTypeId];
	return `${def?.name ?? fx.subType} (${fx.room})`;
}

function getFixtureTitle(fixture: ElectricalCatalogTypes.PlacedFixture): string {
	if (fixture.kind === "breaker") return "Main Breaker Distribution Panel";
	if (fixture.kind === "switch") {
		return ElectricalCatalog.SWITCHES[fixture.subType as ElectricalCatalogTypes.SwitchTypeId]?.name ?? fixture.subType;
	}
	if (fixture.kind === "outlet") {
		return ElectricalCatalog.OUTLETS[fixture.subType as ElectricalCatalogTypes.OutletTypeId]?.name ?? fixture.subType;
	}
	if (fixture.kind === "appliance") {
		return ElectricalCatalog.APPLIANCES[fixture.subType as ElectricalCatalogTypes.ApplianceTypeId]?.name ?? fixture.subType;
	}
	return ElectricalCatalog.LAMP_BASES[fixture.subType as ElectricalCatalogTypes.LampBaseTypeId]?.name ?? fixture.subType;
}

export class WiringCadPanel {
	public readonly root: HTMLElement;
	private opts: WiringCadPanelOptions;
	private cadTool: "wire" | "probe" = "wire";
	private zoom = 1;
	private pendingSourceId: string | null = null;
	private hoveredPinId: string | null = null;
	private hoveredWireId: string | null = null;
	private probeReadout: { nodeId: string; label: string; voltageV: number } | null = null;
	private editingTagCableId: string | null = null;
	private tagDraft = "";

	private titleEl: HTMLElement;
	private safetyBadgeEl: HTMLElement;
	private wireToolBtn: HTMLButtonElement;
	private probeToolBtn: HTMLButtonElement;
	private zoomResetBtn: HTMLButtonElement;
	private cancelPendingBtn: HTMLButtonElement;
	private canvasHost: HTMLElement;
	private svgWrap: HTMLElement;
	private svgElNode: SVGSVGElement;
	private rubberBandPath: SVGPathElement | null = null;
	private asideEl: HTMLElement;
	private emptyBannerEl: HTMLElement;

	private currentSvgWidth = 980;
	private currentSvgHeight = 620;
	private currentPinMap = new Map<string, CadPin>();
	private readonly onKeyDown: (e: KeyboardEvent) => void;

	constructor(opts: WiringCadPanelOptions) {
		this.opts = opts;

		this.titleEl = DomBuilder.el("span", {
			className: "aqua-titlebar-text",
			text: `CAD Schematic — ${getFixtureTitle(opts.fixture)} (${opts.fixture.room})`,
		});

		this.wireToolBtn = DomBuilder.createAquaButton({
			label: "Wire / Splice [W]",
			variant: "segmented",
			size: "sm",
			onClick: () => {
				this.cadTool = "wire";
				this.syncHeaderControls();
				this.renderAll();
			},
		});
		this.wireToolBtn.dataset.cadTool = "wire";

		this.probeToolBtn = DomBuilder.createAquaButton({
			label: "Voltage Probe [V]",
			variant: "segmented",
			size: "sm",
			onClick: () => {
				this.pendingSourceId = null;
				this.cadTool = "probe";
				this.syncHeaderControls();
				this.renderAll();
			},
		});
		this.probeToolBtn.dataset.cadTool = "probe";

		this.zoomResetBtn = DomBuilder.createAquaButton({
			label: "100%",
			variant: "silver",
			size: "sm",
			title: "Reset Zoom",
			onClick: () => {
				this.zoom = 1;
				this.applyZoom();
			},
		});

		this.cancelPendingBtn = DomBuilder.createAquaButton({
			label: "Cancel Wire",
			variant: "danger",
			size: "sm",
			onClick: () => {
				this.pendingSourceId = null;
				this.renderAll();
			},
		});
		this.cancelPendingBtn.hidden = true;

		this.safetyBadgeEl = DomBuilder.el("span", { className: "aqua-text-badge ml-auto" });

		const titleBar = DomBuilder.el(
			"div",
			{ className: "aqua-titlebar" },
			DomBuilder.createTrafficLights(opts.onClose, "Close CAD Editor"),
			DomBuilder.el("div", { className: "aqua-titlebar-title" }, this.titleEl),
			DomBuilder.createAquaButton({
				label: "Done [Esc]",
				variant: "primary",
				size: "xs",
				testId: "cad-done-btn",
				onClick: opts.onClose,
			}),
		);

		const toolbar = DomBuilder.el(
			"div",
			{ className: "aqua-toolbar" },
			this.wireToolBtn,
			this.probeToolBtn,
			DomBuilder.el("div", { className: "aqua-divider-v" }),
			DomBuilder.createAquaButton({
				label: "-",
				variant: "silver",
				size: "sm",
				title: "Zoom Out",
				onClick: () => {
					this.zoom = Math.max(0.75, Number((this.zoom - 0.15).toFixed(2)));
					this.applyZoom();
				},
			}),
			this.zoomResetBtn,
			DomBuilder.createAquaButton({
				label: "+",
				variant: "silver",
				size: "sm",
				title: "Zoom In",
				onClick: () => {
					this.zoom = Math.min(1.6, Number((this.zoom + 0.15).toFixed(2)));
					this.applyZoom();
				},
			}),
			this.cancelPendingBtn,
			this.safetyBadgeEl,
		);

		this.emptyBannerEl = DomBuilder.el("div", {
			className: "aqua-inset mb-2 px-3 py-1.5 text-[11px] font-medium text-[#b45309]",
			hidden: true,
			text: "No external cables routed to this fixture yet — you can still jump internal terminals or equip Cable Reel outside.",
		});

		this.svgElNode = document.createElementNS(SVG_NS, "svg");
		this.svgElNode.setAttribute("class", "block h-auto w-full cursor-default");
		this.svgElNode.addEventListener("mousemove", (ev) => {
			if (!this.pendingSourceId || !this.rubberBandPath) return;
			const pin = this.currentPinMap.get(this.pendingSourceId);
			if (!pin) return;
			const pt = this.toSvgCoords(ev.clientX, ev.clientY);
			if (!pt) return;
			const midX = (pin.x + pt.x) * 0.5;
			this.rubberBandPath.setAttribute("d", `M ${pin.x} ${pin.y} L ${midX} ${pin.y} L ${midX} ${pt.y} L ${pt.x} ${pt.y}`);
		});
		this.svgElNode.addEventListener("click", (ev) => {
			if (ev.target === this.svgElNode || (ev.target as SVGElement).dataset.cadBg === "true") {
				if (this.pendingSourceId) {
					this.pendingSourceId = null;
					this.renderAll();
				}
			}
		});

		this.svgWrap = DomBuilder.el(
			"div",
			{
				className: "mx-auto overflow-hidden rounded-lg border border-[#3a4e6b] shadow-lg",
			},
			this.svgElNode,
		);

		this.canvasHost = DomBuilder.el(
			"div",
			{
				className: "relative flex-1 overflow-auto bg-[#0b131f] p-3 aqua-scroll",
			},
			this.emptyBannerEl,
			this.svgWrap,
		);
		this.canvasHost.addEventListener("contextmenu", (ev) => {
			ev.preventDefault();
			if (this.pendingSourceId) {
				this.pendingSourceId = null;
				this.renderAll();
			}
		});

		this.asideEl = DomBuilder.el("aside", {
			className: "aqua-sidebar flex w-[360px] shrink-0 flex-col gap-2.5 overflow-y-auto p-3 aqua-scroll",
		});

		const workspace = DomBuilder.el(
			"div",
			{ className: "flex min-h-0 flex-1 overflow-hidden" },
			this.canvasHost,
			this.asideEl,
		);

		const statusBar = DomBuilder.el("div", {
			className: "aqua-statusbar",
			text: `${WireColorConventions.getPreset(opts.wireColorConvention).summary} · Click any two pins to link or splice`,
		});

		const win = DomBuilder.el(
			"div",
			{
				className: "aqua-window w-full h-full",
			},
			titleBar,
			toolbar,
			workspace,
			statusBar,
		);

		this.root = DomBuilder.el(
			"div",
			{
				className: "fixed inset-0 z-50 flex flex-col p-2 bg-black/55 select-none",
				role: "dialog",
				ariaLabel: "Full-Screen CAD Connection Editor",
				attrs: { "aria-modal": "true" },
			},
			win,
		);

		this.onKeyDown = (e: KeyboardEvent) => {
			if (this.editingTagCableId) return;
			const match = KeybindManager.resolveEvent(e, { groupId: "cad_wiring" });
			if (match) {
				const act = match.binding.action;
				if (act === "cad_tool_wire") {
					e.preventDefault();
					e.stopImmediatePropagation();
					this.cadTool = "wire";
					this.renderAll();
					return;
				}
				if (act === "cad_tool_probe") {
					e.preventDefault();
					e.stopImmediatePropagation();
					this.pendingSourceId = null;
					this.cadTool = "probe";
					this.renderAll();
					return;
				}
				if (act === "cad_zoom_in") {
					e.preventDefault();
					e.stopImmediatePropagation();
					this.zoom = Math.min(1.6, Number((this.zoom + 0.15).toFixed(2)));
					this.applyZoom();
					return;
				}
				if (act === "cad_zoom_out") {
					e.preventDefault();
					e.stopImmediatePropagation();
					this.zoom = Math.max(0.75, Number((this.zoom - 0.15).toFixed(2)));
					this.applyZoom();
					return;
				}
				if (act === "cad_cancel_or_close") {
					e.preventDefault();
					e.stopImmediatePropagation();
					if (this.pendingSourceId) {
						this.pendingSourceId = null;
						this.renderAll();
					} else {
						this.opts.onClose();
					}
					return;
				}
			}
			if (e.code === "KeyV") {
				this.pendingSourceId = null;
				this.cadTool = "probe";
				this.renderAll();
			} else if (e.code === "KeyW") {
				this.cadTool = "wire";
				this.renderAll();
			}
		};
		window.addEventListener("keydown", this.onKeyDown, true);

		this.renderAll();
	}

	public update(params: {
		fixture: ElectricalCatalogTypes.PlacedFixture;
		fixtures: ElectricalCatalogTypes.PlacedFixture[];
		cables: ElectricalCatalogTypes.PlacedCable[];
		simResult: CircuitSolverTypes.CircuitSimulationResult;
		wireColorConvention: ElectricalCatalogTypes.WireColorConventionId;
	}): void {
		this.opts = { ...this.opts, ...params };
		DomBuilder.setText(
			this.titleEl,
			`CAD Schematic — ${getFixtureTitle(params.fixture)} (${params.fixture.room})`,
		);
		this.renderAll();
	}

	private applyZoom(): void {
		this.svgWrap.style.width = this.zoom === 1 ? "100%" : `${Math.round(this.currentSvgWidth * this.zoom)}px`;
		this.svgWrap.style.maxWidth = this.zoom === 1 ? `${this.currentSvgWidth}px` : "none";
		const span = this.zoomResetBtn.querySelector("span");
		if (span) DomBuilder.setText(span, `${Math.round(this.zoom * 100)}%`);
	}

	private syncHeaderControls(): void {
		this.wireToolBtn.classList.toggle("is-active", this.cadTool === "wire");
		this.probeToolBtn.classList.toggle("is-active", this.cadTool === "probe");
		this.cancelPendingBtn.hidden = !this.pendingSourceId;
		this.svgElNode.style.cursor = this.cadTool === "probe" ? "crosshair" : "default";
	}

	private toSvgCoords(clientX: number, clientY: number): { x: number; y: number } | null {
		const rect = this.svgElNode.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return null;
		return {
			x: ((clientX - rect.left) / rect.width) * this.currentSvgWidth,
			y: ((clientY - rect.top) / rect.height) * this.currentSvgHeight,
		};
	}

	private checkLiveShockOnEdit(nodeA: string, nodeB?: string): boolean {
		const { simResult, fixture, onLiveWireShock } = this.opts;
		const vA = CircuitSolver.getNodeVoltage(simResult, fixture.id, nodeA);
		const vB = nodeB ? CircuitSolver.getNodeVoltage(simResult, fixture.id, nodeB) : 0;
		const peakV = Math.max(vA, vB);
		if (peakV > 45) {
			onLiveWireShock(
				peakV,
				`You manipulated energized ${peakV.toFixed(0)}V AC conductors inside ${getFixtureTitle(fixture)} without isolating the Main Breaker first!`,
			);
			return true;
		}
		return false;
	}

	private handlePinClick(pin: CadPin): void {
		if (this.cadTool === "probe") {
			this.probeReadout = {
				nodeId: pin.nodeId,
				label: `${pin.subLabel} · ${pin.label}`,
				voltageV: pin.voltageV,
			};
			this.opts.onProbeBeep();
			this.renderAsideOnly();
			return;
		}

		if (!this.pendingSourceId) {
			if (this.checkLiveShockOnEdit(pin.nodeId)) return;
			this.pendingSourceId = pin.nodeId;
			this.renderAll();
			return;
		}

		if (this.pendingSourceId === pin.nodeId) {
			this.pendingSourceId = null;
			this.renderAll();
			return;
		}

		if (this.checkLiveShockOnEdit(this.pendingSourceId, pin.nodeId)) {
			this.pendingSourceId = null;
			this.renderAll();
			return;
		}

		this.opts.onConnectNodes(this.pendingSourceId, pin.nodeId);
		this.pendingSourceId = null;
		this.renderAll();
	}

	private handleDetachLink(link: CadWireLink): void {
		if (this.cadTool === "probe") return;
		if (this.checkLiveShockOnEdit(link.from, link.to)) return;
		this.opts.onDisconnectNodes(link.from, link.to);
	}

	private computeSchematicData() {
		const { fixture, fixtures, cables, simResult, wireColorConvention } = this.opts;
		const terminals = ElectricalCatalog.getTerminalsForFixture(fixture);
		const attachedCables = cables.filter(
			(c) => c.start.fixtureId === fixture.id || c.end.fixtureId === fixture.id,
		);

		const links: CadWireLink[] = [];
		const seenPairs = new Set<string>();
		const pushLink = (
			a: string,
			b: string,
			kind: CadWireLink["kind"],
			primaryHex: string,
			stripeHex: string | undefined,
			label: string,
		) => {
			const normKey = a < b ? `${a}<->${b}` : `${b}<->${a}`;
			if (seenPairs.has(normKey)) return;
			seenPairs.add(normKey);
			links.push({ id: normKey, from: a, to: b, kind, primaryHex, stripeHex, label });
		};

		for (const cable of attachedCables) {
			for (let c = 0; c < cable.spec.coreCount; c++) {
				const termId = cable.coreConnections[`${fixture.id}:${c}`];
				if (!termId) continue;
				const sw = WireColorConventions.getCoreSwatch(wireColorConvention, cable.spec.coreCount, c);
				pushLink(
					`core:${cable.id}:${c}`,
					`term:${termId}`,
					"core_to_term",
					sw.primaryHex,
					sw.stripeHex,
					`${sw.role} -> ${termId}`,
				);
			}
		}

		for (const ic of fixture.internalConnections ?? []) {
			const isCoreA = ic.from.startsWith("core:");
			const isCoreB = ic.to.startsWith("core:");
			let primaryHex = "#f59e0b";
			let stripeHex: string | undefined;
			const coreToken = isCoreA ? ic.from : isCoreB ? ic.to : null;
			if (coreToken) {
				const [, cabId, idxStr] = coreToken.split(":");
				const cab = attachedCables.find((c) => c.id === cabId);
				if (cab) {
					const sw = WireColorConventions.getCoreSwatch(
						wireColorConvention,
						cab.spec.coreCount,
						Number(idxStr),
					);
					primaryHex = sw.primaryHex;
					stripeHex = sw.stripeHex;
				}
			}
			const kind: CadWireLink["kind"] =
				isCoreA && isCoreB ? "core_splice" : !isCoreA && !isCoreB ? "term_jumper" : "core_to_term";
			pushLink(ic.from, ic.to, kind, primaryHex, stripeHex, `${ic.from} <-> ${ic.to}`);
		}

		const connectionCounts = new Map<string, number>();
		for (const l of links) {
			connectionCounts.set(l.from, (connectionCounts.get(l.from) ?? 0) + 1);
			connectionCounts.set(l.to, (connectionCounts.get(l.to) ?? 0) + 1);
		}

		const cableGroups: CableVisualGroup[] = [];
		const pinMap = new Map<string, CadPin>();
		let cursorY = 48;

		attachedCables.forEach((cable, idx) => {
			const otherFixtureId = cable.start.fixtureId === fixture.id ? cable.end.fixtureId : cable.start.fixtureId;
			const peerFx = fixtures.find((f) => f.id === otherFixtureId);
			const peerLabel = `${cable.start.fixtureId === fixture.id ? "To" : "From"} ${getFixtureShortName(peerFx)}`;
			const displayName = cable.tag && cable.tag.trim().length > 0 ? cable.tag.trim() : `Cable #${idx + 1}`;
			const accentHex = CABLE_GROUP_ACCENTS[idx % CABLE_GROUP_ACCENTS.length];
			const headerH = 54;
			const coreStep = 40;
			const boxHeight = headerH + cable.spec.coreCount * coreStep + 18;
			const groupPins: CadPin[] = [];

			for (let c = 0; c < cable.spec.coreCount; c++) {
				const sw = WireColorConventions.getCoreSwatch(wireColorConvention, cable.spec.coreCount, c);
				const nodeId = `core:${cable.id}:${c}`;
				const runtime = cable.cores[c];
				const voltageV = CircuitSolver.getNodeVoltage(simResult, fixture.id, nodeId);
				const pin: CadPin = {
					nodeId,
					kind: "core",
					label: `${sw.role} (${sw.label})`,
					subLabel: displayName,
					x: 376,
					y: cursorY + headerH + 22 + c * coreStep,
					primaryHex: sw.primaryHex,
					stripeHex: sw.stripeHex,
					voltageV,
					currentA: runtime?.currentA ?? 0,
					resistanceOhm: runtime?.resistanceOhm ?? cable.resistancePerCoreOhm,
					cableId: cable.id,
					coreIndex: c,
					connectedCount: connectionCounts.get(nodeId) ?? 0,
				};
				groupPins.push(pin);
				pinMap.set(nodeId, pin);
			}

			cableGroups.push({
				cable,
				index: idx,
				displayName,
				peerLabel,
				accentHex,
				boxY: cursorY,
				boxHeight,
				pins: groupPins,
			});
			cursorY += boxHeight + 24;
		});

		const svgHeight = Math.max(620, cursorY + 40);
		const blockHeight = 360;
		const blockTop = Math.max(60, Math.round((svgHeight - blockHeight) / 2));

		const termPins: CadPin[] = terminals.map((term) => {
			const nodeId = `term:${term.id}`;
			const voltageV = CircuitSolver.getNodeVoltage(simResult, fixture.id, nodeId);
			const tx = Math.round(625 + (term.uiX - 95) * 1.42);
			const ty = Math.round(blockTop + 72 + (term.uiY - 75) * 1.45);
			const pin: CadPin = {
				nodeId,
				kind: "term",
				label: term.label,
				subLabel: term.roleHint.toUpperCase(),
				x: tx,
				y: ty,
				primaryHex:
					term.roleHint === "earth" ? "#22c55e" : term.roleHint === "neutral" ? "#38bdf8" : "#f59e0b",
				voltageV,
				currentA: 0,
				terminalId: term.id,
				connectedCount: connectionCounts.get(nodeId) ?? 0,
			};
			pinMap.set(nodeId, pin);
			return pin;
		});

		return {
			attachedCables,
			links,
			cableGroups,
			termPins,
			pinMap,
			svgWidth: 980,
			svgHeight,
			blockTop,
			blockHeight,
		};
	}

	private cachedData: ReturnType<WiringCadPanel["computeSchematicData"]> | null = null;

	private renderAll(): void {
		this.cachedData = this.computeSchematicData();
		const data = this.cachedData;
		this.currentSvgWidth = data.svgWidth;
		this.currentSvgHeight = data.svgHeight;
		this.currentPinMap = data.pinMap;

		let maxV = 0;
		for (const p of data.pinMap.values()) {
			if (p.voltageV > maxV) maxV = p.voltageV;
		}
		if (maxV > 45) {
			DomBuilder.setText(this.safetyBadgeEl, `LIVE ${maxV.toFixed(0)}V AC`);
			this.safetyBadgeEl.style.background = "#fee2e2";
			this.safetyBadgeEl.style.borderColor = "#ef4444";
			this.safetyBadgeEl.style.color = "#991b1b";
		} else {
			DomBuilder.setText(this.safetyBadgeEl, "ISOLATED (0V)");
			this.safetyBadgeEl.style.background = "#dcfce7";
			this.safetyBadgeEl.style.borderColor = "#22c55e";
			this.safetyBadgeEl.style.color = "#166534";
		}

		this.emptyBannerEl.hidden = data.attachedCables.length > 0;
		this.syncHeaderControls();
		this.applyZoom();
		this.renderSvg(data);
		this.renderAside(data);
	}

	private renderAsideOnly(): void {
		if (!this.cachedData) return;
		this.renderAside(this.cachedData);
	}

	private renderSvg(data: ReturnType<WiringCadPanel["computeSchematicData"]>): void {
		const { fixture } = this.opts;
		this.svgElNode.setAttribute("viewBox", `0 0 ${data.svgWidth} ${data.svgHeight}`);
		const frag = document.createDocumentFragment();

		const defs = svgEl("defs");
		const minorPat = svgEl("pattern", { id: "cad-grid-minor", width: 20, height: 20, patternUnits: "userSpaceOnUse" });
		minorPat.appendChild(svgEl("path", { d: "M 20 0 L 0 0 0 20", fill: "none", stroke: "#132238", "stroke-width": 0.8 }));
		defs.appendChild(minorPat);

		const majorPat = svgEl("pattern", { id: "cad-grid-major", width: 100, height: 100, patternUnits: "userSpaceOnUse" });
		majorPat.appendChild(svgEl("rect", { width: 100, height: 100, fill: "url(#cad-grid-minor)" }));
		majorPat.appendChild(svgEl("path", { d: "M 100 0 L 0 0 0 100", fill: "none", stroke: "#1f3554", "stroke-width": 1.2 }));
		defs.appendChild(majorPat);

		const seenStripes = new Set<string>();
		for (const p of data.pinMap.values()) {
			if (!p.stripeHex) continue;
			const key = `${p.primaryHex}_${p.stripeHex}`.replace(/#/g, "");
			if (seenStripes.has(key)) continue;
			seenStripes.add(key);
			const pat = svgEl("pattern", {
				id: `stripe_${key}`,
				width: 12,
				height: 12,
				patternTransform: "rotate(45 0 0)",
				patternUnits: "userSpaceOnUse",
			});
			pat.appendChild(svgEl("rect", { width: 6, height: 12, fill: p.primaryHex }));
			pat.appendChild(svgEl("rect", { x: 6, width: 6, height: 12, fill: p.stripeHex }));
			defs.appendChild(pat);
		}
		frag.appendChild(defs);

		const getPaint = (primaryHex: string, stripeHex?: string) =>
			stripeHex ? `url(#stripe_${`${primaryHex}_${stripeHex}`.replace(/#/g, "")})` : primaryHex;

		frag.appendChild(svgEl("rect", { width: data.svgWidth, height: data.svgHeight, fill: "#091320", "data-cad-bg": "true" }));
		frag.appendChild(svgEl("rect", { width: data.svgWidth, height: data.svgHeight, fill: "url(#cad-grid-major)", "data-cad-bg": "true" }));

		frag.appendChild(svgEl("text", { x: 36, y: 26, fill: "#6a8db8", "font-size": 11, "font-family": "monospace", "font-weight": 700 }, "CABLE HARNESSES"));
		frag.appendChild(svgEl("text", { x: 415, y: 26, fill: "#6a8db8", "font-size": 11, "font-family": "monospace", "font-weight": 700 }, "CAD SPLICE & ROUTING BUS"));
		frag.appendChild(svgEl("text", { x: 615, y: 26, fill: "#6a8db8", "font-size": 11, "font-family": "monospace", "font-weight": 700 }, "FIXTURE CHASSIS & TERMINALS"));

		for (const grp of data.cableGroups) {
			const g = svgEl("g");
			g.appendChild(
				svgEl("rect", {
					x: 36,
					y: grp.boxY,
					width: 340,
					height: grp.boxHeight,
					rx: 8,
					fill: "#0e1928",
					stroke: grp.accentHex,
					"stroke-opacity": 0.75,
					"stroke-width": 1.6,
				}),
			);
			g.appendChild(svgEl("rect", { x: 36, y: grp.boxY, width: 7, height: grp.boxHeight, rx: 2, fill: grp.accentHex }));
			const label = grp.displayName.length > 32 ? `${grp.displayName.slice(0, 31)}…` : grp.displayName;
			g.appendChild(svgEl("text", { x: 54, y: grp.boxY + 21, fill: "#fef3c7", "font-size": 13, "font-weight": 700 }, label));
			g.appendChild(svgEl("text", { x: 54, y: grp.boxY + 38, fill: "#94a3b8", "font-size": 10.5, "font-family": "monospace" }, `${grp.peerLabel} · ${grp.cable.lengthMeters.toFixed(1)}m`));
			frag.appendChild(g);
		}

		frag.appendChild(svgEl("rect", { x: 565, y: data.blockTop, width: 380, height: data.blockHeight, rx: 12, fill: "#111b2a", stroke: "#3b5375", "stroke-width": 2 }));
		frag.appendChild(svgEl("rect", { x: 565, y: data.blockTop, width: 380, height: 34, rx: 12, fill: "#18273c" }));
		frag.appendChild(
			svgEl(
				"text",
				{ x: 755, y: data.blockTop + 22, "text-anchor": "middle", fill: "#bae6fd", "font-size": 12, "font-family": "monospace", "font-weight": 700 },
				`TERMINAL BLOCK · ${fixture.id.toUpperCase()}`,
			),
		);

		data.links.forEach((link, idx) => {
			const pA = data.pinMap.get(link.from);
			const pB = data.pinMap.get(link.to);
			if (!pA || !pB) return;

			let d = "";
			const wagoDots: Array<{ x: number; y: number }> = [];
			if (link.kind === "core_splice") {
				const laneX = 432 + (idx % 8) * 14;
				d = `M ${pA.x + 12} ${pA.y} L ${laneX} ${pA.y} L ${laneX} ${pB.y} L ${pB.x + 12} ${pB.y}`;
				wagoDots.push({ x: laneX, y: (pA.y + pB.y) * 0.5 });
			} else if (link.kind === "term_jumper") {
				const rightLaneX = Math.max(pA.x, pB.x) + 42 + (idx % 6) * 12;
				d = `M ${pA.x + 14} ${pA.y} L ${rightLaneX} ${pA.y} L ${rightLaneX} ${pB.y} L ${pB.x + 14} ${pB.y}`;
			} else {
				const leftPin = pA.x <= pB.x ? pA : pB;
				const rightPin = pA.x <= pB.x ? pB : pA;
				const busX = 468 + ((idx * 17) % 165);
				d = `M ${leftPin.x + 12} ${leftPin.y} L ${busX} ${leftPin.y} L ${busX} ${rightPin.y} L ${rightPin.x - 16} ${rightPin.y}`;
			}

			const g = svgEl("g");
			g.style.cursor = this.cadTool === "wire" ? "pointer" : "default";
			const strokePaint = getPaint(link.primaryHex, link.stripeHex);
			const bgPath = svgEl("path", { d, fill: "none", stroke: "#05080d", "stroke-width": 7.5, "stroke-linejoin": "round", "stroke-linecap": "round" });
			const fgPath = svgEl("path", { d, fill: "none", stroke: strokePaint, "stroke-width": 4.2, "stroke-linejoin": "round", "stroke-linecap": "round" });
			const hitPath = svgEl("path", { d, fill: "none", stroke: "transparent", "stroke-width": 16 });
			g.addEventListener("mouseenter", () => {
				this.hoveredWireId = link.id;
				fgPath.setAttribute("stroke", "#f43f5e");
				fgPath.setAttribute("stroke-width", "5");
			});
			g.addEventListener("mouseleave", () => {
				this.hoveredWireId = null;
				fgPath.setAttribute("stroke", strokePaint);
				fgPath.setAttribute("stroke-width", "4.2");
			});
			g.addEventListener("click", () => this.handleDetachLink(link));
			g.appendChild(bgPath);
			g.appendChild(fgPath);
			for (const dot of wagoDots) {
				g.appendChild(svgEl("circle", { cx: dot.x, cy: dot.y, r: 7, fill: "#f59e0b", stroke: "#0f172a", "stroke-width": 2 }));
			}
			g.appendChild(hitPath);
			frag.appendChild(g);
		});

		this.rubberBandPath = svgEl("path", {
			d: "",
			fill: "none",
			stroke: "#facc15",
			"stroke-width": 3,
			"stroke-dasharray": "7 5",
			"pointer-events": "none",
		});
		frag.appendChild(this.rubberBandPath);

		for (const grp of data.cableGroups) {
			for (const pin of grp.pins) {
				const isPending = this.pendingSourceId === pin.nodeId;
				const isConnected = pin.connectedCount > 0;
				const fillPaint = getPaint(pin.primaryHex, pin.stripeHex);
				const g = svgEl("g", { "data-cad-pin": pin.nodeId });
				g.style.cursor = "pointer";
				g.appendChild(svgEl("rect", { x: 56, y: pin.y - 7, width: 64, height: 14, rx: 3, fill: fillPaint, stroke: "#0f172a", "stroke-width": 1 }));
				g.appendChild(svgEl("text", { x: 128, y: pin.y + 4, fill: "#e2e8f0", "font-size": 11.5, "font-family": "monospace", "font-weight": 600 }, pin.label));
				const ring = svgEl("circle", {
					cx: pin.x,
					cy: pin.y,
					r: isPending ? 12.5 : 10.5,
					fill: isConnected ? "#14532d" : "#7f1d1d",
					stroke: isPending ? "#facc15" : isConnected ? "#4ade80" : "#f87171",
					"stroke-width": isPending ? 3 : 2,
				});
				g.appendChild(ring);
				g.appendChild(svgEl("circle", { cx: pin.x, cy: pin.y, r: 4.5, fill: fillPaint }));

				const voltText = svgEl(
					"text",
					{
						x: pin.x - 18,
						y: pin.y - 14,
						"text-anchor": "end",
						fill: pin.voltageV > 45 ? "#fda4af" : "#6ee7b7",
						"font-size": 11,
						"font-family": "monospace",
						"font-weight": 700,
						visibility: "hidden",
					},
					`${pin.voltageV.toFixed(1)}V`,
				);
				g.appendChild(voltText);

				g.addEventListener("mouseenter", () => {
					this.hoveredPinId = pin.nodeId;
					ring.setAttribute("r", "12.5");
					if (this.cadTool === "probe") {
						voltText.setAttribute("visibility", "visible");
						this.probeReadout = { nodeId: pin.nodeId, label: `${pin.subLabel} · ${pin.label}`, voltageV: pin.voltageV };
						this.renderAsideOnly();
					}
				});
				g.addEventListener("mouseleave", () => {
					this.hoveredPinId = null;
					ring.setAttribute("r", isPending ? "12.5" : "10.5");
					voltText.setAttribute("visibility", "hidden");
				});
				g.addEventListener("click", () => this.handlePinClick(pin));
				frag.appendChild(g);
			}
		}

		for (const pin of data.termPins) {
			const isPending = this.pendingSourceId === pin.nodeId;
			const isConnected = pin.connectedCount > 0;
			const g = svgEl("g", { "data-cad-pin": pin.nodeId });
			g.style.cursor = "pointer";
			const ring = svgEl("circle", {
				cx: pin.x,
				cy: pin.y,
				r: isPending ? 20 : 17,
				fill: isConnected ? "#14532d" : "#7f1d1d",
				stroke: isPending ? "#facc15" : isConnected ? "#4ade80" : "#f87171",
				"stroke-width": isPending ? 3.2 : 2.2,
			});
			g.appendChild(ring);
			g.appendChild(svgEl("circle", { cx: pin.x, cy: pin.y, r: 7, fill: "#d97706", stroke: "#451a03", "stroke-width": 1.2 }));
			g.appendChild(svgEl("line", { x1: pin.x - 4, y1: pin.y - 4, x2: pin.x + 4, y2: pin.y + 4, stroke: "#451a03", "stroke-width": 1.6 }));
			g.appendChild(svgEl("text", { x: pin.x, y: pin.y + 33, "text-anchor": "middle", fill: "#f1f5f9", "font-size": 12, "font-family": "monospace", "font-weight": 700 }, pin.label));
			const voltText = svgEl(
				"text",
				{
					x: pin.x,
					y: pin.y - 24,
					"text-anchor": "middle",
					fill: pin.voltageV > 45 ? "#fda4af" : "#6ee7b7",
					"font-size": 11.5,
					"font-family": "monospace",
					"font-weight": 700,
					visibility: "hidden",
				},
				`${pin.voltageV.toFixed(1)}V AC`,
			);
			g.appendChild(voltText);

			g.addEventListener("mouseenter", () => {
				ring.setAttribute("r", "20");
				if (this.cadTool === "probe") {
					voltText.setAttribute("visibility", "visible");
					this.probeReadout = { nodeId: pin.nodeId, label: `${pin.subLabel} · ${pin.label}`, voltageV: pin.voltageV };
					this.renderAsideOnly();
				}
			});
			g.addEventListener("mouseleave", () => {
				ring.setAttribute("r", isPending ? "20" : "17");
				voltText.setAttribute("visibility", "hidden");
			});
			g.addEventListener("click", () => this.handlePinClick(pin));
			frag.appendChild(g);
		}

		this.svgElNode.replaceChildren(frag);
	}

	private renderAside(data: ReturnType<WiringCadPanel["computeSchematicData"]>): void {
		const f = document.createDocumentFragment();

		// Probe Card
		const probeCard = DomBuilder.el("div", { className: "aqua-inset p-2.5 space-y-1.5" });
		probeCard.appendChild(
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between" },
				DomBuilder.el("span", { className: "aqua-text-sectionHeader px-0", text: "CAD Voltage Probe" }),
				this.cadTool !== "probe"
					? DomBuilder.createAquaButton({
							label: "Enable Probe [V]",
							variant: "plain",
							size: "xs",
							onClick: () => {
								this.cadTool = "probe";
								this.renderAll();
							},
						})
					: null,
			),
		);
		if (this.probeReadout) {
			probeCard.appendChild(
				DomBuilder.el(
					"div",
					{ className: "flex items-baseline justify-between rounded border border-[#cdd5e0] bg-white px-2.5 py-2" },
					DomBuilder.el(
						"div",
						{ className: "min-w-0 pr-2" },
						DomBuilder.el("div", { className: "text-[11.5px] font-semibold truncate text-[#14171c]", text: this.probeReadout.label }),
						DomBuilder.el("div", {
							className: "font-mono text-[9.5px] text-[#586270]",
							text: this.probeReadout.voltageV > 45 ? "HAZARDOUS POTENTIAL" : "ZERO POTENTIAL",
						}),
					),
					DomBuilder.el("div", {
						className: `font-mono text-[15px] font-extrabold tabular-nums ${
							this.probeReadout.voltageV > 45 ? "text-[#b91c1c]" : "text-[#15803d]"
						}`,
						testId: "cad-probe-voltage",
						text: `${this.probeReadout.voltageV.toFixed(1)} V`,
					}),
				),
			);
		} else {
			probeCard.appendChild(
				DomBuilder.el("p", {
					className: "text-[11px] text-[#586270]",
					text: this.cadTool === "probe" ? "Hover or click any core or terminal pin to inspect voltage." : "Switch to Voltage Probe [V] to inspect safely.",
				}),
			);
		}
		f.appendChild(probeCard);

		// Links Card
		const linksCard = DomBuilder.el("div", { className: "aqua-inset p-2.5 space-y-1.5" });
		linksCard.appendChild(
			DomBuilder.el("div", {
				className: "aqua-text-sectionHeader px-0",
				text: `Active Schematic Links (${data.links.length})`,
			}),
		);
		const linksList = DomBuilder.el("div", { className: "max-h-36 overflow-y-auto space-y-1 aqua-scroll" });
		if (data.links.length === 0) {
			linksList.appendChild(DomBuilder.el("p", { className: "text-[11px] text-[#6b7280]", text: "No internal links wired yet." }));
		} else {
			for (const link of data.links) {
				const dot = DomBuilder.el("span", {
					className: "w-2.5 h-2.5 rounded-full border border-black/25 shrink-0",
					style: link.stripeHex
						? { backgroundImage: `repeating-linear-gradient(45deg, ${link.primaryHex}, ${link.primaryHex} 3px, ${link.stripeHex} 3px, ${link.stripeHex} 6px)` }
						: { backgroundColor: link.primaryHex },
				});
				linksList.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between gap-2 rounded border border-[#d6dce5] bg-white px-2 py-1 text-[11px]" },
						DomBuilder.el(
							"div",
							{ className: "flex items-center gap-1.5 min-w-0" },
							dot,
							DomBuilder.el("span", {
								className: "truncate font-mono",
								text: `${link.kind === "core_splice" ? "[SPLICE] " : link.kind === "term_jumper" ? "[JUMPER] " : ""}${link.label}`,
							}),
						),
						DomBuilder.createAquaButton({
							label: "Unlink",
							variant: "danger",
							size: "xs",
							onClick: () => this.handleDetachLink(link),
						}),
					),
				);
			}
		}
		linksCard.appendChild(linksList);
		f.appendChild(linksCard);

		// Grouped Cables
		const groupsCard = DomBuilder.el("div", { className: "aqua-inset p-2.5 space-y-2 flex-1" });
		groupsCard.appendChild(
			DomBuilder.el("div", { className: "aqua-text-sectionHeader px-0", text: "Grouped Cables & Cores" }),
		);
		for (const grp of data.cableGroups) {
			const card = DomBuilder.el("div", {
				className: "rounded border border-[#cfd5df] bg-white overflow-hidden",
				style: { borderLeft: `4px solid ${grp.accentHex}` },
			});
			const isEditing = this.editingTagCableId === grp.cable.id;
			if (isEditing) {
				const tagInput = DomBuilder.el("input", {
					type: "text",
					value: this.tagDraft,
					className: "aqua-input flex-1 text-[11px]",
					placeholder: "Cable label...",
					attrs: { maxlength: 32 },
				});
				const form = DomBuilder.el(
					"form",
					{ className: "flex items-center gap-1 p-2 border-b border-[#e5e7eb]" },
					tagInput,
					DomBuilder.el("button", { type: "submit", className: "aqua-btn-primary aqua-btn-xs" }, "Save"),
				);
				form.addEventListener("submit", (ev) => {
					ev.preventDefault();
					this.opts.onUpdateCableTag(grp.cable.id, tagInput.value);
					this.editingTagCableId = null;
					this.renderAsideOnly();
				});
				card.appendChild(form);
				window.setTimeout(() => tagInput.focus(), 10);
			} else {
				card.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[#e5e7eb] bg-[#f8f9fb]" },
						DomBuilder.el(
							"div",
							{ className: "min-w-0 flex-1" },
							DomBuilder.el("div", { className: "text-[12px] font-bold truncate text-[#14171c]", text: grp.displayName }),
							DomBuilder.el("div", { className: "text-[10px] text-[#586270] truncate", text: `${grp.peerLabel} · ${grp.cable.spec.name}` }),
						),
						DomBuilder.createAquaButton({
							label: "Tag",
							variant: "silver",
							size: "xs",
							onClick: () => {
								this.editingTagCableId = grp.cable.id;
								this.tagDraft = grp.cable.tag ?? "";
								this.renderAsideOnly();
							},
						}),
					),
				);
			}

			const pinList = DomBuilder.el("div", { className: "p-1.5 space-y-1" });
			for (const pin of grp.pins) {
				const dot = DomBuilder.el("span", {
					className: "w-2.5 h-2.5 rounded-full border border-black/25 shrink-0",
					style: pin.stripeHex
						? { backgroundImage: `repeating-linear-gradient(45deg, ${pin.primaryHex}, ${pin.primaryHex} 3px, ${pin.stripeHex} 3px, ${pin.stripeHex} 6px)` }
						: { backgroundColor: pin.primaryHex },
				});
				const btn = DomBuilder.el(
					"button",
					{
						type: "button",
						className: `aqua-list-row border border-[#e2e7f0] ${
							this.pendingSourceId === pin.nodeId ? "is-active" : "bg-[#f9fafc]"
						}`,
						onClick: () => this.handlePinClick(pin),
					},
					dot,
					DomBuilder.el("span", { className: "flex-1 truncate text-[11px] font-medium", text: pin.label }),
					DomBuilder.el("span", {
						className: "font-mono text-[10px] opacity-75 shrink-0",
						text: `${pin.currentA.toFixed(2)}A · ${(pin.resistanceOhm ?? 0).toFixed(2)}Ω`,
					}),
				);
				pinList.appendChild(btn);
			}
			card.appendChild(pinList);
			groupsCard.appendChild(card);
		}
		f.appendChild(groupsCard);

		this.asideEl.replaceChildren(f);
	}

	public dispose(): void {
		window.removeEventListener("keydown", this.onKeyDown, true);
		this.root.remove();
	}
}
