import * as THREE from "three";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { MediaCompression } from "../../assets/MediaCompression";
import { ObjCodec } from "../../modeling/ObjCodec";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { HouseMaterials } from "../../world/HouseMaterials";
import { ThreeResourceDisposer } from "../../world/ThreeResourceDisposer";
import { DomBuilder } from "../core/DomBuilder";

export interface AssetPreviewData {
	kind: "texture" | "material" | "mesh" | "sound";
	texture?: AssetLibraryTypes.TextureAssetDef | null;
	material?: AssetLibraryTypes.MaterialAssetDef | null;
	mesh?: AssetLibraryTypes.MeshAssetDef | null;
	sound?: AssetLibraryTypes.SoundAssetDef | null;
	onPlaySound?: (soundId: string) => void;
}

interface WebGlPreviewRuntime {
	renderer: THREE.WebGLRenderer;
	scene: THREE.Scene;
	camera: THREE.PerspectiveCamera;
	grid: THREE.GridHelper;
	hemi: THREE.HemisphereLight;
	dir: THREE.DirectionalLight;
	previewGroup: THREE.Group;
	palette: ReturnType<typeof HouseMaterials.create>;
	maxDim: number;
}

export class AssetPreviewCanvas {
	public readonly root: HTMLElement;
	private yawDeg = 35;
	private pitchDeg = 22;
	private runtime: WebGlPreviewRuntime | null = null;
	private lastData: AssetPreviewData | null = null;

	constructor() {
		this.root = DomBuilder.el("div", { className: "w-full" });
	}

	public update(data: AssetPreviewData | null): void {
		const prevKind = this.lastData?.kind;
		this.lastData = data;
		if (!data) {
			this.disposeWebGl();
			this.root.replaceChildren();
			return;
		}

		if ((data.kind !== "mesh" && data.kind !== "material") || prevKind !== data.kind) {
			this.disposeWebGl();
		}

		if (data.kind === "texture" && data.texture) {
			this.renderTexturePreview(data.texture);
		} else if (data.kind === "sound" && data.sound) {
			this.renderSoundPreview(data.sound, data.onPlaySound);
		} else if ((data.kind === "mesh" && data.mesh) || (data.kind === "material" && data.material)) {
			this.render3dPreview(data);
		} else {
			this.root.replaceChildren();
		}
	}

	private renderTexturePreview(tex: AssetLibraryTypes.TextureAssetDef): void {
		const preset = tex.proceduralPreset ?? tex.category;
		const palette: Record<string, { bg: string; pattern: string }> = {
			brick: { bg: "#7f3c2d", pattern: "repeating-linear-gradient(0deg,#5a271c 0 2px,transparent 2px 10px)" },
			grass: { bg: "#2b5228", pattern: "radial-gradient(#3f7036 1px,transparent 1px)" },
			plank: { bg: "#6c4829", pattern: "repeating-linear-gradient(90deg,#4c3119 0 2px,transparent 2px 12px)" },
			plaster: { bg: "#c8bba5", pattern: "radial-gradient(#b5a790 1px,transparent 1px)" },
			bark: { bg: "#4e3927", pattern: "repeating-linear-gradient(90deg,#322316 0 2px,transparent 2px 8px)" },
			leaves: { bg: "#2d5d2b", pattern: "radial-gradient(#427c3a 2px,transparent 2px)" },
			night_sky: { bg: "#080d1a", pattern: "radial-gradient(#cbd8ff 1px,transparent 1px)" },
		};
		const swatchInfo = palette[preset] ?? { bg: "#263140", pattern: "linear-gradient(45deg,#1d2633 25%,transparent 25%)" };
		const sizeKb = tex.dataUrl ? (MediaCompression.estimateDataUrlBytes(tex.dataUrl) / 1024).toFixed(1) : "procedural";

		const thumb = tex.dataUrl
			? DomBuilder.el("img", {
					attrs: { src: tex.dataUrl, alt: tex.name },
					className: "h-20 w-20 shrink-0 rounded border border-[#9aa2af] bg-black object-contain",
				})
			: DomBuilder.el("div", {
					className: "h-20 w-20 shrink-0 rounded border border-[#9aa2af]",
					style: {
						backgroundColor: swatchInfo.bg,
						backgroundImage: swatchInfo.pattern,
						backgroundSize: "14px 14px",
					},
				});

		const card = DomBuilder.el(
			"div",
			{ testId: "asset-preview-texture", className: "studio-card flex items-center gap-2" },
			thumb,
			DomBuilder.el(
				"div",
				{ className: "min-w-0 flex-1 space-y-0.5 font-mono text-[9.5px] text-[#333c4a]" },
				DomBuilder.el("div", { className: "truncate text-[10.5px] font-bold text-[#181c22]", text: tex.name }),
				DomBuilder.el("div", { text: `Category: ${tex.category} · Channel: ${tex.channelKind ?? "albedo"}` }),
				DomBuilder.el("div", { text: `Wrap: ${tex.wrapMode} · Repeat: [${tex.repeat.join("×")}]` }),
				DomBuilder.el("div", {
					text: `Payload: ${sizeKb === "procedural" ? "Procedural Preset" : `${sizeKb} KB (${tex.mimeType})`}`,
				}),
			),
		);
		this.root.replaceChildren(card);
	}

	private renderSoundPreview(sound: AssetLibraryTypes.SoundAssetDef, onPlaySound?: (soundId: string) => void): void {
		const clipCount = sound.variationFilePaths?.length ?? (sound.audioFilePath ? 1 : 0);
		const sizeKb = sound.dataUrl
			? (MediaCompression.estimateDataUrlBytes(sound.dataUrl) / 1024).toFixed(1)
			: clipCount > 0
				? `MP3 (${clipCount} clip${clipCount > 1 ? "s" : ""})`
				: "synth";
		const canvas = DomBuilder.el("canvas", {
			attrs: { width: "360", height: "46" },
			className: "w-full rounded border border-[#b8c0cd]",
		});
		const ctx = canvas.getContext("2d");
		if (ctx) {
			const w = canvas.width;
			const h = canvas.height;
			ctx.fillStyle = "#101620";
			ctx.fillRect(0, 0, w, h);
			ctx.strokeStyle = "#2b374b";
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
					// synthetic fallback
				}
			}
			if (!drawn) {
				ctx.fillStyle = sound.source === "uploaded" ? "#34d399" : "#62a0f6";
				let seed = sound.id.split("").reduce((a, c) => a + c.charCodeAt(0) * 17, 13);
				for (let x = 2; x < w - 2; x += 4) {
					seed = (seed * 1103515245 + 12345) & 0x7fffffff;
					const amp = ((seed % 100) / 100) * 0.8 + 0.12;
					const barH = Math.max(3, amp * (h - 8));
					ctx.fillRect(x, (h - barH) / 2, 2, barH);
				}
			}
		}

		const card = DomBuilder.el(
			"div",
			{ testId: "asset-preview-sound", className: "studio-card space-y-1" },
			DomBuilder.el(
				"div",
				{ className: "flex items-center justify-between text-[10px]" },
				DomBuilder.el("span", {
					className: "font-mono font-bold text-[#181c22]",
					text: `${sound.name} (${sound.source}) · ${
						sizeKb === "synth"
							? "Procedural Synth"
							: sizeKb.startsWith("MP3")
								? sizeKb
								: `${sizeKb} KB`
					}`,
				}),
				onPlaySound
					? DomBuilder.createAquaButton({
							label: "Play",
							icon: "play",
							variant: "primary",
							size: "xs",
							onClick: () => onPlaySound(sound.id),
						})
					: null,
			),
			canvas,
		);
		this.root.replaceChildren(card);
	}

	private render3dPreview(data: AssetPreviewData): void {
		const isMesh = data.kind === "mesh";
		let hostEl = this.root.querySelector<HTMLElement>("[data-preview-host='1']");
		let titleEl = this.root.querySelector<HTMLElement>("[data-preview-title='1']");
		let metaEl = this.root.querySelector<HTMLElement>("[data-preview-meta='1']");

		if (!this.runtime || !hostEl) {
			const yawSlider = DomBuilder.el("input", {
				type: "range",
				ariaLabel: "Preview Orbit Yaw",
				value: String(this.yawDeg),
				attrs: { min: "-180", max: "180", step: "5" },
				className: "w-20 accent-[#2468df]",
				onInput: () => {
					this.yawDeg = Number(yawSlider.value);
					this.updateCameraAndRender(data.kind);
				},
			});
			const resetBtn = DomBuilder.createAquaButton({
				label: "Reset",
				icon: "rotate-ccw",
				size: "xs",
				onClick: () => {
					this.yawDeg = 35;
					this.pitchDeg = 22;
					yawSlider.value = "35";
					this.updateCameraAndRender(data.kind);
				},
			});

			titleEl = DomBuilder.el("span", {
				attrs: { "data-preview-title": "1" },
				className: "font-bold uppercase text-[#1b50b5]",
			});
			hostEl = DomBuilder.el("div", {
				attrs: { "data-preview-host": "1" },
				className: "h-[148px] w-full overflow-hidden rounded border border-[#aeb4bf] bg-[#0b0f17]",
			});
			metaEl = DomBuilder.el("div", {
				attrs: { "data-preview-meta": "1" },
				className: "mt-1 flex flex-wrap gap-2 font-mono text-[9.5px] text-[#333c4a]",
			});

			const card = DomBuilder.el(
				"div",
				{ testId: `asset-preview-${data.kind}`, className: "studio-card space-y-1" },
				DomBuilder.el("div", { className: "flex items-center justify-between text-[9.5px]" }, titleEl, DomBuilder.el("div", { className: "flex items-center gap-1" }, yawSlider, resetBtn)),
				hostEl,
				metaEl,
			);
			this.root.replaceChildren(card);

			const width = Math.max(180, hostEl.clientWidth || 240);
			const height = 148;
			const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
			renderer.setSize(width, height);
			renderer.setPixelRatio(1);
			renderer.outputColorSpace = THREE.SRGBColorSpace;
			hostEl.appendChild(renderer.domElement);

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

			this.runtime = { renderer, scene, camera, grid, hemi, dir, previewGroup, palette, maxDim: 1 };
		}

		if (titleEl) {
			DomBuilder.setText(
				titleEl,
				isMesh ? `3D Mesh Preview (${data.mesh?.id ?? ""})` : `Material Shader Sphere (${data.material?.id ?? ""})`,
			);
		}
		if (metaEl) {
			if (!isMesh && data.material) {
				metaEl.hidden = false;
				DomBuilder.setText(
					metaEl,
					`Opacity: ${(data.material.opacity ?? 1).toFixed(2)}  ·  Absorb: ${(data.material.absorption ?? (data.material.transparent ? 0.12 : 0.9)).toFixed(2)}  ·  Reflect: ${(data.material.reflectivity ?? 0.08).toFixed(2)}`,
				);
			} else {
				metaEl.hidden = true;
			}
		}

		const rt = this.runtime;
		ThreeResourceDisposer.clearGroupWithDispose(rt.previewGroup);

		if (isMesh && data.mesh) {
			const editable = AssetLibrary.resolveMeshEditableData(data.mesh);
			if (editable && editable.vertices.length > 0 && editable.faces.length > 0) {
				const arrays = ObjCodec.buildNormalizedMeshArrays(editable);
				const geom = new THREE.BufferGeometry();
				geom.setAttribute("position", new THREE.BufferAttribute(arrays.positions, 3));
				geom.setAttribute("normal", new THREE.BufferAttribute(arrays.normals, 3));
				geom.setAttribute("uv", new THREE.BufferAttribute(arrays.uvs, 2));
				arrays.groups.forEach((g) => geom.addGroup(g.start, g.count, g.materialIndex));
				geom.computeBoundingBox();

				const mat = data.mesh.defaultMaterialId
					? AssetMaterialFactory.resolveMaterialFromAssetOrPalette(data.mesh.defaultMaterialId, rt.palette)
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
				rt.maxDim = Math.max(0.25, size.x, size.y, size.z);
				meshObj.position.sub(center);
				wire.position.sub(center);
				rt.grid.position.y = -size.y * 0.55;
			}
		} else if (!isMesh && data.material) {
			const mat = AssetMaterialFactory.resolveMaterialFromAssetOrPalette(data.material.id, rt.palette);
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

		this.updateCameraAndRender(data.kind);
	}

	private updateCameraAndRender(kind: AssetPreviewData["kind"]): void {
		const rt = this.runtime;
		if (!rt) return;
		const radYaw = THREE.MathUtils.degToRad(this.yawDeg);
		const radPitch = THREE.MathUtils.degToRad(this.pitchDeg);
		const dist = kind === "material" ? 1.65 : rt.maxDim * 1.9;
		rt.camera.position.set(
			Math.cos(radPitch) * Math.sin(radYaw) * dist,
			Math.sin(radPitch) * dist,
			Math.cos(radPitch) * Math.cos(radYaw) * dist,
		);
		rt.camera.lookAt(0, 0, 0);
		rt.renderer.render(rt.scene, rt.camera);
	}

	public disposeWebGl(): void {
		const rt = this.runtime;
		if (!rt) return;
		this.runtime = null;
		ThreeResourceDisposer.clearGroupWithDispose(rt.previewGroup);
		rt.grid.geometry.dispose();
		if (Array.isArray(rt.grid.material)) {
			rt.grid.material.forEach((m) => m.dispose());
		} else {
			rt.grid.material.dispose();
		}
		rt.hemi.dispose();
		rt.dir.dispose();
		for (const d of rt.palette.disposables) {
			d.dispose();
		}
		rt.renderer.dispose();
		rt.renderer.domElement.remove();
	}

	public dispose(): void {
		this.disposeWebGl();
	}
}
