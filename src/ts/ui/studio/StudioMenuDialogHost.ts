import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { ContentRepositoryLoader } from "../../../ghr/content/ContentRepositoryLoader";
import { UiSchemaValidator } from "../../../ghr/ui/UiSchemaValidator";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { EditorSettings } from "../../editor/EditorSettings";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { LargeDataAllocator } from "../../memory/LargeDataAllocator";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { ElectricalCatalog } from "../../simulation/ElectricalCatalog";
import { HouseLoader } from "../../simulation/HouseLoader";
import { MissionCatalog } from "../../simulation/MissionCatalog";
import { RoutineBytecode } from "../../simulation/RoutineBytecode";
import { RoutineSourceCodec } from "../../simulation/RoutineSourceCodec";
import { RoutineSystem } from "../../simulation/RoutineSystem";
import { DialogViewspaceStore } from "../DialogViewspaceStore";
import { AquaDialog } from "../core/AquaDialog";
import { AquaDialogTypes } from "../core/AquaDialogTypes";
import { AquaIcons } from "../core/AquaIcons";
import { DomBuilder } from "../core/DomBuilder";
import { StudioUiTypes } from "./StudioUiTypes";

const OPEN_FOLDERS: Array<{ id: ContentManifestTypes.PackageCategory; label: string }> = [
	{ id: "Maps", label: "Maps/" },
	{ id: "Parts", label: "Parts/" },
	{ id: "Meshes", label: "Meshes/" },
	{ id: "Textures", label: "Textures/" },
	{ id: "Materials", label: "Materials/" },
	{ id: "Audio", label: "Audio/" },
	{ id: "Missions", label: "Missions/" },
	{ id: "Routines", label: "Routines/" },
	{ id: "UIs", label: "UIs/" },
	{ id: "Other", label: "Other/" },
];

function slugifyId(raw: string, fallback: string): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/\.[^.]+$/, "")
		.replace(/[^a-z0-9_]+/g, "_")
		.replace(/^_+|_+$/g, "");
	return cleaned || fallback;
}

function uint8ToB64(bytes: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < bytes.length; i++) {
		bin += String.fromCharCode(bytes[i]);
	}
	return btoa(bin);
}

export class StudioMenuDialogHost {
	public readonly root: HTMLElement;
	private readonly cb: StudioUiTypes.StudioMenuDialogCallbacks;
	private currentDialog: StudioUiTypes.StudioMenuDialogRequest | null = null;
	private activeDialog: AquaDialog | null = null;

	private openFolder: ContentManifestTypes.PackageCategory = "Maps";
	private openSearch = "";

	constructor(callbacks: StudioUiTypes.StudioMenuDialogCallbacks) {
		this.cb = callbacks;
		this.root = DomBuilder.el("div", {
			hidden: true,
			className: "contents",
		});
	}

	public open(dialog: StudioUiTypes.StudioMenuDialogRequest): void {
		this.currentDialog = dialog;
		if (dialog.kind === "open") {
			if (dialog.initialCategory) this.openFolder = dialog.initialCategory;
			this.openSearch = "";
		}
		this.root.hidden = false;
		this.render();
	}

	public close(): void {
		this.currentDialog = null;
		this.root.hidden = true;
		if (this.activeDialog) {
			this.activeDialog.dispose();
			this.activeDialog = null;
		}
		this.root.replaceChildren();
	}

	public dispose(): void {
		this.close();
		this.root.remove();
	}

	private mountDialog(
		options: Omit<AquaDialogTypes.AquaDialogOptions, "onClose" | "layer" | "testId">,
	): AquaDialog {
		if (this.activeDialog) {
			this.activeDialog.dispose();
			this.activeDialog = null;
		}
		const kind = this.currentDialog?.kind ?? "dialog";
		const dlg = new AquaDialog({
			...options,
			layer: "studioSub",
			testId: `studio-dialog-${kind}`,
			closeOnEscape: true,
			onClose: () => this.close(),
		});
		this.activeDialog = dlg;
		this.root.replaceChildren(dlg.root);
		return dlg;
	}

	private render(): void {
		const dialog = this.currentDialog;
		if (!dialog) {
			if (this.activeDialog) {
				this.activeDialog.dispose();
				this.activeDialog = null;
			}
			this.root.replaceChildren();
			return;
		}

		if (dialog.kind === "open") {
			this.renderOpenDialog();
		} else if (dialog.kind === "save_as") {
			this.renderSaveAsDialog(dialog);
		} else if (dialog.kind === "asset_wizard") {
			this.renderAssetWizardDialog();
		} else if (dialog.kind === "import_file") {
			this.renderImportFileDialog();
		} else if (dialog.kind === "export_file") {
			this.renderExportFileDialog(dialog);
		} else if (dialog.kind === "shortcuts") {
			this.renderShortcutsDialog();
		} else if (dialog.kind === "about") {
			this.renderAboutDialog();
		}
	}

	private getFilteredOpenItems() {
		const bundle = DeveloperContentStore.loadBundle();
		const assets = DeveloperContentStore.getAssets();
		const q = this.openSearch.trim().toLowerCase();
		const items: Array<{
			id: string;
			label: string;
			subtitle: string;
			custom: boolean;
			workspace: StudioBridgeTypes.StudioWorkspaceId;
			subCategory?: string;
		}> = [];

		if (this.openFolder === "Maps") {
			for (const hid of HouseLoader.listHouseIds()) {
				const h = HouseLoader.loadHouse(hid);
				items.push({
					id: hid,
					label: h.meta.name || hid,
					subtitle: `Maps/${hid}`,
					custom: Boolean(bundle.houses[hid]),
					workspace: "house",
				});
			}
		} else if (this.openFolder === "Parts") {
			for (const sw of Object.values(ElectricalCatalog.SWITCHES)) {
				items.push({
					id: sw.id,
					label: sw.name,
					subtitle: `Parts/${sw.id} (switch)`,
					custom: Boolean(bundle.parts[sw.id]),
					workspace: "parts",
					subCategory: "switch",
				});
			}
			for (const lb of Object.values(ElectricalCatalog.LAMP_BASES)) {
				items.push({
					id: lb.id,
					label: lb.name,
					subtitle: `Parts/${lb.id} (lamp)`,
					custom: Boolean(bundle.parts[lb.id]),
					workspace: "parts",
					subCategory: "lamp_base",
				});
			}
			for (const ot of Object.values(ElectricalCatalog.OUTLETS)) {
				items.push({
					id: ot.id,
					label: ot.name,
					subtitle: `Parts/${ot.id} (outlet)`,
					custom: Boolean(bundle.parts[ot.id]),
					workspace: "parts",
					subCategory: "outlet",
				});
			}
			for (const ap of Object.values(ElectricalCatalog.APPLIANCES)) {
				items.push({
					id: ap.id,
					label: ap.name,
					subtitle: `Parts/${ap.id} (appliance)`,
					custom: Boolean(bundle.parts[ap.id]),
					workspace: "parts",
					subCategory: "appliance",
				});
			}
			for (const pr of Object.values(ElectricalCatalog.PROPS)) {
				items.push({
					id: pr.id,
					label: pr.name,
					subtitle: `Parts/${pr.id} (prop)`,
					custom: Boolean(bundle.parts[pr.id]),
					workspace: "parts",
					subCategory: "prop",
				});
			}
		} else if (this.openFolder === "Meshes") {
			for (const m of AssetLibrary.listAllMeshes(assets)) {
				items.push({
					id: m.id,
					label: m.name,
					subtitle: `Meshes/${m.id} (${m.meshClass})`,
					custom: Boolean(m.isCustom),
					workspace: "assets",
					subCategory: "meshes",
				});
			}
		} else if (this.openFolder === "Textures") {
			for (const t of AssetLibrary.listAllTextures(assets)) {
				items.push({
					id: t.id,
					label: t.name,
					subtitle: `Textures/${t.id} (${t.category})`,
					custom: Boolean(t.isCustom),
					workspace: "assets",
					subCategory: "textures",
				});
			}
		} else if (this.openFolder === "Materials") {
			for (const m of AssetLibrary.listAllMaterials(assets)) {
				items.push({
					id: m.id,
					label: m.name,
					subtitle: `Materials/${m.id}`,
					custom: Boolean(m.isCustom),
					workspace: "assets",
					subCategory: "materials",
				});
			}
		} else if (this.openFolder === "Audio") {
			for (const s of AssetLibrary.listAllSounds(assets)) {
				items.push({
					id: s.id,
					label: s.name,
					subtitle: `Audio/${s.id} (${s.category})`,
					custom: Boolean(s.isCustom),
					workspace: "assets",
					subCategory: "sounds",
				});
			}
		} else if (this.openFolder === "Missions") {
			for (const m of MissionCatalog.getAll()) {
				items.push({
					id: m.missionId,
					label: m.title,
					subtitle: `Missions/${m.missionId}`,
					custom: Boolean(bundle.missions[m.missionId]),
					workspace: "missions",
				});
			}
		} else if (this.openFolder === "Routines") {
			for (const r of new RoutineSystem().listRoutines()) {
				items.push({
					id: r.id,
					label: r.name,
					subtitle: `Routines/${r.id} (${r.steps.length} steps)`,
					custom: Boolean(bundle.routines?.[r.id]),
					workspace: "routines",
				});
			}
		} else if (this.openFolder === "UIs") {
			const snap = ContentRepositoryLoader.getStoreSnapshot();
			const uiMap = new Map<string, { id: string; title: string; mode: string; custom: boolean }>();
			for (const u of Object.values(snap.uis)) {
				uiMap.set(u.id, { id: u.id, title: u.name || u.windowTitle || u.id, mode: u.mode, custom: false });
			}
			for (const u of Object.values(bundle.uis ?? {})) {
				uiMap.set(u.id, { id: u.id, title: u.name || u.windowTitle || u.id, mode: u.mode, custom: true });
			}
			for (const entry of uiMap.values()) {
				items.push({
					id: entry.id,
					label: entry.title,
					subtitle: `UIs/${entry.id} (${entry.mode})`,
					custom: entry.custom,
					workspace: "assets",
					subCategory: "uis",
				});
			}
		} else if (this.openFolder === "Other") {
			for (const ofile of Object.values(bundle.otherFiles ?? {})) {
				items.push({
					id: ofile.path,
					label: ofile.name,
					subtitle: `${ofile.path} · ${(ofile.sizeBytes / 1024).toFixed(1)}KB`,
					custom: true,
					workspace: "assets",
					subCategory: "other",
				});
			}
		}

		return q
			? items.filter((it) => it.id.toLowerCase().includes(q) || it.label.toLowerCase().includes(q))
			: items;
	}

	private renderOpenDialog(): void {
		const win = this.mountDialog({
			title: "Open Project Asset",
			icon: "folder",
			maximizable: true,
			width: "min(740px, calc(100vw - 32px))",
			height: "min(500px, calc(100vh - 32px))",
		});
		win.bodyEl.className = "aqua-window-body flex min-h-0 flex-row overflow-hidden";

		const sidebar = DomBuilder.el("div", {
			className: "aqua-sidebar w-40 shrink-0 space-y-0.5 overflow-y-auto p-1.5",
		});
		const listHost = DomBuilder.el("div", {
			className: "min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5",
		});
		const searchInput = DomBuilder.el("input", {
			type: "text",
			value: this.openSearch,
			placeholder: `Search inside ${this.openFolder}/...`,
			className: "aqua-input mb-1.5 w-full py-1 text-[11px]",
		});

		const syncFolders = () => {
			DomBuilder.replaceWithFragment(sidebar, (f) => {
				for (const folder of OPEN_FOLDERS) {
					const active = folder.id === this.openFolder;
					f.appendChild(
						DomBuilder.el(
							"button",
							{
								type: "button",
								testId: `open-folder-${folder.id}`,
								className: `aqua-list-row is-source font-mono text-[10.5px] ${active ? "is-active" : ""}`.trim(),
								onClick: () => {
									this.openFolder = folder.id;
									searchInput.placeholder = `Search inside ${folder.id}/...`;
									syncFolders();
									syncItems();
								},
							},
							AquaIcons.create("folder", "aqua-list-icon"),
							DomBuilder.el("span", { className: "truncate", text: folder.label }),
						),
					);
				}
			});
		};

		const syncItems = () => {
			const openItems = this.getFilteredOpenItems();
			DomBuilder.replaceWithFragment(listHost, (f) => {
				for (const it of openItems) {
					const openBtn = DomBuilder.el(
						"button",
						{
							type: "button",
							className: "min-w-0 flex-1 text-left",
							onClick: () => {
								if (this.openFolder === "Other") {
									const bundle = DeveloperContentStore.loadBundle();
									const rec = bundle.otherFiles?.[it.id];
									if (rec) {
										DialogViewspaceStore.reportInfo(
											rec.name,
											`Stored miscellaneous file at ${rec.path} (${rec.mimeType}, ${(rec.sizeBytes / 1024).toFixed(2)} KB).`,
											undefined,
											"Other/",
										);
									}
									this.cb.onOpenTarget("assets", it.id, it.id, "other");
									this.close();
									return;
								}
								this.cb.onOpenTarget(it.workspace, it.id, `${this.openFolder}/${it.id}`, it.subCategory);
								this.close();
							},
						},
						DomBuilder.el(
							"div",
							{ className: "flex items-center gap-1.5 font-semibold text-[#181c22]" },
							DomBuilder.el("span", { className: "truncate text-[11px]", text: it.label }),
							it.custom ? DomBuilder.el("span", { className: "studio-chip text-[#1d5fd1]", text: "CUSTOM" }) : null,
						),
						DomBuilder.el("div", { className: "truncate font-mono text-[9.5px] text-[#555f6e]", text: it.subtitle }),
					);

					const delBtn =
						this.openFolder === "Other" || (this.openFolder === "UIs" && it.custom)
							? DomBuilder.el(
									"button",
									{
										type: "button",
										title: `Remove ${this.openFolder}/ entry`,
										className: "aqua-btn aqua-btn-xs text-[#c72f28]",
										onClick: () => {
											if (this.openFolder === "Other") {
												DeveloperContentStore.deleteOtherFile(it.id);
											} else {
												DeveloperContentStore.deleteCustomUi(it.id);
											}
											this.cb.onRefreshStudio();
											syncItems();
										},
									},
									AquaIcons.create("trash", "h-3 w-3"),
								)
							: null;

					f.appendChild(
						DomBuilder.el("div", { className: "studio-row px-2 py-1" }, openBtn, delBtn),
					);
				}

				if (openItems.length === 0) {
					f.appendChild(
						DomBuilder.el("div", {
							className: "py-6 text-center text-[11px] text-[#6b7280]",
							text: `No items found in ${this.openFolder}/.`,
						}),
					);
				}
			});
		};

		searchInput.addEventListener("input", () => {
			this.openSearch = searchInput.value;
			syncItems();
		});

		syncFolders();
		syncItems();

		const rightPane = DomBuilder.el(
			"div",
			{ className: "flex min-w-0 flex-1 flex-col bg-white p-2" },
			searchInput,
			listHost,
		);
		win.bodyEl.append(sidebar, rightPane);
	}

	private renderSaveAsDialog(dialog: Extract<StudioUiTypes.StudioMenuDialogRequest, { kind: "save_as" }>): void {
		const win = this.mountDialog({
			title: `Save As (${dialog.expectedCategory}/)`,
			icon: "save",
			maxWidth: "460px",
		});
		win.bodyEl.className = "aqua-window-body p-3 text-[11px]";

		const errorBox = DomBuilder.el("div", {
			hidden: true,
			testId: "save-as-error",
			className:
				"mb-2 flex items-start gap-1.5 rounded border border-[#dc3e37] bg-[#fee2e2] p-1.5 text-[10.5px] text-[#991b1b]",
		});

		const pathInput = DomBuilder.el("input", {
			type: "text",
			testId: "save-as-path-input",
			value: dialog.defaultPath,
			className: "aqua-input mt-0.5 w-full font-mono text-[11px]",
			onInput: () => {
				errorBox.hidden = true;
			},
		});
		const nameInput = DomBuilder.el("input", {
			type: "text",
			value: dialog.defaultName ?? "",
			className: "aqua-input mt-0.5 w-full text-[11px]",
		});

		const form = DomBuilder.el(
			"form",
			{ className: "space-y-2" },
			DomBuilder.el(
				"p",
				{ className: "text-[10.5px] text-[#4b5563]" },
				"Specify a nested category path inside ",
				DomBuilder.el("strong", { className: "font-mono text-[#181c22]", text: `${dialog.expectedCategory}/` }),
				" (for example: ",
				DomBuilder.el("span", {
					className: "font-mono text-[#1d5fd1]",
					text: `${dialog.expectedCategory}/CustomGroup/MyItem1`,
				}),
				"). Saving into another root category folder is disallowed.",
			),
			DomBuilder.el(
				"label",
				{ className: "block" },
				DomBuilder.el("span", {
					className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
					text: "Package Category Path",
				}),
				pathInput,
			),
			DomBuilder.el(
				"label",
				{ className: "block" },
				DomBuilder.el("span", {
					className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
					text: "Display Name (Optional)",
				}),
				nameInput,
			),
			errorBox,
			DomBuilder.el(
				"div",
				{ className: "flex justify-end gap-1.5 pt-1" },
				DomBuilder.createAquaButton({ label: "Cancel", size: "sm", onClick: () => this.close() }),
				DomBuilder.el(
					"button",
					{
						type: "submit",
						testId: "save-as-confirm-btn",
						className: "aqua-btn-primary aqua-btn-sm",
					},
					AquaIcons.create("save", "aqua-btn-icon"),
					DomBuilder.el("span", { text: "Save" }),
				),
			),
		);

		form.addEventListener("submit", (ev) => {
			ev.preventDefault();
			const v = ContentPackageSystem.validateSaveCategoryPath(dialog.expectedCategory, pathInput.value);
			if (!v.ok) {
				errorBox.hidden = false;
				errorBox.replaceChildren(
					AquaIcons.create("help", "mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c72f28]"),
					DomBuilder.el("span", { text: v.error ?? "Invalid category path." }),
				);
				DialogViewspaceStore.reportWarning(
					"Invalid Save Category",
					v.error ?? "Category path mismatch.",
					`Expected root folder: ${dialog.expectedCategory}/`,
					"Save As",
				);
				return;
			}
			const res = this.cb.onConfirmSaveAs(v.normalizedPath, nameInput.value.trim());
			if (!res.ok) {
				errorBox.hidden = false;
				errorBox.replaceChildren(DomBuilder.el("span", { text: res.error ?? "Could not save item." }));
				return;
			}
			this.close();
		});

		win.bodyEl.appendChild(form);
		window.setTimeout(() => pathInput.focus(), 20);
	}

	private renderAssetWizardDialog(): void {
		let wizardType: "texture" | "material" | "mesh" | "sound" = "texture";
		let wizardPreset = "stone";
		let wizardColor = "#c7a265";

		const win = this.mountDialog({
			title: "Asset Creator Wizard",
			icon: "plus",
			maxWidth: "460px",
		});
		win.bodyEl.className = "aqua-window-body space-y-2 p-3 text-[11px]";

		const idInput = DomBuilder.el("input", {
			type: "text",
			value: `asset_${Date.now().toString(36).slice(-4)}`,
			className: "aqua-input mt-0.5 w-full font-mono text-[11px]",
		});
		const nameInput = DomBuilder.el("input", {
			type: "text",
			value: "New Studio Asset",
			className: "aqua-input mt-0.5 w-full text-[11px]",
		});

		const typeStrip = DomBuilder.el("div", { className: "grid grid-cols-4 gap-1" });
		const extraHost = DomBuilder.el("div");

		const syncTypes = () => {
			DomBuilder.replaceWithFragment(typeStrip, (f) => {
				const defs: Array<{ id: typeof wizardType; icon: string; label: string }> = [
					{ id: "texture", icon: "image", label: "Texture" },
					{ id: "material", icon: "layers", label: "Material" },
					{ id: "mesh", icon: "cube", label: "Mesh" },
					{ id: "sound", icon: "volume", label: "Audio" },
				];
				for (const d of defs) {
					const b = DomBuilder.createAquaButton({
						label: d.label,
						icon: d.icon,
						variant: wizardType === d.id ? "primary" : "silver",
						size: "sm",
						onClick: () => {
							wizardType = d.id;
							wizardPreset = d.id === "mesh" ? "box" : "stone";
							syncTypes();
							syncExtra();
						},
					});
					f.appendChild(b);
				}
			});
		};

		const syncExtra = () => {
			DomBuilder.replaceWithFragment(extraHost, (f) => {
				if (wizardType === "texture") {
					const sel = DomBuilder.el("select", {
						className: "aqua-select mt-0.5 w-full font-mono text-[11px]",
						onChange: () => {
							wizardPreset = sel.value;
						},
					});
					for (const p of ["stone", "brick", "grass", "gravel", "wood_planks", "metal_panel", "checker_uv"]) {
						sel.appendChild(DomBuilder.el("option", { value: p, text: p }));
					}
					sel.value = wizardPreset;
					f.appendChild(
						DomBuilder.el(
							"label",
							{ className: "block" },
							DomBuilder.el("span", {
								className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
								text: "Procedural Starter Preset",
							}),
							sel,
						),
					);
				} else if (wizardType === "material") {
					const col = DomBuilder.el("input", {
						type: "color",
						value: wizardColor,
						className: "mt-0.5 h-7 w-full rounded border border-[#aeb4bf] bg-white",
						onChange: () => {
							wizardColor = col.value;
						},
					});
					f.appendChild(
						DomBuilder.el(
							"label",
							{ className: "block" },
							DomBuilder.el("span", {
								className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
								text: "Albedo Color",
							}),
							col,
						),
					);
				} else if (wizardType === "mesh") {
					const sel = DomBuilder.el("select", {
						className: "aqua-select mt-0.5 w-full font-mono text-[11px]",
						onChange: () => {
							wizardPreset = sel.value;
						},
					});
					for (const p of ["box", "cylinder", "sphere"]) {
						sel.appendChild(DomBuilder.el("option", { value: p, text: p }));
					}
					sel.value = wizardPreset;
					f.appendChild(
						DomBuilder.el(
							"label",
							{ className: "block" },
							DomBuilder.el("span", {
								className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
								text: "Base Primitive",
							}),
							sel,
						),
					);
				}
			});
		};

		const handleCreate = () => {
			const id = slugifyId(idInput.value, `asset_${Date.now().toString(36).slice(-4)}`);
			const name = nameInput.value.trim() || id;
			if (wizardType === "texture") {
				DeveloperContentStore.saveCustomTexture({
					id,
					name,
					category: "surface",
					channelKind: "albedo",
					proceduralPreset: (wizardPreset as AssetLibraryTypes.ProceduralTexturePreset) || "stone",
					mimeType: "image/png",
					wrapMode: "tile_uniform",
					repeat: [1, 1],
					isCustom: true,
				});
				this.cb.onRefreshStudio();
				this.cb.onOpenTarget("assets", id, `Textures/${id}`, "textures");
				this.cb.onSetStatus(`Created Texture asset "${id}".`);
			} else if (wizardType === "material") {
				DeveloperContentStore.saveCustomMaterial({
					id,
					name,
					color: wizardColor,
					roughness: 0.55,
					metalness: 0.15,
					wrapMode: "tile_uniform",
					tileScale: [1, 1],
					uvOffset: [0, 0],
					uvRotationDeg: 0,
					alphaTest: 0,
					transparent: false,
					opacity: 1,
					doubleSided: false,
					isCustom: true,
				});
				this.cb.onRefreshStudio();
				this.cb.onOpenTarget("assets", id, `Materials/${id}`, "materials");
				this.cb.onSetStatus(`Created Material asset "${id}".`);
			} else if (wizardType === "mesh") {
				const meshData = MeshModelerCore.createPrimitive({
					kind: wizardPreset === "cylinder" || wizardPreset === "sphere" ? wizardPreset : "box",
					size: [0.8, 0.8, 0.8],
				});
				DeveloperContentStore.saveCustomMeshAsset({
					id,
					name,
					meshClass: "general",
					editableMesh: meshData,
					objText: ObjCodec.serializeToObj(meshData, id),
					defaultMaterialId: "mat_metal_brushed",
					isCustom: true,
				});
				this.cb.onRefreshStudio();
				this.cb.onOpenTarget("assets", id, `Meshes/${id}`, "meshes");
				this.cb.onSetStatus(`Created Mesh asset "${id}".`);
			} else {
				DeveloperContentStore.saveCustomSound({
					id,
					name,
					source: "builtin",
					category: "ui",
					mimeType: "audio/wav",
					durationSec: 0.45,
					isCustom: true,
				});
				this.cb.onRefreshStudio();
				this.cb.onOpenTarget("assets", id, `Audio/${id}`, "sounds");
				this.cb.onSetStatus(`Created Sound asset "${id}".`);
			}
			this.close();
		};

		syncTypes();
		syncExtra();

		win.bodyEl.append(
			typeStrip,
			DomBuilder.el(
				"label",
				{ className: "block" },
				DomBuilder.el("span", { className: "block text-[9.5px] font-bold uppercase text-[#4b5563]", text: "Asset ID" }),
				idInput,
			),
			DomBuilder.el(
				"label",
				{ className: "block" },
				DomBuilder.el("span", { className: "block text-[9.5px] font-bold uppercase text-[#4b5563]", text: "Display Name" }),
				nameInput,
			),
			extraHost,
			DomBuilder.el(
				"div",
				{ className: "flex justify-end gap-1.5 pt-1" },
				DomBuilder.createAquaButton({ label: "Cancel", size: "sm", onClick: () => this.close() }),
				DomBuilder.createAquaButton({
					label: "Create & Open",
					icon: "plus",
					variant: "primary",
					size: "sm",
					testId: "asset-wizard-create-btn",
					onClick: handleCreate,
				}),
			),
		);
	}

	private renderImportFileDialog(): void {
		const prefs = EditorSettings.get();
		let importUpAxis: "y" | "z" | "-z" = prefs.preferredObjUpAxis;
		let importScale = prefs.preferredObjScale;
		let importCenter = true;

		const win = this.mountDialog({
			title: "Import File to Content Package",
			icon: "upload",
			maxWidth: "460px",
		});
		win.bodyEl.className = "aqua-window-body space-y-2 p-3 text-[11px]";

		const errBox = DomBuilder.el("div", {
			hidden: true,
			className: "rounded border border-[#dc3e37] bg-[#fee2e2] p-1.5 text-[10.5px] text-[#991b1b]",
		});

		const upAxisSel = DomBuilder.el(
			"select",
			{
				className: "aqua-select mt-0.5 w-full font-mono text-[10.5px]",
				onChange: () => {
					importUpAxis = upAxisSel.value as "y" | "z" | "-z";
				},
			},
			DomBuilder.el("option", { value: "y", text: "+Y Up" }),
			DomBuilder.el("option", { value: "z", text: "+Z Up" }),
			DomBuilder.el("option", { value: "-z", text: "-Z Up" }),
		);
		upAxisSel.value = importUpAxis;

		const scaleInput = DomBuilder.el("input", {
			type: "number",
			value: String(importScale),
			attrs: { step: "0.05", min: "0.01" },
			className: "aqua-input mt-0.5 w-full font-mono text-[10.5px]",
			onChange: () => {
				importScale = Math.max(0.01, Number(scaleInput.value) || 1);
			},
		});
		const centerCb = DomBuilder.el("input", {
			type: "checkbox",
			checked: importCenter,
			className: "aqua-checkbox",
			onChange: () => {
				importCenter = centerCb.checked;
			},
		});

		const fileInput = DomBuilder.el("input", {
			type: "file",
			testId: "studio-import-file-input",
			className: "hidden",
		});

		const handlePicked = async (file: File | null) => {
			if (!file) return;
			errBox.hidden = true;
			const lower = file.name.toLowerCase();
			try {
				if (lower.endsWith(".zip")) {
					await this.cb.onImportZipFile(file);
					this.close();
					return;
				}
				if (lower.endsWith(".obj")) {
					const text = await file.text();
					const parsed = ObjCodec.parseFromObj(text, file.name.replace(/\.obj$/i, ""), {
						upAxis: importUpAxis,
						scale: importScale,
						centerOrigin: importCenter,
					});
					const id = slugifyId(file.name, `mesh_${Date.now().toString(36).slice(-4)}`);
					DeveloperContentStore.saveCustomMeshAsset({
						id,
						name: parsed.name || file.name.replace(/\.obj$/i, ""),
						meshClass: "prop",
						editableMesh: parsed,
						objText: ObjCodec.serializeToObj(parsed, id),
						defaultMaterialId: "mat_metal_brushed",
						isCustom: true,
					});
					this.cb.onRefreshStudio();
					this.cb.onOpenTarget("assets", id, `Meshes/${id}`, "meshes");
					this.cb.onSetStatus(`Imported OBJ mesh "${file.name}" into Meshes/${id}.`);
					this.close();
					return;
				}
				if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(lower)) {
					const dataUrl = await new Promise<string>((resolve, reject) => {
						const r = new FileReader();
						r.onload = () => resolve(String(r.result ?? ""));
						r.onerror = () => reject(new Error("Image read failed"));
						r.readAsDataURL(file);
					});
					const id = slugifyId(file.name, `tex_${Date.now().toString(36).slice(-4)}`);
					DeveloperContentStore.saveCustomTexture({
						id,
						name: file.name,
						category: "surface",
						channelKind: "albedo",
						dataUrl,
						mimeType: file.type || "image/png",
						wrapMode: "tile_uniform",
						repeat: [1, 1],
						isCustom: true,
					});
					this.cb.onRefreshStudio();
					this.cb.onOpenTarget("assets", id, `Textures/${id}`, "textures");
					this.cb.onSetStatus(`Imported image "${file.name}" into Textures/${id}.`);
					this.close();
					return;
				}
				if (file.type.startsWith("audio/") || /\.(wav|mp3|ogg|m4a)$/i.test(lower)) {
					const dataUrl = await new Promise<string>((resolve, reject) => {
						const r = new FileReader();
						r.onload = () => resolve(String(r.result ?? ""));
						r.onerror = () => reject(new Error("Audio read failed"));
						r.readAsDataURL(file);
					});
					const id = slugifyId(file.name, `snd_${Date.now().toString(36).slice(-4)}`);
					DeveloperContentStore.saveCustomSound({
						id,
						name: file.name,
						source: "uploaded",
						category: "imported",
						mimeType: file.type || "audio/wav",
						dataUrl,
						isCustom: true,
					});
					this.cb.onRefreshStudio();
					this.cb.onOpenTarget("assets", id, `Audio/${id}`, "sounds");
					this.cb.onSetStatus(`Imported audio "${file.name}" into Audio/${id}.`);
					this.close();
					return;
				}
				if (lower.endsWith(".rout")) {
					const text = await file.text();
					const id = slugifyId(file.name, `routine_${Date.now().toString(36).slice(-4)}`);
					const def = RoutineSourceCodec.parseRoutSource(text, id);
					DeveloperContentStore.saveCustomRoutine(def);
					this.cb.onRefreshStudio();
					this.cb.onOpenTarget("routines", def.id, `Routines/${def.id}`);
					this.cb.onSetStatus(`Imported routine source "${file.name}" into Routines/${def.id}.`);
					this.close();
					return;
				}
				if (lower.endsWith(".rb") || lower.endsWith(".ghbc")) {
					const buf = await file.arrayBuffer();
					const id = slugifyId(file.name, `routine_${Date.now().toString(36).slice(-4)}`);
					const def = RoutineBytecode.deserializeToRoutineDefinition(new Uint8Array(buf), id);
					DeveloperContentStore.saveCustomRoutine(def);
					this.cb.onRefreshStudio();
					this.cb.onOpenTarget("routines", def.id, `Routines/${def.id}`);
					this.cb.onSetStatus(`Imported compiled binary "${file.name}" into Routines/${def.id}.`);
					this.close();
					return;
				}
				if (lower.endsWith(".json")) {
					const text = await file.text();
					const parsed = JSON.parse(text) as Record<string, unknown>;
					if (parsed.type === "samsoft.ghr.UI") {
						const res = UiSchemaValidator.validateUiDefinition(parsed);
						if (!res.ok || !res.data) {
							throw new Error(res.errors.join("; ") || "Invalid UI JSON schema.");
						}
						DeveloperContentStore.saveCustomUi(res.data);
						this.cb.onRefreshStudio();
						this.cb.onOpenTarget("assets", res.data.id, `UIs/${res.data.id}`, "uis");
						this.cb.onSetStatus(`Imported UI definition "${res.data.id}" into UIs/.`);
						this.close();
						return;
					}
					if (parsed.meta && parsed.geometry) {
						const meta = parsed.meta as { id?: string; name?: string };
						if (typeof meta.id === "string" && "rooms" in meta) {
							DeveloperContentStore.saveCustomHouse(parsed as never);
							this.cb.onRefreshStudio();
							this.cb.onOpenTarget("house", meta.id, `Maps/${meta.id}`);
							this.cb.onSetStatus(`Imported Map "${meta.id}" into Maps/.`);
							this.close();
							return;
						}
					}
					if (Array.isArray(parsed.steps) && typeof parsed.id === "string") {
						DeveloperContentStore.saveCustomRoutine(parsed as never);
						this.cb.onRefreshStudio();
						this.cb.onOpenTarget("routines", parsed.id, `Routines/${parsed.id}`);
						this.cb.onSetStatus(`Imported Routine "${parsed.id}" into Routines/.`);
						this.close();
						return;
					}
					if (typeof parsed.missionId === "string" && Array.isArray(parsed.tasks)) {
						DeveloperContentStore.saveCustomMission(parsed as never);
						this.cb.onRefreshStudio();
						this.cb.onOpenTarget("missions", parsed.missionId, `Missions/${parsed.missionId}`);
						this.cb.onSetStatus(`Imported Mission "${parsed.missionId}" into Missions/.`);
						this.close();
						return;
					}
				}

				const buf = await file.arrayBuffer();
				const bytes = new Uint8Array(buf);
				const allocId = LargeDataAllocator.getShared().allocate(
					`other:${file.name}`,
					"binary_asset",
					bytes.byteLength,
				);
				const dataB64 = uint8ToB64(bytes);
				const targetPath = `Other/${file.name}`;
				DeveloperContentStore.saveOtherFile({
					path: targetPath,
					name: file.name,
					mimeType: file.type || "application/octet-stream",
					dataB64,
					sizeBytes: bytes.byteLength,
				});
				LargeDataAllocator.getShared().release(allocId);
				this.cb.onRefreshStudio();
				this.cb.onOpenTarget("assets", targetPath, targetPath, "other");
				this.cb.onSetStatus(`Stored unrecognized file "${file.name}" under ${targetPath}.`);
				DialogViewspaceStore.reportInfo(
					"Imported to Other/",
					`Unknown file type "${file.name}" was imported under ${targetPath}.`,
					undefined,
					"Importer",
				);
				this.close();
			} catch (err) {
				const msg = err instanceof Error ? err.message : "Failed to import file";
				errBox.hidden = false;
				DomBuilder.setText(errBox, msg);
				DialogViewspaceStore.reportError("File Import Failed", err, "Importer");
			}
		};

		fileInput.addEventListener("change", () => {
			void handlePicked(fileInput.files?.[0] ?? null);
		});

		win.bodyEl.append(
			DomBuilder.el(
				"p",
				{ className: "text-[10.5px] text-[#4b5563]" },
				"Supports .zip packages, .obj meshes, images, audio, .rout/.rb routines, or .json (Map/Mission/Routine/samsoft.ghr.UI). Unrecognized files are stored under Other/.",
			),
			DomBuilder.el(
				"div",
				{ className: "studio-card grid grid-cols-3 gap-1.5" },
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "OBJ Up Axis", upAxisSel),
				DomBuilder.el("label", { className: "text-[9.5px] text-[#4b5563]" }, "OBJ Scale", scaleInput),
				DomBuilder.el("label", { className: "aqua-checkbox-row items-end pb-1 text-[10px]" }, centerCb, "Center OBJ"),
			),
			errBox,
			fileInput,
			DomBuilder.el(
				"div",
				{ className: "flex justify-end gap-1.5 pt-1" },
				DomBuilder.createAquaButton({ label: "Cancel", size: "sm", onClick: () => this.close() }),
				DomBuilder.createAquaButton({
					label: "Choose File…",
					icon: "upload",
					variant: "primary",
					size: "sm",
					testId: "studio-import-choose-btn",
					onClick: () => fileInput.click(),
				}),
			),
		);
	}

	private renderExportFileDialog(dialog: Extract<StudioUiTypes.StudioMenuDialogRequest, { kind: "export_file" }>): void {
		const win = this.mountDialog({
			title: "Export Active Tab",
			icon: "download",
			maximizable: true,
			maxWidth: "460px",
		});
		win.bodyEl.className = "aqua-window-body space-y-2 p-3 text-[11px]";

		const fileIn = DomBuilder.el("input", {
			type: "text",
			testId: "export-filename-input",
			value: dialog.defaultFilename,
			className: "aqua-input mt-0.5 w-full font-mono text-[11px]",
		});

		const preview = DomBuilder.el("pre", {
			className: "studio-code-area max-h-32 overflow-auto text-[9.5px]",
			text: dialog.content.slice(0, 600) + (dialog.content.length > 600 ? "\n..." : ""),
		});

		win.bodyEl.append(
			DomBuilder.el(
				"label",
				{ className: "block" },
				DomBuilder.el("span", {
					className: "block text-[9.5px] font-bold uppercase text-[#4b5563]",
					text: "Filename & Extension",
				}),
				fileIn,
			),
			preview,
			DomBuilder.el(
				"div",
				{ className: "flex justify-end gap-1.5" },
				DomBuilder.createAquaButton({ label: "Cancel", size: "sm", onClick: () => this.close() }),
				DomBuilder.createAquaButton({
					label: "Download",
					icon: "download",
					variant: "primary",
					size: "sm",
					testId: "export-download-btn",
					onClick: () => {
						const name = fileIn.value.trim() || dialog.defaultFilename;
						const blob = new Blob([dialog.content], { type: dialog.mimeType });
						const url = URL.createObjectURL(blob);
						const a = document.createElement("a");
						a.href = url;
						a.download = name;
						document.body.appendChild(a);
						a.click();
						document.body.removeChild(a);
						window.setTimeout(() => URL.revokeObjectURL(url), 1000);
						this.cb.onSetStatus(`Exported ${name} (${dialog.content.length} chars).`);
						this.close();
					},
				}),
			),
		);
	}

	private renderShortcutsDialog(): void {
		const win = this.mountDialog({
			title: "Developer Studio Keyboard Shortcuts",
			icon: "help",
			maximizable: true,
			width: "min(460px, calc(100vw - 32px))",
		});
		win.bodyEl.className = "aqua-window-body space-y-1 p-3 text-[11px]";
		const rows: Array<[string, string]> = [
			["Ctrl + Z", "Undo last global Studio action"],
			["Ctrl + Shift + Z / Ctrl + Y", "Redo last undone action"],
			["Ctrl + S", "Save active House / Part / Mission / Routine"],
			["Shift + D", "Duplicate selected scene items"],
			["G / R / S", "Transform gizmo: Move / Rotate / Scale"],
			["X / Y / Z / Esc", "Constrain or release active axis transformation"],
			["B", "Toggle Pick vs Box Marquee selection"],
			["\\", "Toggle Viewport Grid overlay"],
			["N", "Toggle Grid Snap"],
			["F", "Focus camera on current selection"],
			["F10", "Toggle Editor Preferences"],
		];
		for (const [k, desc] of rows) {
			win.bodyEl.appendChild(
				DomBuilder.el(
					"div",
					{ className: "studio-row cursor-default px-2 py-1" },
					DomBuilder.el("span", { text: desc }),
					DomBuilder.el("span", { className: "studio-chip", text: k }),
				),
			);
		}
		win.bodyEl.appendChild(
			DomBuilder.el(
				"div",
				{ className: "flex justify-end pt-2" },
				DomBuilder.createAquaButton({
					label: "Close",
					variant: "primary",
					size: "sm",
					onClick: () => this.close(),
				}),
			),
		);
	}

	private renderAboutDialog(): void {
		const win = this.mountDialog({
			title: "About Repairman Studio",
			icon: "wrench",
			width: "min(440px, calc(100vw - 32px))",
		});
		win.bodyEl.className = "aqua-window-body space-y-2 p-4 text-[11.5px]";
		win.bodyEl.append(
			DomBuilder.el("div", { className: "aqua-text-title", text: "Repairman Studio — Engine 3.0.0" }),
			DomBuilder.el("div", {
				className: "aqua-text-body",
				text: "Samsoft Repairman Developer Studio for samsoft.ghr.Content packages, Three.js level and part modeling, JSON UI schemas (samsoft.ghr.UI), and GHRB v3 routines.",
			}),
			DomBuilder.el(
				"div",
				{ className: "flex justify-end pt-2" },
				DomBuilder.createAquaButton({
					label: "OK",
					variant: "primary",
					size: "sm",
					onClick: () => this.close(),
				}),
			),
		);
	}
}
