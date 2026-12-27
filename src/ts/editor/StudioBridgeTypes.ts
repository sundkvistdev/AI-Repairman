import { ContentManifestTypes } from "../../ghr/content/ContentManifestTypes";

export namespace StudioBridgeTypes {
	export type StudioWorkspaceId =
		| "house"
		| "navmesh"
		| "parts"
		| "assets"
		| "missions"
		| "routines"
		| "baseGameEditor";

	export interface StudioDocumentTab {
		id: string;
		title: string;
		workspace: StudioWorkspaceId;
		itemId: string;
		categoryPath: string;
		dirty?: boolean;
	}

	export interface StudioViewOptionItem {
		id: string;
		label: string;
		checked?: boolean;
		action?: boolean;
	}

	export interface StudioStatusInfo {
		coords?: [number, number, number];
		angles?: [number, number, number];
		selectionCount: number;
		targetKind: string;
		categoryPath: string;
		itemId: string;
		progressText?: string;
	}

	export interface StudioClipboardItem {
		kind: "house_items" | "part_items" | "routine_steps" | "text";
		payload: unknown;
		label: string;
	}

	export interface StudioSaveResult {
		ok: boolean;
		savedId?: string;
		needsSaveAs?: boolean;
		category?: ContentManifestTypes.PackageCategory;
		defaultName?: string;
		message?: string;
	}

	export interface StudioExportPayload {
		defaultFilename: string;
		content: string;
		mimeType: string;
	}

	export interface StudioWorkspaceHandle {
		createNew: (kind?: string) => void;
		openItem: (itemId: string, subCategory?: string) => void;
		save: () => StudioSaveResult;
		saveAsPath: (
			categoryPath: string,
			name?: string,
		) => { ok: boolean; error?: string; savedPath?: string };
		exportContent: () => StudioExportPayload | null;
		hasSelection: () => boolean;
		getSelectionLabel: () => string;
		copySelection: () => StudioClipboardItem | null;
		cutSelection: () => StudioClipboardItem | null;
		pasteClipboard: (clip: StudioClipboardItem | null) => boolean;
		duplicateSelection: () => void;
		deleteSelection: () => void;
		getViewOptions: () => StudioViewOptionItem[];
		toggleViewOption: (optionId: string) => void;
		getStatus: () => StudioStatusInfo;
	}
}
