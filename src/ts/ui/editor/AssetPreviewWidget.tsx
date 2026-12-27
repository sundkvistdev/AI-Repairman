import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { MediaCompression } from "../../assets/MediaCompression";
import { ObjCodec } from "../../modeling/ObjCodec";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { HouseMaterials } from "../../world/HouseMaterials";
import { ThreeResourceDisposer } from "../../world/ThreeResourceDisposer";
import { Play, RotateCcw } from "lucide-react";

export interface AssetPreviewWidgetProps {
	kind: "texture" | "material" | "mesh" | "sound";
	texture?: AssetLibraryTypes.TextureAssetDef | null;
	material?: AssetLibraryTypes.MaterialAssetDef | null;
	mesh?: AssetLibraryTypes.MeshAssetDef | null;
	sound?: AssetLibraryTypes.SoundAssetDef | null;
	onPlaySound?: (soundId: string) => void;
}

export const AssetPreviewWidget: React.FC<AssetPreviewWidgetProps> = ({
	kind,
	texture,
	material,
	mesh,
	sound,
	onPlaySound,
}) => {
	const webglHostRef = useRef<HTMLDivElement | null>(null);
	const audioCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const [yawDeg, setYawDeg] = useState(35);
	const [pitchDeg, setPitchDeg] = useState(22);

	// Resolved procedural swatch for procedural textures (brick, grass, plank, plaster, etc.)
	const proceduralPreviewInfo = useMemo(() => {
		if (!texture) return null;
		const preset = texture.proceduralPreset ?? texture.category;
		const palette: Record<string, { bg: string; pattern: string }> = {
			brick: { bg: "#7f3c2d", pattern: "repeating-linear-gradient(0deg,#5a271c 0 2px,transparent 2px 10px)" },
			grass: { bg: "#2b5228", pattern: "radial-gradient(#3f7036 1px,transparent 1px)" },
			plank: { bg: "#6c4829", pattern: "repeating-linear-gradient(90deg,#4c3119 0 2px,transparent 2px 12px)" },
			plaster: { bg: "#c8bba5", pattern: "radial-gradient(#b5a790 1px,transparent 1px)" },
			bark: { bg: "#4e3927", pattern: "repeating-linear-gradient(90deg,#322316 0 2px,transparent 2px 8px)" },
			leaves: { bg: "#2d5d2b", pattern: "radial-gradient(#427c3a 2px,transparent 2px)" },
			night_sky: { bg: "#080d1a", pattern: "radial-gradient(#cbd8ff 1px,transparent 1px)" },
		};
		return palette[preset] ?? { bg: "#263140", pattern: "linear-gradient(45deg,#1d2633 25%,transparent 25%)" };
	}, [texture]);

	const previewRuntimeRef = useRef<{
		renderer: THREE.WebGLRenderer;
		scene: THREE.Scene;
		camera: THREE.PerspectiveCamera;
		grid: THREE.GridHelper;
		previewGroup: THREE.Group;
		palette: ReturnType<typeof HouseMaterials.create>;
		maxDim: number;
	} | null>(null);

	// Persistent WebGL preview context per mount — avoids leaked WebGL contexts & recreated shader palettes
	useEffect(() => {
		if (kind !== "mesh" && kind !== "material") return;
		const host = webglHostRef.current;
		if (!host) return;

		const width = Math.max(180, host.clientWidth || 240);
		const height = 148;
		const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		renderer.setSize(width, height);
		renderer.setPixelRatio(1);
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		host.innerHTML = "";
		host.appendChild(renderer.domElement);

		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0x0b0f17);

		const camera = new THREE.PerspectiveCamera(42, width / height, 0.02, 60);
		const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x26211c, 0.9);
		const dir = new THREE.DirectionalLight(0xfff1d6, 1.3);
		dir.position.set(2.4, 3.2, 2.2);
		scene.add(hemi, dir);

		const grid = new THREE.GridHelper(2.4, 12, 0x334155, 0x1e293b);
		grid.position.y = -0.6;
		scene.add(grid);

		const previewGroup = new THREE.Group();
		scene.add(previewGroup);
		const palette = HouseMaterials.create(renderer, false);

		previewRuntimeRef.current = {
			renderer,
			scene,
			camera,
			grid,
			previewGroup,
			palette,
			maxDim: 1,
		};

		return () => {
			previewRuntimeRef.current = null;
			ThreeResourceDisposer.clearGroupWithDispose(previewGroup);
			grid.geometry.dispose();
			if (Array.isArray(grid.material)) {
				grid.material.forEach((m) => m.dispose());
			} else {
				grid.material.dispose();
			}
			hemi.dispose();
			dir.dispose();
			for (const d of palette.disposables) {
				d.dispose();
			}
			renderer.dispose();
			if (renderer.domElement.parentElement === host) {
				host.removeChild(renderer.domElement);
			}
		};
	}, [kind]);

	// Swap preview asset geometry cleanly when mesh/material selection changes
	useEffect(() => {
		const rt = previewRuntimeRef.current;
		if (!rt) return;
		ThreeResourceDisposer.clearGroupWithDispose(rt.previewGroup);

		if (kind === "mesh" && mesh) {
			const editable = AssetLibrary.resolveMeshEditableData(mesh);
			if (editable && editable.vertices.length > 0 && editable.faces.length > 0) {
				const arrays = ObjCodec.buildNormalizedMeshArrays(editable);
				const geom = new THREE.BufferGeometry();
				geom.setAttribute("position", new THREE.BufferAttribute(arrays.positions, 3));
				geom.setAttribute("normal", new THREE.BufferAttribute(arrays.normals, 3));
				geom.setAttribute("uv", new THREE.BufferAttribute(arrays.uvs, 2));
				arrays.groups.forEach((g) => geom.addGroup(g.start, g.count, g.materialIndex));
				geom.computeBoundingBox();

				const mat = mesh.defaultMaterialId
					? AssetMaterialFactory.resolveMaterialFromAssetOrPalette(mesh.defaultMaterialId, rt.palette)
					: new THREE.MeshStandardMaterial({ color: 0x8ea4c2, roughness: 0.55, metalness: 0.25 });
				const meshObj = new THREE.Mesh(geom, mat);
				const wire = new THREE.LineSegments(
					new THREE.WireframeGeometry(geom),
					new THREE.LineBasicMaterial({ color: 0x38bdf8, opacity: 0.28, transparent: true }),
				);
				rt.previewGroup.add(meshObj, wire);

				const box =
					geom.boundingBox ?? new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
				const center = box.getCenter(new THREE.Vector3());
				const size = box.getSize(new THREE.Vector3());
				const maxDim = Math.max(0.25, size.x, size.y, size.z);
				meshObj.position.sub(center);
				wire.position.sub(center);
				rt.grid.position.y = -size.y * 0.55;
				rt.maxDim = maxDim;
			}
		} else if (kind === "material" && material) {
			const mat = AssetMaterialFactory.resolveMaterialFromAssetOrPalette(material.id, rt.palette);
			const sphereGeom = new THREE.SphereGeometry(0.48, 28, 20);
			const sphere = new THREE.Mesh(sphereGeom, mat);
			const backPlaneGeom = new THREE.PlaneGeometry(1.5, 1.0);
			const backPlaneMat = new THREE.MeshBasicMaterial({ color: 0x263244 });
			const backPlane = new THREE.Mesh(backPlaneGeom, backPlaneMat);
			backPlane.position.z = -0.6;
			rt.previewGroup.add(backPlane, sphere);
			rt.grid.position.y = -0.56;
			rt.maxDim = 1.65 / 1.9;
		}

		const radYaw = THREE.MathUtils.degToRad(yawDeg);
		const radPitch = THREE.MathUtils.degToRad(pitchDeg);
		const dist = kind === "material" ? 1.65 : rt.maxDim * 1.9;
		rt.camera.position.set(
			Math.cos(radPitch) * Math.sin(radYaw) * dist,
			Math.sin(radPitch) * dist,
			Math.cos(radPitch) * Math.cos(radYaw) * dist,
		);
		rt.camera.lookAt(0, 0, 0);
		rt.renderer.render(rt.scene, rt.camera);
	}, [kind, mesh, material, yawDeg, pitchDeg]);

	// Audio waveform canvas preview
	useEffect(() => {
		if (kind !== "sound" || !sound || !audioCanvasRef.current) return;
		const canvas = audioCanvasRef.current;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const w = canvas.width;
		const h = canvas.height;
		ctx.fillStyle = "#080b10";
		ctx.fillRect(0, 0, w, h);
		ctx.strokeStyle = "#1e293b";
		ctx.beginPath();
		ctx.moveTo(0, h / 2);
		ctx.lineTo(w, h / 2);
		ctx.stroke();

		let drawn = false;
		if (sound.dataUrl && sound.dataUrl.startsWith("data:audio/")) {
			try {
				const comma = sound.dataUrl.indexOf(",");
				if (comma !== -1 && sound.dataUrl.includes(";base64")) {
					const bin = atob(sound.dataUrl.slice(comma + 1));
					const bytes = new Uint8Array(bin.length);
					for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
					const pcm = MediaCompression.parseWavPcm(bytes);
					if (pcm && pcm.samples.length > 0) {
						ctx.fillStyle = "#38bdf8";
						const step = Math.max(1, Math.floor(pcm.samples.length / w));
						for (let x = 0; x < w; x++) {
							const s = Math.abs(pcm.samples[Math.min(pcm.samples.length - 1, x * step)] ?? 0);
							const barH = Math.max(2, s * (h - 6));
							ctx.fillRect(x, (h - barH) / 2, 1, barH);
						}
						drawn = true;
					}
				}
			} catch {
				// Fallback to synthetic waveform bar indicator
			}
		}

		if (!drawn) {
			ctx.fillStyle = sound.source === "uploaded" ? "#34d399" : "#f59e0b";
			let seed = sound.id.split("").reduce((a, c) => a + c.charCodeAt(0) * 17, 13);
			for (let x = 2; x < w - 2; x += 4) {
				seed = (seed * 1103515245 + 12345) & 0x7fffffff;
				const amp = ((seed % 100) / 100) * 0.8 + 0.12;
				const barH = Math.max(3, amp * (h - 8));
				ctx.fillRect(x, (h - barH) / 2, 2, barH);
			}
		}
	}, [kind, sound]);

	if (kind === "texture" && texture) {
		const sizeKb = texture.dataUrl
			? (MediaCompression.estimateDataUrlBytes(texture.dataUrl) / 1024).toFixed(1)
			: "procedural";
		return (
			<div data-testid="asset-preview-texture" className="flex items-center gap-2 border border-stone-700 bg-[#090d14] p-1">
				{texture.dataUrl ? (
					<img
						src={texture.dataUrl}
						alt={texture.name}
						className="h-20 w-20 shrink-0 border border-stone-600 bg-black object-contain"
					/>
				) : (
					<div
						className="h-20 w-20 shrink-0 border border-stone-600"
						style={{
							backgroundColor: proceduralPreviewInfo?.bg ?? "#263140",
							backgroundImage: proceduralPreviewInfo?.pattern,
							backgroundSize: "14px 14px",
						}}
					/>
				)}
				<div className="min-w-0 flex-1 space-y-0.5 font-mono text-[9px] text-stone-300">
					<div className="truncate text-[10px] font-bold text-amber-300">{texture.name}</div>
					<div>Category: {texture.category} · Channel: {texture.channelKind ?? "albedo"}</div>
					<div>Wrap: {texture.wrapMode} · Repeat: [{texture.repeat.join("×")}]</div>
					<div>Payload: {sizeKb === "procedural" ? "Procedural Preset" : `${sizeKb} KB (${texture.mimeType})`}</div>
				</div>
			</div>
		);
	}

	if ((kind === "mesh" && mesh) || (kind === "material" && material)) {
		return (
			<div data-testid={`asset-preview-${kind}`} className="border border-stone-700 bg-[#090d14] p-1">
				<div className="mb-1 flex items-center justify-between text-[9px] text-stone-400">
					<span className="font-bold uppercase text-amber-300">
						{kind === "mesh" ? `3D Mesh Preview (${mesh?.id})` : `Material Shader Sphere (${material?.id})`}
					</span>
					<div className="flex items-center gap-1">
						<input
							type="range"
							min={-180}
							max={180}
							step={5}
							value={yawDeg}
							onChange={(e) => setYawDeg(Number(e.target.value))}
							aria-label="Preview Orbit Yaw"
							className="w-20 accent-amber-500"
						/>
						<button
							type="button"
							onClick={() => {
								setYawDeg(35);
								setPitchDeg(22);
							}}
							className="border border-stone-700 bg-stone-900 p-0.5 text-stone-300 hover:bg-stone-800"
							title="Reset Preview Angle"
						>
							<RotateCcw className="h-2.5 w-2.5" />
						</button>
					</div>
				</div>
				<div ref={webglHostRef} className="h-[148px] w-full overflow-hidden border border-stone-800 bg-[#0b0f17]" />
				{kind === "material" && material && (
					<div className="mt-1 flex flex-wrap gap-2 font-mono text-[9px] text-stone-300">
						<span>Opacity: {(material.opacity ?? 1).toFixed(2)}</span>
						<span>Absorb: {(material.absorption ?? (material.transparent ? 0.12 : 0.9)).toFixed(2)}</span>
						<span>Reflect: {(material.reflectivity ?? 0.08).toFixed(2)}</span>
					</div>
				)}
			</div>
		);
	}

	if (kind === "sound" && sound) {
		const sizeKb = sound.dataUrl
			? (MediaCompression.estimateDataUrlBytes(sound.dataUrl) / 1024).toFixed(1)
			: "synth";
		return (
			<div data-testid="asset-preview-sound" className="space-y-1 border border-stone-700 bg-[#090d14] p-1">
				<div className="flex items-center justify-between text-[9px]">
					<span className="font-mono font-bold text-amber-300">
						{sound.name} ({sound.source}) · {sizeKb === "synth" ? "Procedural Synth" : `${sizeKb} KB`}
					</span>
					{onPlaySound && (
						<button
							type="button"
							onClick={() => onPlaySound(sound.id)}
							className="inline-flex items-center gap-0.5 bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-sky-500"
						>
							<Play className="h-2.5 w-2.5" />
							<span>Play</span>
						</button>
					)}
				</div>
				<canvas ref={audioCanvasRef} width={360} height={46} className="w-full border border-stone-800" />
			</div>
		);
	}

	return null;
};
