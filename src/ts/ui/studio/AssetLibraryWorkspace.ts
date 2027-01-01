import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { ContentRepositoryLoader } from "../../../ghr/content/ContentRepositoryLoader";
import { UiDefinitionTypes } from "../../../ghr/ui/UiDefinitionTypes";
import { UiSchemaValidator } from "../../../ghr/ui/UiSchemaValidator";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { MediaCompression } from "../../assets/MediaCompression";
import { SoundEngine } from "../../audio/SoundEngine";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { EditorSettings } from "../../editor/EditorSettings";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { AquaDialog } from "../core/AquaDialog";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { AquaComboAutocomplete } from "./AquaComboAutocomplete";
import { AquaCompactSection } from "./AquaCompactSection";
import { AssetPreviewCanvas } from "./AssetPreviewCanvas";
import { StudioUiTypes } from "./StudioUiTypes";
import { TexturePainterView } from "./TexturePainterView";

export interface AssetLibraryWorkspaceOptions {
	history?: EditorHistoryManager;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onAssetsChanged: () => void;
	onUiSaved?: () => void;
}

interface PendingObjImport {
	id: string;
	name: string;
	rawObjText: string;
	upAxis: "y" | "z" | "-z";
	scale: number;
	flipWinding: boolean;
	centerOrigin: boolean;
}

function slugifyId(raw: string, fallback: string): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/\.[^.]+$/, "")
		.replace(/[^a-z0-9_]+/g, "_")
		.replace(/^_+|_+$/g, "");
	return cleaned || fallback;
}

function downloadTextFile(filename: string, text: string, mime = "application/json"): void {
	const blob = new Blob([text], { type: mime });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function uint8ToB64(bytes: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < bytes.length; i++) {
		bin += String.fromCharCode(bytes[i]);
	}
	return btoa(bin);
}

export class AssetLibraryWorkspace implements StudioUiTypes.StudioWorkspaceController {
	public readonly root: HTMLElement;
	public readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId = "assets";

	private readonly history?: EditorHistoryManager;
	private readonly onStatusChangeCb?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	private readonly onAssetsChangedCb: () => void;
	private readonly onUiSavedCb?: () => void;

	private subTab: StudioUiTypes.AssetSubTabId = "textures";
	private search = "";
	private statusMsg: string | null = null;
	private showTexturePainter = false;
	private active = false;

	private texDraft: AssetLibraryTypes.TextureAssetDef;
	private matDraft: AssetLibraryTypes.MaterialAssetDef;
	private meshDraft: AssetLibraryTypes.MeshAssetDef;
	private soundDraft: AssetLibraryTypes.SoundAssetDef;
	private uiDraftId = "titleScreen";
	private uiJsonText = "";
	private uiValidationNote = "";
	private selectedOtherPath = "";

	private imgCompScale = 0.5;
	private imgCompBits: 8 | 6 | 5 | 4 = 4;
	private imgCompFormat: "image/png" | "image/webp" = "image/png";
	private imgCompQuality = 0.85;
	private audCompRate = 22050;
	private audCompBits: 16 | 8 = 8;
	private audCompChannels: 1 | 2 = 1;
	private shellGapPadding = 0.14;
	private pendingObjImport: PendingObjImport | null = null;

	private soundEngine: SoundEngine | null = null;
	private readonly previewCanvas = new AssetPreviewCanvas();
	private readonly painterView: TexturePainterView;
	private readonly combos: AquaComboAutocomplete[] = [];

	private readonly subTabButtons = new Map<StudioUiTypes.AssetSubTabId, HTMLButtonElement>();
	private readonly searchInput: HTMLInputElement;
	private readonly statusBadgeEl: HTMLSpanElement;
	private readonly listHost: HTMLElement;
	private readonly inspectorHost: HTMLElement;
	private readonly objDialogHost: HTMLElement;
	private objDialog: AquaDialog | null = null;
	private readonly texUploadInput: HTMLInputElement;
	private readonly objUploadInput: HTMLInputElement;
	private readonly soundUploadInput: HTMLInputElement;
	private readonly otherUploadInput: HTMLInputElement;
	private readonly handle: StudioBridgeTypes.StudioWorkspaceHandle;

	constructor(opts: AssetLibraryWorkspaceOptions) {
		this.history = opts.history;
		this.onStatusChangeCb = opts.onStatusChange;
		this.onAssetsChangedCb = opts.onAssetsChanged;
		this.onUiSavedCb = opts.onUiSaved;

		const customAssets = DeveloperContentStore.getAssets();
		const textures = AssetLibrary.listAllTextures(customAssets);
		const materials = AssetLibrary.listAllMaterials(customAssets);
		const meshes = AssetLibrary.listAllMeshes(customAssets);
		const sounds = AssetLibrary.listAllSounds(customAssets);

		this.texDraft = structuredClone(textures[0] ?? AssetLibrary.getBuiltinTextures().tex_grass);
		this.matDraft = structuredClone(materials[0] ?? AssetLibrary.getBuiltinMaterials().mat_brick_exterior);
		this.meshDraft = structuredClone(
			meshes[0] ?? AssetLibrary.getBuiltinMeshes().mesh_colonial_shell_exterior,
		);
		this.soundDraft = structuredClone(sounds[0] ?? AssetLibrary.getBuiltinSounds().switch_on);

		const allUis = this.listMergedUis();
		if (allUis[0]) {
			this.uiDraftId = allUis[0].id;
			this.uiJsonText = JSON.stringify(allUis[0], null, "\t");
		}
		const allOther = Object.keys(DeveloperContentStore.loadBundle().otherFiles ?? {});
		if (allOther[0]) {
			this.selectedOtherPath = allOther[0];
		}

		this.painterView = new TexturePainterView(
			{ activeTexture: this.texDraft },
			{
				onSavePaintedTexture: (tex) => {
					DeveloperContentStore.saveCustomTexture(tex);
					this.texDraft = structuredClone(tex);
					this.notifyChange(`Saved painted texture "${tex.id}".`);
				},
				onSaveGeneratedPbrSet: (bundle) => {
					DeveloperContentStore.saveCustomTexture(bundle.albedo);
					DeveloperContentStore.saveCustomTexture(bundle.normal);
					DeveloperContentStore.saveCustomTexture(bundle.roughness);
					DeveloperContentStore.saveCustomTexture(bundle.ao);
					DeveloperContentStore.saveCustomMaterial(bundle.material);
					this.texDraft = structuredClone(bundle.albedo);
					this.matDraft = structuredClone(bundle.material);
					this.notifyChange(
						`Generated & saved PBR set "${bundle.material.id}" + 4 channel maps.`,
					);
				},
				onStatusMessage: (msg) => {
					this.statusMsg = msg;
					this.renderStatusBadge();
					this.emitStatus();
				},
			},
		);

		this.texUploadInput = DomBuilder.el("input", {
			type: "file",
			testId: "asset-upload-texture-input",
			attrs: { accept: "image/png,image/jpeg,image/webp,image/svg+xml" },
			className: "hidden",
			onChange: () => {
				void this.handleUploadTexture(this.texUploadInput.files?.[0] ?? null);
			},
		});
		this.objUploadInput = DomBuilder.el("input", {
			type: "file",
			testId: "asset-upload-obj-input",
			attrs: { accept: ".obj,text/plain" },
			className: "hidden",
			onChange: () => {
				void this.handleUploadObj(this.objUploadInput.files?.[0] ?? null);
			},
		});
		this.soundUploadInput = DomBuilder.el("input", {
			type: "file",
			testId: "asset-upload-sound-input",
			attrs: { accept: "audio/*" },
			className: "hidden",
			onChange: () => {
				void this.handleUploadSound(this.soundUploadInput.files?.[0] ?? null);
			},
		});
		this.otherUploadInput = DomBuilder.el("input", {
			type: "file",
			testId: "asset-upload-other-input",
			className: "hidden",
			onChange: () => {
				void this.handleUploadOther(this.otherUploadInput.files?.[0] ?? null);
			},
		});

		const tabBar = DomBuilder.el("div", { className: "flex flex-wrap items-center gap-0.5" });
		const tabs: Array<{ id: StudioUiTypes.AssetSubTabId; label: string; icon: Parameters<typeof AquaIcons.create>[0] }> = [
			{ id: "textures", label: "Textures", icon: "image" },
			{ id: "materials", label: "Materials", icon: "layers" },
			{ id: "meshes", label: "Meshes", icon: "box" },
			{ id: "sounds", label: "Sounds", icon: "volume" },
			{ id: "uis", label: "UIs (JSON)", icon: "code" },
			{ id: "other", label: "Other", icon: "folder" },
		];
		for (const t of tabs) {
			const btn = DomBuilder.el(
				"button",
				{
					type: "button",
					testId: `asset-subtab-${t.id}`,
					className: "aqua-seg-btn aqua-btn-xs inline-flex items-center gap-1 font-bold",
					onClick: () => {
						this.subTab = t.id;
						this.renderAll();
						this.emitStatus();
					},
				},
				AquaIcons.create(t.icon, "h-3 w-3"),
				DomBuilder.el("span", { text: t.label }),
			);
			this.subTabButtons.set(t.id, btn);
			tabBar.appendChild(btn);
		}

		this.searchInput = DomBuilder.el("input", {
			type: "text",
			value: "",
			placeholder: "Filter assets...",
			className: "aqua-input w-44 py-0.5 text-[10px]",
			onInput: () => {
				this.search = this.searchInput.value;
				this.renderList();
			},
		});
		this.statusBadgeEl = DomBuilder.el("span", {
			hidden: true,
			className: "rounded border border-[#4caf50] bg-[#e8f7ec] px-1.5 py-0.5 font-mono text-[9px] text-[#14532d]",
		});

		const topBar = DomBuilder.el(
			"div",
			{ className: "studio-card flex flex-wrap items-center justify-between gap-1" },
			tabBar,
			DomBuilder.el("div", { className: "flex items-center gap-1" }, this.searchInput, this.statusBadgeEl),
		);

		this.listHost = DomBuilder.el("div", {
			className: "studio-card flex min-h-0 flex-col lg:col-span-5",
		});
		this.inspectorHost = DomBuilder.el("div", {
			className: "studio-card min-h-0 overflow-y-auto lg:col-span-7",
		});
		this.objDialogHost = DomBuilder.el("div", {
			className: "contents",
		});

		const splitGrid = DomBuilder.el(
			"div",
			{ className: "grid min-h-0 flex-1 grid-cols-1 gap-1 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]" },
			this.listHost,
			this.inspectorHost,
		);

		this.root = DomBuilder.el(
			"div",
			{ className: "studio-shell flex h-full min-h-0 flex-col gap-1 p-1" },
			this.texUploadInput,
			this.objUploadInput,
			this.soundUploadInput,
			this.otherUploadInput,
			topBar,
			splitGrid,
			this.objDialogHost,
		);

		this.handle = this.createHandle();
		this.renderAll();
	}

	public setActive(active: boolean): void {
		this.active = active;
		if (!active) {
			this.previewCanvas.disposeWebGl();
		} else {
			this.renderPreview();
			this.emitStatus();
		}
	}

	public getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null {
		return this.handle;
	}

	public dispose(): void {
		this.objDialog?.dispose();
		this.objDialog = null;
		this.clearCombos();
		this.previewCanvas.dispose();
	}

	private clearCombos(): void {
		while (this.combos.length > 0) {
			this.combos.pop()?.dispose();
		}
	}

	private listMergedUis(): UiDefinitionTypes.UiDefinition[] {
		const repoUis = ContentRepositoryLoader.getStoreSnapshot().uis ?? {};
		const customUis = DeveloperContentStore.loadBundle().uis ?? {};
		const merged = new Map<string, UiDefinitionTypes.UiDefinition>();
		for (const u of Object.values(repoUis)) merged.set(u.id, u);
		for (const u of Object.values(customUis)) merged.set(u.id, u);
		return Array.from(merged.values()).sort((a, b) => a.id.localeCompare(b.id));
	}

	private getActiveFolder(): ContentManifestTypes.PackageCategory {
		switch (this.subTab) {
			case "textures":
				return "Textures";
			case "materials":
				return "Materials";
			case "meshes":
				return "Meshes";
			case "sounds":
				return "Audio";
			case "uis":
				return "UIs";
			case "other":
				return "Other";
		}
	}

	private getActiveAssetId(): string {
		switch (this.subTab) {
			case "textures":
				return this.texDraft.id;
			case "materials":
				return this.matDraft.id;
			case "meshes":
				return this.meshDraft.id;
			case "sounds":
				return this.soundDraft.id;
			case "uis":
				return this.uiDraftId;
			case "other":
				return this.selectedOtherPath || "Other/file";
		}
	}

	private getStatusInfo(): StudioBridgeTypes.StudioStatusInfo {
		const itemId = this.getActiveAssetId();
		return {
			selectionCount: 1,
			targetKind: `Asset(${this.subTab})`,
			categoryPath: `${this.getActiveFolder()}/${itemId}`,
			itemId,
			progressText: this.statusMsg ?? "Ready",
		};
	}

	private emitStatus(): void {
		if (!this.active) return;
		this.onStatusChangeCb?.(this.getStatusInfo());
	}

	private renderStatusBadge(): void {
		if (this.statusMsg) {
			this.statusBadgeEl.hidden = false;
			DomBuilder.setText(this.statusBadgeEl, this.statusMsg);
		} else {
			this.statusBadgeEl.hidden = true;
		}
	}

	private notifyChange(msg: string): void {
		this.statusMsg = msg;
		this.onAssetsChangedCb();
		this.renderAll();
		this.emitStatus();
	}

	private previewSound(id: string): void {
		if (!this.soundEngine) {
			this.soundEngine = new SoundEngine();
		}
		this.soundEngine.playSoundById(id, 0.8, 0.04);
	}

	private async handleUploadTexture(file: File | null): Promise<void> {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = typeof reader.result === "string" ? reader.result : "";
			if (!dataUrl) return;
			const id = slugifyId(file.name, "tex");
			const next: AssetLibraryTypes.TextureAssetDef = {
				id,
				name: file.name.replace(/\.[^.]+$/, ""),
				category: "general",
				mimeType: file.type || "image/png",
				dataUrl,
				wrapMode: "tile_uniform",
				repeat: [1, 1],
				isCustom: true,
			};
			DeveloperContentStore.saveCustomTexture(next);
			this.texDraft = structuredClone(next);
			this.notifyChange(`Uploaded texture "${id}".`);
		};
		reader.readAsDataURL(file);
		this.texUploadInput.value = "";
	}

	private async handleUploadObj(file: File | null): Promise<void> {
		if (!file) return;
		const objText = await file.text();
		const id = slugifyId(file.name, "mesh");
		const settings = EditorSettings.get();
		this.pendingObjImport = {
			id,
			name: file.name.replace(/\.[^.]+$/, ""),
			rawObjText: objText,
			upAxis: settings.preferredObjUpAxis,
			scale: settings.preferredObjScale,
			flipWinding: false,
			centerOrigin: false,
		};
		this.objUploadInput.value = "";
		this.renderObjImportDialog();
	}

	private commitPendingObjImport(): void {
		if (!this.pendingObjImport) return;
		const p = this.pendingObjImport;
		const opts: MeshModelerTypes.ObjImportOptions = {
			upAxis: p.upAxis,
			scale: p.scale,
			flipWinding: p.flipWinding,
			centerOrigin: p.centerOrigin,
		};
		const parsed = ObjCodec.parseFromObj(p.rawObjText, p.id, opts);
		const normalizedObj = ObjCodec.serializeToObj(parsed, p.name || p.id);
		const next: AssetLibraryTypes.MeshAssetDef = {
			id: p.id,
			name: p.name || p.id,
			meshClass:
				parsed.meshClass === "exterior" || parsed.meshClass === "interior" || parsed.meshClass === "combined"
					? parsed.meshClass
					: "general",
			editableMesh: parsed,
			objText: normalizedObj,
			defaultMaterialId: "mat_brick_exterior",
			isCustom: true,
		};
		DeveloperContentStore.saveCustomMeshAsset(next);
		this.meshDraft = structuredClone(next);
		this.pendingObjImport = null;
		this.renderObjImportDialog();
		this.notifyChange(
			`Imported OBJ "${next.id}" (up:${opts.upAxis}, scale:${opts.scale}x, ${parsed.vertices.length}v/${parsed.faces.length}f).`,
		);
	}

	private async handleUploadSound(file: File | null): Promise<void> {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = typeof reader.result === "string" ? reader.result : "";
			if (!dataUrl) return;
			const id = slugifyId(file.name, "snd");
			const next: AssetLibraryTypes.SoundAssetDef = {
				id,
				name: file.name.replace(/\.[^.]+$/, ""),
				source: "uploaded",
				category: "Custom",
				mimeType: file.type || "audio/wav",
				dataUrl,
				isCustom: true,
			};
			DeveloperContentStore.saveCustomSound(next);
			this.soundEngine?.invalidateCustomSound(id);
			this.soundDraft = structuredClone(next);
			this.notifyChange(`Uploaded sound "${id}".`);
		};
		reader.readAsDataURL(file);
		this.soundUploadInput.value = "";
	}

	private async handleUploadOther(file: File | null): Promise<void> {
		if (!file) return;
		const bytes = new Uint8Array(await file.arrayBuffer());
		const relPath = `Other/${file.name.replace(/^\/+/, "")}`;
		DeveloperContentStore.saveOtherFile({
			path: relPath,
			name: file.name,
			mimeType: file.type || "application/octet-stream",
			dataB64: uint8ToB64(bytes),
			sizeBytes: bytes.byteLength,
		});
		this.selectedOtherPath = relPath;
		this.otherUploadInput.value = "";
		this.notifyChange(`Stored "${relPath}" (${(bytes.byteLength / 1024).toFixed(1)} KB).`);
	}

	private renderAll(): void {
		const customAssets = DeveloperContentStore.getAssets();
		const counts: Record<StudioUiTypes.AssetSubTabId, number> = {
			textures: AssetLibrary.listAllTextures(customAssets).length,
			materials: AssetLibrary.listAllMaterials(customAssets).length,
			meshes: AssetLibrary.listAllMeshes(customAssets).length,
			sounds: AssetLibrary.listAllSounds(customAssets).length,
			uis: this.listMergedUis().length,
			other: Object.keys(DeveloperContentStore.loadBundle().otherFiles ?? {}).length,
		};
		const labels: Record<StudioUiTypes.AssetSubTabId, string> = {
			textures: `Textures (${counts.textures})`,
			materials: `Materials (${counts.materials})`,
			meshes: `Meshes (${counts.meshes})`,
			sounds: `Sounds (${counts.sounds})`,
			uis: `UIs (${counts.uis})`,
			other: `Other (${counts.other})`,
		};

		for (const [id, btn] of this.subTabButtons) {
			btn.classList.toggle("active", id === this.subTab);
			const span = btn.querySelector("span");
			if (span) span.textContent = labels[id];
		}

		this.renderStatusBadge();
		this.renderList();
		this.renderInspector();
		this.emitStatus();
	}

	private renderList(): void {
		const customAssets = DeveloperContentStore.getAssets();
		const bundle = DeveloperContentStore.loadBundle();
		const q = this.search.trim().toLowerCase();

		DomBuilder.replaceWithFragment(this.listHost, (f) => {
			const header = DomBuilder.el(
				"div",
				{ className: "studio-pane-header mb-1" },
				DomBuilder.el("span", { className: "uppercase", text: `${this.subTab} Catalog` }),
			);

			if (this.subTab === "textures") {
				header.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-1" },
						DomBuilder.createAquaButton({
							label: "Upload Image",
							icon: "upload",
							variant: "primary",
							size: "xs",
							onClick: () => this.texUploadInput.click(),
						}),
						DomBuilder.createAquaButton({
							label: this.showTexturePainter ? "Close Painter" : "Paint / PBR",
							icon: "sparkles",
							variant: this.showTexturePainter ? "primary" : "segmented",
							size: "xs",
							testId: "asset-open-texture-painter-btn",
							onClick: () => {
								this.showTexturePainter = !this.showTexturePainter;
								this.renderInspector();
							},
						}),
					),
				);
			} else if (this.subTab === "materials") {
				header.appendChild(
					DomBuilder.createAquaButton({
						label: "New Material",
						icon: "plus",
						variant: "primary",
						size: "xs",
						testId: "asset-new-material-btn",
						onClick: () => {
							const id = `mat_custom_${Date.now().toString(36).slice(-4)}`;
							this.matDraft = {
								id,
								name: `Custom Material ${id}`,
								color: "#8b9bb4",
								roughness: 0.72,
								metalness: 0.15,
								wrapMode: "tile_uniform",
								tileScale: [2, 2],
								uvOffset: [0, 0],
								uvRotationDeg: 0,
								alphaTest: 0,
								transparent: false,
								opacity: 1,
								absorption: 0.9,
								reflectivity: 0.1,
								doubleSided: false,
								isCustom: true,
							};
							DeveloperContentStore.saveCustomMaterial(this.matDraft);
							this.notifyChange(`Created material "${id}".`);
						},
					}),
				);
			} else if (this.subTab === "meshes") {
				header.appendChild(
					DomBuilder.createAquaButton({
						label: "Import OBJ",
						icon: "upload",
						variant: "primary",
						size: "xs",
						testId: "asset-import-obj-btn",
						onClick: () => this.objUploadInput.click(),
					}),
				);
			} else if (this.subTab === "sounds") {
				header.appendChild(
					DomBuilder.createAquaButton({
						label: "Upload Audio",
						icon: "upload",
						variant: "primary",
						size: "xs",
						onClick: () => this.soundUploadInput.click(),
					}),
				);
			} else if (this.subTab === "uis") {
				header.appendChild(
					DomBuilder.createAquaButton({
						label: "New UI JSON",
						icon: "plus",
						variant: "primary",
						size: "xs",
						testId: "asset-new-ui-btn",
						onClick: () => {
							const uid = `customUi_${Date.now().toString(36).slice(-4)}`;
							const fresh: UiDefinitionTypes.UiDefinition = {
								type: "samsoft.ghr.UI",
								id: uid,
								mode: "dialog",
								windowTitle: `Custom Panel (${uid})`,
								showTrafficLights: true,
								layoutMode: "flow",
								flowDirection: "down",
								chrome: "aquaWindow",
								children: [
									{ type: "samsoft.ghr.UIText", text: "Hello from samsoft.ghr.UI!", variant: "title" },
								],
								isCustom: true,
							};
							DeveloperContentStore.saveCustomUi(fresh);
							this.uiDraftId = uid;
							this.uiJsonText = JSON.stringify(fresh, null, "\t");
							this.onUiSavedCb?.();
							this.notifyChange(`Created JSON UI "${uid}".`);
						},
					}),
				);
			} else {
				header.appendChild(
					DomBuilder.createAquaButton({
						label: "Upload File",
						icon: "upload",
						variant: "primary",
						size: "xs",
						onClick: () => this.otherUploadInput.click(),
					}),
				);
			}

			f.appendChild(header);

			const scroll = DomBuilder.el("div", { className: "min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5" });

			if (this.subTab === "textures") {
				const list = AssetLibrary.listAllTextures(customAssets).filter(
					(t) => !q || t.id.toLowerCase().includes(q) || t.name.toLowerCase().includes(q),
				);
				for (const tex of list) {
					const sel = this.texDraft.id === tex.id;
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `asset-tex-${tex.id}`,
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.texDraft = structuredClone(tex);
									this.renderAll();
								},
							},
							DomBuilder.el("span", { className: "truncate font-semibold", text: tex.name }),
							DomBuilder.el("span", { className: "ml-1 font-mono text-[9px] text-[#555f6e]", text: tex.category }),
						),
					);
				}
			} else if (this.subTab === "materials") {
				const list = AssetLibrary.listAllMaterials(customAssets).filter(
					(m) => !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
				);
				for (const m of list) {
					const sel = this.matDraft.id === m.id;
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `asset-mat-${m.id}`,
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.matDraft = structuredClone(m);
									this.renderAll();
								},
							},
							DomBuilder.el(
								"span",
								{ className: "inline-flex items-center gap-1.5 truncate font-semibold" },
								DomBuilder.el("span", {
									className: "inline-block h-3 w-3 shrink-0 rounded-sm border border-[#7c8594]",
									style: { backgroundColor: m.color },
								}),
								DomBuilder.el("span", { className: "truncate", text: m.name }),
							),
							DomBuilder.el("span", { className: "font-mono text-[9px] text-[#555f6e]", text: m.wrapMode }),
						),
					);
				}
			} else if (this.subTab === "meshes") {
				const list = AssetLibrary.listAllMeshes(customAssets).filter(
					(m) => !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
				);
				for (const m of list) {
					const sel = this.meshDraft.id === m.id;
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `asset-mesh-${m.id}`,
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.meshDraft = structuredClone(m);
									this.renderAll();
								},
							},
							DomBuilder.el("span", { className: "truncate font-semibold", text: m.name }),
							DomBuilder.el("span", { className: "font-mono text-[9px] text-[#1b50b5]", text: m.meshClass }),
						),
					);
				}
			} else if (this.subTab === "sounds") {
				const list = AssetLibrary.listAllSounds(customAssets).filter(
					(s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q),
				);
				for (const s of list) {
					const sel = this.soundDraft.id === s.id;
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `asset-sound-${s.id}`,
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.soundDraft = structuredClone(s);
									this.renderAll();
								},
							},
							DomBuilder.el("span", { className: "truncate font-semibold", text: s.name }),
							DomBuilder.el("span", { className: "font-mono text-[9px] text-[#555f6e]", text: s.category }),
						),
					);
				}
			} else if (this.subTab === "uis") {
				const list = this.listMergedUis().filter(
					(u) => !q || u.id.toLowerCase().includes(q) || (u.windowTitle ?? "").toLowerCase().includes(q),
				);
				for (const u of list) {
					const sel = this.uiDraftId === u.id;
					const isCustom = Boolean(bundle.uis?.[u.id]);
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `asset-ui-${u.id}`,
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.uiDraftId = u.id;
									this.uiJsonText = JSON.stringify(u, null, "\t");
									this.uiValidationNote = "";
									this.renderAll();
								},
							},
							DomBuilder.el("span", { className: "truncate font-semibold", text: u.id }),
							DomBuilder.el("span", {
								className: "font-mono text-[9px] text-[#555f6e]",
								text: `${u.mode}${isCustom ? " · custom" : ""}`,
							}),
						),
					);
				}
			} else {
				const files = Object.values(bundle.otherFiles ?? {}).filter(
					(of) => !q || of.path.toLowerCase().includes(q) || of.name.toLowerCase().includes(q),
				);
				if (files.length === 0) {
					scroll.appendChild(
						DomBuilder.el("div", {
							className: "p-3 text-center text-[10px] text-[#555f6e]",
							text: "No custom Other/ files stored yet.",
						}),
					);
				}
				for (const of of files) {
					const sel = this.selectedOtherPath === of.path;
					scroll.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								className: `flex w-full items-center justify-between border px-1.5 py-1 text-left ${sel ? "border-[#2468df] bg-[#e3edfc] text-[#0f295c]" : "border-[#d8dce3] bg-white text-[#181c22] hover:bg-[#eef2f8]"}`,
								onClick: () => {
									this.selectedOtherPath = of.path;
									this.renderAll();
								},
							},
							DomBuilder.el("span", { className: "truncate font-mono text-[10px]", text: of.path }),
							DomBuilder.el("span", {
								className: "font-mono text-[9px] text-[#555f6e]",
								text: `${(of.sizeBytes / 1024).toFixed(1)}KB`,
							}),
						),
					);
				}
			}

			f.appendChild(scroll);
		});
	}

	private renderPreview(): void {
		if (!this.active) return;
		if (this.subTab === "textures") {
			this.previewCanvas.update({ kind: "texture", texture: this.texDraft });
		} else if (this.subTab === "materials") {
			this.previewCanvas.update({ kind: "material", material: this.matDraft });
		} else if (this.subTab === "meshes") {
			this.previewCanvas.update({ kind: "mesh", mesh: this.meshDraft });
		} else if (this.subTab === "sounds") {
			this.previewCanvas.update({
				kind: "sound",
				sound: this.soundDraft,
				onPlaySound: (id) => this.previewSound(id),
			});
		} else {
			this.previewCanvas.update(null);
		}
	}

	private pushDraftUndo(label: string, apply: () => void, revert: () => void): void {
		if (!this.history || this.history.isReplaying()) return;
		this.history.push({
			tab: "assets",
			label,
			undo: () => {
				revert();
				this.renderAll();
			},
			redo: () => {
				apply();
				this.renderAll();
			},
		});
	}

	private renderInspector(): void {
		this.clearCombos();
		const customAssets = DeveloperContentStore.getAssets();
		const texOptions = EditorCatalogOptions.getTextureOptions();
		const matOptions = EditorCatalogOptions.getMaterialOptions();

		DomBuilder.replaceWithFragment(this.inspectorHost, (f) => {
			if (this.subTab === "textures") {
				if (this.showTexturePainter) {
					this.painterView.updateContext(this.texDraft);
					f.appendChild(this.painterView.root);
					return;
				}
				const sec = new AquaCompactSection({
					title: `Texture Inspector: ${this.texDraft.id}`,
					icon: "image",
					defaultOpen: true,
				});
				const idIn = DomBuilder.el("input", {
					type: "text",
					value: this.texDraft.id,
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						const prev = structuredClone(this.texDraft);
						this.texDraft.id = idIn.value;
						const next = structuredClone(this.texDraft);
						this.pushDraftUndo("Rename Texture ID", () => (this.texDraft = next), () => (this.texDraft = prev));
					},
				});
				const nameIn = DomBuilder.el("input", {
					type: "text",
					value: this.texDraft.name,
					className: "aqua-input w-full py-0.5 text-[10px]",
					onChange: () => {
						const prev = structuredClone(this.texDraft);
						this.texDraft.name = nameIn.value;
						const next = structuredClone(this.texDraft);
						this.pushDraftUndo("Edit Texture Name", () => (this.texDraft = next), () => (this.texDraft = prev));
					},
				});
				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Texture ID", idIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Name", nameIn),
					),
				);
				sec.bodyEl.appendChild(this.previewCanvas.root);

				if (this.texDraft.dataUrl) {
					const scaleSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select w-full py-0.5 text-[10px]",
							onChange: () => (this.imgCompScale = Number(scaleSel.value) || 0.5),
						},
						DomBuilder.el("option", { value: "1", text: "100%", selected: this.imgCompScale === 1 }),
						DomBuilder.el("option", { value: "0.75", text: "75%", selected: this.imgCompScale === 0.75 }),
						DomBuilder.el("option", { value: "0.5", text: "50%", selected: this.imgCompScale === 0.5 }),
						DomBuilder.el("option", { value: "0.25", text: "25%", selected: this.imgCompScale === 0.25 }),
					);
					const bitsSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select w-full py-0.5 text-[10px]",
							onChange: () =>
								(this.imgCompBits =
									Number(bitsSel.value) === 8
										? 8
										: Number(bitsSel.value) === 6
											? 6
											: Number(bitsSel.value) === 5
												? 5
												: 4),
						},
						DomBuilder.el("option", { value: "8", text: "8 bpc", selected: this.imgCompBits === 8 }),
						DomBuilder.el("option", { value: "6", text: "6 bpc", selected: this.imgCompBits === 6 }),
						DomBuilder.el("option", { value: "5", text: "5 bpc", selected: this.imgCompBits === 5 }),
						DomBuilder.el("option", { value: "4", text: "4 bpc", selected: this.imgCompBits === 4 }),
					);
					const fmtSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select w-full py-0.5 text-[10px]",
							onChange: () => (this.imgCompFormat = fmtSel.value === "image/webp" ? "image/webp" : "image/png"),
						},
						DomBuilder.el("option", { value: "image/png", text: "PNG", selected: this.imgCompFormat === "image/png" }),
						DomBuilder.el("option", { value: "image/webp", text: "WebP", selected: this.imgCompFormat === "image/webp" }),
					);
					sec.bodyEl.appendChild(
						DomBuilder.el(
							"div",
							{ className: "studio-inset space-y-1 p-1.5" },
							DomBuilder.el("div", { className: "text-[9.5px] font-bold uppercase text-[#1b50b5]", text: "Texture Compression" }),
							DomBuilder.el("div", { className: "grid grid-cols-3 gap-1" }, scaleSel, bitsSel, fmtSel),
							DomBuilder.createAquaButton({
								label: "Compress Texture Asset",
								icon: "shrink",
								variant: "primary",
								size: "xs",
								testId: "asset-compress-texture-btn",
								onClick: () => {
									if (!this.texDraft.dataUrl) return;
									void MediaCompression.compressTextureDataUrl(this.texDraft.dataUrl, {
										scaleFactor: this.imgCompScale,
										colorBitsPerChannel: this.imgCompBits,
										format: this.imgCompFormat,
										quality: this.imgCompQuality,
									}).then((res) => {
										const updated: AssetLibraryTypes.TextureAssetDef = {
											...this.texDraft,
											dataUrl: res.dataUrl,
											mimeType: res.mimeType,
											isCustom: true,
										};
										DeveloperContentStore.saveCustomTexture(updated);
										this.texDraft = updated;
										this.notifyChange(`Compressed "${updated.id}" (${res.width}x${res.height})`);
									});
								},
							}),
						),
					);
				}

				const actions = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap gap-1 pt-1" },
					DomBuilder.createAquaButton({
						label: "Save Texture",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "asset-save-texture-btn",
						onClick: () => {
							DeveloperContentStore.saveCustomTexture(this.texDraft);
							this.notifyChange(`Saved texture "${this.texDraft.id}".`);
						},
					}),
					DomBuilder.createAquaButton({
						label: "Export .json",
						icon: "download",
						size: "xs",
						onClick: () =>
							downloadTextFile(`${this.texDraft.id}.texture.json`, JSON.stringify(this.texDraft, null, "\t")),
					}),
				);
				if (customAssets.textures[this.texDraft.id]) {
					actions.appendChild(
						DomBuilder.createAquaButton({
							label: "Delete",
							icon: "trash",
							variant: "danger",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.deleteCustomTexture(this.texDraft.id);
								this.notifyChange(`Deleted custom texture "${this.texDraft.id}".`);
							},
						}),
					);
				}
				sec.bodyEl.appendChild(actions);
				f.appendChild(sec.root);
			} else if (this.subTab === "materials") {
				const sec = new AquaCompactSection({
					title: `Material Inspector: ${this.matDraft.id}`,
					icon: "layers",
					defaultOpen: true,
				});
				const idIn = DomBuilder.el("input", {
					type: "text",
					value: this.matDraft.id,
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => (this.matDraft.id = idIn.value),
				});
				const nameIn = DomBuilder.el("input", {
					type: "text",
					value: this.matDraft.name,
					className: "aqua-input w-full py-0.5 text-[10px]",
					onChange: () => (this.matDraft.name = nameIn.value),
				});
				const albedoCombo = new AquaComboAutocomplete({
					value: this.matDraft.albedoTextureId ?? "",
					options: texOptions,
					placeholder: "Optional albedo texture...",
					onChange: (v) => {
						this.matDraft.albedoTextureId = v || undefined;
						this.renderPreview();
					},
				});
				this.combos.push(albedoCombo);

				const colorIn = DomBuilder.el("input", {
					type: "color",
					value: this.matDraft.color,
					className: "h-6 w-full rounded border border-[#9aa2af] bg-white",
					onInput: () => {
						this.matDraft.color = colorIn.value;
						this.renderPreview();
					},
				});
				const roughIn = DomBuilder.el("input", {
					type: "number",
					attrs: { step: "0.05", min: "0", max: "1" },
					value: String(this.matDraft.roughness),
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						this.matDraft.roughness = Number(roughIn.value) || 0;
						this.renderPreview();
					},
				});
				const metalIn = DomBuilder.el("input", {
					type: "number",
					attrs: { step: "0.05", min: "0", max: "1" },
					value: String(this.matDraft.metalness),
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						this.matDraft.metalness = Number(metalIn.value) || 0;
						this.renderPreview();
					},
				});
				const opacityIn = DomBuilder.el("input", {
					type: "number",
					testId: "mat-opacity-input",
					attrs: { step: "0.05", min: "0.05", max: "1" },
					value: String(this.matDraft.opacity ?? 1),
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						const op = Math.max(0.05, Math.min(1, Number(opacityIn.value) || 1));
						this.matDraft.opacity = op;
						if (op < 0.999) this.matDraft.transparent = true;
						this.renderPreview();
					},
				});
				const absIn = DomBuilder.el("input", {
					type: "number",
					testId: "mat-absorption-input",
					attrs: { step: "0.05", min: "0", max: "1" },
					value: String(this.matDraft.absorption ?? (this.matDraft.transparent ? 0.14 : 0.9)),
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						this.matDraft.absorption = Math.max(0, Math.min(1, Number(absIn.value) || 0));
					},
				});
				const reflIn = DomBuilder.el("input", {
					type: "number",
					testId: "mat-reflectivity-input",
					attrs: { step: "0.05", min: "0", max: "1" },
					value: String(this.matDraft.reflectivity ?? 0.08),
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => {
						this.matDraft.reflectivity = Math.max(0, Math.min(1, Number(reflIn.value) || 0));
						this.renderPreview();
					},
				});
				const transChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: this.matDraft.transparent,
					className: "aqua-checkbox",
					onChange: () => {
						this.matDraft.transparent = transChk.checked;
						this.renderPreview();
					},
				});
				const dblChk = DomBuilder.el("input", {
					type: "checkbox",
					checked: this.matDraft.doubleSided,
					className: "aqua-checkbox",
					onChange: () => {
						this.matDraft.doubleSided = dblChk.checked;
						this.renderPreview();
					},
				});

				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Material ID", idIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Name", nameIn),
						DomBuilder.el("div", { className: "text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { className: "block", text: "Albedo Texture" }), albedoCombo.root),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Base Color", colorIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Roughness", roughIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Metalness", metalIn),
					),
				);
				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-3 gap-1.5 pt-1" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Opacity", opacityIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Absorption", absIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Reflectivity", reflIn),
					),
				);
				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "flex items-center gap-3 pt-1 text-[10px]" },
						DomBuilder.el("label", { className: "flex items-center gap-1" }, transChk, "Transparent"),
						DomBuilder.el("label", { className: "flex items-center gap-1" }, dblChk, "Double Sided"),
					),
				);
				sec.bodyEl.appendChild(this.previewCanvas.root);

				const pbrGrid = DomBuilder.el("div", { className: "grid grid-cols-2 gap-1.5 pt-1" });
				const pbrFields: Array<{ label: string; key: "normalTextureId" | "roughnessTextureId" | "metalnessTextureId" | "aoTextureId" }> = [
					{ label: "Normal Map", key: "normalTextureId" },
					{ label: "Roughness Map", key: "roughnessTextureId" },
					{ label: "Metalness Map", key: "metalnessTextureId" },
					{ label: "AO Map", key: "aoTextureId" },
				];
				for (const pf of pbrFields) {
					const combo = new AquaComboAutocomplete({
						value: this.matDraft[pf.key] ?? "",
						options: texOptions,
						placeholder: `Optional ${pf.label}...`,
						onChange: (v) => {
							this.matDraft[pf.key] = v || undefined;
							this.renderPreview();
						},
					});
					this.combos.push(combo);
					pbrGrid.appendChild(
						DomBuilder.el("div", { className: "text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { className: "block", text: pf.label }), combo.root),
					);
				}
				sec.bodyEl.appendChild(pbrGrid);

				const actions = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap gap-1 pt-1" },
					DomBuilder.createAquaButton({
						label: "Save Material",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "asset-save-material-btn",
						onClick: () => {
							DeveloperContentStore.saveCustomMaterial(this.matDraft);
							this.notifyChange(`Saved material "${this.matDraft.id}".`);
						},
					}),
					DomBuilder.createAquaButton({
						label: "Export .json",
						icon: "download",
						size: "xs",
						onClick: () =>
							downloadTextFile(`${this.matDraft.id}.material.json`, JSON.stringify(this.matDraft, null, "\t")),
					}),
				);
				if (customAssets.materials[this.matDraft.id]) {
					actions.appendChild(
						DomBuilder.createAquaButton({
							label: "Delete",
							icon: "trash",
							variant: "danger",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.deleteCustomMaterial(this.matDraft.id);
								this.notifyChange(`Deleted material "${this.matDraft.id}".`);
							},
						}),
					);
				}
				sec.bodyEl.appendChild(actions);
				f.appendChild(sec.root);
			} else if (this.subTab === "meshes") {
				const sec = new AquaCompactSection({
					title: `Mesh Asset Inspector: ${this.meshDraft.id}`,
					icon: "box",
					defaultOpen: true,
				});
				const idIn = DomBuilder.el("input", {
					type: "text",
					value: this.meshDraft.id,
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => (this.meshDraft.id = idIn.value),
				});
				const nameIn = DomBuilder.el("input", {
					type: "text",
					value: this.meshDraft.name,
					className: "aqua-input w-full py-0.5 text-[10px]",
					onChange: () => (this.meshDraft.name = nameIn.value),
				});
				const classSel = DomBuilder.el("select", {
					className: "aqua-select w-full py-0.5 text-[10px]",
					onChange: () => (this.meshDraft.meshClass = classSel.value as AssetLibraryTypes.MeshAssetClass),
				});
				for (const mc of ["exterior", "interior", "combined", "prop", "tree", "subpart", "general"] as const) {
					classSel.appendChild(
						DomBuilder.el("option", { value: mc, text: mc, selected: this.meshDraft.meshClass === mc }),
					);
				}
				const matCombo = new AquaComboAutocomplete({
					value: this.meshDraft.defaultMaterialId ?? "",
					options: matOptions,
					placeholder: "Default Material ID...",
					onChange: (v) => {
						this.meshDraft.defaultMaterialId = v || undefined;
						this.renderPreview();
					},
				});
				this.combos.push(matCombo);

				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Mesh ID", idIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Name", nameIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Mesh Class", classSel),
						DomBuilder.el("div", { className: "text-[9.5px] text-[#4b5563]" }, DomBuilder.el("span", { className: "block", text: "Default Material" }), matCombo.root),
					),
				);
				sec.bodyEl.appendChild(this.previewCanvas.root);
				sec.bodyEl.appendChild(
					DomBuilder.el("div", {
						className: "studio-inset px-2 py-1 font-mono text-[9.5px] text-[#374151]",
						text: `Verts: ${this.meshDraft.editableMesh?.vertices.length ?? 0} · Faces: ${this.meshDraft.editableMesh?.faces.length ?? 0} · Class: ${this.meshDraft.meshClass}`,
					}),
				);

				const gapIn = DomBuilder.el("input", {
					type: "number",
					attrs: { step: "0.02", min: "0.02", max: "1.0" },
					value: String(this.shellGapPadding),
					className: "aqua-input w-16 py-0.5 font-mono text-[10px]",
					onChange: () => (this.shellGapPadding = Math.max(0.02, Number(gapIn.value) || 0.14)),
				});
				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "studio-inset flex flex-wrap items-center gap-1.5 p-1.5" },
						DomBuilder.el("span", { className: "text-[9.5px] font-bold text-[#1b50b5]", text: "Gap Padding (m):" }),
						gapIn,
						DomBuilder.createAquaButton({
							label: "Generate Exterior + Interior Shell Pair",
							variant: "primary",
							size: "xs",
							testId: "asset-generate-shell-pair-btn",
							onClick: () => {
								const src =
									AssetLibrary.resolveMeshEditableData(this.meshDraft) ??
									MeshModelerCore.createPrimitive({ kind: "box", size: [3, 2.4, 3] });
								const pair = MeshModelerCore.createExteriorInteriorShellPair(src, this.shellGapPadding);
								const baseId = this.meshDraft.id.replace(/_(exterior|interior)$/, "");
								DeveloperContentStore.saveCustomMeshAsset({
									id: `${baseId}_exterior`,
									name: `${this.meshDraft.name} Exterior Shell`,
									meshClass: "exterior",
									editableMesh: pair.exterior,
									objText: ObjCodec.serializeToObj(pair.exterior, `${baseId}_exterior`),
									defaultMaterialId: "mat_brick_exterior",
									gapPadding: this.shellGapPadding,
									isCustom: true,
								});
								DeveloperContentStore.saveCustomMeshAsset({
									id: `${baseId}_interior`,
									name: `${this.meshDraft.name} Interior Shell`,
									meshClass: "interior",
									editableMesh: pair.interior,
									objText: ObjCodec.serializeToObj(pair.interior, `${baseId}_interior`),
									defaultMaterialId: "mat_plaster_interior",
									gapPadding: this.shellGapPadding,
									isCustom: true,
								});
								this.notifyChange(`Generated "${baseId}_exterior" & "${baseId}_interior" shell pair.`);
							},
						}),
					),
				);

				const actions = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap gap-1 pt-1" },
					DomBuilder.createAquaButton({
						label: "Save Mesh",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "asset-save-mesh-btn",
						onClick: () => {
							const updated: AssetLibraryTypes.MeshAssetDef = {
								...this.meshDraft,
								objText: this.meshDraft.editableMesh
									? ObjCodec.serializeToObj(this.meshDraft.editableMesh, this.meshDraft.name || this.meshDraft.id)
									: this.meshDraft.objText,
								isCustom: true,
							};
							DeveloperContentStore.saveCustomMeshAsset(updated);
							this.meshDraft = updated;
							this.notifyChange(`Saved mesh asset "${updated.id}".`);
						},
					}),
					DomBuilder.createAquaButton({
						label: "Export .obj",
						icon: "download",
						size: "xs",
						onClick: () => {
							const obj =
								this.meshDraft.objText ??
								(this.meshDraft.editableMesh ? ObjCodec.serializeToObj(this.meshDraft.editableMesh, this.meshDraft.id) : "");
							if (obj) downloadTextFile(`${this.meshDraft.id}.obj`, obj, "text/plain");
						},
					}),
				);
				if (customAssets.meshes[this.meshDraft.id]) {
					actions.appendChild(
						DomBuilder.createAquaButton({
							label: "Delete",
							icon: "trash",
							variant: "danger",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.deleteCustomMeshAsset(this.meshDraft.id);
								this.notifyChange(`Deleted mesh "${this.meshDraft.id}".`);
							},
						}),
					);
				}
				sec.bodyEl.appendChild(actions);
				f.appendChild(sec.root);
			} else if (this.subTab === "sounds") {
				const sec = new AquaCompactSection({
					title: `Sound Inspector: ${this.soundDraft.id}`,
					icon: "volume",
					defaultOpen: true,
				});
				const idIn = DomBuilder.el("input", {
					type: "text",
					value: this.soundDraft.id,
					className: "aqua-input w-full py-0.5 font-mono text-[10px]",
					onChange: () => (this.soundDraft.id = idIn.value),
				});
				const nameIn = DomBuilder.el("input", {
					type: "text",
					value: this.soundDraft.name,
					className: "aqua-input w-full py-0.5 text-[10px]",
					onChange: () => (this.soundDraft.name = nameIn.value),
				});
				sec.bodyEl.appendChild(
					DomBuilder.el(
						"div",
						{ className: "grid grid-cols-2 gap-1.5" },
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Sound ID", idIn),
						DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Display Name", nameIn),
					),
				);
				sec.bodyEl.appendChild(this.previewCanvas.root);

				if (this.soundDraft.source === "uploaded" && this.soundDraft.dataUrl) {
					const rateSel = DomBuilder.el("select", {
						className: "aqua-select w-full py-0.5 text-[10px]",
						onChange: () => (this.audCompRate = Number(rateSel.value) || 22050),
					});
					for (const r of [44100, 22050, 16000, 11025, 8000]) {
						rateSel.appendChild(DomBuilder.el("option", { value: String(r), text: `${r} Hz`, selected: this.audCompRate === r }));
					}
					const bitSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select w-full py-0.5 text-[10px]",
							onChange: () => (this.audCompBits = Number(bitSel.value) === 8 ? 8 : 16),
						},
						DomBuilder.el("option", { value: "16", text: "16-bit PCM", selected: this.audCompBits === 16 }),
						DomBuilder.el("option", { value: "8", text: "8-bit PCM", selected: this.audCompBits === 8 }),
					);
					const chSel = DomBuilder.el(
						"select",
						{
							className: "aqua-select w-full py-0.5 text-[10px]",
							onChange: () => (this.audCompChannels = Number(chSel.value) === 2 ? 2 : 1),
						},
						DomBuilder.el("option", { value: "1", text: "Mono", selected: this.audCompChannels === 1 }),
						DomBuilder.el("option", { value: "2", text: "Stereo", selected: this.audCompChannels === 2 }),
					);
					sec.bodyEl.appendChild(
						DomBuilder.el(
							"div",
							{ className: "studio-inset space-y-1 p-1.5" },
							DomBuilder.el("div", { className: "text-[9.5px] font-bold uppercase text-[#1b50b5]", text: "Audio Compression" }),
							DomBuilder.el("div", { className: "grid grid-cols-3 gap-1" }, rateSel, bitSel, chSel),
							DomBuilder.createAquaButton({
								label: "Compress Audio Asset",
								icon: "shrink",
								variant: "primary",
								size: "xs",
								testId: "asset-compress-sound-btn",
								onClick: () => {
									if (!this.soundDraft.dataUrl) return;
									void MediaCompression.compressAudioDataUrl(this.soundDraft.dataUrl, {
										targetSampleRate: this.audCompRate,
										bitsPerSample: this.audCompBits,
										channels: this.audCompChannels,
									}).then((res) => {
										const updated: AssetLibraryTypes.SoundAssetDef = {
											...this.soundDraft,
											dataUrl: res.dataUrl,
											mimeType: res.mimeType,
											isCustom: true,
										};
										DeveloperContentStore.saveCustomSound(updated);
										this.soundEngine?.invalidateCustomSound(updated.id);
										this.soundDraft = updated;
										this.notifyChange(`Compressed "${updated.id}" (${res.sampleRate}Hz)`);
									});
								},
							}),
						),
					);
				}

				const actions = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap gap-1 pt-1" },
					DomBuilder.createAquaButton({
						label: "Play Preview",
						icon: "play",
						variant: "primary",
						size: "xs",
						onClick: () => this.previewSound(this.soundDraft.id),
					}),
					DomBuilder.createAquaButton({
						label: "Export .json",
						icon: "download",
						size: "xs",
						onClick: () =>
							downloadTextFile(`${this.soundDraft.id}.sound.json`, JSON.stringify(this.soundDraft, null, "\t")),
					}),
				);
				if (this.soundDraft.source === "uploaded") {
					actions.appendChild(
						DomBuilder.createAquaButton({
							label: "Save Sound",
							icon: "save",
							variant: "primary",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.saveCustomSound(this.soundDraft);
								this.soundEngine?.invalidateCustomSound(this.soundDraft.id);
								this.notifyChange(`Saved sound "${this.soundDraft.id}".`);
							},
						}),
					);
				}
				sec.bodyEl.appendChild(actions);
				f.appendChild(sec.root);
			} else if (this.subTab === "uis") {
				const sec = new AquaCompactSection({
					title: `JSON UI Editor (samsoft.ghr.UI): ${this.uiDraftId}`,
					icon: "code",
					defaultOpen: true,
				});
				const noteEl = DomBuilder.el("div", {
					className: "text-[9.5px] font-medium text-[#374151]",
					text: this.uiValidationNote || "Validated with UiSchemaValidator. Saving hot-reloads active HUD/menus.",
				});
				const textArea = DomBuilder.el("textarea", {
					testId: "asset-ui-json-editor",
					value: this.uiJsonText,
					className: "studio-code-area h-80 w-full",
					onInput: () => {
						this.uiJsonText = textArea.value;
					},
				});
				const customUis = DeveloperContentStore.loadBundle().uis ?? {};
				const btns = DomBuilder.el(
					"div",
					{ className: "flex flex-wrap gap-1 pt-1" },
					DomBuilder.createAquaButton({
						label: "Validate & Save UI",
						icon: "save",
						variant: "primary",
						size: "xs",
						testId: "asset-save-ui-btn",
						onClick: () => {
							try {
								const parsed = JSON.parse(this.uiJsonText) as unknown;
								const val = UiSchemaValidator.validateUiDefinition(parsed);
								if (!val.ok || !val.data) {
									this.uiValidationNote = `Schema error: ${val.errors.join("; ")}`;
									DomBuilder.setText(noteEl, this.uiValidationNote);
									return;
								}
								DeveloperContentStore.saveCustomUi(val.data);
								this.uiDraftId = val.data.id;
								this.uiJsonText = JSON.stringify(val.data, null, "\t");
								this.uiValidationNote = `Saved valid samsoft.ghr.UI "${val.data.id}".`;
								this.onUiSavedCb?.();
								this.notifyChange(`Saved & reloaded UI "${val.data.id}".`);
							} catch (err) {
								this.uiValidationNote = `JSON Parse Error: ${(err as Error).message}`;
								DomBuilder.setText(noteEl, this.uiValidationNote);
							}
						},
					}),
					DomBuilder.createAquaButton({
						label: "Format JSON",
						size: "xs",
						onClick: () => {
							try {
								this.uiJsonText = JSON.stringify(JSON.parse(this.uiJsonText), null, "\t");
								textArea.value = this.uiJsonText;
								this.uiValidationNote = "Formatted JSON.";
								DomBuilder.setText(noteEl, this.uiValidationNote);
							} catch (err) {
								this.uiValidationNote = `JSON Parse Error: ${(err as Error).message}`;
								DomBuilder.setText(noteEl, this.uiValidationNote);
							}
						},
					}),
					DomBuilder.createAquaButton({
						label: "Export .ui.json",
						icon: "download",
						size: "xs",
						onClick: () => downloadTextFile(`${this.uiDraftId}.ui.json`, this.uiJsonText),
					}),
				);
				if (customUis[this.uiDraftId]) {
					btns.appendChild(
						DomBuilder.createAquaButton({
							label: "Delete Custom Override",
							icon: "trash",
							variant: "danger",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.deleteCustomUi(this.uiDraftId);
								this.onUiSavedCb?.();
								const nextList = this.listMergedUis();
								if (nextList[0]) {
									this.uiDraftId = nextList[0].id;
									this.uiJsonText = JSON.stringify(nextList[0], null, "\t");
								}
								this.notifyChange(`Removed custom UI override "${this.uiDraftId}".`);
							},
						}),
					);
				}
				sec.bodyEl.append(noteEl, textArea, btns);
				f.appendChild(sec.root);
			} else {
				const sec = new AquaCompactSection({
					title: `Other Package File: ${this.selectedOtherPath || "None"}`,
					icon: "folder",
					defaultOpen: true,
				});
				const fileRec = DeveloperContentStore.loadBundle().otherFiles?.[this.selectedOtherPath];
				if (!fileRec) {
					sec.bodyEl.appendChild(
						DomBuilder.el("div", {
							className: "text-[10px] text-[#555f6e]",
							text: "Select or upload any custom file under Other/ to include it in exported ZIP archives.",
						}),
					);
				} else {
					sec.bodyEl.appendChild(
						DomBuilder.el("div", {
							className: "studio-inset space-y-1 p-2 font-mono text-[10px]",
							text: `Path: ${fileRec.path} | MIME: ${fileRec.mimeType} | Size: ${(fileRec.sizeBytes / 1024).toFixed(2)} KB`,
						}),
					);
					sec.bodyEl.appendChild(
						DomBuilder.createAquaButton({
							label: "Delete File",
							icon: "trash",
							variant: "danger",
							size: "xs",
							onClick: () => {
								DeveloperContentStore.deleteOtherFile(fileRec.path);
								this.selectedOtherPath = "";
								this.notifyChange(`Deleted "${fileRec.path}".`);
							},
						}),
					);
				}
				f.appendChild(sec.root);
			}
		});

		this.renderPreview();
	}

	private renderObjImportDialog(): void {
		this.objDialog?.dispose();
		this.objDialog = null;
		if (!this.pendingObjImport) {
			this.objDialogHost.replaceChildren();
			return;
		}
		const p = this.pendingObjImport;
		const idIn = DomBuilder.el("input", {
			type: "text",
			value: p.id,
			className: "aqua-input w-full py-0.5 font-mono text-[10px]",
			onChange: () => {
				if (this.pendingObjImport) this.pendingObjImport.id = idIn.value;
			},
		});
		const upSel = DomBuilder.el(
			"select",
			{
				testId: "obj-import-up-axis",
				className: "aqua-select w-full py-0.5 text-[10px]",
				onChange: () => {
					if (this.pendingObjImport) this.pendingObjImport.upAxis = upSel.value as "y" | "z" | "-z";
				},
			},
			DomBuilder.el("option", { value: "y", text: "+Y Up (Engine Native)", selected: p.upAxis === "y" }),
			DomBuilder.el("option", { value: "z", text: "+Z Up (Blender / CAD)", selected: p.upAxis === "z" }),
			DomBuilder.el("option", { value: "-z", text: "-Z Up (Inverted Forward)", selected: p.upAxis === "-z" }),
		);
		const scaleIn = DomBuilder.el("input", {
			type: "number",
			testId: "obj-import-scale",
			attrs: { step: "0.01", min: "0.001" },
			value: String(p.scale),
			className: "aqua-input w-full py-0.5 font-mono text-[10px]",
			onChange: () => {
				if (this.pendingObjImport) this.pendingObjImport.scale = Math.max(0.001, Number(scaleIn.value) || 1);
			},
		});
		const centerChk = DomBuilder.el("input", {
			type: "checkbox",
			checked: p.centerOrigin,
			className: "aqua-checkbox",
			onChange: () => {
				if (this.pendingObjImport) this.pendingObjImport.centerOrigin = centerChk.checked;
			},
		});
		const flipChk = DomBuilder.el("input", {
			type: "checkbox",
			checked: p.flipWinding,
			className: "aqua-checkbox",
			onChange: () => {
				if (this.pendingObjImport) this.pendingObjImport.flipWinding = flipChk.checked;
			},
		});

		const dlg = new AquaDialog({
			title: "OBJ Import Coordinate & Scale Correction",
			icon: "box",
			testId: "obj-import-dialog",
			layer: "studioSub",
			maxWidth: "460px",
			bodyClassName: "aqua-window-body space-y-2 p-3",
			bodyChildren: [
				DomBuilder.el(
					"div",
					{ className: "grid grid-cols-2 gap-2" },
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Mesh Asset ID", idIn),
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Source Up-Axis", upSel),
					DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "Scale Multiplier", scaleIn),
					DomBuilder.el(
						"div",
						{ className: "flex flex-col justify-end gap-1" },
						DomBuilder.el("label", { className: "flex items-center gap-1 text-[10px]" }, centerChk, "Center Origin"),
						DomBuilder.el("label", { className: "flex items-center gap-1 text-[10px]" }, flipChk, "Flip Winding"),
					),
				),
				DomBuilder.el(
					"div",
					{ className: "flex justify-end gap-1.5 border-t border-[#d8dce3] pt-2" },
					DomBuilder.createAquaButton({
						label: "Cancel",
						size: "sm",
						onClick: () => {
							this.pendingObjImport = null;
							this.renderObjImportDialog();
						},
					}),
					DomBuilder.createAquaButton({
						label: "Import Corrected OBJ",
						variant: "primary",
						size: "sm",
						testId: "obj-import-confirm-btn",
						onClick: () => this.commitPendingObjImport(),
					}),
				),
			],
			onClose: () => {
				this.pendingObjImport = null;
				this.renderObjImportDialog();
			},
		});
		this.objDialog = dlg;
		this.objDialogHost.replaceChildren(dlg.root);
	}

	private createHandle(): StudioBridgeTypes.StudioWorkspaceHandle {
		return {
			createNew: (kindArg) => {
				const target: StudioUiTypes.AssetSubTabId =
					kindArg === "Materials" || kindArg === "materials"
						? "materials"
						: kindArg === "Meshes" || kindArg === "meshes"
							? "meshes"
							: kindArg === "Audio" || kindArg === "sounds"
								? "sounds"
								: kindArg === "UIs" || kindArg === "uis"
									? "uis"
									: "textures";
				this.subTab = target;
				const uid = Date.now().toString(36).slice(-4);
				if (target === "materials") {
					this.matDraft = {
						id: `mat_custom_${uid}`,
						name: "New Material",
						color: "#9aa4b2",
						roughness: 0.7,
						metalness: 0.1,
						wrapMode: "tile_uniform",
						tileScale: [2, 2],
						uvOffset: [0, 0],
						uvRotationDeg: 0,
						alphaTest: 0,
						transparent: false,
						opacity: 1,
						doubleSided: false,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomMaterial(this.matDraft);
				} else if (target === "meshes") {
					const cube = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 1, 1] });
					this.meshDraft = {
						id: `mesh_custom_${uid}`,
						name: "New Mesh",
						meshClass: "general",
						editableMesh: cube,
						objText: ObjCodec.serializeToObj(cube, `mesh_custom_${uid}`),
						defaultMaterialId: "mat_brick_exterior",
						isCustom: true,
					};
					DeveloperContentStore.saveCustomMeshAsset(this.meshDraft);
				} else if (target === "textures") {
					const base = structuredClone(this.texDraft);
					base.id = `tex_custom_${uid}`;
					base.name = `Custom Texture ${uid}`;
					base.isCustom = true;
					this.texDraft = base;
					DeveloperContentStore.saveCustomTexture(base);
				} else if (target === "uis") {
					const fresh: UiDefinitionTypes.UiDefinition = {
						type: "samsoft.ghr.UI",
						id: `ui_custom_${uid}`,
						mode: "dialog",
						windowTitle: `Custom UI ${uid}`,
						showTrafficLights: true,
						children: [{ type: "samsoft.ghr.UIText", text: "New UI", variant: "title" }],
						isCustom: true,
					};
					this.uiDraftId = fresh.id;
					this.uiJsonText = JSON.stringify(fresh, null, "\t");
					DeveloperContentStore.saveCustomUi(fresh);
					this.onUiSavedCb?.();
				}
				this.notifyChange(`Created ${target} asset.`);
			},
			openItem: (itemId, subCategory) => {
				const assets = DeveloperContentStore.getAssets();
				if (subCategory === "Textures") {
					this.subTab = "textures";
					const found = AssetLibrary.listAllTextures(assets).find((x) => x.id === itemId);
					if (found) this.texDraft = structuredClone(found);
				} else if (subCategory === "Materials") {
					this.subTab = "materials";
					const found = AssetLibrary.listAllMaterials(assets).find((x) => x.id === itemId);
					if (found) this.matDraft = structuredClone(found);
				} else if (subCategory === "Meshes") {
					this.subTab = "meshes";
					const found = AssetLibrary.listAllMeshes(assets).find((x) => x.id === itemId);
					if (found) this.meshDraft = structuredClone(found);
				} else if (subCategory === "Audio") {
					this.subTab = "sounds";
					const found = AssetLibrary.listAllSounds(assets).find((x) => x.id === itemId);
					if (found) this.soundDraft = structuredClone(found);
				} else if (subCategory === "UIs") {
					this.subTab = "uis";
					const found = this.listMergedUis().find((x) => x.id === itemId);
					if (found) {
						this.uiDraftId = found.id;
						this.uiJsonText = JSON.stringify(found, null, "\t");
					}
				} else if (subCategory === "Other") {
					this.subTab = "other";
					this.selectedOtherPath = itemId;
				}
				this.renderAll();
			},
			save: () => {
				if (this.subTab === "textures") {
					DeveloperContentStore.saveCustomTexture({ ...structuredClone(this.texDraft), isCustom: true });
					this.notifyChange(`Saved Textures/${this.texDraft.id}`);
					return { ok: true, savedId: this.texDraft.id, message: `Saved Textures/${this.texDraft.id}` };
				}
				if (this.subTab === "materials") {
					DeveloperContentStore.saveCustomMaterial({ ...structuredClone(this.matDraft), isCustom: true });
					this.notifyChange(`Saved Materials/${this.matDraft.id}`);
					return { ok: true, savedId: this.matDraft.id, message: `Saved Materials/${this.matDraft.id}` };
				}
				if (this.subTab === "meshes") {
					DeveloperContentStore.saveCustomMeshAsset({ ...structuredClone(this.meshDraft), isCustom: true });
					this.notifyChange(`Saved Meshes/${this.meshDraft.id}`);
					return { ok: true, savedId: this.meshDraft.id, message: `Saved Meshes/${this.meshDraft.id}` };
				}
				if (this.subTab === "uis") {
					try {
						const val = UiSchemaValidator.validateUiDefinition(JSON.parse(this.uiJsonText));
						if (!val.ok || !val.data) {
							return { ok: false, message: val.errors.join("; ") };
						}
						DeveloperContentStore.saveCustomUi(val.data);
						this.onUiSavedCb?.();
						this.notifyChange(`Saved UIs/${val.data.id}`);
						return { ok: true, savedId: val.data.id, message: `Saved UIs/${val.data.id}` };
					} catch (err) {
						return { ok: false, message: (err as Error).message };
					}
				}
				DeveloperContentStore.saveCustomSound({ ...structuredClone(this.soundDraft), isCustom: true });
				this.notifyChange(`Saved Audio/${this.soundDraft.id}`);
				return { ok: true, savedId: this.soundDraft.id, message: `Saved Audio/${this.soundDraft.id}` };
			},
			saveAsPath: (categoryPath, name) => {
				const expected = this.getActiveFolder();
				const val = ContentPackageSystem.validateSaveCategoryPath(expected, categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(new RegExp(`^${expected}/`, "i"), "").replace(/\.[^.]+$/, "");
				const cleanId = slugifyId(leafRaw, "asset");
				if (this.subTab === "textures") {
					this.texDraft = { ...structuredClone(this.texDraft), id: cleanId, name: name?.trim() || cleanId, isCustom: true };
					DeveloperContentStore.saveCustomTexture(this.texDraft);
				} else if (this.subTab === "materials") {
					this.matDraft = { ...structuredClone(this.matDraft), id: cleanId, name: name?.trim() || cleanId, isCustom: true };
					DeveloperContentStore.saveCustomMaterial(this.matDraft);
				} else if (this.subTab === "meshes") {
					this.meshDraft = { ...structuredClone(this.meshDraft), id: cleanId, name: name?.trim() || cleanId, isCustom: true };
					DeveloperContentStore.saveCustomMeshAsset(this.meshDraft);
				} else if (this.subTab === "sounds") {
					this.soundDraft = { ...structuredClone(this.soundDraft), id: cleanId, name: name?.trim() || cleanId, isCustom: true };
					DeveloperContentStore.saveCustomSound(this.soundDraft);
				}
				this.notifyChange(`Saved As ${val.normalizedPath}`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => {
				if (this.subTab === "meshes") {
					const m = this.meshDraft;
					return {
						defaultFilename: `${m.id}.obj`,
						content: m.objText ?? (m.editableMesh ? ObjCodec.serializeToObj(m.editableMesh, m.id) : JSON.stringify(m, null, "\t")),
						mimeType: "text/plain",
					};
				}
				if (this.subTab === "uis") {
					return {
						defaultFilename: `${this.uiDraftId}.ui.json`,
						content: this.uiJsonText,
						mimeType: "application/json",
					};
				}
				const payload =
					this.subTab === "textures"
						? this.texDraft
						: this.subTab === "materials"
							? this.matDraft
							: this.soundDraft;
				return {
					defaultFilename: `${payload.id}.json`,
					content: JSON.stringify(payload, null, "\t"),
					mimeType: "application/json",
				};
			},
			hasSelection: () => false,
			getSelectionLabel: () => this.getActiveAssetId(),
			copySelection: () => null,
			cutSelection: () => null,
			pasteClipboard: () => false,
			duplicateSelection: () => {},
			deleteSelection: () => {},
			getViewOptions: () => [
				{ id: "sub_textures", label: "Sub-View: Textures", checked: this.subTab === "textures" },
				{ id: "sub_materials", label: "Sub-View: Materials", checked: this.subTab === "materials" },
				{ id: "sub_meshes", label: "Sub-View: Meshes", checked: this.subTab === "meshes" },
				{ id: "sub_sounds", label: "Sub-View: Audio & Sounds", checked: this.subTab === "sounds" },
				{ id: "sub_uis", label: "Sub-View: JSON UIs", checked: this.subTab === "uis" },
				{ id: "sub_other", label: "Sub-View: Other Files", checked: this.subTab === "other" },
			],
			toggleViewOption: (optId) => {
				if (optId === "sub_textures") this.subTab = "textures";
				else if (optId === "sub_materials") this.subTab = "materials";
				else if (optId === "sub_meshes") this.subTab = "meshes";
				else if (optId === "sub_sounds") this.subTab = "sounds";
				else if (optId === "sub_uis") this.subTab = "uis";
				else if (optId === "sub_other") this.subTab = "other";
				this.renderAll();
			},
			getStatus: () => this.getStatusInfo(),
		};
	}
}
