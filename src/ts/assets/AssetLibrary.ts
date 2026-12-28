import { ContentRepositoryLoader } from "../../ghr/content/ContentRepositoryLoader";
import { PackageIdResolver } from "../../ghr/content/PackageIdResolver";
import { MeshModelerCore } from "../modeling/MeshModelerCore";
import { ObjCodec } from "../modeling/ObjCodec";
import { AssetLibraryTypes } from "./AssetLibraryTypes";

let replaceBaseAssetsFlag = false;

export const AssetLibrary = {
	setReplaceBaseAssets(active: boolean): void {
		replaceBaseAssetsFlag = Boolean(active);
	},

	isReplaceBaseAssetsActive(): boolean {
		return replaceBaseAssetsFlag;
	},

	createEmptyAssetSection(): AssetLibraryTypes.AssetBundleSection {
		return {
			textures: {},
			materials: {},
			meshes: {},
			sounds: {},
		};
	},

	normalizeAssetSection(
		raw: Partial<AssetLibraryTypes.AssetBundleSection> | null | undefined,
	): AssetLibraryTypes.AssetBundleSection {
		return {
			textures: raw?.textures ?? {},
			materials: raw?.materials ?? {},
			meshes: raw?.meshes ?? {},
			sounds: raw?.sounds ?? {},
		};
	},

	getBuiltinTextures(): Record<string, AssetLibraryTypes.TextureAssetDef> {
		return ContentRepositoryLoader.getStoreSnapshot().textures;
	},

	getBuiltinMaterials(): Record<string, AssetLibraryTypes.MaterialAssetDef> {
		return ContentRepositoryLoader.getStoreSnapshot().materials;
	},

	getBuiltinMeshes(): Record<string, AssetLibraryTypes.MeshAssetDef> {
		return ContentRepositoryLoader.getStoreSnapshot().meshes;
	},

	getBuiltinSounds(): Record<string, AssetLibraryTypes.SoundAssetDef> {
		return ContentRepositoryLoader.getStoreSnapshot().sounds;
	},

	listAllTextures(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.TextureAssetDef[] {
		const builtin = ContentRepositoryLoader.getStoreSnapshot().textures;
		const merged: Record<string, AssetLibraryTypes.TextureAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.textures ?? {}) }
			: {
					...builtin,
					...(custom?.textures ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllMaterials(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MaterialAssetDef[] {
		const builtin = ContentRepositoryLoader.getStoreSnapshot().materials;
		const merged: Record<string, AssetLibraryTypes.MaterialAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.materials ?? {}) }
			: {
					...builtin,
					...(custom?.materials ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllMeshes(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MeshAssetDef[] {
		const builtin = ContentRepositoryLoader.getStoreSnapshot().meshes;
		const merged: Record<string, AssetLibraryTypes.MeshAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.meshes ?? {}) }
			: {
					...builtin,
					...(custom?.meshes ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	listAllSounds(
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.SoundAssetDef[] {
		const builtin = ContentRepositoryLoader.getStoreSnapshot().sounds;
		const merged: Record<string, AssetLibraryTypes.SoundAssetDef> = replaceBaseAssetsFlag
			? { ...(custom?.sounds ?? {}) }
			: {
					...builtin,
					...(custom?.sounds ?? {}),
			  };
		return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
	},

	getTextureById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.TextureAssetDef | undefined {
		if (!id) return undefined;
		const snap = ContentRepositoryLoader.getStoreSnapshot();
		return (
			PackageIdResolver.lookup(custom?.textures ?? {}, id, snap.defaultPackageId) ??
			(replaceBaseAssetsFlag
				? undefined
				: PackageIdResolver.lookup(snap.textures, id, snap.defaultPackageId, snap.textureAliases))
		);
	},

	getMaterialById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MaterialAssetDef | undefined {
		if (!id) return undefined;
		const snap = ContentRepositoryLoader.getStoreSnapshot();
		return (
			PackageIdResolver.lookup(custom?.materials ?? {}, id, snap.defaultPackageId) ??
			(replaceBaseAssetsFlag
				? undefined
				: PackageIdResolver.lookup(snap.materials, id, snap.defaultPackageId, snap.materialAliases))
		);
	},

	getMeshById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.MeshAssetDef | undefined {
		if (!id) return undefined;
		const snap = ContentRepositoryLoader.getStoreSnapshot();
		return (
			PackageIdResolver.lookup(custom?.meshes ?? {}, id, snap.defaultPackageId) ??
			(replaceBaseAssetsFlag
				? undefined
				: PackageIdResolver.lookup(snap.meshes, id, snap.defaultPackageId, snap.meshAliases))
		);
	},

	getSoundById(
		id: string | undefined,
		custom?: AssetLibraryTypes.AssetBundleSection | null,
	): AssetLibraryTypes.SoundAssetDef | undefined {
		if (!id) return undefined;
		const snap = ContentRepositoryLoader.getStoreSnapshot();
		return (
			PackageIdResolver.lookup(custom?.sounds ?? {}, id, snap.defaultPackageId) ??
			(replaceBaseAssetsFlag
				? undefined
				: PackageIdResolver.lookup(snap.sounds, id, snap.defaultPackageId, snap.soundAliases))
		);
	},

	resolveMeshEditableData(
		asset: AssetLibraryTypes.MeshAssetDef | undefined,
	): AssetLibraryTypes.MeshAssetDef["editableMesh"] {
		if (!asset) return undefined;
		if (asset.editableMesh) {
			return MeshModelerCore.cloneMesh(asset.editableMesh);
		}
		if (asset.objText) {
			return ObjCodec.parseFromObj(asset.objText, asset.name);
		}
		return undefined;
	},
};
