import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Brush,
	Download,
	Eraser,
	Layers,
	PaintBucket,
	Pipette,
	RefreshCw,
	Save,
	Sparkles,
	Square,
	Undo2,
} from "lucide-react";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { ProceduralPbrGenerator } from "../../assets/ProceduralPbrGenerator";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";

export interface TexturePainterPanelProps {
	activeTexture: AssetLibraryTypes.TextureAssetDef | null;
	referenceUvMesh?: MeshModelerTypes.EditableMeshData | null;
	onSavePaintedTexture: (tex: AssetLibraryTypes.TextureAssetDef) => void;
	onSaveGeneratedPbrSet: (bundle: {
		albedo: AssetLibraryTypes.TextureAssetDef;
		normal: AssetLibraryTypes.TextureAssetDef;
		roughness: AssetLibraryTypes.TextureAssetDef;
		ao: AssetLibraryTypes.TextureAssetDef;
		material: AssetLibraryTypes.MaterialAssetDef;
	}) => void;
	onStatusMessage?: (msg: string) => void;
}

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

export const TexturePainterPanel: React.FC<TexturePainterPanelProps> = ({
	activeTexture,
	referenceUvMesh,
	onSavePaintedTexture,
	onSaveGeneratedPbrSet,
	onStatusMessage,
}) => {
	const [studioMode, setStudioMode] = useState<StudioSubMode>("paint");

	// Paint Canvas State (256x256 backing store)
	const PAINT_SIZE = 256;
	const backingCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const undoStackRef = useRef<ImageData[]>([]);

	const [tool, setTool] = useState<PaintTool>("brush");
	const [colorHex, setColorHex] = useState<string>("#f59e0b");
	const [brushSize, setBrushSize] = useState<number>(10);
	const [brushOpacity, setBrushOpacity] = useState<number>(1);
	const [seamlessWrap, setSeamlessWrap] = useState<boolean>(true);
	const [mirrorX, setMirrorX] = useState<boolean>(false);
	const [mirrorY, setMirrorY] = useState<boolean>(false);
	const [showUvGuide, setShowUvGuide] = useState<boolean>(false);
	const [uvGuideTexId, setUvGuideTexId] = useState<string>("");
	const [targetTexId, setTargetTexId] = useState<string>(
		() => activeTexture?.id ?? "tex_painted_custom",
	);
	const [targetTexName, setTargetTexName] = useState<string>(
		() => activeTexture?.name ?? "Painted Texture",
	);
	const [normalStrength, setNormalStrength] = useState<number>(3.4);

	// PBR Generator State
	const [pbrPreset, setPbrPreset] = useState<AssetLibraryTypes.ProceduralTexturePreset>("diamond_plate");
	const [pbrSeed, setPbrSeed] = useState<number>(101);
	const [pbrSize, setPbrSize] = useState<number>(128);
	const [pbrBaseId, setPbrBaseId] = useState<string>("pbr_diamond_plate");
	const [pbrRoughScale, setPbrRoughScale] = useState<number>(1.0);

	// Ensure offscreen backing canvas initialized once
	const ensureBackingCanvas = useCallback((): HTMLCanvasElement => {
		if (!backingCanvasRef.current) {
			const c = document.createElement("canvas");
			c.width = PAINT_SIZE;
			c.height = PAINT_SIZE;
			const ctx = c.getContext("2d")!;
			ctx.fillStyle = "#5a6270";
			ctx.fillRect(0, 0, PAINT_SIZE, PAINT_SIZE);
			backingCanvasRef.current = c;
		}
		return backingCanvasRef.current;
	}, []);

	const redrawDisplay = useCallback(() => {
		const back = ensureBackingCanvas();
		const disp = displayCanvasRef.current;
		if (!disp) return;
		const ctx = disp.getContext("2d");
		if (!ctx) return;

		ctx.clearRect(0, 0, disp.width, disp.height);
		// Subtle dark check under transparent pixels
		const cells = 16;
		const cs = disp.width / cells;
		for (let r = 0; r < cells; r++) {
			for (let c = 0; c < cells; c++) {
				ctx.fillStyle = (r + c) % 2 === 0 ? "#181d26" : "#11151d";
				ctx.fillRect(c * cs, r * cs, cs, cs);
			}
		}
		ctx.drawImage(back, 0, 0, disp.width, disp.height);

		// Optional non-destructive UV wireframe overlay
		if (showUvGuide && referenceUvMesh) {
			ctx.save();
			ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
			ctx.lineWidth = 1;
			for (const f of referenceUvMesh.faces) {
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
		} else if (showUvGuide && uvGuideTexId) {
			const tex = AssetLibrary.getTextureById(uvGuideTexId);
			if (tex?.dataUrl) {
				const img = new Image();
				img.onload = () => ctx.drawImage(img, 0, 0, disp.width, disp.height);
				img.src = tex.dataUrl;
			}
		}
	}, [ensureBackingCanvas, referenceUvMesh, showUvGuide, uvGuideTexId]);

	useEffect(() => {
		redrawDisplay();
	}, [redrawDisplay, studioMode]);

	const pushUndo = useCallback(() => {
		const back = ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		const snap = ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE);
		undoStackRef.current.push(snap);
		if (undoStackRef.current.length > 24) undoStackRef.current.shift();
	}, [ensureBackingCanvas]);

	const loadTextureIntoCanvas = useCallback(
		(tex: AssetLibraryTypes.TextureAssetDef) => {
			const back = ensureBackingCanvas();
			const ctx = back.getContext("2d")!;
			pushUndo();
			if (tex.dataUrl) {
				const img = new Image();
				img.onload = () => {
					ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
					ctx.drawImage(img, 0, 0, PAINT_SIZE, PAINT_SIZE);
					redrawDisplay();
				};
				img.src = tex.dataUrl;
			} else {
				const proc = AssetMaterialFactory.getTextureCanvasOrImage(tex.id);
				ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
				ctx.drawImage(proc, 0, 0, PAINT_SIZE, PAINT_SIZE);
				redrawDisplay();
			}
			setTargetTexId(tex.id);
			setTargetTexName(tex.name);
			onStatusMessage?.(`Loaded "${tex.id}" into Paint Studio.`);
		},
		[ensureBackingCanvas, pushUndo, redrawDisplay, onStatusMessage],
	);

	// Helper: stamp circular dab (optionally 3x3 tiled wrap + mirror X/Y)
	const stampDab = (px: number, py: number, mode: "brush" | "eraser" | "grunge") => {
		const back = ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		const points: Array<[number, number]> = [[px, py]];
		if (mirrorX) points.push([PAINT_SIZE - px, py]);
		if (mirrorY) points.push([px, PAINT_SIZE - py]);
		if (mirrorX && mirrorY) points.push([PAINT_SIZE - px, PAINT_SIZE - py]);

		const tileOffsets = seamlessWrap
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
		ctx.globalAlpha = brushOpacity;
		if (mode === "eraser") {
			ctx.globalCompositeOperation = "destination-out";
			ctx.fillStyle = "rgba(0,0,0,1)";
		} else {
			ctx.globalCompositeOperation = "source-over";
			ctx.fillStyle = colorHex;
		}

		for (const [bx, by] of points) {
			for (const [ox, oy] of tileOffsets) {
				const cx = bx + ox;
				const cy = by + oy;
				if (cx < -brushSize || cx > PAINT_SIZE + brushSize || cy < -brushSize || cy > PAINT_SIZE + brushSize) {
					continue;
				}
				if (mode === "grunge") {
					const dots = Math.max(4, Math.round(brushSize * 1.4));
					for (let k = 0; k < dots; k++) {
						const ang = Math.random() * Math.PI * 2;
						const rad = Math.random() * brushSize * 0.65;
						const rSz = Math.max(0.8, Math.random() * 2.4);
						ctx.fillRect(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, rSz, rSz);
					}
				} else {
					ctx.beginPath();
					ctx.arc(cx, cy, brushSize * 0.5, 0, Math.PI * 2);
					ctx.fill();
				}
			}
		}
		ctx.restore();
	};

	const floodFill = (startX: number, startY: number, fillHex: string) => {
		const back = ensureBackingCanvas();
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
			d[idx + 3] = Math.round(brushOpacity * 255);
			stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
		}
		ctx.putImageData(img, 0, 0);
	};

	const paintDragRef = useRef<{
		active: boolean;
		lastX: number;
		lastY: number;
		startX: number;
		startY: number;
		snapshot?: ImageData;
	} | null>(null);

	const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
		const rect = e.currentTarget.getBoundingClientRect();
		const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * PAINT_SIZE;
		const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * PAINT_SIZE;
		return [x, y];
	};

	const handlePaintDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (e.button !== 0) return;
		const [x, y] = getCanvasPoint(e);
		const back = ensureBackingCanvas();
		const ctx = back.getContext("2d")!;

		if (tool === "eyedropper") {
			const ix = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(x)));
			const iy = Math.max(0, Math.min(PAINT_SIZE - 1, Math.floor(y)));
			const px = ctx.getImageData(ix, iy, 1, 1).data;
			setColorHex(rgbToHex(px[0], px[1], px[2]));
			setTool("brush");
			return;
		}

		pushUndo();
		if (tool === "fill") {
			floodFill(x, y, colorHex);
			redrawDisplay();
			return;
		}

		e.currentTarget.setPointerCapture(e.pointerId);
		if (tool === "line" || tool === "rect") {
			paintDragRef.current = {
				active: true,
				lastX: x,
				lastY: y,
				startX: x,
				startY: y,
				snapshot: ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE),
			};
			return;
		}

		paintDragRef.current = { active: true, lastX: x, lastY: y, startX: x, startY: y };
		stampDab(x, y, tool === "eraser" ? "eraser" : tool === "grunge" ? "grunge" : "brush");
		redrawDisplay();
	};

	const handlePaintMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const d = paintDragRef.current;
		if (!d?.active) return;
		const [x, y] = getCanvasPoint(e);
		const back = ensureBackingCanvas();
		const ctx = back.getContext("2d")!;

		if (tool === "line" || tool === "rect") {
			if (d.snapshot) ctx.putImageData(d.snapshot, 0, 0);
			ctx.save();
			ctx.globalAlpha = brushOpacity;
			ctx.strokeStyle = colorHex;
			ctx.fillStyle = colorHex;
			ctx.lineWidth = Math.max(1, brushSize * 0.4);
			if (tool === "line") {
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
			redrawDisplay();
			return;
		}

		const dist = Math.hypot(x - d.lastX, y - d.lastY);
		const steps = Math.max(1, Math.ceil(dist / Math.max(1, brushSize * 0.2)));
		const mode = tool === "eraser" ? "eraser" : tool === "grunge" ? "grunge" : "brush";
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			stampDab(d.lastX + (x - d.lastX) * t, d.lastY + (y - d.lastY) * t, mode);
		}
		d.lastX = x;
		d.lastY = y;
		redrawDisplay();
	};

	const handlePaintUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
		paintDragRef.current = null;
		if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
			try {
				e.currentTarget.releasePointerCapture(e.pointerId);
			} catch {
				// ignore
			}
		}
	};

	const handleUndo = () => {
		const prev = undoStackRef.current.pop();
		if (!prev) return;
		const back = ensureBackingCanvas();
		back.getContext("2d")!.putImageData(prev, 0, 0);
		redrawDisplay();
	};

	const handleSaveCurrentCanvas = () => {
		const back = ensureBackingCanvas();
		const cleanId =
			targetTexId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `tex_${Date.now().toString(36)}`;
		const dataUrl = back.toDataURL("image/png");
		const texAsset: AssetLibraryTypes.TextureAssetDef = {
			id: cleanId,
			name: targetTexName.trim() || cleanId,
			category: activeTexture?.category ?? "surface",
			channelKind: "albedo",
			dataUrl,
			mimeType: "image/png",
			wrapMode: "tile_uniform",
			repeat: [1, 1],
			isCustom: true,
		};
		onSavePaintedTexture(texAsset);
	};

	const handleBakeMapsFromPainted = () => {
		const back = ensureBackingCanvas();
		const ctx = back.getContext("2d")!;
		const imgData = ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE);
		const baked = ProceduralPbrGenerator.bakeDerivedMapsFromAlbedoRgba(
			imgData.data,
			PAINT_SIZE,
			PAINT_SIZE,
			normalStrength,
			false,
		);
		const baseId =
			targetTexId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `tex_${Date.now().toString(36)}`;
		const albedoUrl = back.toDataURL("image/png");
		const normalUrl = ProceduralPbrGenerator.rgbaToDataUrl(baked.normalRgba, PAINT_SIZE, PAINT_SIZE);
		const roughUrl = ProceduralPbrGenerator.rgbaToDataUrl(baked.roughnessRgba, PAINT_SIZE, PAINT_SIZE);
		const aoUrl = ProceduralPbrGenerator.rgbaToDataUrl(baked.aoRgba, PAINT_SIZE, PAINT_SIZE);

		onSaveGeneratedPbrSet({
			albedo: {
				id: baseId,
				name: targetTexName.trim() || baseId,
				category: "surface",
				channelKind: "albedo",
				dataUrl: albedoUrl,
				mimeType: "image/png",
				wrapMode: "tile_uniform",
				repeat: [1, 1],
				isCustom: true,
			},
			normal: {
				id: `${baseId}_nrm`,
				name: `${targetTexName || baseId} Normal`,
				category: "surface",
				channelKind: "normal",
				dataUrl: normalUrl,
				mimeType: "image/png",
				wrapMode: "tile_uniform",
				repeat: [1, 1],
				isCustom: true,
			},
			roughness: {
				id: `${baseId}_rough`,
				name: `${targetTexName || baseId} Roughness`,
				category: "surface",
				channelKind: "roughness",
				dataUrl: roughUrl,
				mimeType: "image/png",
				wrapMode: "tile_uniform",
				repeat: [1, 1],
				isCustom: true,
			},
			ao: {
				id: `${baseId}_ao`,
				name: `${targetTexName || baseId} AO`,
				category: "surface",
				channelKind: "ao",
				dataUrl: aoUrl,
				mimeType: "image/png",
				wrapMode: "tile_uniform",
				repeat: [1, 1],
				isCustom: true,
			},
			material: {
				id: `mat_${baseId}`,
				name: `${targetTexName || baseId} PBR`,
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
	};

	// Procedural PBR Preview Sets
	const pbrPreviewUrls = useMemo(() => {
		if (studioMode !== "pbr_gen") return null;
		const set = ProceduralPbrGenerator.generatePbrTextureSet(pbrPreset, pbrSize, pbrSeed);
		return {
			set,
			albedo: ProceduralPbrGenerator.rgbaToDataUrl(set.albedoRgba, set.width, set.height),
			normal: ProceduralPbrGenerator.rgbaToDataUrl(set.normalRgba, set.width, set.height),
			roughness: ProceduralPbrGenerator.rgbaToDataUrl(set.roughnessRgba, set.width, set.height),
			ao: ProceduralPbrGenerator.rgbaToDataUrl(set.aoRgba, set.width, set.height),
		};
	}, [studioMode, pbrPreset, pbrSize, pbrSeed]);

	return (
		<div className="space-y-1 border border-stone-700 bg-[#0b0e14] p-1 text-[10px]">
			<div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-800 pb-1">
				<div className="flex items-center gap-0.5">
					<button
						type="button"
						data-testid="painter-mode-paint"
						onClick={() => setStudioMode("paint")}
						className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold ${
							studioMode === "paint"
								? "bg-amber-500 text-stone-950"
								: "bg-stone-900 text-stone-300 hover:bg-stone-800"
						}`}
					>
						<Brush className="h-3 w-3" />
						<span>Canvas Paint Studio</span>
					</button>
					<button
						type="button"
						data-testid="painter-mode-pbr"
						onClick={() => setStudioMode("pbr_gen")}
						className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold ${
							studioMode === "pbr_gen"
								? "bg-sky-600 text-white"
								: "bg-stone-900 text-stone-300 hover:bg-stone-800"
						}`}
					>
						<Layers className="h-3 w-3" />
						<span>Procedural PBR Generator</span>
					</button>
				</div>
				{activeTexture && studioMode === "paint" && (
					<button
						type="button"
						data-testid="btn-painter-load-active"
						onClick={() => loadTextureIntoCanvas(activeTexture)}
						className="inline-flex items-center gap-0.5 border border-sky-500/40 bg-sky-950/60 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200 hover:bg-sky-900"
					>
						<RefreshCw className="h-2.5 w-2.5" />
						<span>Load "{activeTexture.id}"</span>
					</button>
				)}
			</div>

			{studioMode === "paint" ? (
				<div className="space-y-1">
					{/* Tools + Swatches */}
					<div className="flex flex-wrap items-center gap-1">
						{(
							[
								["brush", Brush, "Brush"],
								["eraser", Eraser, "Erase"],
								["fill", PaintBucket, "Fill"],
								["grunge", Sparkles, "Grunge"],
								["line", Square, "Line"],
								["rect", Square, "Rect"],
								["eyedropper", Pipette, "Pick"],
							] as const
						).map(([id, Icon, lbl]) => (
							<button
								key={id}
								type="button"
								data-testid={`paint-tool-${id}`}
								onClick={() => setTool(id)}
								className={`inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-bold ${
									tool === id ? "bg-amber-500 text-stone-950" : "bg-stone-900 text-stone-300 hover:bg-stone-800"
								}`}
							>
								<Icon className="h-2.5 w-2.5" />
								<span>{lbl}</span>
							</button>
						))}
						<button
							type="button"
							onClick={handleUndo}
							className="inline-flex items-center gap-0.5 bg-stone-800 px-1 py-0.5 text-[9px] text-stone-200 hover:bg-stone-700"
						>
							<Undo2 className="h-2.5 w-2.5" />
							<span>Undo</span>
						</button>
					</div>

					{/* Brush Parameters + Quick Color Swatches */}
					<div className="flex flex-wrap items-center gap-1.5 border border-stone-800 bg-stone-950 p-1">
						<input
							type="color"
							value={colorHex}
							onChange={(e) => setColorHex(e.target.value)}
							aria-label="Paint Color"
							className="h-5 w-7 cursor-pointer border border-stone-700 bg-transparent"
						/>
						<div className="flex items-center gap-0.5">
							{QUICK_SWATCHES.map((sw) => (
								<button
									key={sw}
									type="button"
									onClick={() => setColorHex(sw)}
									className={`h-4 w-4 border ${
										colorHex.toLowerCase() === sw ? "border-white" : "border-stone-700"
									}`}
									style={{ backgroundColor: sw }}
									aria-label={`Color ${sw}`}
								/>
							))}
						</div>
						<label className="flex items-center gap-1 text-[9px] text-stone-300">
							<span>Size: {brushSize}</span>
							<input
								type="range"
								min={1}
								max={48}
								value={brushSize}
								onChange={(e) => setBrushSize(Number(e.target.value))}
								className="w-16 accent-amber-500"
							/>
						</label>
						<label className="flex items-center gap-1 text-[9px] text-stone-300">
							<span>Alpha: {Math.round(brushOpacity * 100)}%</span>
							<input
								type="range"
								min={10}
								max={100}
								value={Math.round(brushOpacity * 100)}
								onChange={(e) => setBrushOpacity(Number(e.target.value) / 100)}
								className="w-14 accent-amber-500"
							/>
						</label>
					</div>

					{/* Seamless Tiling + Mirror + UV Wireframe Guide */}
					<div className="flex flex-wrap items-center gap-2 text-[9px] text-stone-300">
						<label className="flex items-center gap-1">
							<input
								type="checkbox"
								checked={seamlessWrap}
								onChange={(e) => setSeamlessWrap(e.target.checked)}
								className="h-3 w-3 accent-emerald-500"
							/>
							<span>Seamless Tile Wrap</span>
						</label>
						<label className="flex items-center gap-1">
							<input
								type="checkbox"
								checked={mirrorX}
								onChange={(e) => setMirrorX(e.target.checked)}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Mirror X</span>
						</label>
						<label className="flex items-center gap-1">
							<input
								type="checkbox"
								checked={mirrorY}
								onChange={(e) => setMirrorY(e.target.checked)}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Mirror Y</span>
						</label>
						<label className="flex items-center gap-1">
							<input
								type="checkbox"
								checked={showUvGuide}
								onChange={(e) => setShowUvGuide(e.target.checked)}
								className="h-3 w-3 accent-sky-500"
							/>
							<span>UV Guide Overlay</span>
						</label>
						{showUvGuide && !referenceUvMesh && (
							<input
								type="text"
								value={uvGuideTexId}
								onChange={(e) => setUvGuideTexId(e.target.value)}
								placeholder="uv_guide_..."
								className="w-24 border border-stone-700 bg-stone-950 px-1 py-0.2 font-mono text-[9px]"
							/>
						)}
					</div>

					{/* Interactive Paint Canvas + Output Metadata */}
					<div className="grid grid-cols-1 gap-1 sm:grid-cols-12">
						<div className="sm:col-span-6">
							<canvas
								ref={displayCanvasRef}
								data-testid="texture-painter-canvas"
								width={256}
								height={256}
								onPointerDown={handlePaintDown}
								onPointerMove={handlePaintMove}
								onPointerUp={handlePaintUp}
								className="aspect-square w-full max-w-[260px] cursor-crosshair touch-none border border-stone-700"
								style={{ imageRendering: "pixelated" }}
							/>
						</div>
						<div className="space-y-1 sm:col-span-6">
							<label className="block text-[9px] text-stone-400">
								Save Texture ID
								<input
									type="text"
									data-testid="painter-target-id"
									value={targetTexId}
									onChange={(e) => setTargetTexId(e.target.value)}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
							<label className="block text-[9px] text-stone-400">
								Display Name
								<input
									type="text"
									value={targetTexName}
									onChange={(e) => setTargetTexName(e.target.value)}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
								/>
							</label>
							<label className="block text-[9px] text-stone-400">
								Height-to-Normal Strength
								<input
									type="number"
									step={0.5}
									min={0.5}
									max={10}
									value={normalStrength}
									onChange={(e) => setNormalStrength(Math.max(0.5, Number(e.target.value) || 3))}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>

							<button
								type="button"
								data-testid="btn-painter-save-texture"
								onClick={handleSaveCurrentCanvas}
								className="inline-flex w-full items-center justify-center gap-1 bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
							>
								<Save className="h-3 w-3" />
								<span>Save Painted Texture</span>
							</button>

							<button
								type="button"
								data-testid="btn-painter-bake-pbr"
								onClick={handleBakeMapsFromPainted}
								className="inline-flex w-full items-center justify-center gap-1 bg-indigo-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-indigo-500"
							>
								<Layers className="h-3 w-3" />
								<span>Bake Normal + Rough + AO &amp; Material</span>
							</button>

							<button
								type="button"
								onClick={() => {
									const back = ensureBackingCanvas();
									const url = back.toDataURL("image/png");
									const a = document.createElement("a");
									a.href = url;
									a.download = `${targetTexId || "texture"}.png`;
									document.body.appendChild(a);
									a.click();
									document.body.removeChild(a);
								}}
								className="inline-flex w-full items-center justify-center gap-1 border border-stone-700 bg-stone-900 px-2 py-0.5 text-[9px] text-stone-200 hover:bg-stone-800"
							>
								<Download className="h-3 w-3" />
								<span>Export PNG</span>
							</button>
						</div>
					</div>
				</div>
			) : (
				<div className="space-y-1">
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						<label className="text-[9px] text-stone-400">
							Surface Preset
							<select
								data-testid="pbr-preset-select"
								value={pbrPreset}
								onChange={(e) => {
									const p = e.target.value as AssetLibraryTypes.ProceduralTexturePreset;
									setPbrPreset(p);
									setPbrBaseId(`pbr_${p}`);
								}}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
							>
								{PRESET_LIST.map((p) => (
									<option key={p} value={p}>
										{p}
									</option>
								))}
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							Seed
							<input
								type="number"
								step={1}
								value={pbrSeed}
								onChange={(e) => setPbrSeed(Number(e.target.value) || 1)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
							/>
						</label>
						<label className="text-[9px] text-stone-400">
							Size (px)
							<select
								value={pbrSize}
								onChange={(e) => setPbrSize(Number(e.target.value) || 128)}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
							>
								<option value={128}>128 × 128</option>
								<option value={256}>256 × 256</option>
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							Rough Scale
							<input
								type="number"
								step={0.1}
								min={0.1}
								max={1.5}
								value={pbrRoughScale}
								onChange={(e) => setPbrRoughScale(Math.max(0.1, Number(e.target.value) || 1))}
								className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
							/>
						</label>
					</div>

					<label className="block text-[9px] text-stone-400">
						Base Asset ID
						<input
							type="text"
							value={pbrBaseId}
							onChange={(e) => setPbrBaseId(e.target.value)}
							className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px]"
						/>
					</label>

					{pbrPreviewUrls && (
						<div className="grid grid-cols-4 gap-1 border border-stone-800 bg-stone-950 p-1">
							{(
								[
									["Albedo", pbrPreviewUrls.albedo],
									["Normal", pbrPreviewUrls.normal],
									["Roughness", pbrPreviewUrls.roughness],
									["AO", pbrPreviewUrls.ao],
								] as const
							).map(([label, url]) => (
								<div key={label} className="text-center">
									{url ? (
										<img src={url} alt={label} className="aspect-square w-full border border-stone-700 object-cover" />
									) : null}
									<span className="font-mono text-[9px] text-stone-400">{label}</span>
								</div>
							))}
						</div>
					)}

					<button
						type="button"
						data-testid="btn-pbr-generate-save"
						disabled={!pbrPreviewUrls}
						onClick={() => {
							if (!pbrPreviewUrls) return;
							const cleanBase =
								pbrBaseId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_") || `pbr_${pbrPreset}`;
							const dispName = pbrPreset.replace(/_/g, " ");
							onSaveGeneratedPbrSet({
								albedo: {
									id: `${cleanBase}_albedo`,
									name: `${dispName} Albedo`,
									category: "surface",
									channelKind: "albedo",
									dataUrl: pbrPreviewUrls.albedo,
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
									dataUrl: pbrPreviewUrls.normal,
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
									dataUrl: pbrPreviewUrls.roughness,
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
									dataUrl: pbrPreviewUrls.ao,
									mimeType: "image/png",
									wrapMode: "tile_uniform",
									repeat: [2, 2],
									isCustom: true,
								},
								material: {
									id: `mat_${cleanBase}`,
									name: `${dispName} PBR Material`,
									color: "#ffffff",
									roughness: Math.min(1, 0.85 * pbrRoughScale),
									metalness:
										pbrPreset === "diamond_plate" ||
										pbrPreset === "metal_panel" ||
										pbrPreset === "copper_brushed"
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
						}}
						className="inline-flex w-full items-center justify-center gap-1 bg-sky-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-500"
					>
						<Sparkles className="h-3 w-3" />
						<span>Generate &amp; Save Full PBR Material</span>
					</button>
				</div>
			)}
		</div>
	);
};
