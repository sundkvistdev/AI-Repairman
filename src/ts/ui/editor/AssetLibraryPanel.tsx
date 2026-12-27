import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { ContentPackageSystem } from "../../../ghr/content/ContentPackageSystem";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { MediaCompression } from "../../assets/MediaCompression";
import { MediaCompressionTypes } from "../../assets/MediaCompressionTypes";
import { SoundEngine } from "../../audio/SoundEngine";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { EditorHistoryManager } from "../../editor/EditorHistoryManager";
import { EditorSettings } from "../../editor/EditorSettings";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { AssetPreviewWidget } from "./AssetPreviewWidget";
import { ComboAutocomplete, CompactListRow, CompactSection } from "./EditorUiPrimitives";
import { TexturePainterPanel } from "./TexturePainterPanel";
import { Box, Brush, Download, Image, Layers, Music, Play, Plus, Save, Shrink, Trash2, Upload } from "lucide-react";

export interface AssetLibraryPanelProps {
	isActive?: boolean;
	history?: EditorHistoryManager;
	bridgeRef?: React.MutableRefObject<StudioBridgeTypes.StudioWorkspaceHandle | null>;
	onStatusChange?: (status: StudioBridgeTypes.StudioStatusInfo) => void;
	onAssetsChanged?: () => void;
}

type AssetSubTab = "textures" | "materials" | "meshes" | "sounds";

function slugifyId(raw: string, prefix: string): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/\.[^.]+$/, "")
		.replace(/[^a-z0-9_]+/g, "_")
		.replace(/^_+|_+$/g, "");
	return cleaned || `${prefix}_${Date.now().toString(36)}`;
}

function downloadTextFile(filename: string, content: string, mime = "application/json"): void {
	const blob = new Blob([content], { type: mime });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AssetLibraryPanel: React.FC<AssetLibraryPanelProps> = ({
	isActive = true,
	history,
	bridgeRef,
	onStatusChange,
	onAssetsChanged,
}) => {
	const [subTab, setSubTab] = useState<AssetSubTab>("textures");
	const [textureInspectorView, setTextureInspectorView] = useState<"studio" | "props">("studio");
	const [revision, setRevision] = useState(0);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const soundEngineRef = useRef<SoundEngine | null>(null);
	const historyRef = useRef(history);
	historyRef.current = history;

	const textureUploadRef = useRef<HTMLInputElement | null>(null);
	const objUploadRef = useRef<HTMLInputElement | null>(null);
	const soundUploadRef = useRef<HTMLInputElement | null>(null);

	const customAssets = useMemo(() => {
		void revision;
		return DeveloperContentStore.getAssets();
	}, [revision]);

	const textures = useMemo(() => AssetLibrary.listAllTextures(customAssets), [customAssets]);
	const materials = useMemo(() => AssetLibrary.listAllMaterials(customAssets), [customAssets]);
	const meshes = useMemo(() => AssetLibrary.listAllMeshes(customAssets), [customAssets]);
	const sounds = useMemo(() => AssetLibrary.listAllSounds(customAssets), [customAssets]);

	const textureOptions = useMemo(() => {
		void revision;
		return EditorCatalogOptions.getTextureOptions();
	}, [revision]);

	const materialOptions = useMemo(() => {
		void revision;
		return EditorCatalogOptions.getMaterialOptions(false);
	}, [revision]);

	const [selectedTexId, setSelectedTexId] = useState<string>(textures[0]?.id ?? "tex_grass");
	const [texDraft, setTexDraftRaw] = useState<AssetLibraryTypes.TextureAssetDef>(
		() => structuredClone(textures[0] ?? AssetLibrary.getBuiltinTextures().tex_grass),
	);
	const texDraftRef = useRef(texDraft);
	texDraftRef.current = texDraft;

	const [selectedMatId, setSelectedMatId] = useState<string>(materials[0]?.id ?? "mat_grass_terrain");
	const [matDraft, setMatDraftRaw] = useState<AssetLibraryTypes.MaterialAssetDef>(
		() => structuredClone(materials[0] ?? AssetLibrary.getBuiltinMaterials().mat_grass_terrain),
	);
	const matDraftRef = useRef(matDraft);
	matDraftRef.current = matDraft;

	const [selectedMeshId, setSelectedMeshId] = useState<string>(meshes[0]?.id ?? "mesh_cube");
	const [meshDraft, setMeshDraftRaw] = useState<AssetLibraryTypes.MeshAssetDef>(
		() => structuredClone(meshes[0] ?? AssetLibrary.getBuiltinMeshes().mesh_cube),
	);
	const meshDraftRef = useRef(meshDraft);
	meshDraftRef.current = meshDraft;
	const [shellGapPadding, setShellGapPadding] = useState<number>(0.14);

	const [selectedSoundId, setSelectedSoundId] = useState<string>(sounds[0]?.id ?? "switch_on");
	const [soundDraft, setSoundDraftRaw] = useState<AssetLibraryTypes.SoundAssetDef>(
		() => structuredClone(sounds[0] ?? AssetLibrary.getBuiltinSounds().switch_on),
	);
	const soundDraftRef = useRef(soundDraft);
	soundDraftRef.current = soundDraft;

	const trackAssetDraft = useCallback(
		<T extends { id: string }>(
			ref: React.MutableRefObject<T>,
			setter: React.Dispatch<React.SetStateAction<T>>,
			updater: React.SetStateAction<T>,
			kindLabel: string,
		) => {
			const prev = ref.current;
			const next = typeof updater === "function" ? updater(prev) : updater;
			if (next === prev) return;
			ref.current = next;
			setter(next);
			const h = historyRef.current;
			if (h && !h.isReplaying()) {
				const before = prev;
				const after = next;
				h.push({
					tab: "assets",
					label: `Edit ${kindLabel} (${after.id})`,
					mergeKey: `assets:${kindLabel}:${before.id}`,
					undo: () => {
						ref.current = before;
						setter(before);
					},
					redo: () => {
						ref.current = after;
						setter(after);
					},
				});
			}
		},
		[],
	);
	const setTexDraft = useCallback(
		(u: React.SetStateAction<AssetLibraryTypes.TextureAssetDef>) =>
			trackAssetDraft(texDraftRef, setTexDraftRaw, u, "Texture"),
		[trackAssetDraft],
	);
	const setMatDraft = useCallback(
		(u: React.SetStateAction<AssetLibraryTypes.MaterialAssetDef>) =>
			trackAssetDraft(matDraftRef, setMatDraftRaw, u, "Material"),
		[trackAssetDraft],
	);
	const setMeshDraft = useCallback(
		(u: React.SetStateAction<AssetLibraryTypes.MeshAssetDef>) =>
			trackAssetDraft(meshDraftRef, setMeshDraftRaw, u, "Mesh"),
		[trackAssetDraft],
	);
	const setSoundDraft = useCallback(
		(u: React.SetStateAction<AssetLibraryTypes.SoundAssetDef>) =>
			trackAssetDraft(soundDraftRef, setSoundDraftRaw, u, "Sound"),
		[trackAssetDraft],
	);

	// Compression & OBJ Import Correction State
	const [imgCompScale, setImgCompScale] = useState<number>(0.5);
	const [imgCompBits, setImgCompBits] = useState<4 | 5 | 6 | 8>(6);
	const [imgCompFormat, setImgCompFormat] = useState<MediaCompressionTypes.ImageFormatKind>("image/webp");
	const [imgCompQuality, setImgCompQuality] = useState<number>(0.8);
	const [audCompRate, setAudCompRate] = useState<number>(22050);
	const [audCompBits, setAudCompBits] = useState<8 | 16>(16);
	const [audCompChannels, setAudCompChannels] = useState<1 | 2>(1);
	const [pendingObjImport, setPendingObjImport] = useState<{
		id: string;
		name: string;
		rawObjText: string;
		upAxis: "y" | "z" | "-z";
		scale: number;
		flipWinding: boolean;
		centerOrigin: boolean;
	} | null>(null);

	const notifyChange = (msg: string) => {
		AssetMaterialFactory.clearCaches();
		setRevision((r) => r + 1);
		setStatusMsg(msg);
		onAssetsChanged?.();
	};

	const q = search.trim().toLowerCase();

	const handleUploadTexture = (file: File | null) => {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = typeof reader.result === "string" ? reader.result : "";
			if (!dataUrl) return;
			const id = slugifyId(file.name, "tex");
			const next: AssetLibraryTypes.TextureAssetDef = {
				id,
				name: file.name.replace(/\.[^.]+$/, ""),
				category: "terrain",
				dataUrl,
				mimeType: file.type || "image/png",
				wrapMode: "tile_uniform",
				repeat: [8, 8],
				isCustom: true,
			};
			DeveloperContentStore.saveCustomTexture(next);
			setSelectedTexId(id);
			setTexDraft(structuredClone(next));
			notifyChange(`Uploaded & saved texture "${id}".`);
		};
		reader.readAsDataURL(file);
		if (textureUploadRef.current) textureUploadRef.current.value = "";
	};

	const handleUploadObj = (file: File | null) => {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const objText = typeof reader.result === "string" ? reader.result : "";
			if (!objText.trim()) return;
			const id = slugifyId(file.name, "mesh");
			const settings = EditorSettings.get();
			setPendingObjImport({
				id,
				name: file.name.replace(/\.[^.]+$/, ""),
				rawObjText: objText,
				upAxis: settings.preferredObjUpAxis,
				scale: settings.preferredObjScale,
				flipWinding: false,
				centerOrigin: false,
			});
		};
		reader.readAsText(file);
		if (objUploadRef.current) objUploadRef.current.value = "";
	};

	const commitPendingObjImport = () => {
		if (!pendingObjImport) return;
		const opts: MeshModelerTypes.ObjImportOptions = {
			upAxis: pendingObjImport.upAxis,
			scale: pendingObjImport.scale,
			flipWinding: pendingObjImport.flipWinding,
			centerOrigin: pendingObjImport.centerOrigin,
		};
		const parsed = ObjCodec.parseFromObj(pendingObjImport.rawObjText, pendingObjImport.id, opts);
		const normalizedObj = ObjCodec.serializeToObj(parsed, pendingObjImport.name || pendingObjImport.id);
		const next: AssetLibraryTypes.MeshAssetDef = {
			id: pendingObjImport.id,
			name: pendingObjImport.name || pendingObjImport.id,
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
		setSelectedMeshId(next.id);
		setMeshDraft(structuredClone(next));
		setPendingObjImport(null);
		notifyChange(
			`Imported OBJ "${next.id}" (up:${opts.upAxis}, scale:${opts.scale}x, ${parsed.vertices.length}v/${parsed.faces.length}f).`,
		);
	};

	const handleUploadSound = (file: File | null) => {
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
			soundEngineRef.current?.invalidateCustomSound(id);
			setSelectedSoundId(id);
			setSoundDraft(structuredClone(next));
			notifyChange(`Uploaded & saved sound "${id}".`);
		};
		reader.readAsDataURL(file);
		if (soundUploadRef.current) soundUploadRef.current.value = "";
	};

	const previewSound = (id: string) => {
		if (!soundEngineRef.current) {
			soundEngineRef.current = new SoundEngine();
		}
		soundEngineRef.current.playSoundById(id, 0.8, 0);
	};

	const activeCategoryFolder: ContentManifestTypes.PackageCategory =
		subTab === "textures"
			? "Textures"
			: subTab === "materials"
				? "Materials"
				: subTab === "meshes"
					? "Meshes"
					: "Audio";

	const activeAssetId =
		subTab === "textures"
			? texDraft.id
			: subTab === "materials"
				? matDraft.id
				: subTab === "meshes"
					? meshDraft.id
					: soundDraft.id;

	const statusInfo = useMemo<StudioBridgeTypes.StudioStatusInfo>(
		() => ({
			selectionCount: 1,
			targetKind: `Asset(${subTab})`,
			categoryPath: `${activeCategoryFolder}/${activeAssetId}`,
			itemId: activeAssetId,
			progressText: statusMsg ?? "Ready",
		}),
		[subTab, activeCategoryFolder, activeAssetId, statusMsg],
	);

	const onStatusChangeRef = useRef(onStatusChange);
	onStatusChangeRef.current = onStatusChange;
	useEffect(() => {
		if (!isActive) return;
		onStatusChangeRef.current?.(statusInfo);
	}, [isActive, statusInfo]);

	const texturesRef = useRef(textures);
	texturesRef.current = textures;
	const materialsRef = useRef(materials);
	materialsRef.current = materials;
	const meshesRef = useRef(meshes);
	meshesRef.current = meshes;
	const soundsRef = useRef(sounds);
	soundsRef.current = sounds;

	useEffect(() => {
		if (!bridgeRef) return;
		bridgeRef.current = {
			createNew: (kindArg) => {
				const targetTab: AssetSubTab =
					kindArg === "Textures" || kindArg === "textures"
						? "textures"
						: kindArg === "Materials" || kindArg === "materials"
							? "materials"
							: kindArg === "Meshes" || kindArg === "meshes"
								? "meshes"
								: kindArg === "Audio" || kindArg === "sounds"
									? "sounds"
									: subTab;
				setSubTab(targetTab);
				const uid = Date.now().toString(36).slice(-4);
				if (targetTab === "materials") {
					const fresh: AssetLibraryTypes.MaterialAssetDef = {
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
					DeveloperContentStore.saveCustomMaterial(fresh);
					setSelectedMatId(fresh.id);
					setMatDraft(structuredClone(fresh));
					notifyChange(`Created material "${fresh.id}".`);
				} else if (targetTab === "meshes") {
					const cube = MeshModelerCore.createPrimitive({ kind: "box", size: [1, 1, 1] });
					const fresh: AssetLibraryTypes.MeshAssetDef = {
						id: `mesh_custom_${uid}`,
						name: "New Mesh",
						meshClass: "general",
						editableMesh: cube,
						objText: ObjCodec.serializeToObj(cube, `mesh_custom_${uid}`),
						defaultMaterialId: "mat_brick_exterior",
						isCustom: true,
					};
					DeveloperContentStore.saveCustomMeshAsset(fresh);
					setSelectedMeshId(fresh.id);
					setMeshDraft(structuredClone(fresh));
					notifyChange(`Created mesh "${fresh.id}".`);
				} else if (targetTab === "textures") {
					const fresh: AssetLibraryTypes.TextureAssetDef = {
						...structuredClone(texturesRef.current[0] ?? AssetLibrary.getBuiltinTextures().tex_grass),
						id: `tex_custom_${uid}`,
						name: `Custom Texture ${uid}`,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomTexture(fresh);
					setSelectedTexId(fresh.id);
					setTexDraft(structuredClone(fresh));
					notifyChange(`Created texture "${fresh.id}".`);
				} else {
					const fresh: AssetLibraryTypes.SoundAssetDef = {
						...structuredClone(soundsRef.current[0] ?? AssetLibrary.getBuiltinSounds().switch_on),
						id: `snd_custom_${uid}`,
						name: `Custom Sound ${uid}`,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomSound(fresh);
					setSelectedSoundId(fresh.id);
					setSoundDraft(structuredClone(fresh));
					notifyChange(`Created sound "${fresh.id}".`);
				}
			},
			openItem: (itemId, subCategory) => {
				if (subCategory === "Textures") {
					setSubTab("textures");
					const t = texturesRef.current.find((x) => x.id === itemId);
					if (t) {
						setSelectedTexId(t.id);
						setTexDraft(structuredClone(t));
					}
				} else if (subCategory === "Materials") {
					setSubTab("materials");
					const m = materialsRef.current.find((x) => x.id === itemId);
					if (m) {
						setSelectedMatId(m.id);
						setMatDraft(structuredClone(m));
					}
				} else if (subCategory === "Meshes") {
					setSubTab("meshes");
					const m = meshesRef.current.find((x) => x.id === itemId);
					if (m) {
						setSelectedMeshId(m.id);
						setMeshDraft(structuredClone(m));
					}
				} else if (subCategory === "Audio") {
					setSubTab("sounds");
					const s = soundsRef.current.find((x) => x.id === itemId);
					if (s) {
						setSelectedSoundId(s.id);
						setSoundDraft(structuredClone(s));
					}
				}
			},
			save: () => {
				if (subTab === "textures") {
					const saved = { ...structuredClone(texDraftRef.current), isCustom: true };
					DeveloperContentStore.saveCustomTexture(saved);
					notifyChange(`Saved Textures/${saved.id}`);
					return { ok: true, savedId: saved.id, message: `Saved Textures/${saved.id}` };
				}
				if (subTab === "materials") {
					const saved = { ...structuredClone(matDraftRef.current), isCustom: true };
					DeveloperContentStore.saveCustomMaterial(saved);
					notifyChange(`Saved Materials/${saved.id}`);
					return { ok: true, savedId: saved.id, message: `Saved Materials/${saved.id}` };
				}
				if (subTab === "meshes") {
					const saved = { ...structuredClone(meshDraftRef.current), isCustom: true };
					DeveloperContentStore.saveCustomMeshAsset(saved);
					notifyChange(`Saved Meshes/${saved.id}`);
					return { ok: true, savedId: saved.id, message: `Saved Meshes/${saved.id}` };
				}
				const saved = { ...structuredClone(soundDraftRef.current), isCustom: true };
				DeveloperContentStore.saveCustomSound(saved);
				notifyChange(`Saved Audio/${saved.id}`);
				return { ok: true, savedId: saved.id, message: `Saved Audio/${saved.id}` };
			},
			saveAsPath: (categoryPath, name) => {
				const expected: ContentManifestTypes.PackageCategory =
					subTab === "textures"
						? "Textures"
						: subTab === "materials"
							? "Materials"
							: subTab === "meshes"
								? "Meshes"
								: "Audio";
				const val = ContentPackageSystem.validateSaveCategoryPath(expected, categoryPath);
				if (!val.ok) return { ok: false, error: val.error };
				const leafRaw = val.normalizedPath.replace(new RegExp(`^${expected}/`, "i"), "").replace(/\.[^.]+$/, "");
				const cleanId = slugifyId(leafRaw, "asset");
				if (subTab === "textures") {
					const next = {
						...structuredClone(texDraftRef.current),
						id: cleanId,
						name: name?.trim() || texDraftRef.current.name || cleanId,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomTexture(next);
					setSelectedTexId(cleanId);
					setTexDraft(structuredClone(next));
				} else if (subTab === "materials") {
					const next = {
						...structuredClone(matDraftRef.current),
						id: cleanId,
						name: name?.trim() || matDraftRef.current.name || cleanId,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomMaterial(next);
					setSelectedMatId(cleanId);
					setMatDraft(structuredClone(next));
				} else if (subTab === "meshes") {
					const next = {
						...structuredClone(meshDraftRef.current),
						id: cleanId,
						name: name?.trim() || meshDraftRef.current.name || cleanId,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomMeshAsset(next);
					setSelectedMeshId(cleanId);
					setMeshDraft(structuredClone(next));
				} else {
					const next = {
						...structuredClone(soundDraftRef.current),
						id: cleanId,
						name: name?.trim() || soundDraftRef.current.name || cleanId,
						isCustom: true,
					};
					DeveloperContentStore.saveCustomSound(next);
					setSelectedSoundId(cleanId);
					setSoundDraft(structuredClone(next));
				}
				notifyChange(`Saved As ${val.normalizedPath} (${cleanId}).`);
				return { ok: true, savedPath: val.normalizedPath };
			},
			exportContent: () => {
				if (subTab === "meshes") {
					const m = meshDraftRef.current;
					const text =
						m.objText ??
						(m.editableMesh ? ObjCodec.serializeToObj(m.editableMesh, m.id) : JSON.stringify(m, null, "\t"));
					return {
						defaultFilename: `${m.id}.obj`,
						content: text,
						mimeType: "text/plain",
					};
				}
				const payload =
					subTab === "textures"
						? texDraftRef.current
						: subTab === "materials"
							? matDraftRef.current
							: soundDraftRef.current;
				return {
					defaultFilename: `${payload.id}.json`,
					content: JSON.stringify(payload, null, "\t"),
					mimeType: "application/json",
				};
			},
			hasSelection: () => false,
			getSelectionLabel: () => activeAssetId,
			copySelection: () => null,
			cutSelection: () => null,
			pasteClipboard: () => false,
			duplicateSelection: () => {},
			deleteSelection: () => {},
			getViewOptions: () => [
				{ id: "sub_textures", label: "Sub-View: Textures", checked: subTab === "textures" },
				{ id: "sub_materials", label: "Sub-View: Materials", checked: subTab === "materials" },
				{ id: "sub_meshes", label: "Sub-View: Meshes", checked: subTab === "meshes" },
				{ id: "sub_sounds", label: "Sub-View: Audio & Sounds", checked: subTab === "sounds" },
			],
			toggleViewOption: (optId) => {
				if (optId === "sub_textures") setSubTab("textures");
				else if (optId === "sub_materials") setSubTab("materials");
				else if (optId === "sub_meshes") setSubTab("meshes");
				else if (optId === "sub_sounds") setSubTab("sounds");
			},
			getStatus: () => statusInfo,
		};
	}, [bridgeRef, subTab, statusInfo, activeAssetId]);

	return (
		<div className="flex h-full min-h-0 flex-col gap-1 text-[10px]">
			{/* Asset Sub-Tab Strip */}
			<div className="flex flex-wrap items-center justify-between gap-1 border border-stone-700 bg-[#111620] px-1 py-0.5">
				<div className="flex flex-wrap items-center gap-0.5">
					{(
						[
							["textures", `Textures (${textures.length})`, Image],
							["materials", `Materials (${materials.length})`, Layers],
							["meshes", `Meshes (${meshes.length})`, Box],
							["sounds", `Sounds (${sounds.length})`, Music],
						] as const
					).map(([tabId, label, Icon]) => (
						<button
							key={tabId}
							type="button"
							data-testid={`asset-subtab-${tabId}`}
							onClick={() => setSubTab(tabId)}
							className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold ${
								subTab === tabId
									? "border-amber-400 bg-amber-500 text-stone-950"
									: "border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800"
							}`}
						>
							<Icon className="h-3 w-3" />
							<span>{label}</span>
						</button>
					))}
				</div>

				<div className="flex items-center gap-1">
					<input
						type="text"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Filter assets..."
						className="w-44 border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100 focus:border-amber-500 focus:outline-none"
					/>
					{statusMsg && (
						<span className="border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-mono text-[9px] text-emerald-200">
							{statusMsg}
						</span>
					)}
				</div>
			</div>

			{/* Two-column Asset Browser + Inspector */}
			<div className="grid min-h-0 flex-1 grid-cols-1 gap-1 lg:grid-cols-12">
				{/* Left Asset List */}
				<div className="flex min-h-0 flex-col border border-stone-700 bg-[#0b0e14] p-1 lg:col-span-5">
					<div className="mb-1 flex items-center justify-between gap-1 border-b border-stone-800 pb-1">
						<span className="font-bold uppercase text-stone-300">{subTab} Catalog</span>

						{subTab === "textures" && (
							<>
								<input
									ref={textureUploadRef}
									type="file"
									accept="image/png,image/jpeg,image/webp,image/svg+xml"
									data-testid="asset-upload-texture-input"
									className="hidden"
									onChange={(e) => handleUploadTexture(e.target.files?.[0] ?? null)}
								/>
								<button
									type="button"
									data-testid="asset-upload-texture-btn"
									onClick={() => textureUploadRef.current?.click()}
									className="inline-flex items-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
								>
									<Upload className="h-3 w-3" />
									<span>Upload Image</span>
								</button>
							</>
						)}

						{subTab === "materials" && (
							<button
								type="button"
								data-testid="asset-new-material-btn"
								onClick={() => {
									const id = `mat_custom_${Date.now().toString(36).slice(-4)}`;
									const fresh: AssetLibraryTypes.MaterialAssetDef = {
										id,
										name: "Custom Material",
										color: "#9aa4b2",
										roughness: 0.72,
										metalness: 0.1,
										albedoTextureId: "tex_brick",
										wrapMode: "tile_uniform",
										tileScale: [2, 2],
										uvOffset: [0, 0],
										uvRotationDeg: 0,
										alphaTest: 0,
										transparent: false,
										doubleSided: false,
										isCustom: true,
									};
									DeveloperContentStore.saveCustomMaterial(fresh);
									setSelectedMatId(id);
									setMatDraft(structuredClone(fresh));
									notifyChange(`Created material "${id}".`);
								}}
								className="inline-flex items-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
							>
								<Plus className="h-3 w-3" />
								<span>New Material</span>
							</button>
						)}

						{subTab === "meshes" && (
							<div className="flex items-center gap-1">
								<input
									ref={objUploadRef}
									type="file"
									accept=".obj,text/plain"
									data-testid="asset-upload-obj-input"
									className="hidden"
									onChange={(e) => handleUploadObj(e.target.files?.[0] ?? null)}
								/>
								<button
									type="button"
									data-testid="asset-upload-obj-btn"
									onClick={() => objUploadRef.current?.click()}
									className="inline-flex items-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
								>
									<Upload className="h-3 w-3" />
									<span>Upload .OBJ</span>
								</button>
							</div>
						)}

						{subTab === "sounds" && (
							<>
								<input
									ref={soundUploadRef}
									type="file"
									accept="audio/*,.wav,.mp3,.ogg"
									data-testid="asset-upload-sound-input"
									className="hidden"
									onChange={(e) => handleUploadSound(e.target.files?.[0] ?? null)}
								/>
								<button
									type="button"
									data-testid="asset-upload-sound-btn"
									onClick={() => soundUploadRef.current?.click()}
									className="inline-flex items-center gap-1 bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
								>
									<Upload className="h-3 w-3" />
									<span>Upload Audio</span>
								</button>
							</>
						)}
					</div>

					<div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
						{subTab === "textures" &&
							textures
								.filter((t) => !q || t.id.toLowerCase().includes(q) || t.name.toLowerCase().includes(q))
								.map((t) => (
									<CompactListRow
										key={t.id}
										testId={`asset-row-tex-${t.id}`}
										selected={t.id === selectedTexId}
										title={t.name}
										badge={`${t.category} · ${t.wrapMode}`}
										subtitle={`${t.id}${t.isCustom ? " [CUSTOM]" : " [BUILTIN]"}`}
										onClick={() => {
											setSelectedTexId(t.id);
											setTexDraft(structuredClone(t));
										}}
									/>
								))}

						{subTab === "materials" &&
							materials
								.filter((m) => !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
								.map((m) => (
									<CompactListRow
										key={m.id}
										testId={`asset-row-mat-${m.id}`}
										selected={m.id === selectedMatId}
										title={m.name}
										badge={m.wrapMode}
										subtitle={`${m.id} · tex:${m.albedoTextureId ?? "none"}`}
										onClick={() => {
											setSelectedMatId(m.id);
											setMatDraft(structuredClone(m));
										}}
									/>
								))}

						{subTab === "meshes" &&
							meshes
								.filter((m) => !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
								.map((m) => (
									<CompactListRow
										key={m.id}
										testId={`asset-row-mesh-${m.id}`}
										selected={m.id === selectedMeshId}
										title={m.name}
										badge={m.meshClass}
										subtitle={`${m.id} · ${m.editableMesh ? `${m.editableMesh.vertices.length}v/${m.editableMesh.faces.length}f` : "obj"}`}
										onClick={() => {
											setSelectedMeshId(m.id);
											setMeshDraft(structuredClone(m));
										}}
									/>
								))}

						{subTab === "sounds" &&
							sounds
								.filter((s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
								.map((s) => (
									<CompactListRow
										key={s.id}
										testId={`asset-row-sound-${s.id}`}
										selected={s.id === selectedSoundId}
										title={s.name}
										badge={s.source}
										subtitle={`${s.id} · ${s.category}`}
										onClick={() => {
											setSelectedSoundId(s.id);
											setSoundDraft(structuredClone(s));
										}}
										actions={
											<button
												type="button"
												onClick={(e) => {
													e.stopPropagation();
													previewSound(s.id);
												}}
												className="border border-emerald-600/60 bg-emerald-950/60 p-0.5 text-emerald-200 hover:bg-emerald-900"
												title="Play Sound"
											>
												<Play className="h-2.5 w-2.5" />
											</button>
										}
									/>
								))}
					</div>
				</div>

				{/* Right Asset Inspector */}
				<div className="min-h-0 overflow-y-auto border border-stone-700 bg-[#0b0e14] p-1 lg:col-span-7">
					{subTab === "textures" && (
						<div className="space-y-1">
							<div className="flex items-center gap-0.5 border border-stone-800 bg-[#111620] p-0.5">
								<button
									type="button"
									data-testid="tex-view-studio-btn"
									onClick={() => setTextureInspectorView("studio")}
									className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold ${
										textureInspectorView === "studio"
											? "bg-amber-500 text-stone-950"
											: "bg-stone-900 text-stone-300 hover:bg-stone-800"
									}`}
								>
									<Brush className="h-3 w-3" />
									<span>Texture Paint &amp; PBR Studio</span>
								</button>
								<button
									type="button"
									data-testid="tex-view-props-btn"
									onClick={() => setTextureInspectorView("props")}
									className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold ${
										textureInspectorView === "props"
											? "bg-sky-600 text-white"
											: "bg-stone-900 text-stone-300 hover:bg-stone-800"
									}`}
								>
									<Image className="h-3 w-3" />
									<span>Texture Properties ({texDraft.id})</span>
								</button>
							</div>

							{textureInspectorView === "studio" && (
								<TexturePainterPanel
									activeTexture={texDraft}
									onSavePaintedTexture={(savedTex) => {
										DeveloperContentStore.saveCustomTexture(savedTex);
										setSelectedTexId(savedTex.id);
										setTexDraft(structuredClone(savedTex));
										notifyChange(`Saved painted texture "${savedTex.id}" to Asset Library.`);
									}}
									onSaveGeneratedPbrSet={(bundle) => {
										DeveloperContentStore.saveCustomTexture(bundle.albedo);
										DeveloperContentStore.saveCustomTexture(bundle.normal);
										DeveloperContentStore.saveCustomTexture(bundle.roughness);
										DeveloperContentStore.saveCustomTexture(bundle.ao);
										DeveloperContentStore.saveCustomMaterial(bundle.material);
										setSelectedTexId(bundle.albedo.id);
										setTexDraft(structuredClone(bundle.albedo));
										setSelectedMatId(bundle.material.id);
										setMatDraft(structuredClone(bundle.material));
										notifyChange(
											`Generated & saved PBR material "${bundle.material.id}" + 4 texture maps!`,
										);
									}}
									onStatusMessage={(m) => setStatusMsg(m)}
								/>
							)}

							{textureInspectorView === "props" && (
								<CompactSection title={`Texture Inspector: ${texDraft.id}`} accentClass="text-sky-300">
									<div className="grid grid-cols-2 gap-1">
										<label className="text-[9px] text-stone-400">
											Asset ID
											<input
												type="text"
												value={texDraft.id}
												onChange={(e) => setTexDraft({ ...texDraft, id: e.target.value })}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
										<label className="text-[9px] text-stone-400">
											Display Name
											<input
												type="text"
												value={texDraft.name}
												onChange={(e) => setTexDraft({ ...texDraft, name: e.target.value })}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											/>
										</label>
										<label className="text-[9px] text-stone-400">
											Category
											<select
												value={texDraft.category}
												onChange={(e) =>
													setTexDraft({
														...texDraft,
														category: e.target.value as AssetLibraryTypes.TextureCategory,
													})
												}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											>
												<option value="terrain">terrain</option>
												<option value="surface">surface</option>
												<option value="foliage">foliage</option>
												<option value="skybox">skybox</option>
												<option value="general">general</option>
											</select>
										</label>
										<label className="text-[9px] text-stone-400">
											Wrapping Mode
											<select
												value={texDraft.wrapMode}
												onChange={(e) =>
													setTexDraft({
														...texDraft,
														wrapMode: e.target.value as AssetLibraryTypes.AssetWrappingMode,
													})
												}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											>
												<option value="tile_uniform">tile_uniform (hills &amp; tiled)</option>
												<option value="stretch">stretch (flat ground / 1:1)</option>
											</select>
										</label>
										<label className="text-[9px] text-stone-400">
											Repeat U
											<input
												type="number"
												step={1}
												min={1}
												value={texDraft.repeat[0]}
												onChange={(e) =>
													setTexDraft({
														...texDraft,
														repeat: [Math.max(1, Number(e.target.value) || 1), texDraft.repeat[1]],
													})
												}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
										<label className="text-[9px] text-stone-400">
											Repeat V
											<input
												type="number"
												step={1}
												min={1}
												value={texDraft.repeat[1]}
												onChange={(e) =>
													setTexDraft({
														...texDraft,
														repeat: [texDraft.repeat[0], Math.max(1, Number(e.target.value) || 1)],
													})
												}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
									</div>

									<AssetPreviewWidget kind="texture" texture={texDraft} />

									{/* Texture Image Compression Tool (Resolution, Color Space, Format/Quality) */}
									{texDraft.dataUrl && (
										<div className="space-y-1 border border-cyan-500/40 bg-cyan-950/20 p-1">
											<div className="flex items-center gap-1 text-[9px] font-bold uppercase text-cyan-300">
												<Shrink className="h-3 w-3" />
												<span>Image Compression (Res / Color Bits / Codec)</span>
											</div>
											<div className="grid grid-cols-4 gap-1">
												<label className="text-[9px] text-stone-400">
													Res Scale
													<select
														value={imgCompScale}
														onChange={(e) => setImgCompScale(Number(e.target.value) || 0.5)}
														className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
													>
														<option value={1}>100%</option>
														<option value={0.75}>75%</option>
														<option value={0.5}>50%</option>
														<option value={0.25}>25%</option>
													</select>
												</label>
												<label className="text-[9px] text-stone-400">
													Color Space
													<select
														value={imgCompBits}
														onChange={(e) => setImgCompBits(Number(e.target.value) as 4 | 5 | 6 | 8)}
														className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
													>
														<option value={8}>24-bit (8bpc)</option>
														<option value={6}>18-bit (6bpc)</option>
														<option value={5}>15-bit (5bpc)</option>
														<option value={4}>12-bit (4bpc)</option>
													</select>
												</label>
												<label className="text-[9px] text-stone-400">
													Format
													<select
														value={imgCompFormat}
														onChange={(e) => setImgCompFormat(e.target.value as MediaCompressionTypes.ImageFormatKind)}
														className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
													>
														<option value="image/webp">WebP</option>
														<option value="image/jpeg">JPEG</option>
														<option value="image/png">PNG</option>
													</select>
												</label>
												<label className="text-[9px] text-stone-400">
													Quality
													<input
														type="number"
														min={0.1}
														max={1}
														step={0.1}
														value={imgCompQuality}
														onChange={(e) => setImgCompQuality(Math.max(0.1, Math.min(1, Number(e.target.value) || 0.8)))}
														className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
													/>
												</label>
											</div>
											<button
												type="button"
												data-testid="asset-compress-texture-btn"
												onClick={() => {
													if (!texDraft.dataUrl) return;
													void MediaCompression.compressTextureDataUrl(texDraft.dataUrl, {
														scaleFactor: imgCompScale,
														colorBitsPerChannel: imgCompBits,
														format: imgCompFormat,
														quality: imgCompQuality,
													}).then((res) => {
														const updated: AssetLibraryTypes.TextureAssetDef = {
															...texDraft,
															dataUrl: res.dataUrl,
															mimeType: res.mimeType,
															isCustom: true,
														};
														DeveloperContentStore.saveCustomTexture(updated);
														setTexDraft(updated);
														setSelectedTexId(updated.id);
														notifyChange(
															`Compressed "${updated.id}" (${res.width}x${res.height}, ${imgCompBits}bpc): ${(res.originalBytes / 1024).toFixed(1)}KB -> ${(res.compressedBytes / 1024).toFixed(1)}KB`,
														);
													});
												}}
												className="inline-flex items-center gap-1 bg-cyan-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-cyan-600"
											>
												<Shrink className="h-3 w-3" />
												<span>Compress Texture Asset</span>
											</button>
										</div>
									)}

									<div className="flex flex-wrap items-center gap-1 pt-1">
										<button
											type="button"
											data-testid="asset-save-texture-btn"
											onClick={() => {
												DeveloperContentStore.saveCustomTexture(texDraft);
												setSelectedTexId(texDraft.id);
												notifyChange(`Saved texture "${texDraft.id}" to IndexedDB.`);
											}}
											className="inline-flex items-center gap-1 bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
										>
											<Save className="h-3 w-3" />
											<span>Save Texture</span>
										</button>
										<button
											type="button"
											onClick={() =>
												downloadTextFile(`${texDraft.id}.texture.json`, JSON.stringify(texDraft, null, "\t"))
											}
											className="inline-flex items-center gap-1 border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] text-stone-200 hover:bg-stone-800"
										>
											<Download className="h-3 w-3" />
											<span>Export .json</span>
										</button>
										{customAssets.textures[texDraft.id] && (
											<button
												type="button"
												onClick={() => {
													DeveloperContentStore.deleteCustomTexture(texDraft.id);
													notifyChange(`Deleted custom texture "${texDraft.id}".`);
												}}
												className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-950/60 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900"
											>
												<Trash2 className="h-3 w-3" />
												<span>Delete</span>
											</button>
										)}
									</div>
								</CompactSection>
							)}
						</div>
					)}

					{subTab === "materials" && (
						<CompactSection title={`Material Inspector: ${matDraft.id}`} accentClass="text-amber-300">
							<div className="grid grid-cols-2 gap-1">
								<label className="text-[9px] text-stone-400">
									Material ID
									<input
										type="text"
										value={matDraft.id}
										onChange={(e) => setMatDraft({ ...matDraft, id: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Name
									<input
										type="text"
										value={matDraft.name}
										onChange={(e) => setMatDraft({ ...matDraft, name: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Albedo Texture
									<div className="mt-0.5">
										<ComboAutocomplete
											value={matDraft.albedoTextureId ?? ""}
											onChange={(v) => setMatDraft({ ...matDraft, albedoTextureId: v || undefined })}
											options={textureOptions}
											placeholder="Optional texture ID..."
										/>
									</div>
								</label>
								<label className="text-[9px] text-stone-400">
									Wrapping Mode
									<select
										value={matDraft.wrapMode}
										onChange={(e) =>
											setMatDraft({
												...matDraft,
												wrapMode: e.target.value as AssetLibraryTypes.AssetWrappingMode,
											})
										}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									>
										<option value="tile_uniform">tile_uniform</option>
										<option value="stretch">stretch</option>
									</select>
								</label>
								<label className="text-[9px] text-stone-400">
									Base Color
									<input
										type="color"
										value={matDraft.color}
										onChange={(e) => setMatDraft({ ...matDraft, color: e.target.value })}
										className="mt-0.5 h-6 w-full border border-stone-700 bg-stone-950"
									/>
								</label>
								<div className="grid grid-cols-2 gap-1">
									<label className="text-[9px] text-stone-400">
										Roughness
										<input
											type="number"
											step={0.05}
											min={0}
											max={1}
											value={matDraft.roughness}
											onChange={(e) =>
												setMatDraft({ ...matDraft, roughness: Number(e.target.value) || 0 })
											}
											className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									</label>
									<label className="text-[9px] text-stone-400">
										Metalness
										<input
											type="number"
											step={0.05}
											min={0}
											max={1}
											value={matDraft.metalness}
											onChange={(e) =>
												setMatDraft({ ...matDraft, metalness: Number(e.target.value) || 0 })
											}
											className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									</label>
								</div>
								<label className="text-[9px] text-stone-400">
									Tile Scale U / V
									<div className="mt-0.5 grid grid-cols-2 gap-0.5">
										<input
											type="number"
											step={0.5}
											value={matDraft.tileScale[0]}
											onChange={(e) =>
												setMatDraft({
													...matDraft,
													tileScale: [Number(e.target.value) || 1, matDraft.tileScale[1]],
												})
											}
											className="w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
										<input
											type="number"
											step={0.5}
											value={matDraft.tileScale[1]}
											onChange={(e) =>
												setMatDraft({
													...matDraft,
													tileScale: [matDraft.tileScale[0], Number(e.target.value) || 1],
												})
											}
											className="w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									</div>
								</label>
								<label className="text-[9px] text-stone-400">
									AlphaTest &amp; Sidedness
									<div className="mt-0.5 flex items-center gap-2 pt-0.5">
										<input
											type="number"
											step={0.05}
											min={0}
											max={1}
											value={matDraft.alphaTest}
											onChange={(e) =>
												setMatDraft({ ...matDraft, alphaTest: Number(e.target.value) || 0 })
											}
											className="w-14 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
										<label className="flex items-center gap-1 text-[9px] text-stone-200">
											<input
												type="checkbox"
												checked={matDraft.transparent}
												onChange={(e) => setMatDraft({ ...matDraft, transparent: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>Transparent</span>
										</label>
										<label className="flex items-center gap-1 text-[9px] text-stone-200">
											<input
												type="checkbox"
												checked={matDraft.doubleSided}
												onChange={(e) => setMatDraft({ ...matDraft, doubleSided: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>2-Sided</span>
										</label>
									</div>
								</label>
							</div>

							{/* Optical Transmission / Absorption / Reflectivity */}
							<div className="grid grid-cols-3 gap-1 border-t border-stone-800 pt-1">
								<label className="text-[9px] text-stone-400">
									Opacity (0..1)
									<input
										type="number"
										step={0.05}
										min={0.05}
										max={1}
										data-testid="mat-opacity-input"
										value={matDraft.opacity ?? 1}
										onChange={(e) => {
											const op = Math.max(0.05, Math.min(1, Number(e.target.value) || 1));
											setMatDraft({
												...matDraft,
												opacity: op,
												transparent: op < 0.999 ? true : matDraft.transparent,
											});
										}}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Light Absorption
									<input
										type="number"
										step={0.05}
										min={0}
										max={1}
										data-testid="mat-absorption-input"
										value={matDraft.absorption ?? (matDraft.transparent ? 0.14 : 0.9)}
										onChange={(e) =>
											setMatDraft({
												...matDraft,
												absorption: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
											})
										}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Reflectivity
									<input
										type="number"
										step={0.05}
										min={0}
										max={1}
										data-testid="mat-reflectivity-input"
										value={matDraft.reflectivity ?? 0.08}
										onChange={(e) =>
											setMatDraft({
												...matDraft,
												reflectivity: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
											})
										}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
							</div>

							<AssetPreviewWidget kind="material" material={matDraft} />

							{/* Multi-Channel PBR Maps & Physical Clearcoat */}
							<div className="space-y-1 border-t border-stone-800 pt-1">
								<div className="text-[9px] font-bold uppercase text-cyan-300">
									PBR Channels (Normal / Rough / Metal / AO / Emission)
								</div>
								<div className="grid grid-cols-2 gap-1">
									<label className="text-[9px] text-stone-400">
										Normal Map
										<div className="mt-0.5">
											<ComboAutocomplete
												value={matDraft.normalTextureId ?? ""}
												onChange={(v) => setMatDraft({ ...matDraft, normalTextureId: v || undefined })}
												options={textureOptions}
												placeholder="Optional normal map..."
											/>
										</div>
									</label>
									<label className="text-[9px] text-stone-400">
										Normal Scale
										<input
											type="number"
											step={0.1}
											min={0}
											max={4}
											value={matDraft.normalScale ?? 1}
											onChange={(e) => setMatDraft({ ...matDraft, normalScale: Number(e.target.value) || 0 })}
											className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									</label>
									<label className="text-[9px] text-stone-400">
										Roughness Map
										<div className="mt-0.5">
											<ComboAutocomplete
												value={matDraft.roughnessTextureId ?? ""}
												onChange={(v) => setMatDraft({ ...matDraft, roughnessTextureId: v || undefined })}
												options={textureOptions}
												placeholder="Optional roughness map..."
											/>
										</div>
									</label>
									<label className="text-[9px] text-stone-400">
										Metalness Map
										<div className="mt-0.5">
											<ComboAutocomplete
												value={matDraft.metalnessTextureId ?? ""}
												onChange={(v) => setMatDraft({ ...matDraft, metalnessTextureId: v || undefined })}
												options={textureOptions}
												placeholder="Optional metalness map..."
											/>
										</div>
									</label>
									<label className="text-[9px] text-stone-400">
										AO Map
										<div className="mt-0.5">
											<ComboAutocomplete
												value={matDraft.aoTextureId ?? ""}
												onChange={(v) => setMatDraft({ ...matDraft, aoTextureId: v || undefined })}
												options={textureOptions}
												placeholder="Optional AO map..."
											/>
										</div>
									</label>
									<label className="text-[9px] text-stone-400">
										AO Intensity
										<input
											type="number"
											step={0.1}
											min={0}
											max={2}
											value={matDraft.aoIntensity ?? 1}
											onChange={(e) => setMatDraft({ ...matDraft, aoIntensity: Number(e.target.value) || 0 })}
											className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
										/>
									</label>
									<label className="text-[9px] text-stone-400">
										Emissive Map
										<div className="mt-0.5">
											<ComboAutocomplete
												value={matDraft.emissiveTextureId ?? ""}
												onChange={(v) => setMatDraft({ ...matDraft, emissiveTextureId: v || undefined })}
												options={textureOptions}
												placeholder="Optional glow map..."
											/>
										</div>
									</label>
									<div className="grid grid-cols-2 gap-1">
										<label className="text-[9px] text-stone-400">
											Clearcoat
											<input
												type="number"
												step={0.1}
												min={0}
												max={1}
												value={matDraft.clearcoat ?? 0}
												onChange={(e) => setMatDraft({ ...matDraft, clearcoat: Number(e.target.value) || 0 })}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
										<label className="text-[9px] text-stone-400">
											Glow Int.
											<input
												type="number"
												step={0.1}
												min={0}
												max={5}
												value={matDraft.emissiveIntensity ?? 0}
												onChange={(e) =>
													setMatDraft({ ...matDraft, emissiveIntensity: Number(e.target.value) || 0 })
												}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
											/>
										</label>
									</div>
								</div>

								{/* Map Thumbnail Previews */}
								<div className="grid grid-cols-4 gap-1 pt-0.5">
									{(
										[
											["Albedo", matDraft.albedoTextureId],
											["Normal", matDraft.normalTextureId],
											["Rough", matDraft.roughnessTextureId],
											["AO", matDraft.aoTextureId],
										] as const
									).map(([lbl, tid]) => {
										const tDef = tid ? AssetLibrary.getTextureById(tid, customAssets) : null;
										return (
											<div key={lbl} className="border border-stone-800 bg-[#090c12] p-1 text-center">
												{tDef?.dataUrl ? (
													<img src={tDef.dataUrl} alt={lbl} className="mx-auto aspect-square h-14 w-14 object-contain" />
												) : (
													<div className="mx-auto flex h-14 w-14 items-center justify-center font-mono text-[8px] text-stone-600">
														{tDef ? tDef.proceduralPreset ?? "proc" : "none"}
													</div>
												)}
												<div className="mt-0.5 truncate font-mono text-[8px] text-stone-400">{lbl}</div>
											</div>
										);
									})}
								</div>
							</div>
							<div className="flex flex-wrap items-center gap-1 pt-1">
								<button
									type="button"
									data-testid="asset-save-material-btn"
									onClick={() => {
										DeveloperContentStore.saveCustomMaterial(matDraft);
										setSelectedMatId(matDraft.id);
										notifyChange(`Saved material "${matDraft.id}".`);
									}}
									className="inline-flex items-center gap-1 bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
								>
									<Save className="h-3 w-3" />
									<span>Save Material</span>
								</button>
								<button
									type="button"
									onClick={() =>
										downloadTextFile(`${matDraft.id}.material.json`, JSON.stringify(matDraft, null, "\t"))
									}
									className="inline-flex items-center gap-1 border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] text-stone-200 hover:bg-stone-800"
								>
									<Download className="h-3 w-3" />
									<span>Export .json</span>
								</button>
								{customAssets.materials[matDraft.id] && (
									<button
										type="button"
										onClick={() => {
											DeveloperContentStore.deleteCustomMaterial(matDraft.id);
											notifyChange(`Deleted material "${matDraft.id}".`);
										}}
										className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-950/60 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900"
									>
										<Trash2 className="h-3 w-3" />
										<span>Delete</span>
									</button>
								)}
							</div>
						</CompactSection>
					)}

					{subTab === "meshes" && (
						<CompactSection title={`Mesh Asset Inspector: ${meshDraft.id}`} accentClass="text-emerald-300">
							<div className="grid grid-cols-2 gap-1">
								<label className="text-[9px] text-stone-400">
									Mesh ID
									<input
										type="text"
										value={meshDraft.id}
										onChange={(e) => setMeshDraft({ ...meshDraft, id: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Name
									<input
										type="text"
										value={meshDraft.name}
										onChange={(e) => setMeshDraft({ ...meshDraft, name: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Building / Mesh Class
									<select
										value={meshDraft.meshClass}
										onChange={(e) =>
											setMeshDraft({
												...meshDraft,
												meshClass: e.target.value as AssetLibraryTypes.MeshAssetClass,
											})
										}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									>
										<option value="exterior">exterior (unenterable building shell)</option>
										<option value="interior">interior (unexitable / tunnel shell)</option>
										<option value="combined">combined (enterable &amp; exitable)</option>
										<option value="prop">prop</option>
										<option value="tree">tree</option>
										<option value="subpart">subpart</option>
										<option value="general">general</option>
									</select>
								</label>
								<label className="text-[9px] text-stone-400">
									Default Material Asset
									<div className="mt-0.5">
										<ComboAutocomplete
											value={meshDraft.defaultMaterialId ?? ""}
											onChange={(v) => setMeshDraft({ ...meshDraft, defaultMaterialId: v || undefined })}
											options={materialOptions}
											placeholder="Material ID..."
										/>
									</div>
								</label>
							</div>

							<AssetPreviewWidget kind="mesh" mesh={meshDraft} />

							<div className="border border-stone-800 bg-stone-950 p-1 font-mono text-[9px] text-stone-300">
								Verts: {meshDraft.editableMesh?.vertices.length ?? 0} · Faces:{" "}
								{meshDraft.editableMesh?.faces.length ?? 0} · Class: {meshDraft.meshClass}
							</div>

							{/* Exterior + Interior Shell Pair Generator */}
							<div className="flex flex-wrap items-center gap-1 border border-indigo-500/40 bg-indigo-950/25 p-1">
								<span className="text-[9px] font-bold text-indigo-200">Gap Padding (m):</span>
								<input
									type="number"
									step={0.02}
									min={0.02}
									max={1.0}
									value={shellGapPadding}
									onChange={(e) => setShellGapPadding(Math.max(0.02, Number(e.target.value) || 0.14))}
									className="w-16 border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
								<button
									type="button"
									data-testid="asset-generate-shell-pair-btn"
									onClick={() => {
										const src =
											AssetLibrary.resolveMeshEditableData(meshDraft) ??
											MeshModelerCore.createPrimitive({ kind: "box", size: [3, 2.4, 3] });
										const pair = MeshModelerCore.createExteriorInteriorShellPair(src, shellGapPadding);
										const baseId = meshDraft.id.replace(/_(exterior|interior)$/, "");
										DeveloperContentStore.saveCustomMeshAsset({
											id: `${baseId}_exterior`,
											name: `${meshDraft.name} Exterior Shell`,
											meshClass: "exterior",
											editableMesh: pair.exterior,
											objText: ObjCodec.serializeToObj(pair.exterior, `${baseId}_exterior`),
											defaultMaterialId: "mat_brick_exterior",
											gapPadding: shellGapPadding,
											isCustom: true,
										});
										DeveloperContentStore.saveCustomMeshAsset({
											id: `${baseId}_interior`,
											name: `${meshDraft.name} Interior Shell`,
											meshClass: "interior",
											editableMesh: pair.interior,
											objText: ObjCodec.serializeToObj(pair.interior, `${baseId}_interior`),
											defaultMaterialId: "mat_plaster_interior",
											gapPadding: shellGapPadding,
											isCustom: true,
										});
										notifyChange(
											`Generated "${baseId}_exterior" & "${baseId}_interior" shell pair (${shellGapPadding}m gap).`,
										);
									}}
									className="bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-indigo-500"
								>
									Generate Exterior + Interior Shell Pair
								</button>
							</div>

							<div className="flex flex-wrap items-center gap-1 pt-1">
								<button
									type="button"
									data-testid="asset-save-mesh-btn"
									onClick={() => {
										const updated: AssetLibraryTypes.MeshAssetDef = {
											...meshDraft,
											objText: meshDraft.editableMesh
												? ObjCodec.serializeToObj(meshDraft.editableMesh, meshDraft.name || meshDraft.id)
												: meshDraft.objText,
										};
										DeveloperContentStore.saveCustomMeshAsset(updated);
										setSelectedMeshId(updated.id);
										setMeshDraft(updated);
										notifyChange(`Saved mesh asset "${updated.id}".`);
									}}
									className="inline-flex items-center gap-1 bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
								>
									<Save className="h-3 w-3" />
									<span>Save Mesh</span>
								</button>
								<button
									type="button"
									onClick={() => {
										const obj =
											meshDraft.objText ??
											(meshDraft.editableMesh
												? ObjCodec.serializeToObj(meshDraft.editableMesh, meshDraft.id)
												: "");
										if (obj) downloadTextFile(`${meshDraft.id}.obj`, obj, "text/plain");
									}}
									className="inline-flex items-center gap-1 border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] text-stone-200 hover:bg-stone-800"
								>
									<Download className="h-3 w-3" />
									<span>Export .obj</span>
								</button>
								{customAssets.meshes[meshDraft.id] && (
									<button
										type="button"
										onClick={() => {
											DeveloperContentStore.deleteCustomMeshAsset(meshDraft.id);
											notifyChange(`Deleted mesh asset "${meshDraft.id}".`);
										}}
										className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-950/60 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900"
									>
										<Trash2 className="h-3 w-3" />
										<span>Delete</span>
									</button>
								)}
							</div>
						</CompactSection>
					)}

					{subTab === "sounds" && (
						<CompactSection title={`Sound Asset Inspector: ${soundDraft.id}`} accentClass="text-amber-300">
							<div className="grid grid-cols-2 gap-1">
								<label className="text-[9px] text-stone-400">
									Sound ID
									<input
										type="text"
										value={soundDraft.id}
										onChange={(e) => setSoundDraft({ ...soundDraft, id: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Display Name
									<input
										type="text"
										value={soundDraft.name}
										onChange={(e) => setSoundDraft({ ...soundDraft, name: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									Category
									<input
										type="text"
										value={soundDraft.category}
										onChange={(e) => setSoundDraft({ ...soundDraft, category: e.target.value })}
										className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
									/>
								</label>
								<label className="text-[9px] text-stone-400">
									MIME Type
									<input
										type="text"
										value={soundDraft.mimeType}
										readOnly
										className="mt-0.5 w-full border border-stone-800 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-400"
									/>
								</label>
							</div>
							<AssetPreviewWidget kind="sound" sound={soundDraft} onPlaySound={previewSound} />

							{/* Audio Compression (Sample Rate / Sample Size / Channels / Bitrate) */}
							{soundDraft.source === "uploaded" && soundDraft.dataUrl && (
								<div className="space-y-1 border border-cyan-500/40 bg-cyan-950/20 p-1">
									<div className="flex items-center gap-1 text-[9px] font-bold uppercase text-cyan-300">
										<Shrink className="h-3 w-3" />
										<span>
											Audio Compression (Est. Bitrate:{" "}
											{Math.round((audCompRate * audCompBits * audCompChannels) / 1000)} kbps)
										</span>
									</div>
									<div className="grid grid-cols-3 gap-1">
										<label className="text-[9px] text-stone-400">
											Sample Rate
											<select
												value={audCompRate}
												onChange={(e) => setAudCompRate(Number(e.target.value) || 22050)}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											>
												<option value={44100}>44,100 Hz</option>
												<option value={22050}>22,050 Hz</option>
												<option value={16000}>16,000 Hz</option>
												<option value={11025}>11,025 Hz</option>
												<option value={8000}>8,000 Hz</option>
											</select>
										</label>
										<label className="text-[9px] text-stone-400">
											Sample Size
											<select
												value={audCompBits}
												onChange={(e) => setAudCompBits(Number(e.target.value) === 8 ? 8 : 16)}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											>
												<option value={16}>16-bit PCM</option>
												<option value={8}>8-bit PCM</option>
											</select>
										</label>
										<label className="text-[9px] text-stone-400">
											Channels
											<select
												value={audCompChannels}
												onChange={(e) => setAudCompChannels(Number(e.target.value) === 2 ? 2 : 1)}
												className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
											>
												<option value={1}>Mono (1ch)</option>
												<option value={2}>Stereo (2ch)</option>
											</select>
										</label>
									</div>
									<button
										type="button"
										data-testid="asset-compress-sound-btn"
										onClick={() => {
											if (!soundDraft.dataUrl) return;
											void MediaCompression.compressAudioDataUrl(soundDraft.dataUrl, {
												targetSampleRate: audCompRate,
												bitsPerSample: audCompBits,
												channels: audCompChannels,
											})
												.then((res) => {
													const updated: AssetLibraryTypes.SoundAssetDef = {
														...soundDraft,
														dataUrl: res.dataUrl,
														mimeType: res.mimeType,
														isCustom: true,
													};
													DeveloperContentStore.saveCustomSound(updated);
													soundEngineRef.current?.invalidateCustomSound(updated.id);
													setSoundDraft(updated);
													setSelectedSoundId(updated.id);
													notifyChange(
														`Compressed "${updated.id}" (${res.sampleRate}Hz, ${res.bitsPerSample}-bit, ${res.bitrateKbps} kbps): ${(res.originalBytes / 1024).toFixed(1)}KB -> ${(res.compressedBytes / 1024).toFixed(1)}KB`,
													);
												})
												.catch((err) => {
													setStatusMsg(`Audio compression failed: ${String(err)}`);
												});
										}}
										className="inline-flex items-center gap-1 bg-cyan-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-cyan-600"
									>
										<Shrink className="h-3 w-3" />
										<span>Compress Audio Asset</span>
									</button>
								</div>
							)}

							<div className="flex flex-wrap items-center gap-1 pt-1">
								<button
									type="button"
									onClick={() => previewSound(soundDraft.id)}
									className="inline-flex items-center gap-1 bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
								>
									<Play className="h-3 w-3" />
									<span>Play Preview</span>
								</button>
								{soundDraft.source === "uploaded" && (
									<button
										type="button"
										onClick={() => {
											DeveloperContentStore.saveCustomSound(soundDraft);
											soundEngineRef.current?.invalidateCustomSound(soundDraft.id);
											setSelectedSoundId(soundDraft.id);
											notifyChange(`Saved sound "${soundDraft.id}".`);
										}}
										className="inline-flex items-center gap-1 bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
									>
										<Save className="h-3 w-3" />
										<span>Save Sound</span>
									</button>
								)}
								<button
									type="button"
									onClick={() =>
										downloadTextFile(`${soundDraft.id}.sound.json`, JSON.stringify(soundDraft, null, "\t"))
									}
									className="inline-flex items-center gap-1 border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] text-stone-200 hover:bg-stone-800"
								>
									<Download className="h-3 w-3" />
									<span>Export .json</span>
								</button>
								{customAssets.sounds[soundDraft.id] && (
									<button
										type="button"
										onClick={() => {
											DeveloperContentStore.deleteCustomSound(soundDraft.id);
											notifyChange(`Deleted custom sound "${soundDraft.id}".`);
										}}
										className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-950/60 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900"
									>
										<Trash2 className="h-3 w-3" />
										<span>Delete</span>
									</button>
								)}
							</div>
						</CompactSection>
					)}
				</div>
			</div>

			{/* OBJ Coordinate System & Scale Correction Import Dialog */}
			{pendingObjImport && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
					<div
						data-testid="obj-import-dialog"
						className="w-full max-w-md space-y-2 border border-amber-500/60 bg-[#0d1118] p-2.5 text-[10px] text-stone-100 shadow-2xl"
					>
						<div className="border-b border-stone-700 pb-1 text-xs font-bold text-amber-300">
							OBJ Import Coordinate &amp; Scale Correction
						</div>
						<div className="grid grid-cols-2 gap-1.5">
							<label className="text-[9px] text-stone-400">
								Mesh Asset ID
								<input
									type="text"
									value={pendingObjImport.id}
									onChange={(e) => setPendingObjImport({ ...pendingObjImport, id: e.target.value })}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
							<label className="text-[9px] text-stone-400">
								Source Up-Axis (to +Y)
								<select
									data-testid="obj-import-up-axis"
									value={pendingObjImport.upAxis}
									onChange={(e) =>
										setPendingObjImport({
											...pendingObjImport,
											upAxis: e.target.value as "y" | "z" | "-z",
										})
									}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 text-[10px] text-stone-100"
								>
									<option value="y">+Y Up (Engine Native)</option>
									<option value="z">+Z Up (Blender / CAD)</option>
									<option value="-z">-Z Up (Inverted Forward)</option>
								</select>
							</label>
							<label className="text-[9px] text-stone-400">
								Scale Multiplier
								<input
									type="number"
									step={0.01}
									min={0.001}
									data-testid="obj-import-scale"
									value={pendingObjImport.scale}
									onChange={(e) =>
										setPendingObjImport({
											...pendingObjImport,
											scale: Math.max(0.001, Number(e.target.value) || 1),
										})
									}
									className="mt-0.5 w-full border border-stone-700 bg-stone-950 px-1 py-0.5 font-mono text-[10px] text-stone-100"
								/>
							</label>
							<div className="flex flex-col justify-end gap-1 pb-0.5">
								<label className="flex items-center gap-1 text-[9px] text-stone-200">
									<input
										type="checkbox"
										checked={pendingObjImport.centerOrigin}
										onChange={(e) =>
											setPendingObjImport({ ...pendingObjImport, centerOrigin: e.target.checked })
										}
										className="h-3 w-3 accent-amber-500"
									/>
									<span>Center Bounding Origin</span>
								</label>
								<label className="flex items-center gap-1 text-[9px] text-stone-200">
									<input
										type="checkbox"
										checked={pendingObjImport.flipWinding}
										onChange={(e) =>
											setPendingObjImport({ ...pendingObjImport, flipWinding: e.target.checked })
										}
										className="h-3 w-3 accent-amber-500"
									/>
									<span>Flip Face Winding</span>
								</label>
							</div>
						</div>
						<div className="flex items-center justify-end gap-1 border-t border-stone-800 pt-1.5">
							<button
								type="button"
								onClick={() => setPendingObjImport(null)}
								className="border border-stone-700 bg-stone-900 px-2 py-0.5 text-[10px] text-stone-300 hover:bg-stone-800"
							>
								Cancel
							</button>
							<button
								type="button"
								data-testid="obj-import-confirm-btn"
								onClick={commitPendingObjImport}
								className="bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
							>
								Import Corrected OBJ
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
};
