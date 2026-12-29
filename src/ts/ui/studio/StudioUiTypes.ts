import { ContentManifestTypes } from "../../../ghr/content/ContentManifestTypes";
import { AssetLibraryTypes } from "../../assets/AssetLibraryTypes";
import { EditorCoreTypes } from "../../editor/EditorCoreTypes";
import { StudioBridgeTypes } from "../../editor/StudioBridgeTypes";
import { MeshModelerTypes } from "../../modeling/MeshModelerTypes";
import { HouseLoaderTypes } from "../../simulation/HouseLoaderTypes";
import { PartCatalogLoaderTypes } from "../../simulation/PartCatalogLoaderTypes";

export namespace StudioUiTypes {
	export interface HierarchyItem {
		key: string;
		label: string;
		typeLabel: string;
		layerId: string;
		depth?: number;
		hasChildren?: boolean;
		isExpanded?: boolean;
	}

	export interface StudioDocumentTabDef {
		id: StudioBridgeTypes.StudioWorkspaceId;
		label: string;
		icon: string;
	}

	export type StudioDialogKind =
		| "open"
		| "save_as"
		| "asset_wizard"
		| "import_file"
		| "export_file"
		| "shortcuts"
		| "about";

	export type StudioMenuDialogRequest =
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
		  }
		| { kind: "shortcuts" }
		| { kind: "about" };

	export interface StudioMenuDialogCallbacks {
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

	export type AssetSubTabId = "textures" | "materials" | "meshes" | "sounds" | "uis" | "other";

	export interface StudioWorkspaceController {
		readonly root: HTMLElement;
		readonly workspaceId: StudioBridgeTypes.StudioWorkspaceId;
		setActive(active: boolean): void;
		getHandle(): StudioBridgeTypes.StudioWorkspaceHandle | null;
		dispose(): void;
	}

	export type LayerSelectModifiers = { ctrl: boolean; shift: boolean };

	export interface GridCameraCallbacks {
		onChangeGridConfig: (next: EditorCoreTypes.EditorGridConfig) => void;
		onChangeCameraState: (next: EditorCoreTypes.EditorCameraState) => void;
		onSnapCameraView: (preset: EditorCoreTypes.EditorCameraViewPreset) => void;
		onSetPivotToSelection: () => void;
		onResetPivot: () => void;
		onChangeSelectionMode: (mode: EditorCoreTypes.EditorSelectionMode) => void;
		onChangeAxisConstraint: (axis: EditorCoreTypes.EditorAxisConstraint) => void;
	}

	export interface MapSceneHierarchyState {
		bundle: HouseLoaderTypes.LoadedHouseBundle;
		layers: EditorCoreTypes.EditorLayerDef[];
		activeLayerId: string;
		limitSelectionToActiveLayer: boolean;
		items: HierarchyItem[];
		selectedKeys: string[];
		primaryKey: string;
	}

	export interface MapSceneHierarchyCallbacks {
		onSelectItem: (key: string, modifiers: LayerSelectModifiers) => void;
		onOpenInspector: () => void;
		onSelectAll: () => void;
		onInvertSelection: () => void;
		onDeselectAll: () => void;
		onDuplicateSelected: () => void;
		onDeleteSelected: () => void;
		onFocusSelected: () => void;
	}

	export interface TexturePainterCallbacks {
		onSavePaintedTexture: (tex: AssetLibraryTypes.TextureAssetDef) => void;
		onSaveGeneratedPbrSet: (bundle: {
			albedo: AssetLibraryTypes.TextureAssetDef;
			normal: AssetLibraryTypes.TextureAssetDef;
			roughness: AssetLibraryTypes.TextureAssetDef;
			ao: AssetLibraryTypes.TextureAssetDef;
			material: AssetLibraryTypes.MaterialAssetDef;
		}) => void;
		onStatusMessage?: (msg: string) => void;
	}

	export interface UvEditorCallbacks {
		onChangeMeshFaces: (faces: number[]) => void;
		onApplyUvEdit: (
			mutator: (mesh: MeshModelerTypes.EditableMeshData) => MeshModelerTypes.EditableMeshData,
			summary: string,
		) => void;
		onSaveUvWireframeAsset?: (id: string, name: string, dataUrl: string) => void;
	}

	export interface PartModelerState {
		meta: PartCatalogLoaderTypes.PartMetadataFile;
		geo: PartCatalogLoaderTypes.FixtureGeometryDefinition;
		primaryKey: string | null;
		currentElement: PartCatalogLoaderTypes.PartGeometryElement | null;
		currentSubpart?: PartCatalogLoaderTypes.PartSubpartNode | null;
		currentEditableMesh: MeshModelerTypes.EditableMeshData | null;
		currentEdges: Array<[number, number]>;
		meshEditMode: MeshModelerTypes.MeshEditSelectionMode;
		selectedVerts: number[];
		selectedEdges: number[];
		selectedFaces: number[];
		materialsList: string[];
	}

	export interface PartModelerCallbacks {
		onChangeMeshEditMode: (mode: MeshModelerTypes.MeshEditSelectionMode) => void;
		onChangeSelectedVerts: (verts: number[]) => void;
		onChangeSelectedEdges: (edges: number[]) => void;
		onChangeSelectedFaces: (faces: number[]) => void;
		onApplyMeshEdit: (
			mutator: (mesh: MeshModelerTypes.EditableMeshData) => MeshModelerTypes.EditableMeshData,
			summary: string,
		) => void;
		onSpawnPrimitiveElement: (
			params: MeshModelerTypes.PrimitiveBuildParams,
			material: string,
			label: string,
		) => void;
		onRunCsgOperation: (
			op: MeshModelerTypes.CsgBooleanOp,
			sourceMode: "primitive" | "element",
			primParams: MeshModelerTypes.PrimitiveBuildParams,
			targetElIndex: number,
			removeTargetElement: boolean,
		) => void;
		onBakeElementObj: () => void;
		onBakeWholePartObj: () => void;
		onMeshAssetsSaved?: (msg: string) => void;
	}

	export interface RoutineCodeState {
		routineId: string;
		sourceCode: string;
		bytecodeB64?: string;
		signalSuggestions?: string[];
	}

	export interface RoutineCodeCallbacks {
		onChangeSource: (nextSource: string, compiledB64?: string) => void;
		onRunBytecode?: () => void;
	}
}

