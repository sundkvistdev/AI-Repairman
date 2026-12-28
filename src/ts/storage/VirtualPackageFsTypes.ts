export namespace VirtualPackageFsTypes {
	export type FileEncodingKind = "utf8" | "base64";

	export interface CentralDirectoryEntry {
		path: string;
		sizeBytes: number;
		crc32: string;
		encoding: FileEncodingKind;
		mimeType: string;
		modifiedAtIso: string;
	}

	export interface VirtualFilePayload {
		encoding: FileEncodingKind;
		textOrBase64: string;
	}

	export interface SerializedVirtualPackageStore {
		format: "samsoft.ghr.vfs.v2" | "ghr_vfs_v1";
		centralDirectory: Record<string, CentralDirectoryEntry>;
		virtualFiles: Record<string, VirtualFilePayload>;
	}
}
