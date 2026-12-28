import React, { useMemo, useRef, useState } from "react";
import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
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
import {
	AlertTriangle,
	Download,
	FileCode2,
	Folder,
	FolderOpen,
	Image as ImageIcon,
	Music,
	Package,
	Plus,
	Save,
	Trash2,
	Upload,
	X,
} from "lucide-react";

export type StudioDialogKind =
	| null
	| { kind: "open"; initialCategory?: ContentManifestTypes.PackageCategory }
	| {
			kind: "save_as";
			expectedCategory: ContentManifestTypes.PackageCategory;
			defaultPath: string;
			defaultName?: string;
	  }
	| { kind: "asset_wizard" }
	| { kind: "import_file" }
	| {
			kind: "export_file";
			defaultFilename: string;
			content: string;
			mimeType: string;
	  };

export interface StudioMenuDialogsProps {
	dialog: StudioDialogKind;
	onClose: () => void;
	onOpenTarget: (
		workspace: StudioBridgeTypes.StudioWorkspaceId,
		itemId: string,
		categoryPath: string,
		subCategory?: string,
	) => void;
	onConfirmSaveAs: (
		normalizedPath: string,
		displayName: string,
	) => { ok: boolean; error?: string };
	onImportZipFile: (file: File) => Promise<void>;
	onRefreshStudio: () => void;
	onSetStatus: (text: string, isWarn?: boolean) => void;
}

type OpenFolderId = ContentManifestTypes.PackageCategory;

const OPEN_FOLDERS: Array<{ id: OpenFolderId; label: string }> = [
	{ id: "Maps", label: "Maps/" },
	{ id: "Parts", label: "Parts/" },
	{ id: "Meshes", label: "Meshes/" },
	{ id: "Textures", label: "Textures/" },
	{ id: "Materials", label: "Materials/" },
	{ id: "Audio", label: "Audio/" },
	{ id: "Missions", label: "Missions/" },
	{ id: "Routines", label: "Routines/" },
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

export const StudioMenuDialogs: React.FC<StudioMenuDialogsProps> = ({
	dialog,
	onClose,
	onOpenTarget,
	onConfirmSaveAs,
	onImportZipFile,
	onRefreshStudio,
	onSetStatus,
}) => {
	const [openFolder, setOpenFolder] = useState<OpenFolderId>(() =>
		dialog?.kind === "open" && dialog.initialCategory ? dialog.initialCategory : "Maps",
	);
	const [openSearch, setOpenSearch] = useState("");

	const [saveAsPath, setSaveAsPath] = useState(() =>
		dialog?.kind === "save_as" ? dialog.defaultPath : "",
	);
	const [saveAsName, setSaveAsName] = useState(() =>
		dialog?.kind === "save_as" ? (dialog.defaultName ?? "") : "",
	);
	const [saveAsError, setSaveAsError] = useState<string | null>(null);

	const [wizardType, setWizardType] = useState<"texture" | "material" | "mesh" | "sound">("texture");
	const [wizardId, setWizardId] = useState(`asset_${Date.now().toString(36).slice(-4)}`);
	const [wizardName, setWizardName] = useState("New Studio Asset");
	const [wizardPreset, setWizardPreset] = useState<string>("stone");
	const [wizardColor, setWizardColor] = useState<string>("#c7a265");

	const prefs = EditorSettings.get();
	const [importUpAxis, setImportUpAxis] = useState<"y" | "z" | "-z">(prefs.preferredObjUpAxis);
	const [importScale, setImportScale] = useState<number>(prefs.preferredObjScale);
	const [importCenter, setImportCenter] = useState<boolean>(true);
	const [importError, setImportError] = useState<string | null>(null);
	const importFileRef = useRef<HTMLInputElement | null>(null);

	const [exportFilename, setExportFilename] = useState(() =>
		dialog?.kind === "export_file" ? dialog.defaultFilename : "export.json",
	);

	// Sync dialog state whenever dialog instance changes
	React.useEffect(() => {
		if (!dialog) return;
		if (dialog.kind === "open") {
			if (dialog.initialCategory) setOpenFolder(dialog.initialCategory);
			setOpenSearch("");
		} else if (dialog.kind === "save_as") {
			setSaveAsPath(dialog.defaultPath);
			setSaveAsName(dialog.defaultName ?? "");
			setSaveAsError(null);
		} else if (dialog.kind === "export_file") {
			setExportFilename(dialog.defaultFilename);
		} else if (dialog.kind === "import_file") {
			setImportError(null);
		} else if (dialog.kind === "asset_wizard") {
			setWizardId(`asset_${Date.now().toString(36).slice(-4)}`);
		}
	}, [dialog]);

	const openItems = useMemo(() => {
		const bundle = DeveloperContentStore.loadBundle();
		const assets = DeveloperContentStore.getAssets();
		const q = openSearch.trim().toLowerCase();
		const items: Array<{
			id: string;
			label: string;
			subtitle: string;
			custom: boolean;
			workspace: StudioBridgeTypes.StudioWorkspaceId;
			subCategory?: string;
		}> = [];

		if (openFolder === "Maps") {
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
		} else if (openFolder === "Parts") {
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
		} else if (openFolder === "Meshes") {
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
		} else if (openFolder === "Textures") {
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
		} else if (openFolder === "Materials") {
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
		} else if (openFolder === "Audio") {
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
		} else if (openFolder === "Missions") {
			for (const m of MissionCatalog.getAll()) {
				items.push({
					id: m.missionId,
					label: m.title,
					subtitle: `Missions/${m.missionId}`,
					custom: Boolean(bundle.missions[m.missionId]),
					workspace: "missions",
				});
			}
		} else if (openFolder === "Routines") {
			for (const r of new RoutineSystem().listRoutines()) {
				items.push({
					id: r.id,
					label: r.name,
					subtitle: `Routines/${r.id} (${r.steps.length} steps)`,
					custom: Boolean(bundle.routines?.[r.id]),
					workspace: "routines",
				});
			}
		} else if (openFolder === "Other") {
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
			? items.filter(
					(it) => it.id.toLowerCase().includes(q) || it.label.toLowerCase().includes(q),
				)
			: items;
	}, [openFolder, openSearch]);

	if (!dialog) return null;

	const handleWizardCreate = () => {
		const id = slugifyId(wizardId, `asset_${Date.now().toString(36).slice(-4)}`);
		const name = wizardName.trim() || id;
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
			onRefreshStudio();
			onOpenTarget("assets", id, `Textures/${id}`, "textures");
			onSetStatus(`Created Texture asset "${id}".`);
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
			onRefreshStudio();
			onOpenTarget("assets", id, `Materials/${id}`, "materials");
			onSetStatus(`Created Material asset "${id}".`);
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
			onRefreshStudio();
			onOpenTarget("assets", id, `Meshes/${id}`, "meshes");
			onSetStatus(`Created Mesh asset "${id}".`);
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
			onRefreshStudio();
			onOpenTarget("assets", id, `Audio/${id}`, "sounds");
			onSetStatus(`Created Sound asset "${id}".`);
		}
		onClose();
	};

	const handlePickedImportFile = async (file: File | null) => {
		if (!file) return;
		setImportError(null);
		const lower = file.name.toLowerCase();
		try {
			if (lower.endsWith(".zip")) {
				await onImportZipFile(file);
				onClose();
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
				onRefreshStudio();
				onOpenTarget("assets", id, `Meshes/${id}`, "meshes");
				onSetStatus(`Imported OBJ mesh "${file.name}" into Meshes/${id}.`);
				onClose();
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
				onRefreshStudio();
				onOpenTarget("assets", id, `Textures/${id}`, "textures");
				onSetStatus(`Imported image "${file.name}" into Textures/${id}.`);
				onClose();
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
				onRefreshStudio();
				onOpenTarget("assets", id, `Audio/${id}`, "sounds");
				onSetStatus(`Imported audio "${file.name}" into Audio/${id}.`);
				onClose();
				return;
			}
			if (lower.endsWith(".rout")) {
				const text = await file.text();
				const id = slugifyId(file.name, `routine_${Date.now().toString(36).slice(-4)}`);
				const def = RoutineSourceCodec.parseRoutSource(text, id);
				DeveloperContentStore.saveCustomRoutine(def);
				onRefreshStudio();
				onOpenTarget("routines", def.id, `Routines/${def.id}`);
				onSetStatus(`Imported routine source "${file.name}" into Routines/${def.id}.`);
				onClose();
				return;
			}
			if (lower.endsWith(".rb") || lower.endsWith(".ghbc")) {
				const buf = await file.arrayBuffer();
				const id = slugifyId(file.name, `routine_${Date.now().toString(36).slice(-4)}`);
				const def = RoutineBytecode.deserializeToRoutineDefinition(new Uint8Array(buf), id);
				DeveloperContentStore.saveCustomRoutine(def);
				onRefreshStudio();
				onOpenTarget("routines", def.id, `Routines/${def.id}`);
				onSetStatus(`Imported compiled binary "${file.name}" into Routines/${def.id}.`);
				onClose();
				return;
			}
			if (lower.endsWith(".json")) {
				const text = await file.text();
				const parsed = JSON.parse(text) as Record<string, unknown>;
				if (parsed.meta && parsed.geometry) {
					const meta = parsed.meta as { id?: string; name?: string };
					if (typeof meta.id === "string" && "houses" in DeveloperContentStore.loadBundle() && "rooms" in meta) {
						DeveloperContentStore.saveCustomHouse(parsed as never);
						onRefreshStudio();
						onOpenTarget("house", meta.id, `Maps/${meta.id}`);
						onSetStatus(`Imported Map "${meta.id}" into Maps/.`);
						onClose();
						return;
					}
				}
				if (Array.isArray(parsed.steps) && typeof parsed.id === "string") {
					DeveloperContentStore.saveCustomRoutine(parsed as never);
					onRefreshStudio();
					onOpenTarget("routines", parsed.id, `Routines/${parsed.id}`);
					onSetStatus(`Imported Routine "${parsed.id}" into Routines/.`);
					onClose();
					return;
				}
				if (typeof parsed.missionId === "string" && Array.isArray(parsed.tasks)) {
					DeveloperContentStore.saveCustomMission(parsed as never);
					onRefreshStudio();
					onOpenTarget("missions", parsed.missionId, `Missions/${parsed.missionId}`);
					onSetStatus(`Imported Mission "${parsed.missionId}" into Missions/.`);
					onClose();
					return;
				}
			}

			// Unsupported or unknown file extension -> persist cleanly under Other/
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
			onRefreshStudio();
			onOpenTarget("assets", targetPath, targetPath, "other");
			onSetStatus(`Stored unrecognized file "${file.name}" under ${targetPath}.`);
			DialogViewspaceStore.reportInfo(
				"Imported to Other/",
				`Unknown file type "${file.name}" was imported under ${targetPath}.`,
				undefined,
				"Importer",
			);
			onClose();
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Failed to import file";
			setImportError(msg);
			DialogViewspaceStore.reportError("File Import Failed", err, "Importer");
		}
	};

	const handleSubmitSaveAs = (e: React.FormEvent) => {
		e.preventDefault();
		if (dialog.kind !== "save_as") return;
		const v = ContentPackageSystem.validateSaveCategoryPath(dialog.expectedCategory, saveAsPath);
		if (!v.ok) {
			setSaveAsError(v.error ?? "Invalid category path.");
			DialogViewspaceStore.reportWarning(
				"Invalid Save Category",
				v.error ?? "Category path mismatch.",
				`Expected root folder: ${dialog.expectedCategory}/`,
				"Save As",
			);
			return;
		}
		const res = onConfirmSaveAs(v.normalizedPath, saveAsName.trim());
		if (!res.ok) {
			setSaveAsError(res.error ?? "Could not save item.");
			return;
		}
		onClose();
	};

	const handleDownloadExport = () => {
		if (dialog.kind !== "export_file") return;
		const name = exportFilename.trim() || dialog.defaultFilename;
		const blob = new Blob([dialog.content], { type: dialog.mimeType });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		onSetStatus(`Exported ${name} (${dialog.content.length} chars).`);
		onClose();
	};

	return (
		<div
			data-testid={`studio-dialog-${dialog.kind}`}
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 text-[11px] text-stone-100"
		>
			{dialog.kind === "open" && (
				<div className="flex h-[460px] w-full max-w-3xl flex-col border border-stone-600 bg-[#121721] shadow-2xl">
					<div className="flex items-center justify-between border-b border-stone-700 bg-[#161c28] px-2 py-1">
						<div className="flex items-center gap-1.5 font-bold text-amber-300">
							<FolderOpen className="h-3.5 w-3.5" />
							<span>Open Project Asset</span>
						</div>
						<button
							type="button"
							onClick={onClose}
							className="border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[10px] hover:bg-stone-700"
						>
							<X className="h-3 w-3" />
						</button>
					</div>

					<div className="flex min-h-0 flex-1">
						{/* Category Folders */}
						<div className="w-40 shrink-0 space-y-0.5 border-r border-stone-700 bg-[#0e121a] p-1">
							{OPEN_FOLDERS.map((f) => (
								<button
									key={f.id}
									type="button"
									data-testid={`open-folder-${f.id}`}
									onClick={() => setOpenFolder(f.id)}
									className={`flex w-full items-center gap-1.5 px-1.5 py-1 text-left font-mono text-[10px] ${
										openFolder === f.id
											? "bg-amber-500 font-bold text-stone-950"
											: "text-stone-300 hover:bg-stone-800"
									}`}
								>
									<Folder className="h-3 w-3 shrink-0" />
									<span>{f.label}</span>
								</button>
							))}
						</div>

						{/* Filtered Items */}
						<div className="flex min-w-0 flex-1 flex-col p-2">
							<input
								type="text"
								value={openSearch}
								onChange={(e) => setOpenSearch(e.target.value)}
								placeholder={`Search inside ${openFolder}/...`}
								className="mb-1.5 w-full border border-stone-700 bg-stone-950 px-2 py-1 text-[10px] text-stone-100"
							/>
							<div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
								{openItems.map((it) => (
									<div
										key={it.id}
										className="flex items-center justify-between gap-2 border border-stone-800 bg-stone-900/70 px-2 py-1 hover:border-amber-500/60"
									>
										<button
											type="button"
											onClick={() => {
												if (openFolder === "Other") {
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
													return;
												}
												onOpenTarget(it.workspace, it.id, `${openFolder}/${it.id}`, it.subCategory);
												onClose();
											}}
											className="min-w-0 flex-1 text-left"
										>
											<div className="flex items-center gap-1.5 font-semibold text-stone-100">
												<span className="truncate">{it.label}</span>
												{it.custom && (
													<span className="bg-amber-500/20 px-1 font-mono text-[8px] text-amber-300">
														CUSTOM
													</span>
												)}
											</div>
											<div className="truncate font-mono text-[9px] text-stone-400">
												{it.subtitle}
											</div>
										</button>
										{openFolder === "Other" && (
											<button
												type="button"
												onClick={() => {
													DeveloperContentStore.deleteOtherFile(it.id);
													onRefreshStudio();
												}}
												className="text-rose-400 hover:text-rose-200"
												title="Remove Other/ entry"
											>
												<Trash2 className="h-3.5 w-3.5" />
											</button>
										)}
									</div>
								))}
								{openItems.length === 0 && (
									<div className="py-6 text-center text-[10px] text-stone-500">
										No items found in {openFolder}/.
									</div>
								)}
							</div>
						</div>
					</div>
				</div>
			)}

			{dialog.kind === "save_as" && (
				<form
					onSubmit={handleSubmitSaveAs}
					className="w-full max-w-md border border-stone-600 bg-[#121721] p-3 shadow-2xl"
				>
					<div className="mb-2 flex items-center justify-between border-b border-stone-700 pb-1">
						<div className="flex items-center gap-1.5 font-bold text-amber-300">
							<Save className="h-3.5 w-3.5" />
							<span>Save As ({dialog.expectedCategory}/)</span>
						</div>
						<button type="button" onClick={onClose} className="text-stone-400 hover:text-white">
							<X className="h-3.5 w-3.5" />
						</button>
					</div>

					<p className="mb-2 text-[10px] text-stone-400">
						Specify a nested category path inside{" "}
						<strong className="font-mono text-stone-200">{dialog.expectedCategory}/</strong> (for example:{" "}
						<span className="font-mono text-amber-200">
							{dialog.expectedCategory}/CustomGroup/MyItem1
						</span>
						). Saving into another root category folder is disallowed.
					</p>

					<label className="mb-1.5 block">
						<span className="block text-[9px] font-bold uppercase text-stone-400">
							Package Category Path
						</span>
						<input
							type="text"
							data-testid="save-as-path-input"
							value={saveAsPath}
							onChange={(e) => {
								setSaveAsPath(e.target.value);
								setSaveAsError(null);
							}}
							autoFocus
							className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 font-mono text-[11px] text-stone-100"
						/>
					</label>

					<label className="mb-2 block">
						<span className="block text-[9px] font-bold uppercase text-stone-400">
							Display Name (Optional)
						</span>
						<input
							type="text"
							value={saveAsName}
							onChange={(e) => setSaveAsName(e.target.value)}
							className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 text-[11px] text-stone-100"
						/>
					</label>

					{saveAsError && (
						<div
							data-testid="save-as-error"
							className="mb-2 flex items-start gap-1.5 border border-rose-500/60 bg-rose-950/70 p-1.5 text-[10px] text-rose-100"
						>
							<AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
							<span>{saveAsError}</span>
						</div>
					)}

					<div className="flex justify-end gap-1.5">
						<button
							type="button"
							onClick={onClose}
							className="border border-stone-600 bg-stone-800 px-2.5 py-1 text-[10px] text-stone-200 hover:bg-stone-700"
						>
							Cancel
						</button>
						<button
							type="submit"
							data-testid="save-as-confirm-btn"
							className="bg-amber-500 px-3 py-1 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
						>
							Save
						</button>
					</div>
				</form>
			)}

			{dialog.kind === "asset_wizard" && (
				<div className="w-full max-w-md border border-stone-600 bg-[#121721] p-3 shadow-2xl">
					<div className="mb-2 flex items-center justify-between border-b border-stone-700 pb-1">
						<div className="flex items-center gap-1.5 font-bold text-amber-300">
							<Plus className="h-3.5 w-3.5" />
							<span>Asset Creator Wizard</span>
						</div>
						<button type="button" onClick={onClose} className="text-stone-400 hover:text-white">
							<X className="h-3.5 w-3.5" />
						</button>
					</div>

					<div className="mb-2 grid grid-cols-4 gap-1">
						{(
							[
								["texture", ImageIcon, "Texture"],
								["material", Package, "Material"],
								["mesh", FileCode2, "Mesh"],
								["sound", Music, "Audio"],
							] as const
						).map(([kind, Icon, lbl]) => (
							<button
								key={kind}
								type="button"
								onClick={() => setWizardType(kind)}
								className={`flex items-center justify-center gap-1 border py-1 text-[10px] font-bold ${
									wizardType === kind
										? "border-amber-400 bg-amber-500 text-stone-950"
										: "border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800"
								}`}
							>
								<Icon className="h-3 w-3" />
								<span>{lbl}</span>
							</button>
						))}
					</div>

					<div className="space-y-1.5">
						<label className="block">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Asset ID</span>
							<input
								type="text"
								value={wizardId}
								onChange={(e) => setWizardId(e.target.value)}
								className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="block">
							<span className="block text-[9px] font-bold uppercase text-stone-400">Display Name</span>
							<input
								type="text"
								value={wizardName}
								onChange={(e) => setWizardName(e.target.value)}
								className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 text-[10px] text-stone-100"
							/>
						</label>
						{wizardType === "texture" && (
							<label className="block">
								<span className="block text-[9px] font-bold uppercase text-stone-400">
									Procedural Starter Preset
								</span>
								<select
									value={wizardPreset}
									onChange={(e) => setWizardPreset(e.target.value)}
									className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 font-mono text-[10px] text-stone-100"
								>
									<option value="stone">stone</option>
									<option value="brick">brick</option>
									<option value="grass">grass</option>
									<option value="gravel">gravel</option>
									<option value="wood_planks">wood_planks</option>
									<option value="metal_panel">metal_panel</option>
									<option value="checker_uv">checker_uv</option>
								</select>
							</label>
						)}
						{wizardType === "material" && (
							<label className="block">
								<span className="block text-[9px] font-bold uppercase text-stone-400">Albedo Color</span>
								<input
									type="color"
									value={wizardColor}
									onChange={(e) => setWizardColor(e.target.value)}
									className="mt-0.5 h-7 w-full border border-stone-600 bg-stone-950"
								/>
							</label>
						)}
						{wizardType === "mesh" && (
							<label className="block">
								<span className="block text-[9px] font-bold uppercase text-stone-400">
									Base Primitive
								</span>
								<select
									value={wizardPreset}
									onChange={(e) => setWizardPreset(e.target.value)}
									className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 font-mono text-[10px] text-stone-100"
								>
									<option value="box">box</option>
									<option value="cylinder">cylinder</option>
									<option value="sphere">sphere</option>
								</select>
							</label>
						)}
					</div>

					<div className="mt-3 flex justify-end gap-1.5">
						<button
							type="button"
							onClick={onClose}
							className="border border-stone-600 bg-stone-800 px-2.5 py-1 text-[10px] text-stone-200 hover:bg-stone-700"
						>
							Cancel
						</button>
						<button
							type="button"
							data-testid="asset-wizard-create-btn"
							onClick={handleWizardCreate}
							className="bg-amber-500 px-3 py-1 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
						>
							Create &amp; Open
						</button>
					</div>
				</div>
			)}

			{dialog.kind === "import_file" && (
				<div className="w-full max-w-md border border-stone-600 bg-[#121721] p-3 shadow-2xl">
					<div className="mb-2 flex items-center justify-between border-b border-stone-700 pb-1">
						<div className="flex items-center gap-1.5 font-bold text-amber-300">
							<Upload className="h-3.5 w-3.5" />
							<span>Import File to Content Package</span>
						</div>
						<button type="button" onClick={onClose} className="text-stone-400 hover:text-white">
							<X className="h-3.5 w-3.5" />
						</button>
					</div>

					<p className="mb-2 text-[10px] text-stone-400">
						Supports <span className="font-mono text-stone-200">.zip</span> packages,{" "}
						<span className="font-mono text-stone-200">.obj</span> meshes, images, audio, or{" "}
						<span className="font-mono text-stone-200">.json</span> definitions. Unrecognized files are stored
						under <span className="font-mono text-amber-200">Other/</span>.
					</p>

					<div className="mb-2 grid grid-cols-3 gap-1 border border-stone-800 bg-stone-950/60 p-1.5">
						<label className="text-[9px] text-stone-400">
							OBJ Up Axis
							<select
								value={importUpAxis}
								onChange={(e) => setImportUpAxis(e.target.value as "y" | "z" | "-z")}
								className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							>
								<option value="y">+Y Up</option>
								<option value="z">+Z Up</option>
								<option value="-z">-Z Up</option>
							</select>
						</label>
						<label className="text-[9px] text-stone-400">
							OBJ Scale
							<input
								type="number"
								step={0.05}
								min={0.01}
								value={importScale}
								onChange={(e) => setImportScale(Math.max(0.01, Number(e.target.value) || 1))}
								className="mt-0.5 w-full border border-stone-700 bg-stone-900 px-1 py-0.5 font-mono text-[10px] text-stone-100"
							/>
						</label>
						<label className="flex items-end gap-1 pb-1 text-[10px] text-stone-300">
							<input
								type="checkbox"
								checked={importCenter}
								onChange={(e) => setImportCenter(e.target.checked)}
								className="h-3 w-3 accent-amber-500"
							/>
							<span>Center OBJ</span>
						</label>
					</div>

					{importError && (
						<div className="mb-2 border border-rose-500/60 bg-rose-950/70 p-1.5 text-[10px] text-rose-100">
							{importError}
						</div>
					)}

					<input
						ref={importFileRef}
						type="file"
						data-testid="studio-import-file-input"
						className="hidden"
						onChange={(e) => {
							void handlePickedImportFile(e.target.files?.[0] ?? null);
						}}
					/>

					<div className="flex justify-end gap-1.5">
						<button
							type="button"
							onClick={onClose}
							className="border border-stone-600 bg-stone-800 px-2.5 py-1 text-[10px] text-stone-200 hover:bg-stone-700"
						>
							Cancel
						</button>
						<button
							type="button"
							data-testid="studio-import-choose-btn"
							onClick={() => importFileRef.current?.click()}
							className="bg-amber-500 px-3 py-1 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
						>
							Choose File…
						</button>
					</div>
				</div>
			)}

			{dialog.kind === "export_file" && (
				<div className="w-full max-w-md border border-stone-600 bg-[#121721] p-3 shadow-2xl">
					<div className="mb-2 flex items-center justify-between border-b border-stone-700 pb-1">
						<div className="flex items-center gap-1.5 font-bold text-amber-300">
							<Download className="h-3.5 w-3.5" />
							<span>Export Active Tab</span>
						</div>
						<button type="button" onClick={onClose} className="text-stone-400 hover:text-white">
							<X className="h-3.5 w-3.5" />
						</button>
					</div>

					<label className="mb-2 block">
						<span className="block text-[9px] font-bold uppercase text-stone-400">
							Filename &amp; Extension
						</span>
						<input
							type="text"
							data-testid="export-filename-input"
							value={exportFilename}
							onChange={(e) => setExportFilename(e.target.value)}
							className="mt-0.5 w-full border border-stone-600 bg-stone-950 px-2 py-1 font-mono text-[11px] text-stone-100"
						/>
					</label>

					<div className="mb-2 max-h-28 overflow-auto border border-stone-800 bg-stone-950 p-1.5 font-mono text-[9px] text-emerald-300">
						{dialog.content.slice(0, 600)}
						{dialog.content.length > 600 ? "\n..." : ""}
					</div>

					<div className="flex justify-end gap-1.5">
						<button
							type="button"
							onClick={onClose}
							className="border border-stone-600 bg-stone-800 px-2.5 py-1 text-[10px] text-stone-200 hover:bg-stone-700"
						>
							Cancel
						</button>
						<button
							type="button"
							data-testid="export-download-btn"
							onClick={handleDownloadExport}
							className="bg-amber-500 px-3 py-1 text-[10px] font-bold text-stone-950 hover:bg-amber-400"
						>
							Download
						</button>
					</div>
				</div>
			)}
		</div>
	);
};
