import { AssetLibrary } from "../../assets/AssetLibrary";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { UvUnwrapper } from "../../modeling/UvUnwrapper";
import { UvUnwrapperTypes } from "../../modeling/UvUnwrapperTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

type UvSelectMode = "vertex" | "edge" | "face" | "island";
type UvToolMode = "select" | "translate" | "rotate" | "scale";
type UvBackdropMode = "checker" | "texture" | "distortion" | "grid";

const ISLAND_PALETTE = [
	"#fbbf24",
	"#38bdf8",
	"#34d399",
	"#f472b6",
	"#a78bfa",
	"#fb7185",
	"#2dd4bf",
	"#facc15",
];

function downloadDataUrl(filename: string, dataUrl: string): void {
	const a = document.createElement("a");
	a.href = dataUrl;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
}

export class UvEditorView {
	public readonly root: HTMLElement;
	private mesh: MeshModelerTypes.EditableMeshData | null = null;
	private selectedMeshFaces: number[] = [];
	private activeMaterialId?: string;
	private readonly cb: StudioUiTypes.UvEditorCallbacks;

	private selectMode: UvSelectMode = "island";
	private toolMode: UvToolMode = "translate";
	private backdropMode: UvBackdropMode = "checker";
	private snapGrid = false;
	private syncSelection3d = true;
	private smartAngleDeg = 42;
	private packMargin = 0.02;

	private manualDu = 0;
	private manualDv = 0;
	private manualRotDeg = 90;
	private manualScale = 0.5;

	private selectedCorners: UvUnwrapperTypes.UvCornerRef[] = [];
	private previewMesh: MeshModelerTypes.EditableMeshData | null = null;
	private cursorUv: [number, number] = [0.5, 0.5];
	private viewPan: [number, number] = [0, 0];
	private viewZoom = 1;
	private canvasSize: [number, number] = [420, 360];

	private drag: {
		kind: "pan" | "transform";
		startX: number;
		startY: number;
		startPan: [number, number];
		startUv: [number, number];
		pivotUv: [number, number];
		baseMesh: MeshModelerTypes.EditableMeshData | null;
		activeRefs: UvUnwrapperTypes.UvCornerRef[];
	} | null = null;

	private readonly modeBtns = new Map<UvSelectMode, HTMLButtonElement>();
	private readonly toolBtns = new Map<UvToolMode, HTMLButtonElement>();
	private readonly snapBtn: HTMLButtonElement;
	private readonly packBtn: HTMLButtonElement;
	private readonly meshActionBtns: HTMLButtonElement[] = [];
	private readonly canvasHost: HTMLElement;
	private readonly canvasEl: HTMLCanvasElement;
	private readonly hudOverlayEl: HTMLElement;
	private readonly resizeObserver: ResizeObserver;

	constructor(callbacks: StudioUiTypes.UvEditorCallbacks) {
		this.cb = callbacks;

		const topLeft = DomBuilder.el(
			"div",
			{ className: "flex flex-wrap items-center gap-0.5" },
			DomBuilder.el("span", { className: "font-bold text-[#1b50b5]", text: "UV Mode:" }),
		);
		for (const m of ["vertex", "edge", "face", "island"] as const) {
			const b = DomBuilder.el("button", {
				type: "button",
				testId: `uv-select-${m}`,
				className: "aqua-seg-btn aqua-btn-xs uppercase font-bold",
				text: m,
				onClick: () => {
					this.selectMode = m;
					this.syncToolbarStates();
				},
			});
			this.modeBtns.set(m, b);
			topLeft.appendChild(b);
		}
		topLeft.appendChild(DomBuilder.el("span", { className: "ml-1 font-bold text-[#2468df]", text: "Tool:" }));
		const toolDefs: Array<[UvToolMode, string, string]> = [
			["select", "layers", "Pick"],
			["translate", "move", "Move"],
			["rotate", "rotate", "Rot"],
			["scale", "scale", "Scale"],
		];
		for (const [tm, icon, lbl] of toolDefs) {
			const b = DomBuilder.createAquaButton({
				label: lbl,
				icon,
				variant: "segmented",
				size: "xs",
				testId: `uv-tool-${tm}`,
				onClick: () => {
					this.toolMode = tm;
					this.syncToolbarStates();
				},
			});
			this.toolBtns.set(tm, b);
			topLeft.appendChild(b);
		}

		const backdropSelect = DomBuilder.el(
			"select",
			{
				testId: "uv-backdrop-select",
				className: "aqua-select py-0.5 text-[9.5px]",
				onChange: () => {
					this.backdropMode = backdropSelect.value as UvBackdropMode;
					this.redrawCanvas();
				},
			},
			DomBuilder.el("option", { value: "checker", text: "Checker Grid" }),
			DomBuilder.el("option", { value: "texture", text: "Active Material Texture" }),
			DomBuilder.el("option", { value: "distortion", text: "Stretch Heatmap" }),
			DomBuilder.el("option", { value: "grid", text: "Dark Grid" }),
		);

		this.snapBtn = DomBuilder.createAquaButton({
			label: "Snap",
			icon: "magnet",
			variant: "segmented",
			size: "xs",
			title: "Snap UV drags to 1/16 grid & 15 deg",
			onClick: () => {
				this.snapGrid = !this.snapGrid;
				this.syncToolbarStates();
			},
		});
		const resetCamBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Reset UV Camera",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => {
					this.viewPan = [0, 0];
					this.viewZoom = 1;
					this.redrawCanvas();
				},
			},
			AquaIcons.create("crosshair", "h-3 w-3"),
		);

		const topBar = DomBuilder.el(
			"div",
			{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
			topLeft,
			DomBuilder.el("div", { className: "flex items-center gap-0.5" }, backdropSelect, this.snapBtn, resetCamBtn),
		);

		// Auto Unwrap & Packing row
		const angleIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.smartAngleDeg),
			attrs: { min: "10", max: "89", step: "5" },
			className: "aqua-input w-11 py-0 font-mono text-[9.5px]",
			onChange: () => {
				this.smartAngleDeg = Math.max(10, Math.min(89, Number(angleIn.value) || 42));
			},
		});
		const padIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.packMargin),
			attrs: { min: "0.005", max: "0.08", step: "0.005" },
			className: "aqua-input w-12 py-0 font-mono text-[9.5px]",
			onChange: () => {
				this.packMargin = Math.max(0.005, Math.min(0.08, Number(padIn.value) || 0.02));
			},
		});

		const smartBtn = DomBuilder.createAquaButton({
			label: "Smart UV",
			icon: "sparkles",
			variant: "primary",
			size: "xs",
			testId: "btn-uv-smart-project",
			onClick: () => {
				const faces = this.selectedMeshFaces.length > 0 ? this.selectedMeshFaces : undefined;
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.smartUvProject(m, this.smartAngleDeg, this.packMargin, faces).mesh,
					`Smart UV Unwrap (${this.smartAngleDeg}°)`,
				);
			},
		});
		this.packBtn = DomBuilder.createAquaButton({
			label: "Pack Islands (0)",
			variant: "silver",
			size: "xs",
			testId: "btn-uv-pack-islands",
			onClick: () => {
				const cnt = this.getDisplayMesh() ? UvUnwrapper.extractUvIslands(this.getDisplayMesh()!).length : 0;
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.packUvIslands(m, this.packMargin, true),
					`Packed ${cnt} UV island(s)`,
				);
			},
		});
		const boxBtn = DomBuilder.createAquaButton({
			label: "Box",
			size: "xs",
			onClick: () => {
				const faces = this.selectedMeshFaces.length > 0 ? this.selectedMeshFaces : undefined;
				this.cb.onApplyUvEdit((m) => MeshModelerCore.projectUVs(m, "box", [1, 1], [0, 0], 0, faces), "Box Projected UVs");
			},
		});
		const cylBtn = DomBuilder.createAquaButton({
			label: "Cyl Y",
			size: "xs",
			onClick: () => {
				const faces = this.selectedMeshFaces.length > 0 ? this.selectedMeshFaces : undefined;
				this.cb.onApplyUvEdit((m) => UvUnwrapper.cylindricalProject(m, "y", [1, 1], [0, 0], faces), "Cylindrical Y UVs");
			},
		});
		const sphBtn = DomBuilder.createAquaButton({
			label: "Sphere",
			size: "xs",
			onClick: () => {
				const faces = this.selectedMeshFaces.length > 0 ? this.selectedMeshFaces : undefined;
				this.cb.onApplyUvEdit((m) => MeshModelerCore.projectUVs(m, "spherical", [1, 1], [0, 0], 0, faces), "Spherical UVs");
			},
		});
		this.meshActionBtns.push(smartBtn, this.packBtn, boxBtn, cylBtn, sphBtn);

		const unwrapBar = DomBuilder.el(
			"div",
			{ className: "studio-card flex flex-wrap items-center gap-1 text-[9.5px]" },
			DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[#4b5563]" }, "Angle°", angleIn),
			DomBuilder.el("label", { className: "flex items-center gap-0.5 text-[#4b5563]" }, "Pad", padIn),
			smartBtn,
			this.packBtn,
			boxBtn,
			cylBtn,
			sphBtn,
		);

		this.canvasEl = DomBuilder.el("canvas", {
			testId: "uv-editor-canvas",
			className: "block h-full w-full cursor-crosshair touch-none",
		});
		this.hudOverlayEl = DomBuilder.el("div", {
			className:
				"pointer-events-none absolute left-1 top-1 rounded border border-[#969fae] bg-[#f4f6fa] px-1.5 py-0.5 font-mono text-[9.5px] text-[#181c22]",
		});
		this.canvasHost = DomBuilder.el(
			"div",
			{ className: "relative min-h-[200px] flex-1 overflow-hidden rounded border border-[#9aa2af] bg-[#090c11]" },
			this.canvasEl,
			this.hudOverlayEl,
		);

		this.bindCanvasEvents();

		this.resizeObserver = new ResizeObserver(() => {
			const w = Math.max(200, Math.floor(this.canvasHost.clientWidth));
			const h = Math.max(180, Math.floor(this.canvasHost.clientHeight));
			this.canvasSize = [w, h];
			this.redrawCanvas();
		});
		this.resizeObserver.observe(this.canvasHost);

		// Footer transforms
		const flipUBtn = DomBuilder.createAquaButton({
			label: "Flip U",
			icon: "flip-h",
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit((m) => UvUnwrapper.flipUvCorners(m, this.selectedCorners, "u"), "Flipped UVs horizontally (U)"),
		});
		const flipVBtn = DomBuilder.createAquaButton({
			label: "Flip V",
			icon: "flip-v",
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit((m) => UvUnwrapper.flipUvCorners(m, this.selectedCorners, "v"), "Flipped UVs vertically (V)"),
		});
		const rotManualBtn = DomBuilder.createAquaButton({
			label: `Rot ${this.manualRotDeg}°`,
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.rotateUvCorners(m, this.selectedCorners, this.manualRotDeg),
					`Rotated UVs ${this.manualRotDeg}°`,
				),
		});
		const scaleManualBtn = DomBuilder.createAquaButton({
			label: `Scale ×${this.manualScale}`,
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.scaleUvCorners(m, this.selectedCorners, this.manualScale, this.manualScale),
					`Scaled UVs x${this.manualScale}`,
				),
		});
		const weldBtn = DomBuilder.createAquaButton({
			label: "Weld Seams",
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.weldUvVertices(m, this.selectedCorners, 0.045),
					"Welded nearby UV seam vertices",
				),
			});
		const snapGridBtn = DomBuilder.createAquaButton({
			label: "Snap 1/16",
			icon: "grid",
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.snapUvCornersToGrid(m, this.selectedCorners, 16),
					"Snapped UVs to 1/16 grid",
				),
		});
		this.meshActionBtns.push(flipUBtn, flipVBtn, rotManualBtn, scaleManualBtn, weldBtn, snapGridBtn);

		const footerLeft = DomBuilder.el(
			"div",
			{ className: "flex flex-wrap items-center gap-0.5" },
			flipUBtn,
			flipVBtn,
			rotManualBtn,
			scaleManualBtn,
			weldBtn,
			snapGridBtn,
		);
		for (const edge of ["left", "right", "top", "bottom"] as const) {
			const ab = DomBuilder.el("button", {
				type: "button",
				ariaLabel: `Align UVs ${edge}`,
				title: `Align UVs ${edge}`,
				text: edge[0].toUpperCase(),
				className: "aqua-btn aqua-btn-xs",
				onClick: () =>
					this.cb.onApplyUvEdit((m) => UvUnwrapper.alignUvCorners(m, this.selectedCorners, edge), `Aligned UVs ${edge}`),
			});
			this.meshActionBtns.push(ab);
			footerLeft.appendChild(ab);
		}

		const duIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.manualDu),
			ariaLabel: "Nudge dU",
			attrs: { step: "0.05" },
			className: "w-9 bg-transparent font-mono text-[9.5px] text-[#181c22] outline-none",
			onChange: () => {
				this.manualDu = Number(duIn.value) || 0;
			},
		});
		const dvIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.manualDv),
			ariaLabel: "Nudge dV",
			attrs: { step: "0.05" },
			className: "w-9 bg-transparent font-mono text-[9.5px] text-[#181c22] outline-none",
			onChange: () => {
				this.manualDv = Number(dvIn.value) || 0;
			},
		});
		const shiftBtn = DomBuilder.createAquaButton({
			label: "Shift",
			variant: "primary",
			size: "xs",
			onClick: () =>
				this.cb.onApplyUvEdit(
					(m) => UvUnwrapper.translateUvCorners(m, this.selectedCorners, this.manualDu, this.manualDv),
					`Shifted UVs [${this.manualDu}, ${this.manualDv}]`,
				),
		});
		const rotDegIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.manualRotDeg),
			ariaLabel: "UV Rotation Step Deg",
			attrs: { step: "15" },
			className: "w-9 bg-transparent font-mono text-[9.5px] text-[#181c22] outline-none",
			onChange: () => {
				this.manualRotDeg = Number(rotDegIn.value) || 90;
				const sp = rotManualBtn.querySelector("span");
				if (sp) DomBuilder.setText(sp, `Rot ${this.manualRotDeg}°`);
			},
		});
		const scaleIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.manualScale),
			ariaLabel: "UV Scale Factor",
			attrs: { step: "0.25", min: "0.1", max: "4" },
			className: "w-9 bg-transparent font-mono text-[9.5px] text-[#181c22] outline-none",
			onChange: () => {
				this.manualScale = Math.max(0.05, Number(scaleIn.value) || 0.5);
				const sp = scaleManualBtn.querySelector("span");
				if (sp) DomBuilder.setText(sp, `Scale ×${this.manualScale}`);
			},
		});
		const syncCb = DomBuilder.el("input", {
			type: "checkbox",
			checked: this.syncSelection3d,
			className: "aqua-checkbox",
			onChange: () => {
				this.syncSelection3d = syncCb.checked;
			},
		});

		const footerRight = DomBuilder.el(
			"div",
			{ className: "flex flex-wrap items-center gap-0.5" },
			DomBuilder.el("label", { className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-0.5 text-[9px]" }, "U", duIn),
			DomBuilder.el("label", { className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-0.5 text-[9px]" }, "V", dvIn),
			shiftBtn,
			DomBuilder.el("label", { className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-0.5 text-[9px]" }, "°", rotDegIn),
			DomBuilder.el("label", { className: "flex items-center gap-0.5 rounded border border-[#b8c0cd] bg-white px-0.5 text-[9px]" }, "×", scaleIn),
			DomBuilder.el("label", { className: "aqua-checkbox-row ml-1 text-[9.5px]" }, syncCb, "Sync 3D"),
		);

		if (this.cb.onSaveUvWireframeAsset) {
			const saveGuideBtn = DomBuilder.createAquaButton({
				label: "Save UV Guide",
				icon: "image",
				variant: "primary",
				size: "xs",
				testId: "btn-uv-save-wireframe",
				onClick: () => {
					const disp = this.getDisplayMesh();
					const url = this.renderUvWireframePngDataUrl();
					if (!url || !disp) return;
					const slug = `uv_guide_${disp.name.replace(/[^a-z0-9_]/gi, "_").toLowerCase()}`;
					this.cb.onSaveUvWireframeAsset?.(slug, `${disp.name} UV Layout`, url);
				},
			});
			this.meshActionBtns.push(saveGuideBtn);
			footerRight.appendChild(saveGuideBtn);
		}
		const dlBtn = DomBuilder.el(
			"button",
			{
				type: "button",
				title: "Download UV Layout PNG",
				className: "aqua-btn aqua-btn-xs p-0.5",
				onClick: () => {
					const disp = this.getDisplayMesh();
					const url = this.renderUvWireframePngDataUrl();
					if (url && disp) {
						downloadDataUrl(`${disp.name}_uv_layout.png`, url);
					}
				},
			},
			AquaIcons.create("download", "h-3 w-3"),
		);
		this.meshActionBtns.push(shiftBtn, dlBtn);
		footerRight.appendChild(dlBtn);

		const footer = DomBuilder.el(
			"div",
			{ className: "studio-card flex flex-wrap items-center justify-between gap-1 text-[9.5px]" },
			footerLeft,
			footerRight,
		);

		this.root = DomBuilder.el(
			"div",
			{ className: "flex h-full min-h-0 flex-col gap-0.5 bg-[#eceeef] p-0.5 text-[10px]" },
			topBar,
			unwrapBar,
			this.canvasHost,
			footer,
		);

		this.syncToolbarStates();
		this.redrawCanvas();
	}

	public update(params: {
		mesh: MeshModelerTypes.EditableMeshData | null;
		selectedMeshFaces: number[];
		activeMaterialId?: string;
	}): void {
		const meshChanged = this.mesh !== params.mesh;
		this.mesh = params.mesh;
		this.selectedMeshFaces = params.selectedMeshFaces;
		this.activeMaterialId = params.activeMaterialId;
		if (meshChanged) {
			this.previewMesh = null;
		}
		if (this.syncSelection3d && params.mesh && params.selectedMeshFaces.length > 0) {
			const ensured = UvUnwrapper.ensureCornerUvs(params.mesh);
			const next: UvUnwrapperTypes.UvCornerRef[] = [];
			for (const fi of params.selectedMeshFaces) {
				const f = ensured.faces[fi];
				if (!f) continue;
				for (let ci = 0; ci < f.indices.length; ci++) {
					next.push({ faceIndex: fi, cornerIndex: ci });
				}
			}
			this.selectedCorners = next;
		}
		this.syncToolbarStates();
		this.redrawCanvas();
	}

	private getEnsuredMesh(): MeshModelerTypes.EditableMeshData | null {
		return this.mesh ? UvUnwrapper.ensureCornerUvs(this.mesh) : null;
	}

	private getDisplayMesh(): MeshModelerTypes.EditableMeshData | null {
		return this.previewMesh ?? this.getEnsuredMesh();
	}

	private syncToolbarStates(): void {
		for (const [m, b] of this.modeBtns) b.classList.toggle("is-active", this.selectMode === m);
		for (const [t, b] of this.toolBtns) b.classList.toggle("is-active", this.toolMode === t);
		this.snapBtn.classList.toggle("is-active", this.snapGrid);

		const disp = this.getDisplayMesh();
		const islands = disp ? UvUnwrapper.extractUvIslands(disp) : [];
		const packSpan = this.packBtn.querySelector("span");
		if (packSpan) DomBuilder.setText(packSpan, `Pack Islands (${islands.length})`);

		const disabled = !this.mesh;
		for (const b of this.meshActionBtns) {
			b.disabled = disabled;
		}
	}

	private getLayoutMetrics() {
		const [w, h] = this.canvasSize;
		const unitPx = Math.min(w, h) * 0.78 * this.viewZoom;
		const originX = w * 0.5 - unitPx * 0.5 + this.viewPan[0];
		const originY = h * 0.5 + unitPx * 0.5 + this.viewPan[1];
		return { w, h, unitPx, originX, originY };
	}

	private uvToScreen(u: number, v: number): [number, number] {
		const { originX, originY, unitPx } = this.getLayoutMetrics();
		return [originX + u * unitPx, originY - v * unitPx];
	}

	private screenToUv(sx: number, sy: number): [number, number] {
		const { originX, originY, unitPx } = this.getLayoutMetrics();
		const inv = 1 / Math.max(1, unitPx);
		return [(sx - originX) * inv, (originY - sy) * inv];
	}

	private pickAtUv(u: number, v: number): { refs: UvUnwrapperTypes.UvCornerRef[]; faces: number[] } {
		const displayMesh = this.getDisplayMesh();
		if (!displayMesh) return { refs: [], faces: [] };
		const islands = UvUnwrapper.extractUvIslands(displayMesh);
		const hitRadius = 0.032 / Math.max(0.25, this.viewZoom);
		let bestCorner: UvUnwrapperTypes.UvCornerRef | null = null;
		let bestDist = hitRadius * hitRadius;
		for (let fi = 0; fi < displayMesh.faces.length; fi++) {
			const uvs = displayMesh.faces[fi]?.uvs;
			if (!uvs) continue;
			for (let ci = 0; ci < uvs.length; ci++) {
				const [cu, cv] = uvs[ci];
				const d2 = (cu - u) * (cu - u) + (cv - v) * (cv - v);
				if (d2 < bestDist) {
					bestDist = d2;
					bestCorner = { faceIndex: fi, cornerIndex: ci };
				}
			}
		}

		if (this.selectMode === "vertex" && bestCorner !== null) {
			const pickedFace = bestCorner.faceIndex;
			const targetUv = displayMesh.faces[pickedFace].uvs![bestCorner.cornerIndex];
			const refs: UvUnwrapperTypes.UvCornerRef[] = [];
			for (let fi = 0; fi < displayMesh.faces.length; fi++) {
				const uvs = displayMesh.faces[fi]?.uvs;
				if (!uvs) continue;
				for (let ci = 0; ci < uvs.length; ci++) {
					const [cu, cv] = uvs[ci];
					if (Math.hypot(cu - targetUv[0], cv - targetUv[1]) < 1e-4) {
						refs.push({ faceIndex: fi, cornerIndex: ci });
					}
				}
			}
			return { refs, faces: [pickedFace] };
		}

		const pointInPoly = (pts: MeshModelerTypes.Vec2Tuple[], px: number, py: number): boolean => {
			let inside = false;
			for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
				const xi = pts[i][0];
				const yi = pts[i][1];
				const xj = pts[j][0];
				const yj = pts[j][1];
				const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
				if (intersect) inside = !inside;
			}
			return inside;
		};

		const hitFaceIdx = displayMesh.faces.findIndex((f) => f.uvs && f.uvs.length >= 3 && pointInPoly(f.uvs, u, v));
		const chosenFace = hitFaceIdx >= 0 ? hitFaceIdx : bestCorner?.faceIndex ?? -1;
		if (chosenFace < 0) return { refs: [], faces: [] };

		if (this.selectMode === "island") {
			const isl = islands.find((i) => i.faceIndices.includes(chosenFace));
			const targetFaces = isl ? isl.faceIndices : [chosenFace];
			const refs: UvUnwrapperTypes.UvCornerRef[] = [];
			for (const fi of targetFaces) {
				const f = displayMesh.faces[fi];
				f?.uvs?.forEach((_, ci) => refs.push({ faceIndex: fi, cornerIndex: ci }));
			}
			return { refs, faces: targetFaces };
		}

		if (this.selectMode === "edge") {
			const f = displayMesh.faces[chosenFace];
			if (!f?.uvs) return { refs: [], faces: [] };
			let bestCi = 0;
			let bestEdgeDist = Infinity;
			for (let i = 0; i < f.uvs.length; i++) {
				const j = (i + 1) % f.uvs.length;
				const mx = (f.uvs[i][0] + f.uvs[j][0]) * 0.5;
				const my = (f.uvs[i][1] + f.uvs[j][1]) * 0.5;
				const d = Math.hypot(mx - u, my - v);
				if (d < bestEdgeDist) {
					bestEdgeDist = d;
					bestCi = i;
				}
			}
			const nextCi = (bestCi + 1) % f.uvs.length;
			return {
				refs: [
					{ faceIndex: chosenFace, cornerIndex: bestCi },
					{ faceIndex: chosenFace, cornerIndex: nextCi },
				],
				faces: [chosenFace],
			};
		}

		const f = displayMesh.faces[chosenFace];
		const refs: UvUnwrapperTypes.UvCornerRef[] = [];
		f?.uvs?.forEach((_, ci) => refs.push({ faceIndex: chosenFace, cornerIndex: ci }));
		return { refs, faces: [chosenFace] };
	}

	private computeLiveTransformed(
		d: NonNullable<UvEditorView["drag"]>,
		uv: [number, number],
	): MeshModelerTypes.EditableMeshData | null {
		if (!d.baseMesh || d.activeRefs.length === 0) return null;
		let next = d.baseMesh;
		if (this.toolMode === "translate") {
			let du = uv[0] - d.startUv[0];
			let dv = uv[1] - d.startUv[1];
			if (this.snapGrid) {
				const step = 1 / 16;
				du = Math.round(du / step) * step;
				dv = Math.round(dv / step) * step;
			}
			next = UvUnwrapper.translateUvCorners(d.baseMesh, d.activeRefs, du, dv);
		} else if (this.toolMode === "rotate") {
			const ang0 = Math.atan2(d.startUv[1] - d.pivotUv[1], d.startUv[0] - d.pivotUv[0]);
			const ang1 = Math.atan2(uv[1] - d.pivotUv[1], uv[0] - d.pivotUv[0]);
			let deg = ((ang1 - ang0) * 180) / Math.PI;
			if (this.snapGrid) deg = Math.round(deg / 15) * 15;
			next = UvUnwrapper.rotateUvCorners(d.baseMesh, d.activeRefs, deg, d.pivotUv);
		} else if (this.toolMode === "scale") {
			const d0 = Math.max(0.02, Math.hypot(d.startUv[0] - d.pivotUv[0], d.startUv[1] - d.pivotUv[1]));
			const d1 = Math.max(0.005, Math.hypot(uv[0] - d.pivotUv[0], uv[1] - d.pivotUv[1]));
			const s = Math.max(0.05, Math.min(8, d1 / d0));
			next = UvUnwrapper.scaleUvCorners(d.baseMesh, d.activeRefs, s, s, d.pivotUv);
		}
		return next;
	}

	private bindCanvasEvents(): void {
		this.canvasEl.addEventListener("contextmenu", (e) => e.preventDefault());
		this.canvasEl.addEventListener("wheel", (e) => {
			e.preventDefault();
			const factor = e.deltaY < 0 ? 1.12 : 0.89;
			this.viewZoom = Math.max(0.25, Math.min(8, Number((this.viewZoom * factor).toFixed(3))));
			this.redrawCanvas();
		});
		this.canvasEl.addEventListener("pointerdown", (e) => {
			const rect = this.canvasEl.getBoundingClientRect();
			const sx = e.clientX - rect.left;
			const sy = e.clientY - rect.top;
			const uv = this.screenToUv(sx, sy);
			this.cursorUv = uv;

			if (e.button === 1 || e.button === 2 || e.altKey) {
				this.canvasEl.setPointerCapture(e.pointerId);
				this.drag = {
					kind: "pan",
					startX: sx,
					startY: sy,
					startPan: [...this.viewPan] as [number, number],
					startUv: uv,
					pivotUv: [0.5, 0.5],
					baseMesh: null,
					activeRefs: [],
				};
				return;
			}

			const ensured = this.getEnsuredMesh();
			if (e.button === 0 && ensured) {
				let activeRefs = this.selectedCorners;
				const picked = this.pickAtUv(uv[0], uv[1]);

				if (picked.refs.length > 0) {
					if (e.shiftKey || e.ctrlKey) {
						const existingKeys = new Set(activeRefs.map((r) => `${r.faceIndex}:${r.cornerIndex}`));
						const merged = [...activeRefs];
						for (const r of picked.refs) {
							if (!existingKeys.has(`${r.faceIndex}:${r.cornerIndex}`)) merged.push(r);
						}
						activeRefs = merged;
					} else {
						const alreadyIncluded = picked.refs.every((pr) =>
							activeRefs.some((ar) => ar.faceIndex === pr.faceIndex && ar.cornerIndex === pr.cornerIndex),
						);
						if (!alreadyIncluded || this.toolMode === "select") {
							activeRefs = picked.refs;
						}
					}
					this.selectedCorners = activeRefs;
					if (this.syncSelection3d && picked.faces.length > 0) {
						this.cb.onChangeMeshFaces(picked.faces);
					}
				} else if (!e.shiftKey && !e.ctrlKey) {
					this.selectedCorners = [];
					activeRefs = [];
				}

				if (this.toolMode !== "select" && activeRefs.length > 0) {
					this.canvasEl.setPointerCapture(e.pointerId);
					const pivot = UvUnwrapper.computeSelectionCentroid(ensured, activeRefs);
					this.drag = {
						kind: "transform",
						startX: sx,
						startY: sy,
						startPan: [...this.viewPan] as [number, number],
						startUv: uv,
						pivotUv: pivot,
						baseMesh: ensured,
						activeRefs,
					};
				}
				this.redrawCanvas();
			}
		});

		this.canvasEl.addEventListener("pointermove", (e) => {
			const rect = this.canvasEl.getBoundingClientRect();
			const sx = e.clientX - rect.left;
			const sy = e.clientY - rect.top;
			const uv = this.screenToUv(sx, sy);
			this.cursorUv = uv;

			const d = this.drag;
			if (!d) {
				this.updateHudOverlay();
				return;
			}
			if (d.kind === "pan") {
				this.viewPan = [d.startPan[0] + (sx - d.startX), d.startPan[1] + (sy - d.startY)];
				this.redrawCanvas();
				return;
			}
			if (d.kind === "transform") {
				const next = this.computeLiveTransformed(d, uv);
				if (next) {
					this.previewMesh = next;
					this.redrawCanvas();
				}
			}
		});

		const finishDrag = (e: PointerEvent) => {
			const d = this.drag;
			this.drag = null;
			if (this.canvasEl.hasPointerCapture?.(e.pointerId)) {
				try {
					this.canvasEl.releasePointerCapture(e.pointerId);
				} catch {
					// ignore
				}
			}
			if (!d || d.kind !== "transform" || !d.baseMesh) return;
			const rect = this.canvasEl.getBoundingClientRect();
			const sx = e.clientX - rect.left;
			const sy = e.clientY - rect.top;
			if (Math.hypot(sx - d.startX, sy - d.startY) < 3) {
				this.previewMesh = null;
				this.redrawCanvas();
				return;
			}
			const uv = this.screenToUv(sx, sy);
			const committed = this.computeLiveTransformed(d, uv);
			this.previewMesh = null;
			if (committed) {
				this.cb.onApplyUvEdit(() => committed, `UV ${this.toolMode} (${d.activeRefs.length} corners)`);
			}
			this.redrawCanvas();
		};
		this.canvasEl.addEventListener("pointerup", finishDrag);
		this.canvasEl.addEventListener("pointercancel", finishDrag);
	}

	private updateHudOverlay(): void {
		const disp = this.getDisplayMesh();
		const distortionMetrics = disp ? UvUnwrapper.computeUvDistortionMetrics(disp) : [];
		const avgDistortionPct =
			distortionMetrics.length === 0
				? 0
				: Math.round((distortionMetrics.reduce((s, d) => s + d.distortionScore, 0) / distortionMetrics.length) * 100);
		DomBuilder.setText(
			this.hudOverlayEl,
			`UV: [${this.cursorUv[0].toFixed(3)}, ${this.cursorUv[1].toFixed(3)}] · Zoom ${Math.round(this.viewZoom * 100)}% · Sel ${this.selectedCorners.length} corners · Distortion ${avgDistortionPct}%`,
		);
	}

	private redrawCanvas(): void {
		const [w, h] = this.canvasSize;
		this.canvasEl.width = w;
		this.canvasEl.height = h;
		const ctx = this.canvasEl.getContext("2d");
		if (!ctx) return;

		ctx.fillStyle = "#090c11";
		ctx.fillRect(0, 0, w, h);

		const { originX, originY, unitPx } = this.getLayoutMetrics();
		const tileLeft = originX;
		const tileTop = originY - unitPx;

		let activeTexCanvas: HTMLCanvasElement | HTMLImageElement | null = null;
		if (this.backdropMode === "texture" && this.activeMaterialId) {
			const assets = DeveloperContentStore.getAssets();
			const mat = AssetLibrary.getMaterialById(this.activeMaterialId, assets);
			const texId =
				mat?.albedoTextureId ?? (AssetLibrary.getTextureById(this.activeMaterialId, assets) ? this.activeMaterialId : null);
			if (texId) activeTexCanvas = AssetMaterialFactory.getTextureCanvasOrImage(texId, assets);
		}

		if (this.backdropMode === "checker") {
			const cells = 16;
			const cellSize = unitPx / cells;
			for (let r = 0; r < cells; r++) {
				for (let c = 0; c < cells; c++) {
					ctx.fillStyle = (r + c) % 2 === 0 ? "#18202c" : "#10151e";
					ctx.fillRect(tileLeft + c * cellSize, tileTop + r * cellSize, cellSize + 0.5, cellSize + 0.5);
				}
			}
		} else if (this.backdropMode === "texture" && activeTexCanvas) {
			ctx.save();
			ctx.globalAlpha = 0.72;
			ctx.drawImage(activeTexCanvas, tileLeft, tileTop, unitPx, unitPx);
			ctx.restore();
		} else {
			ctx.fillStyle = "#0e131b";
			ctx.fillRect(tileLeft, tileTop, unitPx, unitPx);
		}

		const divs = 8;
		ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
		ctx.lineWidth = 1;
		for (let i = 1; i < divs; i++) {
			const t = i / divs;
			const gx = tileLeft + t * unitPx;
			const gy = tileTop + t * unitPx;
			ctx.beginPath();
			ctx.moveTo(gx, tileTop);
			ctx.lineTo(gx, tileTop + unitPx);
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(tileLeft, gy);
			ctx.lineTo(tileLeft + unitPx, gy);
			ctx.stroke();
		}

		ctx.strokeStyle = "#f59e0b";
		ctx.lineWidth = 1.5;
		ctx.strokeRect(tileLeft, tileTop, unitPx, unitPx);

		ctx.fillStyle = "#94a3b8";
		ctx.font = "10px monospace";
		ctx.fillText("0,0", tileLeft + 3, originY - 4);
		ctx.fillText("1,1", tileLeft + unitPx - 20, tileTop + 11);

		this.updateHudOverlay();

		const displayMesh = this.getDisplayMesh();
		if (!displayMesh) {
			ctx.fillStyle = "#94a3b8";
			ctx.font = "12px sans-serif";
			ctx.fillText("Select a mesh element or mesh subpart to edit UVs.", 20, 34);
			return;
		}

		const islands = UvUnwrapper.extractUvIslands(displayMesh);
		const distortionMetrics = UvUnwrapper.computeUvDistortionMetrics(displayMesh);
		const selectedSet = new Set(this.selectedCorners.map((r) => `${r.faceIndex}:${r.cornerIndex}`));
		const selectedFacesSet = new Set(this.selectedMeshFaces);
		const faceToIsland = new Map<number, number>();
		islands.forEach((isl, idx) => {
			for (const fi of isl.faceIndices) faceToIsland.set(fi, idx);
		});

		displayMesh.faces.forEach((f, fi) => {
			if (!f.uvs || f.uvs.length < 3) return;
			const islIdx = faceToIsland.get(fi) ?? 0;
			const islCol = ISLAND_PALETTE[islIdx % ISLAND_PALETTE.length];
			const allCornersSelected = f.uvs.every((_, ci) => selectedSet.has(`${fi}:${ci}`));
			const isFaceHighlighted = allCornersSelected || selectedFacesSet.has(fi);

			ctx.beginPath();
			f.uvs.forEach(([u, v], ci) => {
				const [sx, sy] = this.uvToScreen(u, v);
				if (ci === 0) ctx.moveTo(sx, sy);
				else ctx.lineTo(sx, sy);
			});
			ctx.closePath();

			if (this.backdropMode === "distortion") {
				const score = distortionMetrics[fi]?.distortionScore ?? 0;
				const r = Math.round(30 + score * 215);
				const g = Math.round(210 - score * 145);
				const b = Math.round(80 - score * 40);
				ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isFaceHighlighted ? 0.65 : 0.42})`;
			} else {
				ctx.fillStyle = isFaceHighlighted ? "rgba(251, 191, 36, 0.28)" : "rgba(56, 189, 248, 0.14)";
			}
			ctx.fill();

			ctx.strokeStyle = isFaceHighlighted ? "#fbbf24" : islCol;
			ctx.lineWidth = isFaceHighlighted ? 1.8 : 1.05;
			ctx.stroke();
		});

		displayMesh.faces.forEach((f, fi) => {
			if (!f.uvs) return;
			f.uvs.forEach(([u, v], ci) => {
				const [sx, sy] = this.uvToScreen(u, v);
				const sel = selectedSet.has(`${fi}:${ci}`);
				ctx.fillStyle = sel ? "#fbbf24" : "#e2e8f0";
				const sz = sel ? 5 : 3;
				ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
			});
		});

		if (this.selectedCorners.length > 0) {
			const c = UvUnwrapper.computeSelectionCentroid(displayMesh, this.selectedCorners);
			const [px, py] = this.uvToScreen(c[0], c[1]);
			ctx.strokeStyle = "#f43f5e";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(px, py, 6, 0, Math.PI * 2);
			ctx.stroke();
		}
	}

	private renderUvWireframePngDataUrl(): string {
		const displayMesh = this.getDisplayMesh();
		const size = 512;
		const c = document.createElement("canvas");
		c.width = size;
		c.height = size;
		const ctx = c.getContext("2d");
		if (!ctx || !displayMesh) return "";
		ctx.clearRect(0, 0, size, size);
		ctx.strokeStyle = "#ffffff";
		ctx.lineWidth = 1.5;
		for (const f of displayMesh.faces) {
			if (!f.uvs || f.uvs.length < 3) continue;
			ctx.beginPath();
			f.uvs.forEach(([u, v], idx) => {
				const px = u * size;
				const py = (1 - v) * size;
				if (idx === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			});
			ctx.closePath();
			ctx.stroke();
		}
		return c.toDataURL("image/png");
	}

	public dispose(): void {
		this.resizeObserver.disconnect();
	}
}
