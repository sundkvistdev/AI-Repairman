import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Download,
	FlipHorizontal,
	FlipVertical,
	Grid,
	Image as ImageIcon,
	Layers,
	Magnet,
	Maximize2,
	Move,
	RotateCw,
	Scale,
	Sparkles,
} from "lucide-react";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { UvUnwrapper } from "../../modeling/UvUnwrapper";
import { UvUnwrapperTypes } from "../../modeling/UvUnwrapperTypes";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";

export interface UvEditorPanelProps {
	mesh: MeshModelerTypes.EditableMeshData | null;
	selectedMeshFaces: number[];
	activeMaterialId?: string;
	onChangeMeshFaces: (faces: number[]) => void;
	onApplyUvEdit: (
		mutator: (mesh: MeshModelerTypes.EditableMeshData) => MeshModelerTypes.EditableMeshData,
		summary: string,
	) => void;
	onSaveUvWireframeAsset?: (id: string, name: string, dataUrl: string) => void;
}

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

export const UvEditorPanel: React.FC<UvEditorPanelProps> = ({
	mesh,
	selectedMeshFaces,
	activeMaterialId,
	onChangeMeshFaces,
	onApplyUvEdit,
	onSaveUvWireframeAsset,
}) => {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const containerRef = useRef<HTMLDivElement | null>(null);

	const [selectMode, setSelectMode] = useState<UvSelectMode>("island");
	const [toolMode, setToolMode] = useState<UvToolMode>("translate");
	const [backdropMode, setBackdropMode] = useState<UvBackdropMode>("checker");
	const [snapGrid, setSnapGrid] = useState<boolean>(false);
	const [syncSelection3d, setSyncSelection3d] = useState<boolean>(true);
	const [smartAngleDeg, setSmartAngleDeg] = useState<number>(42);
	const [packMargin, setPackMargin] = useState<number>(0.02);

	const [manualDu, setManualDu] = useState<number>(0);
	const [manualDv, setManualDv] = useState<number>(0);
	const [manualRotDeg, setManualRotDeg] = useState<number>(90);
	const [manualScale, setManualScale] = useState<number>(0.5);

	// Interactive UV selection + live preview mesh during canvas drag
	const [selectedCorners, setSelectedCorners] = useState<UvUnwrapperTypes.UvCornerRef[]>([]);
	const [previewMesh, setPreviewMesh] = useState<MeshModelerTypes.EditableMeshData | null>(null);
	const [cursorUv, setCursorUv] = useState<[number, number]>([0.5, 0.5]);

	// Pan & zoom state inside canvas normalized pixel coords
	const [viewPan, setViewPan] = useState<[number, number]>([0, 0]);
	const [viewZoom, setViewZoom] = useState<number>(1);
	const [canvasSize, setCanvasSize] = useState<[number, number]>([420, 380]);

	const ensuredMesh = useMemo(() => {
		if (!mesh) return null;
		return UvUnwrapper.ensureCornerUvs(mesh);
	}, [mesh]);

	const displayMesh = previewMesh ?? ensuredMesh;

	const islands = useMemo(
		() => (displayMesh ? UvUnwrapper.extractUvIslands(displayMesh) : []),
		[displayMesh],
	);

	const distortionMetrics = useMemo(
		() => (displayMesh ? UvUnwrapper.computeUvDistortionMetrics(displayMesh) : []),
		[displayMesh],
	);

	const avgDistortionPct = useMemo(() => {
		if (distortionMetrics.length === 0) return 0;
		const sum = distortionMetrics.reduce((s, d) => s + d.distortionScore, 0);
		return Math.round((sum / distortionMetrics.length) * 100);
	}, [distortionMetrics]);

	// Sync 3D face selection -> UV corner selection
	useEffect(() => {
		if (!syncSelection3d || !ensuredMesh) return;
		if (selectedMeshFaces.length === 0) return;
		const next: UvUnwrapperTypes.UvCornerRef[] = [];
		for (const fi of selectedMeshFaces) {
			const f = ensuredMesh.faces[fi];
			if (!f) continue;
			for (let ci = 0; ci < f.indices.length; ci++) {
				next.push({ faceIndex: fi, cornerIndex: ci });
			}
		}
		setSelectedCorners(next);
	}, [selectedMeshFaces, syncSelection3d, ensuredMesh]);

	// Reset preview mesh whenever authoritative mesh updates
	useEffect(() => {
		setPreviewMesh(null);
	}, [mesh]);

	// Keep canvas crisp with container ResizeObserver
	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;
		const updateSize = () => {
			const w = Math.max(200, Math.floor(el.clientWidth));
			const h = Math.max(180, Math.floor(el.clientHeight));
			setCanvasSize([w, h]);
		};
		updateSize();
		const obs = new ResizeObserver(updateSize);
		obs.observe(el);
		return () => obs.disconnect();
	}, []);

	// Resolve active material albedo texture preview canvas
	const activeTexCanvas = useMemo(() => {
		if (backdropMode !== "texture" || !activeMaterialId) return null;
		const assets = DeveloperContentStore.getAssets();
		const mat = AssetLibrary.getMaterialById(activeMaterialId, assets);
		const texId = mat?.albedoTextureId ?? (AssetLibrary.getTextureById(activeMaterialId, assets) ? activeMaterialId : null);
		if (!texId) return null;
		return AssetMaterialFactory.getTextureCanvasOrImage(texId, assets);
	}, [backdropMode, activeMaterialId]);

	// Coordinate helpers: UV [0..1] <-> Canvas pixels (V=0 bottom, V=1 top)
	const getLayoutMetrics = useCallback(() => {
		const [w, h] = canvasSize;
		const unitPx = Math.min(w, h) * 0.78 * viewZoom;
		const originX = w * 0.5 - unitPx * 0.5 + viewPan[0];
		const originY = h * 0.5 + unitPx * 0.5 + viewPan[1];
		return { w, h, unitPx, originX, originY };
	}, [canvasSize, viewPan, viewZoom]);

	const uvToScreen = useCallback(
		(u: number, v: number): [number, number] => {
			const { originX, originY, unitPx } = getLayoutMetrics();
			return [originX + u * unitPx, originY - v * unitPx];
		},
		[getLayoutMetrics],
	);

	const screenToUv = useCallback(
		(sx: number, sy: number): [number, number] => {
			const { originX, originY, unitPx } = getLayoutMetrics();
			const inv = 1 / Math.max(1, unitPx);
			return [(sx - originX) * inv, (originY - sy) * inv];
		},
		[getLayoutMetrics],
	);

	// Draw 2D UV Canvas
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const [w, h] = canvasSize;
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		ctx.fillStyle = "#090c11";
		ctx.fillRect(0, 0, w, h);

		const { originX, originY, unitPx } = getLayoutMetrics();
		const tileLeft = originX;
		const tileTop = originY - unitPx;

		// Background tile [0..1]x[0..1]
		if (backdropMode === "checker") {
			const cells = 16;
			const cellSize = unitPx / cells;
			for (let r = 0; r < cells; r++) {
				for (let c = 0; c < cells; c++) {
					ctx.fillStyle = (r + c) % 2 === 0 ? "#18202c" : "#10151e";
					ctx.fillRect(tileLeft + c * cellSize, tileTop + r * cellSize, cellSize + 0.5, cellSize + 0.5);
				}
			}
		} else if (backdropMode === "texture" && activeTexCanvas) {
			ctx.save();
			ctx.globalAlpha = 0.72;
			ctx.drawImage(activeTexCanvas, tileLeft, tileTop, unitPx, unitPx);
			ctx.restore();
		} else {
			ctx.fillStyle = "#0e131b";
			ctx.fillRect(tileLeft, tileTop, unitPx, unitPx);
		}

		// Subgrid lines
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

		// [0, 1] Unit tile border
		ctx.strokeStyle = "#f59e0b";
		ctx.lineWidth = 1.5;
		ctx.strokeRect(tileLeft, tileTop, unitPx, unitPx);

		// Axes labels
		ctx.fillStyle = "#94a3b8";
		ctx.font = "10px monospace";
		ctx.fillText("0,0", tileLeft + 3, originY - 4);
		ctx.fillText("1,1", tileLeft + unitPx - 20, tileTop + 11);

		if (!displayMesh) {
			ctx.fillStyle = "#64748b";
			ctx.font = "12px sans-serif";
			ctx.fillText("Select a mesh element or mesh subpart to edit UVs.", 20, 34);
			return;
		}

		const selectedSet = new Set(selectedCorners.map((r) => `${r.faceIndex}:${r.cornerIndex}`));
		const selectedFacesSet = new Set(selectedMeshFaces);
		const faceToIsland = new Map<number, number>();
		islands.forEach((isl, idx) => {
			for (const fi of isl.faceIndices) faceToIsland.set(fi, idx);
		});

		// Draw face polygons
		displayMesh.faces.forEach((f, fi) => {
			if (!f.uvs || f.uvs.length < 3) return;
			const islIdx = faceToIsland.get(fi) ?? 0;
			const islCol = ISLAND_PALETTE[islIdx % ISLAND_PALETTE.length];
			const allCornersSelected = f.uvs.every((_, ci) => selectedSet.has(`${fi}:${ci}`));
			const isFaceHighlighted = allCornersSelected || selectedFacesSet.has(fi);

			ctx.beginPath();
			f.uvs.forEach(([u, v], ci) => {
				const [sx, sy] = uvToScreen(u, v);
				if (ci === 0) ctx.moveTo(sx, sy);
				else ctx.lineTo(sx, sy);
			});
			ctx.closePath();

			if (backdropMode === "distortion") {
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

		// Draw UV vertices / corners
		displayMesh.faces.forEach((f, fi) => {
			if (!f.uvs) return;
			f.uvs.forEach(([u, v], ci) => {
				const [sx, sy] = uvToScreen(u, v);
				const sel = selectedSet.has(`${fi}:${ci}`);
				ctx.fillStyle = sel ? "#fbbf24" : "#e2e8f0";
				const sz = sel ? 5 : 3;
				ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
			});
		});

		// Draw pivot centroid if selection active
		if (selectedCorners.length > 0) {
			const c = UvUnwrapper.computeSelectionCentroid(displayMesh, selectedCorners);
			const [px, py] = uvToScreen(c[0], c[1]);
			ctx.strokeStyle = "#f43f5e";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(px, py, 6, 0, Math.PI * 2);
			ctx.stroke();
		}
	}, [
		canvasSize,
		backdropMode,
		activeTexCanvas,
		displayMesh,
		selectedCorners,
		selectedMeshFaces,
		islands,
		distortionMetrics,
		getLayoutMetrics,
		uvToScreen,
	]);

	// Interactive pointer interaction (pan, drag transform, click pick)
	const dragRef = useRef<{
		kind: "pan" | "transform" | "pending";
		startX: number;
		startY: number;
		startPan: [number, number];
		startUv: [number, number];
		pivotUv: [number, number];
		baseMesh: MeshModelerTypes.EditableMeshData | null;
		activeRefs: UvUnwrapperTypes.UvCornerRef[];
	} | null>(null);

	const pickAtUv = useCallback(
		(u: number, v: number): { refs: UvUnwrapperTypes.UvCornerRef[]; faces: number[] } => {
			if (!displayMesh) return { refs: [], faces: [] };
			// 1. Vertex mode or tight corner hit
			const hitRadius = 0.032 / Math.max(0.25, viewZoom);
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

			if (selectMode === "vertex" && bestCorner !== null) {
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

			// Point-in-polygon check for face / island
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

			if (selectMode === "island") {
				const isl = islands.find((i) => i.faceIndices.includes(chosenFace));
				const targetFaces = isl ? isl.faceIndices : [chosenFace];
				const refs: UvUnwrapperTypes.UvCornerRef[] = [];
				for (const fi of targetFaces) {
					const f = displayMesh.faces[fi];
					f?.uvs?.forEach((_, ci) => refs.push({ faceIndex: fi, cornerIndex: ci }));
				}
				return { refs, faces: targetFaces };
			}

			if (selectMode === "edge") {
				// Pick closest edge of chosenFace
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
		},
		[displayMesh, islands, selectMode, viewZoom],
	);

	const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const uv = screenToUv(sx, sy);
		setCursorUv(uv);

		if (e.button === 1 || e.button === 2 || e.altKey) {
			e.currentTarget.setPointerCapture(e.pointerId);
			dragRef.current = {
				kind: "pan",
				startX: sx,
				startY: sy,
				startPan: [...viewPan] as [number, number],
				startUv: uv,
				pivotUv: [0.5, 0.5],
				baseMesh: null,
				activeRefs: [],
			};
			return;
		}

		if (e.button === 0 && ensuredMesh) {
			let activeRefs = selectedCorners;
			const picked = pickAtUv(uv[0], uv[1]);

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
					if (!alreadyIncluded || toolMode === "select") {
						activeRefs = picked.refs;
					}
				}
				setSelectedCorners(activeRefs);
				if (syncSelection3d && picked.faces.length > 0) {
					onChangeMeshFaces(picked.faces);
				}
			} else if (!e.shiftKey && !e.ctrlKey) {
				setSelectedCorners([]);
				activeRefs = [];
			}

			if (toolMode !== "select" && activeRefs.length > 0) {
				e.currentTarget.setPointerCapture(e.pointerId);
				const pivot = UvUnwrapper.computeSelectionCentroid(ensuredMesh, activeRefs);
				dragRef.current = {
					kind: "transform",
					startX: sx,
					startY: sy,
					startPan: [...viewPan] as [number, number],
					startUv: uv,
					pivotUv: pivot,
					baseMesh: ensuredMesh,
					activeRefs,
				};
			}
		}
	};

	const computeLiveTransformed = (
		drag: NonNullable<typeof dragRef.current>,
		uv: [number, number],
	): MeshModelerTypes.EditableMeshData | null => {
		if (!drag.baseMesh || drag.activeRefs.length === 0) return null;
		let next = drag.baseMesh;
		if (toolMode === "translate") {
			let du = uv[0] - drag.startUv[0];
			let dv = uv[1] - drag.startUv[1];
			if (snapGrid) {
				const step = 1 / 16;
				du = Math.round(du / step) * step;
				dv = Math.round(dv / step) * step;
			}
			next = UvUnwrapper.translateUvCorners(drag.baseMesh, drag.activeRefs, du, dv);
		} else if (toolMode === "rotate") {
			const ang0 = Math.atan2(drag.startUv[1] - drag.pivotUv[1], drag.startUv[0] - drag.pivotUv[0]);
			const ang1 = Math.atan2(uv[1] - drag.pivotUv[1], uv[0] - drag.pivotUv[0]);
			let deg = ((ang1 - ang0) * 180) / Math.PI;
			if (snapGrid) deg = Math.round(deg / 15) * 15;
			next = UvUnwrapper.rotateUvCorners(drag.baseMesh, drag.activeRefs, deg, drag.pivotUv);
		} else if (toolMode === "scale") {
			const d0 = Math.max(0.02, Math.hypot(drag.startUv[0] - drag.pivotUv[0], drag.startUv[1] - drag.pivotUv[1]));
			const d1 = Math.max(0.005, Math.hypot(uv[0] - drag.pivotUv[0], uv[1] - drag.pivotUv[1]));
			const s = Math.max(0.05, Math.min(8, d1 / d0));
			next = UvUnwrapper.scaleUvCorners(drag.baseMesh, drag.activeRefs, s, s, drag.pivotUv);
		}
		return next;
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const uv = screenToUv(sx, sy);
		setCursorUv(uv);

		const drag = dragRef.current;
		if (!drag) return;
		if (drag.kind === "pan") {
			setViewPan([drag.startPan[0] + (sx - drag.startX), drag.startPan[1] + (sy - drag.startY)]);
			return;
		}
		if (drag.kind === "transform") {
			const next = computeLiveTransformed(drag, uv);
			if (next) setPreviewMesh(next);
		}
	};

	const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const drag = dragRef.current;
		dragRef.current = null;
		if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
			try {
				e.currentTarget.releasePointerCapture(e.pointerId);
			} catch {
				// ignore
			}
		}
		if (!drag || drag.kind !== "transform" || !drag.baseMesh) return;
		const rect = e.currentTarget.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		if (Math.hypot(sx - drag.startX, sy - drag.startY) < 3) {
			setPreviewMesh(null);
			return;
		}
		const uv = screenToUv(sx, sy);
		const committed = computeLiveTransformed(drag, uv);
		setPreviewMesh(null);
		if (committed) {
			onApplyUvEdit(() => committed, `UV ${toolMode} (${drag.activeRefs.length} corners)`);
		}
	};

	const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
		e.preventDefault();
		const factor = e.deltaY < 0 ? 1.12 : 0.89;
		setViewZoom((z) => Math.max(0.25, Math.min(8, Number((z * factor).toFixed(3)))));
	};

	const activeTargetFaces = selectedMeshFaces.length > 0 ? selectedMeshFaces : undefined;

	const renderUvWireframePngDataUrl = (): string => {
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
	};

	return (
		<div className="flex h-full min-h-0 flex-col gap-0.5 border border-stone-700 bg-[#0b0e14] p-0.5 text-[10px]">
			{/* Primary UV Toolbar */}
			<div className="flex flex-wrap items-center justify-between gap-1 border border-stone-800 bg-[#10141b] px-1 py-0.5">
				<div className="flex flex-wrap items-center gap-0.5">
					<span className="font-bold text-amber-300">UV Mode:</span>
					{(["vertex", "edge", "face", "island"] as const).map((m) => (
						<button
							key={m}
							type="button"
							data-testid={`uv-select-${m}`}
							onClick={() => setSelectMode(m)}
							className={`px-1 py-0.5 text-[9px] font-bold uppercase ${
								selectMode === m ? "bg-amber-500 text-stone-950" : "bg-stone-900 text-stone-300 hover:bg-stone-800"
							}`}
						>
							{m}
						</button>
					))}

					<span className="ml-1 font-bold text-sky-300">Tool:</span>
					{(
						[
							["select", Layers, "Pick"],
							["translate", Move, "Move"],
							["rotate", RotateCw, "Rot"],
							["scale", Scale, "Scale"],
						] as const
					).map(([tm, Icon, lbl]) => (
						<button
							key={tm}
							type="button"
							data-testid={`uv-tool-${tm}`}
							onClick={() => setToolMode(tm)}
							className={`inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-bold ${
								toolMode === tm ? "bg-sky-600 text-white" : "bg-stone-900 text-stone-300 hover:bg-stone-800"
							}`}
						>
							<Icon className="h-2.5 w-2.5" />
							<span>{lbl}</span>
						</button>
					))}
				</div>

				<div className="flex flex-wrap items-center gap-0.5">
					<select
						data-testid="uv-backdrop-select"
						value={backdropMode}
						onChange={(e) => setBackdropMode(e.target.value as UvBackdropMode)}
						className="border border-stone-700 bg-stone-950 px-1 py-0.5 text-[9px] text-stone-200"
					>
						<option value="checker">Checker Grid</option>
						<option value="texture">Active Material Texture</option>
						<option value="distortion">Stretch Heatmap</option>
						<option value="grid">Dark Grid</option>
					</select>

					<button
						type="button"
						onClick={() => setSnapGrid((s) => !s)}
						className={`inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-bold ${
							snapGrid ? "bg-emerald-600 text-white" : "bg-stone-900 text-stone-300"
						}`}
						title="Snap UV drags to 1/16 grid & 15 deg"
					>
						<Magnet className="h-2.5 w-2.5" />
						<span>Snap</span>
					</button>

					<button
						type="button"
						onClick={() => {
							setViewPan([0, 0]);
							setViewZoom(1);
						}}
						className="bg-stone-900 px-1 py-0.5 text-[9px] text-stone-300 hover:bg-stone-800"
						title="Reset UV Camera"
					>
						<Maximize2 className="h-2.5 w-2.5" />
					</button>
				</div>
			</div>

			{/* Auto Unwrap & Island Packing Bar */}
			<div className="flex flex-wrap items-center gap-1 border border-stone-800 bg-[#0d1118] px-1 py-0.5 text-[9px]">
				<label className="flex items-center gap-0.5 text-stone-400">
					<span>Angle°</span>
					<input
						type="number"
						min={10}
						max={89}
						step={5}
						value={smartAngleDeg}
						onChange={(e) => setSmartAngleDeg(Math.max(10, Math.min(89, Number(e.target.value) || 42)))}
						className="w-10 border border-stone-700 bg-stone-950 px-1 py-0.2 font-mono text-stone-100"
					/>
				</label>
				<label className="flex items-center gap-0.5 text-stone-400">
					<span>Pad</span>
					<input
						type="number"
						min={0.005}
						max={0.08}
						step={0.005}
						value={packMargin}
						onChange={(e) => setPackMargin(Math.max(0.005, Math.min(0.08, Number(e.target.value) || 0.02)))}
						className="w-11 border border-stone-700 bg-stone-950 px-1 py-0.2 font-mono text-stone-100"
					/>
				</label>
				<button
					type="button"
					data-testid="btn-uv-smart-project"
					disabled={!mesh}
					onClick={() =>
						onApplyUvEdit(
							(m) => UvUnwrapper.smartUvProject(m, smartAngleDeg, packMargin, activeTargetFaces).mesh,
							`Smart UV Unwrap (${smartAngleDeg}°)`,
						)
					}
					className="inline-flex items-center gap-0.5 bg-indigo-700 px-1.5 py-0.5 font-bold text-white hover:bg-indigo-600 disabled:opacity-40"
				>
					<Sparkles className="h-2.5 w-2.5" />
					<span>Smart UV</span>
				</button>
				<button
					type="button"
					data-testid="btn-uv-pack-islands"
					disabled={!mesh}
					onClick={() =>
						onApplyUvEdit(
							(m) => UvUnwrapper.packUvIslands(m, packMargin, true),
							`Packed ${islands.length} UV island(s)`,
						)
					}
					className="bg-emerald-700 px-1.5 py-0.5 font-bold text-white hover:bg-emerald-600 disabled:opacity-40"
				>
					Pack Islands ({islands.length})
				</button>
				<button
					type="button"
					disabled={!mesh}
					onClick={() =>
						onApplyUvEdit(
							(m) => MeshModelerCore.projectUVs(m, "box", [1, 1], [0, 0], 0, activeTargetFaces),
							"Box Projected UVs",
						)
					}
					className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700 disabled:opacity-40"
				>
					Box
				</button>
				<button
					type="button"
					disabled={!mesh}
					onClick={() =>
						onApplyUvEdit(
							(m) => UvUnwrapper.cylindricalProject(m, "y", [1, 1], [0, 0], activeTargetFaces),
							"Cylindrical Y UVs",
						)
					}
					className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700 disabled:opacity-40"
				>
					Cyl Y
				</button>
				<button
					type="button"
					disabled={!mesh}
					onClick={() =>
						onApplyUvEdit(
							(m) => MeshModelerCore.projectUVs(m, "spherical", [1, 1], [0, 0], 0, activeTargetFaces),
							"Spherical UVs",
						)
					}
					className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700 disabled:opacity-40"
				>
					Sphere
				</button>
			</div>

			{/* Main 2D Canvas */}
			<div ref={containerRef} className="relative min-h-[200px] flex-1 overflow-hidden border border-stone-800 bg-[#090c11]">
				<canvas
					ref={canvasRef}
					data-testid="uv-editor-canvas"
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerUp}
					onWheel={handleWheel}
					onContextMenu={(e) => e.preventDefault()}
					className="block h-full w-full cursor-crosshair touch-none"
				/>
				<div className="pointer-events-none absolute left-1 top-1 border border-stone-700/80 bg-black/75 px-1.5 py-0.5 font-mono text-[9px] text-stone-200">
					UV: [{cursorUv[0].toFixed(3)}, {cursorUv[1].toFixed(3)}] · Zoom {Math.round(viewZoom * 100)}% · Sel{" "}
					{selectedCorners.length} corners · Distortion{" "}
					<span className={avgDistortionPct > 35 ? "text-rose-400" : "text-emerald-300"}>
						{avgDistortionPct}%
					</span>
				</div>
			</div>

			{/* Precision Transform, Align, Weld & Export Footer */}
			<div className="flex flex-wrap items-center justify-between gap-1 border border-stone-800 bg-[#10141b] px-1 py-0.5 text-[9px]">
				<div className="flex flex-wrap items-center gap-0.5">
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.flipUvCorners(m, selectedCorners, "u"),
								"Flipped UVs horizontally (U)",
							)
						}
						className="inline-flex items-center gap-0.5 bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						<FlipHorizontal className="h-2.5 w-2.5" />
						<span>Flip U</span>
					</button>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.flipUvCorners(m, selectedCorners, "v"),
								"Flipped UVs vertically (V)",
							)
						}
						className="inline-flex items-center gap-0.5 bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						<FlipVertical className="h-2.5 w-2.5" />
						<span>Flip V</span>
					</button>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.rotateUvCorners(m, selectedCorners, manualRotDeg),
								`Rotated UVs ${manualRotDeg}°`,
							)
						}
						className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						Rot {manualRotDeg}°
					</button>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.scaleUvCorners(m, selectedCorners, manualScale, manualScale),
								`Scaled UVs x${manualScale}`,
							)
						}
						className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						Scale ×{manualScale}
					</button>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.weldUvVertices(m, selectedCorners, 0.045),
								"Welded nearby UV seam vertices",
							)
						}
						className="bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						Weld Seams
					</button>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.snapUvCornersToGrid(m, selectedCorners, 16),
								"Snapped UVs to 1/16 grid",
							)
						}
						className="inline-flex items-center gap-0.5 bg-stone-800 px-1 py-0.5 text-stone-200 hover:bg-stone-700"
					>
						<Grid className="h-2.5 w-2.5" />
						<span>Snap 1/16</span>
					</button>
					{(["left", "right", "top", "bottom"] as const).map((edge) => (
						<button
							key={edge}
							type="button"
							disabled={!mesh}
							aria-label={`Align UVs ${edge}`}
							title={`Align UVs ${edge}`}
							onClick={() =>
								onApplyUvEdit(
									(m) => UvUnwrapper.alignUvCorners(m, selectedCorners, edge),
									`Aligned UVs ${edge}`,
								)
							}
							className="bg-stone-900 px-1 py-0.5 uppercase text-stone-300 hover:bg-stone-700"
						>
							{edge[0]}
						</button>
					))}
				</div>

				<div className="flex flex-wrap items-center gap-0.5">
					<label className="flex items-center gap-0.5 border border-stone-700 bg-stone-950 px-0.5 text-[9px] text-stone-500">
						<span>U</span>
						<input
							type="number"
							step={0.05}
							value={manualDu}
							onChange={(e) => setManualDu(Number(e.target.value) || 0)}
							aria-label="Nudge dU"
							className="w-9 bg-transparent font-mono text-stone-100 outline-none"
						/>
					</label>
					<label className="flex items-center gap-0.5 border border-stone-700 bg-stone-950 px-0.5 text-[9px] text-stone-500">
						<span>V</span>
						<input
							type="number"
							step={0.05}
							value={manualDv}
							onChange={(e) => setManualDv(Number(e.target.value) || 0)}
							aria-label="Nudge dV"
							className="w-9 bg-transparent font-mono text-stone-100 outline-none"
						/>
					</label>
					<button
						type="button"
						disabled={!mesh}
						onClick={() =>
							onApplyUvEdit(
								(m) => UvUnwrapper.translateUvCorners(m, selectedCorners, manualDu, manualDv),
								`Shifted UVs [${manualDu}, ${manualDv}]`,
							)
						}
						className="bg-amber-600 px-1 py-0.5 font-bold text-stone-950 hover:bg-amber-500"
					>
						Shift
					</button>
					<label className="flex items-center gap-0.5 border border-stone-700 bg-stone-950 px-0.5 text-[9px] text-stone-500">
						<span>°</span>
						<input
							type="number"
							step={15}
							value={manualRotDeg}
							onChange={(e) => setManualRotDeg(Number(e.target.value) || 90)}
							aria-label="UV Rotation Step Deg"
							className="w-9 bg-transparent font-mono text-stone-100 outline-none"
						/>
					</label>
					<label className="flex items-center gap-0.5 border border-stone-700 bg-stone-950 px-0.5 text-[9px] text-stone-500">
						<span>×</span>
						<input
							type="number"
							step={0.25}
							min={0.1}
							max={4}
							value={manualScale}
							onChange={(e) => setManualScale(Math.max(0.05, Number(e.target.value) || 0.5))}
							aria-label="UV Scale Factor"
							className="w-9 bg-transparent font-mono text-stone-100 outline-none"
						/>
					</label>

					<label className="ml-1 flex items-center gap-0.5 text-stone-300">
						<input
							type="checkbox"
							checked={syncSelection3d}
							onChange={(e) => setSyncSelection3d(e.target.checked)}
							className="h-3 w-3 accent-amber-500"
						/>
						<span>Sync 3D</span>
					</label>

					{onSaveUvWireframeAsset && (
						<button
							type="button"
							data-testid="btn-uv-save-wireframe"
							disabled={!mesh}
							onClick={() => {
								const dataUrl = renderUvWireframePngDataUrl();
								if (!dataUrl || !displayMesh) return;
								const slug = `uv_guide_${displayMesh.name.replace(/[^a-z0-9_]/gi, "_").toLowerCase()}`;
								onSaveUvWireframeAsset(slug, `${displayMesh.name} UV Layout`, dataUrl);
							}}
							className="inline-flex items-center gap-0.5 bg-sky-700 px-1.5 py-0.5 font-bold text-white hover:bg-sky-600 disabled:opacity-40"
						>
							<ImageIcon className="h-2.5 w-2.5" />
							<span>Save UV Guide</span>
						</button>
					)}
					<button
						type="button"
						disabled={!mesh}
						onClick={() => {
							const dataUrl = renderUvWireframePngDataUrl();
							if (dataUrl && displayMesh) {
								downloadDataUrl(`${displayMesh.name}_uv_layout.png`, dataUrl);
							}
						}}
						className="inline-flex items-center gap-0.5 border border-stone-700 bg-stone-900 px-1 py-0.5 text-stone-200 hover:bg-stone-800 disabled:opacity-40"
						title="Download UV Layout PNG"
					>
						<Download className="h-2.5 w-2.5" />
					</button>
				</div>
			</div>
		</div>
	);
};
