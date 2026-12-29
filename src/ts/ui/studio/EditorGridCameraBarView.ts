import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

export interface EditorGridCameraBarState {
	gridConfig: EditorCoreTypes.EditorGridConfig;
	gridPresets: EditorCoreTypes.EditorGridPreset[];
	cameraState: EditorCoreTypes.EditorCameraState;
	selectionMode: EditorCoreTypes.EditorSelectionMode;
	axisConstraint: EditorCoreTypes.EditorAxisConstraint;
	activeKeybindGroup: string;
	activeKeybindLayers: string[];
}

export class EditorGridCameraBarView {
	public readonly root: HTMLElement;
	private state: EditorGridCameraBarState;
	private readonly cb: StudioUiTypes.GridCameraCallbacks;

	private readonly pickBtn: HTMLButtonElement;
	private readonly boxBtn: HTMLButtonElement;
	private readonly axisButtons = new Map<EditorCoreTypes.EditorAxisConstraint, HTMLButtonElement>();
	private readonly gridToggleBtn: HTMLButtonElement;
	private readonly gridPresetSelect: HTMLSelectElement;
	private readonly gridPlaneSelect: HTMLSelectElement;
	private readonly snapToggleBtn: HTMLButtonElement;
	private readonly snapLabelEl: HTMLSpanElement;
	private readonly cameraModeSelect: HTMLSelectElement;
	private readonly originTitleEl: HTMLSpanElement;
	private readonly originInputs: HTMLInputElement[] = [];
	private readonly gizmoCheckEl: HTMLInputElement;
	private readonly keybindStatusEl: HTMLElement;

	constructor(initial: EditorGridCameraBarState, callbacks: StudioUiTypes.GridCameraCallbacks) {
		this.state = initial;
		this.cb = callbacks;

		this.pickBtn = DomBuilder.createAquaButton({
			label: "Pick",
			icon: "crosshair",
			variant: "segmented",
			size: "xs",
			testId: "btn-sel-click",
			title: "Click select (Ctrl/Shift multi)",
			onClick: () => this.cb.onChangeSelectionMode("click"),
		});
		this.boxBtn = DomBuilder.createAquaButton({
			label: "Box [B]",
			icon: "box",
			variant: "segmented",
			size: "xs",
			testId: "btn-sel-marquee",
			title: "Box Marquee drag selection [B]",
			onClick: () => this.cb.onChangeSelectionMode("marquee"),
		});

		const axisWrap = DomBuilder.el(
			"div",
			{ className: "flex items-center gap-0.5 border-l border-[#b8c0cd] pl-1" },
			DomBuilder.el("span", { className: "text-[9.5px] font-bold uppercase text-[#555f6e]", text: "Axis" }),
		);
		for (const ax of ["free", "X", "Y", "Z"] as const) {
			const b = DomBuilder.el("button", {
				type: "button",
				testId: `btn-axis-${ax}`,
				className: "aqua-seg-btn aqua-btn-xs font-mono font-bold",
				text: ax === "free" ? "Free" : ax,
				onClick: () => this.cb.onChangeAxisConstraint(ax),
			});
			this.axisButtons.set(ax, b);
			axisWrap.appendChild(b);
		}

		this.gridToggleBtn = DomBuilder.createAquaButton({
			label: "Grid",
			icon: "grid",
			variant: "segmented",
			size: "xs",
			testId: "btn-toggle-grid",
			title: "Toggle Grid [\\]",
			onClick: () => this.cb.onChangeGridConfig({ ...this.state.gridConfig, enabled: !this.state.gridConfig.enabled }),
		});

		this.gridPresetSelect = DomBuilder.el("select", {
			testId: "grid-preset-select",
			className: "aqua-select py-0.5 text-[10px]",
			onChange: () => {
				const id = this.gridPresetSelect.value;
				if (id === "off") {
					this.cb.onChangeGridConfig({ ...this.state.gridConfig, enabled: false, presetId: "off" });
					return;
				}
				const preset = this.state.gridPresets.find((p) => p.id === id);
				if (preset) {
					this.cb.onChangeGridConfig({
						...this.state.gridConfig,
						enabled: true,
						presetId: preset.id,
						spacing: preset.spacing,
						size: preset.size,
					});
				}
			},
		});
		for (const p of initial.gridPresets) {
			this.gridPresetSelect.appendChild(DomBuilder.el("option", { value: p.id, text: p.label }));
		}

		this.gridPlaneSelect = DomBuilder.el(
			"select",
			{
				testId: "grid-plane-select",
				title: "Grid orientation plane",
				className: "aqua-select py-0.5 font-mono text-[10px]",
				onChange: () => {
					this.cb.onChangeGridConfig({
						...this.state.gridConfig,
						plane: this.gridPlaneSelect.value as EditorCoreTypes.EditorGridPlane,
					});
				},
			},
			DomBuilder.el("option", { value: "xz", text: "XZ Floor" }),
			DomBuilder.el("option", { value: "xy", text: "XY Front" }),
			DomBuilder.el("option", { value: "yz", text: "YZ Side" }),
		);

		this.snapLabelEl = DomBuilder.el("span", { text: "Snap Off" });
		this.snapToggleBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				testId: "btn-toggle-snap",
				title: "Snap transforms to grid spacing [N]",
				className: "aqua-seg-btn aqua-btn-xs",
				onClick: () =>
					this.cb.onChangeGridConfig({
						...this.state.gridConfig,
						snapEnabled: !this.state.gridConfig.snapEnabled,
					}),
			},
			AquaIcons.create("magnet", "h-3 w-3"),
			this.snapLabelEl,
		);

		this.cameraModeSelect = DomBuilder.el(
			"select",
			{
				testId: "camera-mode-select",
				className: "aqua-select py-0.5 text-[10px] font-semibold",
				onChange: () => {
					this.cb.onChangeCameraState({
						...this.state.cameraState,
						mode: this.cameraModeSelect.value as EditorCoreTypes.EditorCameraMode,
					});
				},
			},
			DomBuilder.el("option", { value: "orbit_fixed", text: "Fixed Orbit" }),
			DomBuilder.el("option", { value: "orbit_target", text: "Target Orbit" }),
			DomBuilder.el("option", { value: "fly_wasd", text: "WASD Fly" }),
		);

		const presetBtns = (
			[
				["persp", "Persp"],
				["top", "Top"],
				["front", "Front"],
				["side", "Side"],
			] as const
		).map(([vp, lbl]) =>
			DomBuilder.el("button", {
				type: "button",
				testId: `btn-cam-view-${vp}`,
				className: "aqua-btn aqua-btn-xs",
				text: lbl,
				onClick: () => this.cb.onSnapCameraView(vp),
			}),
		);

		this.originTitleEl = DomBuilder.el("span", { className: "font-semibold text-[#4b5563]", text: "Origin:" });
		const originWrap = DomBuilder.el("div", { className: "flex items-center gap-0.5 border-l border-[#b8c0cd] pl-1" }, this.originTitleEl);
		(["X", "Y", "Z"] as const).forEach((lbl, idx) => {
			const inp = DomBuilder.el("input", {
				type: "number",
				attrs: { step: "0.25" },
				className: "aqua-input w-11 py-0 font-mono text-[10px]",
				onChange: () => {
					const nextOrigin: [number, number, number] = [...this.state.cameraState.fixedOrigin] as [number, number, number];
					nextOrigin[idx] = Number(inp.value) || 0;
					this.cb.onChangeCameraState({ ...this.state.cameraState, fixedOrigin: nextOrigin });
				},
			});
			this.originInputs.push(inp);
			originWrap.appendChild(
				DomBuilder.el(
					"label",
					{ className: "inline-flex items-center gap-0.5 font-mono text-[9.5px] text-[#333c4a]" },
					DomBuilder.el("span", { text: lbl }),
					inp,
				),
			);
		});

		this.gizmoCheckEl = DomBuilder.el("input", {
			type: "checkbox",
			className: "aqua-checkbox",
			onChange: () =>
				this.cb.onChangeCameraState({
					...this.state.cameraState,
					showOriginGizmo: this.gizmoCheckEl.checked,
				}),
		});

		originWrap.append(
			DomBuilder.createAquaButton({
				label: "Sel",
				icon: "crosshair",
				size: "xs",
				testId: "btn-pivot-to-sel",
				title: "Move orbit origin to current selection",
				onClick: () => this.cb.onSetPivotToSelection(),
			}),
			DomBuilder.createAquaButton({
				label: "Reset",
				size: "xs",
				title: "Reset orbit pivot to default",
				onClick: () => this.cb.onResetPivot(),
			}),
			DomBuilder.el(
				"label",
				{ className: "aqua-checkbox-row text-[10px]" },
				this.gizmoCheckEl,
				DomBuilder.el("span", { text: "Gizmo" }),
			),
		);

		this.keybindStatusEl = DomBuilder.el("div", {
			testId: "editor-keybind-status",
			className: "ml-auto hidden 2xl:flex items-center gap-1 font-mono text-[9.5px] text-[#4b5563]",
		});

		this.root = DomBuilder.el(
			"div",
			{
				className:
					"flex flex-wrap items-center gap-1 border-b border-[#b4bcc9] bg-gradient-to-b from-[#f4f6f9] to-[#e4e8ef] px-1.5 py-0.5 text-[10px] text-[#181c22]",
			},
			DomBuilder.el("div", { className: "flex items-center gap-0.5" }, this.pickBtn, this.boxBtn),
			axisWrap,
			DomBuilder.el(
				"div",
				{ className: "flex items-center gap-0.5 border-l border-[#b8c0cd] pl-1" },
				this.gridToggleBtn,
				this.gridPresetSelect,
				this.gridPlaneSelect,
				this.snapToggleBtn,
			),
			DomBuilder.el(
				"div",
				{ className: "flex items-center gap-0.5 border-l border-[#b8c0cd] pl-1" },
				this.cameraModeSelect,
				...presetBtns,
			),
			originWrap,
			this.keybindStatusEl,
		);

		this.update(initial);
	}

	public update(next: EditorGridCameraBarState): void {
		this.state = next;
		this.pickBtn.classList.toggle("is-active", next.selectionMode === "click");
		this.boxBtn.classList.toggle("is-active", next.selectionMode === "marquee");

		for (const [ax, btn] of this.axisButtons) {
			btn.classList.toggle("is-active", next.axisConstraint === ax);
		}

		this.gridToggleBtn.classList.toggle("is-active", next.gridConfig.enabled);
		this.gridPresetSelect.value = next.gridConfig.enabled ? next.gridConfig.presetId : "off";
		this.gridPlaneSelect.value = next.gridConfig.plane;
		this.snapToggleBtn.classList.toggle("is-active", next.gridConfig.snapEnabled);
		DomBuilder.setText(
			this.snapLabelEl,
			`Snap ${next.gridConfig.snapEnabled ? `${next.gridConfig.spacing}m` : "Off"}`,
		);

		this.cameraModeSelect.value = next.cameraState.mode;
		DomBuilder.setText(this.originTitleEl, next.cameraState.mode === "orbit_fixed" ? "Pivot:" : "Origin:");
		for (let i = 0; i < 3; i++) {
			const val = String(next.cameraState.fixedOrigin[i] ?? 0);
			if (document.activeElement !== this.originInputs[i]) {
				this.originInputs[i].value = val;
			}
		}
		this.gizmoCheckEl.checked = next.cameraState.showOriginGizmo;
		DomBuilder.setText(
			this.keybindStatusEl,
			`${next.activeKeybindGroup} · ${next.activeKeybindLayers.join(" > ")}`,
		);
	}
}
