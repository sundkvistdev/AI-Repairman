import { strFromU8, strToU8 } from "fflate";
import { Crc32Utils } from "./Crc32Utils";
import { VirtualPackageFsTypes } from "./VirtualPackageFsTypes";

function bytesToBase64(bytes: Uint8Array): string {
	if (typeof Buffer !== "undefined") {
		return Buffer.from(bytes).toString("base64");
	}
	let binary = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
	if (typeof Buffer !== "undefined") {
		return new Uint8Array(Buffer.from(b64, "base64"));
	}
	const binary = atob(b64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function inferMimeType(path: string): string {
	const lower = path.toLowerCase();
	if (lower.endsWith(".json")) return "application/json";
	if (lower.endsWith(".png")) return "image/png";
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
	if (lower.endsWith(".webp")) return "image/webp";
	if (lower.endsWith(".wav")) return "audio/wav";
	if (lower.endsWith(".ogg")) return "audio/ogg";
	if (lower.endsWith(".mp3")) return "audio/mpeg";
	if (lower.endsWith(".obj")) return "model/obj";
	if (lower.endsWith(".rout")) return "text/x-samsoft-routine";
	if (lower.endsWith(".rb") || lower.endsWith(".ghbc")) return "application/x-samsoft-routine-binary";
	return "application/octet-stream";
}

function isTextFilePath(path: string): boolean {
	const lower = path.toLowerCase();
	return (
		lower.endsWith(".json") ||
		lower.endsWith(".obj") ||
		lower.endsWith(".mtl") ||
		lower.endsWith(".txt") ||
		lower.endsWith(".rout") ||
		lower.endsWith(".ghr")
	);
}

export const VirtualPackageFs = {
	createEmpty(): VirtualPackageFsTypes.SerializedVirtualPackageStore {
		return {
			format: "samsoft.ghr.vfs.v2",
			centralDirectory: {},
			virtualFiles: {},
		};
	},

	/**
	 * Strictly resolves a path inside the contained virtual package filesystem:
	 * - Leading "/..." resolves from package root "".
	 * - Relative paths resolve relative to the directory containing `baseFilePath`.
	 * - Rejects any traversal past package root (".."), NUL bytes, Windows drive prefixes, or URL schemes.
	 */
	resolvePackagePath(baseFilePath: string, targetPath: string): string {
		if (typeof targetPath !== "string" || targetPath.trim().length === 0) {
			throw new Error("Virtual package path cannot be empty.");
		}
		if (targetPath.includes("\0") || baseFilePath.includes("\0")) {
			throw new Error("Invalid NUL byte in virtual package path.");
		}
		if (/^[a-zA-Z]:/.test(targetPath) || /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(targetPath)) {
			throw new Error(`Path traversal or external URI rejected: "${targetPath}"`);
		}

		const normalizedTarget = targetPath.trim().replace(/\\/g, "/");
		const isRootAnchored = normalizedTarget.startsWith("/");
		const cleanBase = baseFilePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
		const baseParts = cleanBase.split("/").filter((seg) => seg.length > 0 && seg !== ".");
		// Pop filename from baseFilePath to get enclosing directory
		if (!baseFilePath.endsWith("/") && baseParts.length > 0) {
			baseParts.pop();
		}

		const stack: string[] = isRootAnchored ? [] : [...baseParts];
		const targetParts = normalizedTarget.split("/");
		for (const rawSeg of targetParts) {
			if (!rawSeg || rawSeg === ".") continue;
			if (rawSeg === "..") {
				if (stack.length === 0) {
					throw new Error(
						`Path traversal blocked: "${targetPath}" escapes virtual root from "${baseFilePath}".`,
					);
				}
				stack.pop();
				continue;
			}
			stack.push(rawSeg);
		}
		return stack.join("/");
	},

	writeFileBytes(
		store: VirtualPackageFsTypes.SerializedVirtualPackageStore,
		virtualPath: string,
		bytes: Uint8Array,
	): void {
		const clean = VirtualPackageFs.resolvePackagePath("/", virtualPath);
		const isText = isTextFilePath(clean);
		const encoding: VirtualPackageFsTypes.FileEncodingKind = isText ? "utf8" : "base64";
		const payload = isText ? strFromU8(bytes) : bytesToBase64(bytes);
		const crc32 = Crc32Utils.computeCrc32Hex(bytes);

		store.centralDirectory[clean] = {
			path: clean,
			sizeBytes: bytes.byteLength,
			crc32,
			encoding,
			mimeType: inferMimeType(clean),
			modifiedAtIso: new Date().toISOString(),
		};
		store.virtualFiles[clean] = {
			encoding,
			textOrBase64: payload,
		};
	},

	readFileBytes(
		store: VirtualPackageFsTypes.SerializedVirtualPackageStore,
		virtualPath: string,
	): Uint8Array | null {
		const clean = VirtualPackageFs.resolvePackagePath("/", virtualPath);
		const entry = store.virtualFiles[clean];
		if (!entry) return null;
		return entry.encoding === "utf8" ? strToU8(entry.textOrBase64) : base64ToBytes(entry.textOrBase64);
	},

	readFileText(
		store: VirtualPackageFsTypes.SerializedVirtualPackageStore,
		virtualPath: string,
	): string | null {
		const bytes = VirtualPackageFs.readFileBytes(store, virtualPath);
		return bytes ? strFromU8(bytes) : null;
	},

	toRawZipEntries(
		store: VirtualPackageFsTypes.SerializedVirtualPackageStore,
	): Record<string, Uint8Array> {
		const out: Record<string, Uint8Array> = {};
		for (const path of Object.keys(store.centralDirectory)) {
			const bytes = VirtualPackageFs.readFileBytes(store, path);
			if (bytes) {
				out[path] = bytes;
			}
		}
		return out;
	},

	fromRawZipEntries(
		unpacked: Record<string, Uint8Array>,
	): VirtualPackageFsTypes.SerializedVirtualPackageStore {
		const store = VirtualPackageFs.createEmpty();
		for (const [rawPath, bytes] of Object.entries(unpacked)) {
			const norm = rawPath.replace(/\\/g, "/");
			if (!norm || norm.endsWith("/")) continue;
			const safePath = VirtualPackageFs.resolvePackagePath("/", `/${norm}`);
			VirtualPackageFs.writeFileBytes(store, safePath, bytes);
		}
		return store;
	},

	bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
		return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
	},

	dataUrlToBytes(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
		const match = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl.trim());
		if (!match) return null;
		return {
			mimeType: match[1],
			bytes: base64ToBytes(match[2]),
		};
	},
};
