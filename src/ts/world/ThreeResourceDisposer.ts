import * as THREE from "three";

export interface DisposableResource {
	dispose(): void;
}

const TEXTURE_SLOTS = [
	"map",
	"normalMap",
	"roughnessMap",
	"metalnessMap",
	"aoMap",
	"emissiveMap",
	"alphaMap",
	"bumpMap",
	"envMap",
	"lightMap",
	"clearcoatMap",
	"clearcoatNormalMap",
	"clearcoatRoughnessMap",
] as const;

export const ThreeResourceDisposer = {
	createDisposeStub(onDispose?: () => void): DisposableResource {
		let disposed = false;
		return {
			dispose(): void {
				if (disposed) return;
				disposed = true;
				onDispose?.();
			},
		};
	},

	markSharedAsset<T extends { userData: Record<string, unknown> }>(asset: T): T {
		asset.userData.__sharedAsset = true;
		return asset;
	},

	disposeMaterial(mat: THREE.Material | THREE.Material[] | null | undefined): void {
		if (!mat) return;
		if (Array.isArray(mat)) {
			for (const entry of mat) {
				ThreeResourceDisposer.disposeMaterial(entry);
			}
			return;
		}
		if (mat.userData?.__sharedAsset) {
			return;
		}
		const record = mat as unknown as Record<string, unknown>;
		for (const slot of TEXTURE_SLOTS) {
			const tex = record[slot];
			if (tex && typeof (tex as THREE.Texture).dispose === "function") {
				const texObj = tex as THREE.Texture;
				if (!texObj.userData?.__sharedAsset) {
					texObj.dispose();
				}
			}
		}
		mat.dispose();
	},

	disposeObject3D(root: THREE.Object3D | null | undefined, removeFromParent = false): void {
		if (!root) return;
		const seenGeos = new Set<THREE.BufferGeometry>();
		const seenMats = new Set<THREE.Material>();
		const extraDisposables: DisposableResource[] = [];

		root.traverse((obj) => {
			if (obj.userData?.disposable && typeof (obj.userData.disposable as DisposableResource).dispose === "function") {
				extraDisposables.push(obj.userData.disposable as DisposableResource);
			}
			const meshLike = obj as THREE.Mesh & { isInstancedMesh?: boolean; dispose?: () => void };
			if (meshLike.geometry && !meshLike.geometry.userData?.__sharedAsset) {
				seenGeos.add(meshLike.geometry);
			}
			if (meshLike.material) {
				const mats = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material];
				for (const m of mats) {
					if (m && !m.userData?.__sharedAsset) {
						seenMats.add(m);
					}
				}
			}
			if (meshLike.isInstancedMesh && typeof meshLike.dispose === "function") {
				meshLike.dispose();
			}
			const lightLike = obj as THREE.Light & { shadow?: { map?: THREE.WebGLRenderTarget | null } };
			if (lightLike.shadow?.map) {
				lightLike.shadow.map.dispose();
				lightLike.shadow.map = null;
			}
		});

		for (const geo of seenGeos) {
			geo.dispose();
		}
		for (const mat of seenMats) {
			ThreeResourceDisposer.disposeMaterial(mat);
		}
		for (const disp of extraDisposables) {
			disp.dispose();
		}
		while (root.children.length > 0) {
			root.remove(root.children[0]);
		}
		if (removeFromParent && root.parent) {
			root.parent.remove(root);
		}
	},

	clearGroupWithDispose(group: THREE.Group | null | undefined): void {
		if (!group) return;
		while (group.children.length > 0) {
			const child = group.children[0];
			group.remove(child);
			ThreeResourceDisposer.disposeObject3D(child, false);
		}
	},
};
