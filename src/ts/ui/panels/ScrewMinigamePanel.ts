import { ScrewMinigameEngine } from "../../simulation/ScrewMinigameEngine";
import { ScrewMinigameEngineTypes } from "../../simulation/ScrewMinigameEngineTypes";
import { AquaDialog } from "../core/AquaDialog";
import { DomBuilder } from "../core/DomBuilder";
import { ScrewMinigamePanelTypes } from "./ScrewMinigamePanelTypes";

interface ScrewNodeRefs {
	buttonEl: HTMLButtonElement;
	ringEl: HTMLElement;
	headEl: HTMLElement;
	countEl: HTMLElement;
}

export class ScrewMinigamePanel {
	public readonly root: HTMLElement;
	private readonly dialog: AquaDialog;
	private readonly opts: ScrewMinigamePanelTypes.ScrewMinigamePanelOptions;
	private state: ScrewMinigameEngineTypes.ScrewMinigameState;

	private readonly screwRefs = new Map<string, ScrewNodeRefs>();
	private readonly activeScrewLabelEl: HTMLElement;
	private readonly overallProgressBarEl: HTMLElement;
	private readonly overallCountEl: HTMLElement;
	private readonly ratchetBtnEl: HTMLButtonElement;
	private readonly keydownListener: (ev: KeyboardEvent) => void;

	private completionTimer: number | null = null;
	private lastWheelTurnAt = 0;
	private finished = false;
	private disposed = false;

	constructor(opts: ScrewMinigamePanelTypes.ScrewMinigamePanelOptions) {
		this.opts = opts;
		this.state = ScrewMinigameEngine.createSession({
			fixtureId: opts.fixtureId,
			fixtureLabel: opts.fixtureLabel,
			lidLabel: opts.lidLabel,
			mode: opts.mode,
			geoDef: opts.geoDef,
		});

		const modeVerb = opts.mode === "loosen" ? "Unscrew Cover" : "Fasten Cover";
		this.dialog = new AquaDialog({
			title: `${modeVerb} · ${opts.fixtureLabel}`,
			icon: "wrench",
			testId: "screw-minigame-window",
			ariaLabel: `${modeVerb} ${opts.fixtureLabel}`,
			layer: "overlay",
			onClose: opts.onClose,
			closeTestId: "screw-minigame-close-btn",
			maxWidth: "460px",
			statusText:
				opts.mode === "loosen"
					? "Click each screw (or press Space) to ratchet counter-clockwise."
					: "Click each screw (or press Space) to torque clockwise.",
		});

		const body = DomBuilder.el("div", { className: "aqua-panel p-4 space-y-3" });

		const headerInfo = DomBuilder.el("div", {
			className: "flex items-center justify-between gap-2 text-[11.5px]",
		});
		const modeBadge = DomBuilder.el("span", {
			className:
				opts.mode === "loosen"
					? "px-2 py-0.5 rounded bg-[#e0edff] border border-[#88b3f7] text-[#174896] font-semibold"
					: "px-2 py-0.5 rounded bg-[#dcfce7] border border-[#86efac] text-[#166534] font-semibold",
			text: opts.mode === "loosen" ? `Removing: ${opts.lidLabel}` : `Fastening: ${opts.lidLabel}`,
		});
		this.overallCountEl = DomBuilder.el("span", {
			className: "font-mono font-semibold text-[#1f242c]",
			text: `0 / ${this.state.totalTurnsRequired} turns`,
		});
		headerInfo.appendChild(modeBadge);
		headerInfo.appendChild(this.overallCountEl);
		body.appendChild(headerInfo);

		const progressTrack = DomBuilder.el("div", {
			className: "w-full h-2 rounded-full bg-[#d3d9e3] border border-[#aeb7c4] overflow-hidden",
		});
		this.overallProgressBarEl = DomBuilder.el("div", {
			className: "h-full bg-[#246ee5] transition-all duration-100",
			style: { width: "0%" },
		});
		progressTrack.appendChild(this.overallProgressBarEl);
		body.appendChild(progressTrack);

		const plateFrame = DomBuilder.el("div", {
			className:
				"aqua-inset relative w-full h-[230px] rounded border border-[#96a0af] select-none overflow-hidden",
			styles: {
				background:
					"linear-gradient(180deg, #eff3f8 0%, #dbe1ea 100%)",
			},
		});
		plateFrame.addEventListener(
			"wheel",
			(ev) => {
				ev.preventDefault();
				const now = performance.now();
				if (now - this.lastWheelTurnAt < 65) return;
				this.lastWheelTurnAt = now;
				this.turnScrew(this.state.activeScrewId);
			},
			{ passive: false },
		);

		const faceplateMock = DomBuilder.el("div", {
			className:
				"absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[74%] h-[74%] rounded-md border border-[#b4becb] shadow-inner pointer-events-none",
			styles: {
				background: "linear-gradient(145deg, #f8fafc 0%, #e4e9f0 100%)",
			},
		});
		plateFrame.appendChild(faceplateMock);

		for (const screw of this.state.screws) {
			const slotBtn = DomBuilder.el("button", {
				type: "button",
				className:
					"group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 focus:outline-none cursor-pointer",
				attrs: {
					"data-testid": `screw-btn-${screw.id}`,
					"data-screw-id": screw.id,
					title: `${screw.label} (${screw.headType})`,
				},
				styles: {
					left: `${(screw.normX * 100).toFixed(1)}%`,
					top: `${(screw.normY * 100).toFixed(1)}%`,
				},
				onClick: () => {
					this.state = ScrewMinigameEngine.selectScrew(this.state, screw.id);
					this.turnScrew(screw.id);
				},
			});

			const ringEl = DomBuilder.el("div", {
				className:
					"relative w-[54px] h-[54px] rounded-full flex items-center justify-center p-[4px] transition-transform duration-100 group-hover:scale-105",
				styles: {
					background: "conic-gradient(#246ee5 0deg, #cbd5e1 0deg)",
					boxShadow: "0 2px 5px rgba(15, 23, 42, 0.22)",
				},
			});

			const headEl = this.createScrewHeadVisual(screw.headType);
			ringEl.appendChild(headEl);

			const countEl = DomBuilder.el("span", {
				className:
					"px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#ffffff] border border-[#b4becb] text-[#1f242c] shadow-sm",
				text: `${screw.turnsDone}/${screw.turnsRequired}`,
			});

			slotBtn.appendChild(ringEl);
			slotBtn.appendChild(countEl);
			plateFrame.appendChild(slotBtn);

			this.screwRefs.set(screw.id, {
				buttonEl: slotBtn,
				ringEl,
				headEl,
				countEl,
			});
		}

		body.appendChild(plateFrame);

		this.activeScrewLabelEl = DomBuilder.el("div", {
			className: "text-[11.5px] font-medium text-[#374151] text-center",
			text: "",
		});
		body.appendChild(this.activeScrewLabelEl);

		const footer = DomBuilder.el("div", {
			className: "flex items-center justify-between gap-2 pt-1",
		});
		footer.appendChild(
			DomBuilder.createAquaButton({
				label: "Cancel",
				variant: "silver",
				size: "sm",
				testId: "screw-minigame-cancel-btn",
				onClick: opts.onClose,
			}),
		);

		this.ratchetBtnEl = DomBuilder.createAquaButton({
			label: opts.mode === "loosen" ? "Ratchet Out [Space]" : "Ratchet In [Space]",
			variant: "primary",
			size: "sm",
			testId: "screw-minigame-ratchet-btn",
			onClick: () => this.turnScrew(this.state.activeScrewId),
		});
		footer.appendChild(this.ratchetBtnEl);
		body.appendChild(footer);

		this.dialog.bodyEl.appendChild(body);
		this.root = this.dialog.root;

		this.keydownListener = (ev: KeyboardEvent) => {
			if (this.disposed || this.finished) return;
			if (ev.code === "Space" || ev.code === "Enter") {
				const tag = (ev.target as HTMLElement | null)?.tagName;
				if (tag === "BUTTON" && ev.target !== this.ratchetBtnEl && ev.code === "Enter") {
					return;
				}
				ev.preventDefault();
				ev.stopPropagation();
				this.turnScrew(this.state.activeScrewId);
			}
		};
		window.addEventListener("keydown", this.keydownListener);

		this.syncUi();
	}

	private createScrewHeadVisual(headType: "phillips" | "slotted" | "hex"): HTMLElement {
		const head = DomBuilder.el("div", {
			className:
				"w-full h-full rounded-full border border-[#64748b] relative flex items-center justify-center transition-transform duration-100",
			styles: {
				background: "radial-gradient(circle at 32% 30%, #f1f5f9 0%, #94a3b8 65%, #64748b 100%)",
				boxShadow: "inset 0 1px 2px rgba(255,255,255,0.8)",
			},
		});

		if (headType === "slotted") {
			head.appendChild(
				DomBuilder.el("div", {
					className: "w-[70%] h-[5px] rounded-sm bg-[#1e293b]",
					styles: { boxShadow: "inset 0 1px 1px rgba(0,0,0,0.8)" },
				}),
			);
		} else if (headType === "hex") {
			head.appendChild(
				DomBuilder.el("div", {
					className: "w-[18px] h-[18px] bg-[#1e293b]",
					styles: {
						clipPath: "polygon(50% 0%, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)",
					},
				}),
			);
		} else {
			head.appendChild(
				DomBuilder.el("div", {
					className: "w-[64%] h-[4.5px] rounded-sm bg-[#1e293b] absolute",
				}),
			);
			head.appendChild(
				DomBuilder.el("div", {
					className: "w-[4.5px] h-[64%] rounded-sm bg-[#1e293b] absolute",
				}),
			);
		}

		return head;
	}

	private turnScrew(screwId: string): void {
		if (this.finished || this.disposed) return;
		const res = ScrewMinigameEngine.applyScrewTurn(this.state, screwId, 1);
		if (!res.turned) return;
		this.state = res.nextState;
		this.opts.onRatchetTurn(this.state.mode, res.isFinalSound);
		this.syncUi();

		if (res.allCompleted) {
			this.finished = true;
			this.ratchetBtnEl.disabled = true;
			this.activeScrewLabelEl.textContent =
				this.state.mode === "loosen" ? "All screws removed — Cover free!" : "All screws torqued — Cover secured!";
			this.completionTimer = window.setTimeout(() => {
				if (!this.disposed) {
					this.opts.onComplete(this.state.mode);
				}
			}, 240);
		}
	}

	private syncUi(): void {
		const pct =
			this.state.totalTurnsRequired > 0
				? Math.round((this.state.totalTurnsDone / this.state.totalTurnsRequired) * 100)
				: 100;
		this.overallProgressBarEl.style.width = `${pct}%`;
		this.overallProgressBarEl.style.backgroundColor = this.state.completed ? "#16a34a" : "#246ee5";
		this.overallCountEl.textContent = `${this.state.totalTurnsDone} / ${this.state.totalTurnsRequired} turns`;

		const active = this.state.screws.find((s) => s.id === this.state.activeScrewId);
		if (active && !this.state.completed) {
			this.activeScrewLabelEl.textContent = `Active: ${active.label} (${active.turnsDone}/${active.turnsRequired} turns)`;
		}

		for (const screw of this.state.screws) {
			const ref = this.screwRefs.get(screw.id);
			if (!ref) continue;
			const ratio = screw.turnsRequired > 0 ? screw.turnsDone / screw.turnsRequired : 1;
			const deg = Math.round(ratio * 360);
			const ringColor = screw.completed ? "#16a34a" : "#246ee5";
			const isActive = screw.id === this.state.activeScrewId && !screw.completed;

			ref.ringEl.style.background = `conic-gradient(${ringColor} ${deg}deg, #cbd5e1 ${deg}deg)`;
			ref.ringEl.style.outline = isActive ? "2px solid #f59e0b" : "none";
			ref.ringEl.style.outlineOffset = isActive ? "2px" : "0px";

			const scaleFactor =
				this.state.mode === "loosen"
					? 1 + ratio * 0.1
					: 1.08 - ratio * 0.08;
			ref.headEl.style.transform = `rotate(${screw.rotationDeg}deg) scale(${scaleFactor.toFixed(3)})`;
			ref.headEl.style.opacity = screw.completed && this.state.mode === "loosen" ? "0.45" : "1";

			ref.countEl.textContent = screw.completed ? "✓" : `${screw.turnsDone}/${screw.turnsRequired}`;
			ref.countEl.style.borderColor = screw.completed ? "#16a34a" : isActive ? "#d97706" : "#b4becb";
			ref.countEl.style.color = screw.completed ? "#166534" : "#1f242c";
			ref.buttonEl.disabled = screw.completed;
		}
	}

	public bringToFront(): void {
		this.dialog.bringToFront();
	}

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		if (this.completionTimer !== null) {
			window.clearTimeout(this.completionTimer);
			this.completionTimer = null;
		}
		window.removeEventListener("keydown", this.keydownListener);
		this.dialog.dispose();
	}
}
