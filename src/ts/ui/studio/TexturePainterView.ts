import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { ProceduralPbrGenerator } from "../../assets/ProceduralPbrGenerator";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

type StudioSubMode = "paint" | "pbr_gen";
type PaintTool = "brush" | "eraser" | "fill" | "line" | "rect" | "grunge" | "eyedropper";

const PRESET_LIST: AssetLibraryTypes.ProceduralTexturePreset[] = [
	"brick",
	"stone",
	"diamond_plate",
	"wood_planks",
	"circuit_pcb",
	"hazard_stripes",
	"checker_uv",
	"fabric_weave",
	"copper_brushed",
	"metal_panel",
	"concrete_weathered",
	"plaster",
	"grass",
	"dirt",
	"gravel",
	"wood_bark",
	"roof_shingle",
];

const QUICK_SWATCHES = [
	"#d6cfc2",
	"#a3412d",
	"#2d6a4f",
	"#f59e0b",
	"#38bdf8",
	"#7c8798",
	"#1c2129",
	"#f4f4f5",
];

const PAINT_SIZE = 256;

function hexToRgb(hex: string): [number, number, number] {
	const cleaned = hex.replace("#", "");
	if (cleaned.length !== 6) return [255, 255, 255];
	return [
		parseInt(cleaned.slice(0, 2), 16) || 0,
		parseInt(cleaned.slice(2, 4), 16) || 0,
		parseInt(cleaned.slice(4, 6), 16) || 0,
	];
}

function rgbToHex(r: number, g: number, b: number): string {
	return (
		"#" +
		[r, g, b]
			.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
			.join("")
	);
}

export class TexturePainterView {
	public readonly root: HTMLElement;
	private activeTexture: AssetLibraryTypes.TextureAssetDef | null;
	private referenceUvMesh: MeshModelerTypes.EditableMeshData | null;
	private readonly cb: StudioUiTypes.TexturePainterCallbacks;

	private studioMode: StudioSubMode = "paint";
	private tool: PaintTool = "brush";
	private colorHex = "#f59e0b";
	private brushSize = 10;
	private brushOpacity = 1;
	private seamlessWrap = true;
	private mirrorX = false;
	private mirrorY = false;
	private showUvGuide = false;
	private uvGuideTexId = "";
	private targetTexId: string;
	private targetTexName: string;
	private normalStrength = 3.4;

	private pbrPreset: AssetLibraryTypes.ProceduralTexturePreset = "diamond_plate";
	private pbrSeed = 101;
	private pbrSize = 128;
	private pbrBaseId = "pbr_diamond_plate";
	private pbrRoughScale = 1.0;

	private backingCanvas: HTMLCanvasElement | null = null;
	private displayCanvas: HTMLCanvasElement | null = null;
	private readonly undoStack: ImageData[] = [];
	private paintDrag: {
		active: boolean;
		lastX: number;
		lastY: number;
		startX: number;
		startY: number;
		snapshot?: ImageData;
	} | null = null;

	private readonly modePaintBtn: HTMLButtonElement;
	private readonly modePbrBtn: HTMLButtonElement;
	private readonly loadActiveBtn: HTMLButtonElement;
	private readonly bodyHost: HTMLElement;

	constructor(
		initial: {
			activeTexture: AssetLibraryTypes.TextureAssetDef | null;
			referenceUvMesh?: MeshModelerTypes.EditableMeshData | null;
		},
		callbacks: StudioUiTypes.TexturePainterCallbacks,
	) {
		this.activeTexture = initial.activeTexture;
		this.referenceUvMesh = initial.referenceUvMesh ?? null;
		this.cb = callbacks;
		this.targetTexId = initial.activeTexture?.id ?? "tex_painted_custom";
		this.targetTexName = initial.activeTexture?.name ?? "Painted Texture";

		this.modePaintBtn = DomBuilder.createAquaButton({
			label: "Canvas Paint Studio",
			icon: "brush",
			variant: "segmented",
			size: "xs",
			testId: "painter-mode-paint",
			onClick: () => {
				this.studioMode = "paint";
				this.render();
			},
		});
		this.modePbrBtn = DomBuilder.createAquaButton({
			label: "Procedural PBR Generator",
			icon: "layers",
			variant: "segmented",
			size: "xs",
			testId: "painter-mode-pbr",
			onClick: () => {
				this.studioMode = "pbr_gen";
				this.render();
			},
		});
		this.loadActiveBtn = DomBuilder.createAquaButton({
			label: "Load Active",
			icon: "rotate-ccw",
			size: "xs",
			testId: "btn-painter-load-active",
			onClick: () => {
				if (this.activeTexture) {
					this.loadTextureIntoCanvas(this.activeTexture);
				}
			},
		});

		this.bodyHost = DomBuilder.el("div", { className: "space-y-1" });

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-card space-y-1 text-[10px]" },
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center justify-between gap-1 border-b border-[#cfd5df] pb-1" },
				DomBuilder.el("div", { className: "flex items-center gap-0.5" }, this.modePaintBtn, this.modePbrBtn),
				this.loadActiveBtn,
			),
			this.bodyHost,
		);

		this.render();
	}

	public updateContext(
		activeTexture: AssetLibraryTypes.TextureAssetDef | null,
		referenceUvMesh?: MeshModelerTypes.EditableMeshData | null,
	): void {
		this.activeTexture = activeTexture;
		this.referenceUvMesh = referenceUvMesh ?? null;
		this.syncTopHeader();
		this.redrawDisplay();
	}

	private syncTopHeader(): void {
		this.modePaintBtn.classList.toggle("is-active", this.studioMode === "paint");
		this.modePbrBtn.classList.toggle("is-active", this.studioMode === "pbr_gen");
		this.loadActiveBtn.hidden = !(this.activeTexture && this.studioMode === "paint");
		if (this.activeTexture) {
			const span = this.loadActiveBtn.querySelector("span");
			if (span) DomBuilder.setText(span, `Load "${this.activeTexture.id}"`);
		}
	}

	private ensureBackingCanvas(): HTMLCanvasElement {
		if (!this.backingCanvas) {
			const c = document.createElement("canvas");
			c.width = PAINT_SIZE;
			c.height = PAINT_SIZE;
			const ctx = c.getContext("2d")!;
			ctx.fillStyle = "#5a6270";
			ctx.fillRect(0, 0, PAINT_SIZE, PAINT_SIZE);
			this.backingCanvas = c;
		}
		return this.backingCanvas;
	}

	private redrawDisplay(): void {
		const back = this.ensureBackingCanvas();
		const disp = this.displayCanvas;
		if (!disp) return;
		const ctx = disp.getContext("2d");
		if (!ctx) return;

		ctx.clearRect(0, 0, disp.width, disp.height);
		const cells = 16;
		const cs = disp.width / cells;
		for (let r = 0; r < cells; r++) {
			for (let c = 0; c < cells; c++) {
				ctx.fillStyle = (r + c) % 2 === 0 ? "#181d26" : "#11151d";
				ctx.fillRect(c * cs, r * cs, cs, cs);
			}
		}
		ctx.drawImage(back, 0, 0, disp.width, disp.height);

		if (this.showUvGuide && this.referenceUvMesh) {
			ctx.save();
			ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
			ctx.lineWidth = 1;
			for (const f of this.referenceUvMesh.faces) {
				if (!f.uvs || f.uvs.length < 3) continue;
				ctx.beginPath();
				f.uvs.forEach(([u, v], idx) => {
					const px = u * disp.width;
					const py = (1 - v) * disp.height;
					if (idx === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				});
				ctx.closePath();
				ctx.stroke();
			}
			ctx.restore();
		} else if (this.showUvGuide && this.uvGuideTexId) {
			const tex = AssetLibrary.getTextureById(this.uvGuideTexId);
			if (tex?.dataUrl) {
				const img = new Image();
				img.onload = () => ctx.drawImage(img, 0, 0, disp.width, disp.height);
				img.src = tex.dataUrl;
			}
		}
	}

	private pushUndo(): void {
		const back = this.ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		this.undoStack.push(ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE));
		if (this.undoStack.length > 24) this.undoStack.shift();
	}

	private loadTextureIntoCanvas(tex: AssetLibraryTypes.TextureAssetDef): void {
		const back = this.ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		this.pushUndo();
		if (tex.dataUrl) {
			const img = new Image();
			img.onload = () => {
				ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
				ctx.drawImage(img, 0, 0, PAINT_SIZE, PAINT_SIZE);
				this.redrawDisplay();
			};
			img.src = tex.dataUrl;
		} else {
			const proc = AssetMaterialFactory.getTextureCanvasOrImage(tex.id);
			ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
			ctx.drawImage(proc, 0, 0, PAINT_SIZE, PAINT_SIZE);
			this.redrawDisplay();
		}
		this.targetTexId = tex.id;
		this.targetTexName = tex.name;
		this.cb.onStatusMessage?.(`Loaded "${tex.id}" into Paint Studio.`);
		this.render();
	}

	private stampDab(px: number, py: number, mode: "brush" | "eraser" | "grunge"): void {
		const back = this.ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		const points: Array<[number, number]> = [[px, py]];
		if (this.mirrorX) points.push([PAINT_SIZE - px, py]);
		if (this.mirrorY) points.push([px, PAINT_SIZE - py]);
		if (this.mirrorX && this.mirrorY) points.push([PAINT_SIZE - px, PAINT_SIZE - py]);

		const tileOffsets = this.seamlessWrap
			? [
					[-PAINT_SIZE, -PAINT_SIZE],
					[0, -PAINT_SIZE],
					[PAINT_SIZE, -PAINT_SIZE],
					[-PAINT_SIZE, 0],
					[0, 0],
					[PAINT_SIZE, 0],
					[-PAINT_SIZE, PAINT_SIZE],
					[0, PAINT_SIZE],
					[PAINT_SIZE, PAINT_SIZE],
				]
			: [[0, 0]];

		ctx.save();
		ctx.globalAlpha = this.brushOpacity;
		if (mode === "eraser") {
			ctx.globalCompositeOperation = "destination-out";
			ctx.fillStyle = "rgba(0,0,0,1)";
		} else {
			ctx.globalCompositeOperation = "source-over";
			ctx.fillStyle = this.colorHex;
		}

		for (const [bx, by] of points) {
			for (const [ox, oy] of tileOffsets) {
				const cx = bx + ox;
				const cy = by + oy;
				if (
					cx < -this.brushSize ||
					cx > PAINT_SIZE + this.brushSize ||
					cy < -this.brushSize ||
					cy > PAINT_SIZE + this.brushSize
				) {
					continue;
				}
				if (mode === "grunge") {
					const dots = Math.max(4, Math.round(this.brushSize * 1.4));
					for (let k = 0; k < dots; k++) {
						const ang = Math.random() * Math.PI * 2;
						const rad = Math.random() * this.brushSize * 0.65;
						const rSz = Math.max(0.8, Math.random() * 2.4);
						ctx.fillRect(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, rSz, rSz);
					}
				} else {
					ctx.beginPath();
					ctx.arc(cx, cy, this.brushSize * 0.5, 0, Math.PI * 2);
					ctx.fill();
				}
			}
		}
		ctx.restore();
	}

	private floodFill(startX: number, startY: number, fillHex: string): void {
		const back = this.ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		const img = ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE);
		const d = img.data;
		const sx = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(startX)));
		const sy = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(startY)));
		const i0 = (sy * PAINT_SIZE + sx) * 4;
		const tR = d[i0];
		const tG = d[i0 + 1];
		const tB = d[i0 + 2];
		const [fR, fG, fB] = hexToRgb(fillHex);
		if (Math.abs(tR - fR) < 4 && Math.abs(tG - fG) < 4 && Math.abs(tB - fB) < 4) return;

		const visited = new Uint8Array(PAINT_SIZE * PAINT_SIZE);
		const stack: number[] = [sx, sy];
		const tol = 28;
		while (stack.length > 0) {
			const y = stack.pop()!;
			const x = stack.pop()!;
			if (x < 0 || y < 0 || x >= PAINT_SIZE || y >= PAINT_SIZE) continue;
			const pi = y * PAINT_SIZE + x;
			if (visited[pi]) continue;
			const idx = pi * 4;
			if (
				Math.abs(d[idx] - tR) > tol ||
				Math.abs(d[idx + 1] - tG) > tol ||
				Math.abs(d[idx + 2] - tB) > tol
			) {
				continue;
			}
			visited[pi] = 1;
			d[idx] = fR;
			d[idx + 1] = fG;
			d[idx + 2] = fB;
			d[idx + 3] = Math.round(this.brushOpacity * 255);
			stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
		}
		ctx.putImageData(img, 0, 0);
	}

	private render(): void {
		this.syncTopHeader();
		if (this.studioMode === "paint") {
			this.renderPaintMode();
			this.redrawDisplay();
		} else {
			this.displayCanvas = null;
			this.renderPbrGenMode();
		}
	}

	private renderPaintMode(): void {
		const toolsDef: Array<[PaintTool, string, string]> = [
			["brush", "brush", "Brush"],
			["eraser", "eraser", "Erase"],
			["fill", "fill", "Fill"],
			["grunge", "sparkles", "Grunge"],
			["line", "box", "Line"],
			["rect", "box", "Rect"],
			["eyedropper", "pipette", "Pick"],
		];

		const toolBtns = new Map<PaintTool, HTMLButtonElement>();
		const toolsRow = DomBuilder.el("div", { className: "flex flex-wrap items-center gap-0.5" });
		for (const [id, icon, lbl] of toolsDef) {
			const b = DomBuilder.createAquaButton({
				label: lbl,
				icon,
				variant: "segmented",
				size: "xs",
				testId: `paint-tool-${id}`,
				onClick: () => {
					this.tool = id;
					for (const [tid, tb] of toolBtns) tb.classList.toggle("is-active", tid === id);
				},
			});
			b.classList.toggle("is-active", this.tool === id);
			toolBtns.set(id, b);
			toolsRow.appendChild(b);
		}
		toolsRow.appendChild(
			DomBuilder.createAquaButton({
				label: "Undo",
				icon: "undo",
				size: "xs",
				onClick: () => {
					const prev = this.undoStack.pop();
					if (!prev) return;
					this.ensureBackingCanvas().getContext("2d")!.putImageData(prev, 0, 0);
					this.redrawDisplay();
				},
			}),
		);

		const colorInput = DomBuilder.el("input", {
			type: "color",
			value: this.colorHex,
			ariaLabel: "Paint Color",
			className: "h-5 w-7 cursor-pointer rounded border border-[#aeb4bf] bg-white",
			onChange: () => {
				this.colorHex = colorInput.value;
			},
		});
		const swatchesWrap = DomBuilder.el("div", { className: "flex items-center gap-0.5" });
		for (const sw of QUICK_SWATCHES) {
			swatchesWrap.appendChild(
				DomBuilder.el("button", {
					type: "button",
					ariaLabel: `Color ${sw}`,
					className: "h-4 w-4 rounded-sm border border-[#7c8798]",
					style: { backgroundColor: sw },
					onClick: () => {
						this.colorHex = sw;
						colorInput.value = sw;
					},
				}),
			);
		}

		const sizeLabel = DomBuilder.el("span", { text: `Size: ${this.brushSize}` });
		const sizeRange = DomBuilder.el("input", {
			type: "range",
			value: String(this.brushSize),
			attrs: { min: "1", max: "48" },
			className: "w-16 accent-[#2468df]",
			onInput: () => {
				this.brushSize = Number(sizeRange.value);
				DomBuilder.setText(sizeLabel, `Size: ${this.brushSize}`);
			},
		});

		const alphaLabel = DomBuilder.el("span", { text: `Alpha: ${Math.round(this.brushOpacity * 100)}%` });
		const alphaRange = DomBuilder.el("input", {
			type: "range",
			value: String(Math.round(this.brushOpacity * 100)),
			attrs: { min: "10", max: "100" },
			className: "w-14 accent-[#2468df]",
			onInput: () => {
				this.brushOpacity = Number(alphaRange.value) / 100;
				DomBuilder.setText(alphaLabel, `Alpha: ${Math.round(this.brushOpacity * 100)}%`);
			},
		});

		const mkCheck = (lbl: string, checked: boolean, onToggle: (next: boolean) => void) => {
			const cb = DomBuilder.el("input", {
				type: "checkbox",
				checked,
				className: "aqua-checkbox",
				onChange: () => onToggle(cb.checked),
			});
			return DomBuilder.el("label", { className: "aqua-checkbox-row text-[9.5px]" }, cb, DomBuilder.el("span", { text: lbl }));
		};

		const uvGuideInput = DomBuilder.el("input", {
			type: "text",
			value: this.uvGuideTexId,
			placeholder: "uv_guide_...",
			hidden: !(this.showUvGuide && !this.referenceUvMesh),
			className: "aqua-input w-24 py-0 font-mono text-[9.5px]",
			onInput: () => {
				this.uvGuideTexId = uvGuideInput.value;
				this.redrawDisplay();
			},
		});

		const canvas = DomBuilder.el("canvas", {
			testId: "texture-painter-canvas",
			attrs: { width: "256", height: "256" },
			className: "aspect-square w-full max-w-[260px] cursor-crosshair touch-none rounded border border-[#9aa2af]",
			style: { imageRendering: "pixelated" },
		});
		this.displayCanvas = canvas;

		const getPoint = (e: PointerEvent): [number, number] => {
			const rect = canvas.getBoundingClientRect();
			return [
				((e.clientX - rect.left) / Math.max(1, rect.width)) * PAINT_SIZE,
				((e.clientY - rect.top) / Math.max(1, rect.height)) * PAINT_SIZE,
			];
		};

		canvas.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			const [x, y] = getPoint(e);
			const back = this.ensureBackingCanvas();
			const ctx = back.getContext("2d")!;

			if (this.tool === "eyedropper") {
				const ix = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(x)));
				const iy = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(y)));
				const px = ctx.getImageData(ix, iy, 1, 1).data;
				this.colorHex = rgbToHex(px[0], px[1], px[2]);
				colorInput.value = this.colorHex;
				this.tool = "brush";
				for (const [tid, tb] of toolBtns) tb.classList.toggle("is-active", tid === "brush");
				return;
			}

			this.pushUndo();
			if (this.tool === "fill") {
				this.floodFill(x, y, this.colorHex);
				this.redrawDisplay();
				return;
			}

			canvas.setPointerCapture(e.pointerId);
			if (this.tool === "line" || this.tool === "rect") {
				this.paintDrag = {
					active: true,
					lastX: x,
					lastY: y,
					startX: x,
					startY: y,
					snapshot: ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE),
				};
				return;
			}

			this.paintDrag = { active: true, lastX: x, lastY: y, startX: x, startY: y };
			this.stampDab(x, y, this.tool === "eraser" ? "eraser" : this.tool === "grunge" ? "grunge" : "brush");
			this.redrawDisplay();
		});

		canvas.addEventListener("pointermove", (e) => {
			const d = this.paintDrag;
			if (!d?.active) return;
			const [x, y] = getPoint(e);
			const back = this.ensureBackingCanvas();
			const ctx = back.getContext("2d")!;

			if (this.tool === "line" || this.tool === "rect") {
				if (d.snapshot) ctx.putImageData(d.snapshot, 0, 0);
				ctx.save();
				ctx.globalAlpha = this.brushOpacity;
				ctx.strokeStyle = this.colorHex;
				ctx.fillStyle = this.colorHex;
				ctx.lineWidth = Math.max(1, this.brushSize * 0.4);
				if (this.tool === "line") {
					ctx.beginPath();
					ctx.moveTo(d.startX, d.startY);
					ctx.lineTo(x, y);
					ctx.stroke();
				} else {
					ctx.fillRect(
						Math.min(d.startX, x),
						Math.min(d.startY, y),
						Math.abs(x - d.startX),
						Math.abs(y - d.startY),
					);
				}
				ctx.restore();
				this.redrawDisplay();
				return;
			}

			const dist = Math.hypot(x - d.lastX, y - d.lastY);
			const steps = Math.max(1, Math.ceil(dist / Math.max(1, this.brushSize * 0.2)));
			const mode = this.tool === "eraser" ? "eraser" : this.tool === "grunge" ? "grunge" : "brush";
			for (let i = 1; i <= steps; i++) {
				const t = i / steps;
				this.stampDab(d.lastX + (x - d.lastX) * t, d.lastY + (y - d.lastY) * t, mode);
			}
			d.lastX = x;
			d.lastY = y;
			this.redrawDisplay();
		});

		const finishStroke = (e: PointerEvent) => {
			this.paintDrag = null;
			if (canvas.hasPointerCapture?.(e.pointerId)) {
				try {
					canvas.releasePointerCapture(e.pointerId);
				} catch {
					// ignore
				}
			}
		};
		canvas.addEventListener("pointerup", finishStroke);
		canvas.addEventListener("pointercancel", finishStroke);

		const idIn = DomBuilder.el("input", {
			type: "text",
			testId: "painter-target-id",
			value: this.targetTexId,
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				this.targetTexId = idIn.value;
			},
		});
		const nameIn = DomBuilder.el("input", {
			type: "text",
			value: this.targetTexName,
			className: "aqua-input mt-0.5 w-full py-0.5 text-[10px]",
			onInput: () => {
				this.targetTexName = nameIn.value;
			},
		});
		const normIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.normalStrength),
			attrs: { step: "0.5", min: "0.5", max: "10" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => {
				this.normalStrength = Math.max(0.5, Number(normIn.value) || 3);
			},
		});

		const saveTexBtn = DomBuilder.createAquaButton({
			label: "Save Painted Texture",
			icon: "save",
			variant: "primary",
			size: "xs",
			testId: "btn-painter-save-texture",
			onClick: () => {
				const back = this.ensureBackingCanvas();
				const cleanId =
					this.targetTexId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `tex_${Date.now().toString(36)}`;
				this.cb.onSavePaintedTexture({
					id: cleanId,
					name: this.targetTexName.trim() || cleanId,
					category: this.activeTexture?.category ?? "surface",
					channelKind: "albedo",
					dataUrl: back.toDataURL("image/png"),
					mimeType: "image/png",
					wrapMode: "tile_uniform",
					repeat: [1, 1],
					isCustom: true,
				});
			},
		});
		saveTexBtn.classList.add("w-full");

		const bakeBtn = DomBuilder.createAquaButton({
			label: "Bake Normal + Rough + AO & Material",
			icon: "layers",
			variant: "silver",
			size: "xs",
			testId: "btn-painter-bake-pbr",
			onClick: () => {
				const back = this.ensureBackingCanvas();
				const imgData = back.getContext("2d")!.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE);
				const baked = ProceduralPbrGenerator.bakeDerivedMapsFromAlbedoRgba(
					imgData.data,
					PAINT_SIZE,
					PAINT_SIZE,
					this.normalStrength,
					false,
				);
				const baseId =
					this.targetTexId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `tex_${Date.now().toString(36)}`;
				const nm = this.targetTexName.trim() || baseId;
				this.cb.onSaveGeneratedPbrSet({
					albedo: {
						id: baseId,
						name: nm,
						category: "surface",
						channelKind: "albedo",
						dataUrl: back.toDataURL("image/png"),
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [1, 1],
						isCustom: true,
					},
					normal: {
						id: `${baseId}_nrm`,
						name: `${nm} Normal`,
						category: "surface",
						channelKind: "normal",
						dataUrl: ProceduralPbrGenerator.rgbaToDataUrl(baked.normalRgba, PAINT_SIZE, PAINT_SIZE),
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [1, 1],
						isCustom: true,
					},
					roughness: {
						id: `${baseId}_rough`,
						name: `${nm} Roughness`,
						category: "surface",
						channelKind: "roughness",
						dataUrl: ProceduralPbrGenerator.rgbaToDataUrl(baked.roughnessRgba, PAINT_SIZE, PAINT_SIZE),
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [1, 1],
						isCustom: true,
					},
					ao: {
						id: `${baseId}_ao`,
						name: `${nm} AO`,
						category: "surface",
						channelKind: "ao",
						dataUrl: ProceduralPbrGenerator.rgbaToDataUrl(baked.aoRgba, PAINT_SIZE, PAINT_SIZE),
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [1, 1],
						isCustom: true,
					},
					material: {
						id: `mat_${baseId}`,
						name: `${nm} PBR`,
						color: "#ffffff",
						roughness: 0.85,
						metalness: 0.08,
						albedoTextureId: baseId,
						normalTextureId: `${baseId}_nrm`,
						normalScale: 1.25,
						roughnessTextureId: `${baseId}_rough`,
						aoTextureId: `${baseId}_ao`,
						aoIntensity: 0.9,
						wrapMode: "tile_uniform",
						tileScale: [1, 1],
						uvOffset: [0, 0],
						uvRotationDeg: 0,
						alphaTest: 0,
						transparent: false,
						doubleSided: false,
						isCustom: true,
					},
				});
			},
		});
		bakeBtn.classList.add("w-full");

		const exportBtn = DomBuilder.createAquaButton({
			label: "Export PNG",
			icon: "download",
			size: "xs",
			onClick: () => {
				const url = this.ensureBackingCanvas().toDataURL("image/png");
				const a = document.createElement("a");
				a.href = url;
				a.download = `${this.targetTexId || "texture"}.png`;
				document.body.appendChild(a);
				a.click();
				document.body.removeChild(a);
			},
		});
		exportBtn.classList.add("w-full");

		this.bodyHost.replaceChildren(
			toolsRow,
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-1.5 rounded border border-[#cfd5df] bg-white p-1" },
				colorInput,
				swatchesWrap,
				DomBuilder.el("label", { className: "flex items-center gap-1 text-[9.5px] text-[#333c4a]" }, sizeLabel, sizeRange),
				DomBuilder.el("label", { className: "flex items-center gap-1 text-[9.5px] text-[#333c4a]" }, alphaLabel, alphaRange),
			),
			DomBuilder.el(
				"div",
				{ className: "flex flex-wrap items-center gap-2 text-[9.5px]" },
				mkCheck("Seamless Tile Wrap", this.seamlessWrap, (v) => {
					this.seamlessWrap = v;
				}),
				mkCheck("Mirror X", this.mirrorX, (v) => {
					this.mirrorX = v;
				}),
				mkCheck("Mirror Y", this.mirrorY, (v) => {
					this.mirrorY = v;
				}),
				mkCheck("UV Guide Overlay", this.showUvGuide, (v) => {
					this.showUvGuide = v;
					uvGuideInput.hidden = !(v && !this.referenceUvMesh);
					this.redrawDisplay();
				}),
				uvGuideInput,
			),
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-1 gap-1.5 sm:grid-cols-12" },
				DomBuilder.el("div", { className: "sm:col-span-6" }, canvas),
				DomBuilder.el(
					"div",
					{ className: "space-y-1 sm:col-span-6" },
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, "Save Texture ID", idIn),
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, "Display Name", nameIn),
					DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, "Height-to-Normal Strength", normIn),
					saveTexBtn,
					bakeBtn,
					exportBtn,
				),
			),
		);
	}

	private renderPbrGenMode(): void {
		const presetSel = DomBuilder.el("select", {
			testId: "pbr-preset-select",
			className: "aqua-select mt-0.5 w-full py-0.5 text-[10px]",
		});
		for (const p of PRESET_LIST) presetSel.appendChild(DomBuilder.el("option", { value: p, text: p }));
		presetSel.value = this.pbrPreset;

		const baseIdIn = DomBuilder.el("input", {
			type: "text",
			value: this.pbrBaseId,
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onInput: () => {
				this.pbrBaseId = baseIdIn.value;
			},
		});
		const seedIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.pbrSeed),
			attrs: { step: "1" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
		});
		const sizeSel = DomBuilder.el(
			"select",
			{ className: "aqua-select mt-0.5 w-full py-0.5 font-mono text-[10px]" },
			DomBuilder.el("option", { value: "128", text: "128 × 128" }),
			DomBuilder.el("option", { value: "256", text: "256 × 256" }),
		);
		sizeSel.value = String(this.pbrSize);

		const roughIn = DomBuilder.el("input", {
			type: "number",
			value: String(this.pbrRoughScale),
			attrs: { step: "0.1", min: "0.1", max: "1.5" },
			className: "aqua-input mt-0.5 w-full py-0.5 font-mono text-[10px]",
			onChange: () => {
				this.pbrRoughScale = Math.max(0.1, Number(roughIn.value) || 1);
			},
		});

		const previewGrid = DomBuilder.el("div", {
			className: "grid grid-cols-4 gap-1 rounded border border-[#cfd5df] bg-white p-1",
		});

		let currentUrls: { albedo: string; normal: string; roughness: string; ao: string } | null = null;
		const rebuildPreviews = () => {
			const set = ProceduralPbrGenerator.generatePbrTextureSet(this.pbrPreset, this.pbrSize, this.pbrSeed);
			currentUrls = {
				albedo: ProceduralPbrGenerator.rgbaToDataUrl(set.albedoRgba, set.width, set.height),
				normal: ProceduralPbrGenerator.rgbaToDataUrl(set.normalRgba, set.width, set.height),
				roughness: ProceduralPbrGenerator.rgbaToDataUrl(set.roughnessRgba, set.width, set.height),
				ao: ProceduralPbrGenerator.rgbaToDataUrl(set.aoRgba, set.width, set.height),
			};
			const cards: Array<[string, string]> = [
				["Albedo", currentUrls.albedo],
				["Normal", currentUrls.normal],
				["Roughness", currentUrls.roughness],
				["AO", currentUrls.ao],
			];
			DomBuilder.replaceWithFragment(previewGrid, (f) => {
				for (const [label, url] of cards) {
					f.appendChild(
						DomBuilder.el(
							"div",
							{ className: "text-center" },
							url
								? DomBuilder.el("img", {
										attrs: { src: url, alt: label },
										className: "aspect-square w-full rounded border border-[#aeb4bf] object-cover",
									})
								: null,
							DomBuilder.el("span", { className: "font-mono text-[9px] text-[#4b5563]", text: label }),
						),
					);
				}
			});
		};

		presetSel.addEventListener("change", () => {
			this.pbrPreset = presetSel.value as AssetLibraryTypes.ProceduralTexturePreset;
			this.pbrBaseId = `pbr_${this.pbrPreset}`;
			baseIdIn.value = this.pbrBaseId;
			rebuildPreviews();
		});
		seedIn.addEventListener("change", () => {
			this.pbrSeed = Number(seedIn.value) || 1;
			rebuildPreviews();
		});
		sizeSel.addEventListener("change", () => {
			this.pbrSize = Number(sizeSel.value) || 128;
			rebuildPreviews();
		});

		rebuildPreviews();

		const saveBtn = DomBuilder.createAquaButton({
			label: "Generate & Save Full PBR Material",
			icon: "sparkles",
			variant: "primary",
			size: "xs",
			testId: "btn-pbr-generate-save",
			onClick: () => {
				if (!currentUrls) return;
				const cleanBase =
					this.pbrBaseId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `pbr_${this.pbrPreset}`;
				const dispName = this.pbrPreset.replace(/_/g, " ");
				this.cb.onSaveGeneratedPbrSet({
					albedo: {
						id: `${cleanBase}_albedo`,
						name: `${dispName} Albedo`,
						category: "surface",
						channelKind: "albedo",
						dataUrl: currentUrls.albedo,
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [2, 2],
						isCustom: true,
					},
					normal: {
						id: `${cleanBase}_nrm`,
						name: `${dispName} Normal`,
						category: "surface",
						channelKind: "normal",
						dataUrl: currentUrls.normal,
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [2, 2],
						isCustom: true,
					},
					roughness: {
						id: `${cleanBase}_rough`,
						name: `${dispName} Roughness`,
						category: "surface",
						channelKind: "roughness",
						dataUrl: currentUrls.roughness,
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [2, 2],
						isCustom: true,
					},
					ao: {
						id: `${cleanBase}_ao`,
						name: `${dispName} AO`,
						category: "surface",
						channelKind: "ao",
						dataUrl: currentUrls.ao,
						mimeType: "image/png",
						wrapMode: "tile_uniform",
						repeat: [2, 2],
						isCustom: true,
					},
					material: {
						id: `mat_${cleanBase}`,
						name: `${dispName} PBR Material`,
						color: "#ffffff",
						roughness: Math.min(1, 0.85 * this.pbrRoughScale),
						metalness:
							this.pbrPreset === "diamond_plate" ||
							this.pbrPreset === "metal_panel" ||
							this.pbrPreset === "copper_brushed"
								? 0.82
								: 0.08,
						albedoTextureId: `${cleanBase}_albedo`,
						normalTextureId: `${cleanBase}_nrm`,
						normalScale: 1.35,
						roughnessTextureId: `${cleanBase}_rough`,
						aoTextureId: `${cleanBase}_ao`,
						aoIntensity: 0.9,
						wrapMode: "tile_uniform",
						tileScale: [2, 2],
						uvOffset: [0, 0],
						uvRotationDeg: 0,
						alphaTest: 0,
						transparent: false,
						doubleSided: false,
						isCustom: true,
					},
				});
			},
		});
		saveBtn.classList.add("w-full");

		this.bodyHost.replaceChildren(
			DomBuilder.el(
				"div",
				{ className: "grid grid-cols-2 gap-1 sm:grid-cols-4" },
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Surface Preset", presetSel),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Seed", seedIn),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Size (px)", sizeSel),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Rough Scale", roughIn),
			),
			DomBuilder.el("label", { className: "block text-[9.5px] text-[#4b5563]" }, "Base Asset ID", baseIdIn),
			previewGrid,
			saveBtn,
		);
	}
}
