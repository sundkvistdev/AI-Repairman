import React, { useMemo, useRef, useState } from "react";
import { AssetLibrary } from "../../assets/AssetLibrary";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { SoundEngine } from "../../audio/SoundEngine";
import { EditorCatalogOptions } from "../../editor/EditorCatalogOptions";
import { MeshModelerCore } from "../../modeling/MeshModelerCore";
import { ObjCodec } from "../../modeling/ObjCodec";
import { DeveloperContentStore } from "../../simulation/DeveloperContentStore";
import { AssetMaterialFactory } from "../../world/AssetMaterialFactory";
import { ComboAutocomplete, CompactListRow, CompactSection } from "./EditorUiPrimitives";
import { Box, Download, Image, Layers, Music, Play, Plus, Save, Trash2, Upload } from "lucide-react";

export interface AssetLibraryPanelProps {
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

export const AssetLibraryPanel: React.FC<AssetLibraryPanelProps> = ({ onAssetsChanged }) => {
	const [subTab, setSubTab] = useState<AssetSubTab>("textures");
	const [revision, setRevision] = useState(0);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const soundEngineRef = useRef<SoundEngine | null>(null);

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
	const [texDraft, setTexDraft] = useState<AssetLibraryTypes.TextureAssetDef>(
		() => structuredClone(textures[0] ?? AssetLibrary.getBuiltinTextures().tex_grass),
	);

	const [selectedMatId, setSelectedMatId] = useState<string>(materials[0]?.id ?? "mat_grass_terrain");
	const [matDraft, setMatDraft] = useState<AssetLibraryTypes.MaterialAssetDef>(
		() => structuredClone(materials[0] ?? AssetLibrary.getBuiltinMaterials().mat_grass_terrain),
	);

	const [selectedMeshId, setSelectedMeshId] = useState<string>(meshes[0]?.id ?? "mesh_cube");
	const [meshDraft, setMeshDraft] = useState<AssetLibraryTypes.MeshAssetDef>(
		() => structuredClone(meshes[0] ?? AssetLibrary.getBuiltinMeshes().mesh_cube),
	);
	const [shellGapPadding, setShellGapPadding] = useState<number>(0.14);

	const [selectedSoundId, setSelectedSoundId] = useState<string>(sounds[0]?.id ?? "switch_on");
	const [soundDraft, setSoundDraft] = useState<AssetLibraryTypes.SoundAssetDef>(
		() => structuredClone(sounds[0] ?? AssetLibrary.getBuiltinSounds().switch_on),
	);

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
			const parsed = ObjCodec.parseFromObj(objText, id);
			const next: AssetLibraryTypes.MeshAssetDef = {
				id,
				name: file.name.replace(/\.[^.]+$/, ""),
				meshClass:
					parsed.meshClass === "exterior" || parsed.meshClass === "interior" || parsed.meshClass === "combined"
						? parsed.meshClass
						: "general",
				editableMesh: parsed,
				objText,
				defaultMaterialId: "mat_brick_exterior",
				isCustom: true,
			};
			DeveloperContentStore.saveCustomMeshAsset(next);
			setSelectedMeshId(id);
			setMeshDraft(structuredClone(next));
			notifyChange(
				`Imported OBJ "${id}" (${parsed.vertices.length}v, ${parsed.faces.length}f) into Asset Library.`,
			);
		};
		reader.readAsText(file);
		if (objUploadRef.current) objUploadRef.current.value = "";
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

							{texDraft.dataUrl && (
								<div className="border border-stone-800 bg-stone-950 p-1">
									<img
										src={texDraft.dataUrl}
										alt={texDraft.name}
										className="h-28 w-28 border border-stone-700 object-contain"
									/>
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
												checked={matDraft.doubleSided}
												onChange={(e) => setMatDraft({ ...matDraft, doubleSided: e.target.checked })}
												className="h-3 w-3 accent-amber-500"
											/>
											<span>2-Sided</span>
										</label>
									</div>
								</label>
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
		</div>
	);
};
