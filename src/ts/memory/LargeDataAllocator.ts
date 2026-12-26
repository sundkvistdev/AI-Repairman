import { LargeDataAllocatorTypes } from "./LargeDataAllocatorTypes";

interface InternalAllocation {
	record: LargeDataAllocatorTypes.AllocationRecord;
	onRelease?: () => void;
}

type StatsListener = (stats: LargeDataAllocatorTypes.AllocatorStats) => void;
type WarningListener = (warning: LargeDataAllocatorTypes.AllocatorWarning) => void;

const MB = 1024 * 1024;
const DEFAULT_SOFT_LIMIT_BYTES = 256 * MB;
const DEFAULT_HARD_LIMIT_BYTES = 768 * MB;

function emptyKindTotals(): Record<LargeDataAllocatorTypes.AllocationKind, number> {
	return {
		texture: 0,
		terrain_heightfield: 0,
		terrain_paint: 0,
		mesh_buffer: 0,
		gpu_render_target: 0,
		history_snapshot: 0,
		binary_asset: 0,
		audio_buffer: 0,
		baked_obj: 0,
	};
}

export class LargeDataAllocator {
	private static instance: LargeDataAllocator | null = null;

	public static getShared(): LargeDataAllocator {
		if (!LargeDataAllocator.instance) {
			LargeDataAllocator.instance = new LargeDataAllocator();
		}
		return LargeDataAllocator.instance;
	}

	private readonly allocations = new Map<string, InternalAllocation>();
	private readonly kindTotals = emptyKindTotals();
	private readonly statsListeners = new Set<StatsListener>();
	private readonly warningListeners = new Set<WarningListener>();
	private nextSeq = 1;
	private totalBytes = 0;
	private peakBytes = 0;
	private softLimitBytes: number;
	private hardLimitBytes: number;
	private softWarned = false;
	private lastHardWarnMs = 0;

	public constructor(
		softLimitBytes = DEFAULT_SOFT_LIMIT_BYTES,
		hardLimitBytes = DEFAULT_HARD_LIMIT_BYTES,
	) {
		this.softLimitBytes = Math.max(MB, softLimitBytes);
		this.hardLimitBytes = Math.max(this.softLimitBytes * 2, hardLimitBytes);
	}

	public setLimits(softLimitBytes: number, hardLimitBytes: number): void {
		this.softLimitBytes = Math.max(MB, softLimitBytes);
		this.hardLimitBytes = Math.max(this.softLimitBytes, hardLimitBytes);
		this.softWarned = this.totalBytes >= this.softLimitBytes;
	}

	public allocate(
		tag: string,
		kind: LargeDataAllocatorTypes.AllocationKind,
		byteSize: number,
		onRelease?: () => void,
		meta?: string,
	): string {
		const safeBytes = Math.max(0, Math.floor(Number.isFinite(byteSize) ? byteSize : 0));
		const now = Date.now();

		if (this.totalBytes + safeBytes > this.hardLimitBytes) {
			// Attempt to notify listeners cleanly when hard limit is approached/exceeded
			if (now - this.lastHardWarnMs > 1500) {
				this.lastHardWarnMs = now;
				this.emitWarning({
					id: `mem_err_${this.nextSeq}`,
					severity: "error",
					title: "Memory Budget Exceeded",
					message: `Allocation "${tag}" (${(safeBytes / MB).toFixed(1)} MB) exceeds hard memory limit (${(this.hardLimitBytes / MB).toFixed(0)} MB). Dispose unused assets or snapshots.`,
					totalBytes: this.totalBytes + safeBytes,
					limitBytes: this.hardLimitBytes,
					timestampMs: now,
				});
			}
		}

		const id = `alloc_${this.nextSeq++}`;
		const record: LargeDataAllocatorTypes.AllocationRecord = {
			id,
			tag,
			kind,
			byteSize: safeBytes,
			createdAtMs: now,
			meta,
		};
		this.allocations.set(id, { record, onRelease });
		this.totalBytes += safeBytes;
		this.kindTotals[kind] = (this.kindTotals[kind] ?? 0) + safeBytes;
		if (this.totalBytes > this.peakBytes) {
			this.peakBytes = this.totalBytes;
		}

		if (!this.softWarned && this.totalBytes >= this.softLimitBytes) {
			this.softWarned = true;
			this.emitWarning({
				id: `mem_warn_${this.nextSeq}`,
				severity: "warning",
				title: "High Memory Pressure",
				message: `Large-data allocator crossed ${(this.softLimitBytes / MB).toFixed(0)} MB (${(this.totalBytes / MB).toFixed(1)} MB allocated).`,
				totalBytes: this.totalBytes,
				limitBytes: this.softLimitBytes,
				timestampMs: now,
			});
		}

		this.emitStats();
		return id;
	}

	public allocateFloat32Array(
		tag: string,
		kind: LargeDataAllocatorTypes.AllocationKind,
		length: number,
		meta?: string,
	): { allocId: string; data: Float32Array } {
		const data = new Float32Array(Math.max(0, Math.floor(length)));
		const allocId = this.allocate(tag, kind, data.byteLength, undefined, meta);
		return { allocId, data };
	}

	public allocateUint8Array(
		tag: string,
		kind: LargeDataAllocatorTypes.AllocationKind,
		length: number,
		meta?: string,
	): { allocId: string; data: Uint8Array } {
		const data = new Uint8Array(Math.max(0, Math.floor(length)));
		const allocId = this.allocate(tag, kind, data.byteLength, undefined, meta);
		return { allocId, data };
	}

	public updateAllocationSize(allocId: string, nextByteSize: number): boolean {
		const entry = this.allocations.get(allocId);
		if (!entry) return false;
		const safeNext = Math.max(0, Math.floor(Number.isFinite(nextByteSize) ? nextByteSize : 0));
		const delta = safeNext - entry.record.byteSize;
		entry.record.byteSize = safeNext;
		this.totalBytes = Math.max(0, this.totalBytes + delta);
		this.kindTotals[entry.record.kind] = Math.max(
			0,
			(this.kindTotals[entry.record.kind] ?? 0) + delta,
		);
		if (this.totalBytes > this.peakBytes) {
			this.peakBytes = this.totalBytes;
		}
		if (this.totalBytes < this.softLimitBytes * 0.85) {
			this.softWarned = false;
		}
		this.emitStats();
		return true;
	}

	public release(allocId: string | null | undefined): boolean {
		if (!allocId) return false;
		const entry = this.allocations.get(allocId);
		if (!entry) return false;
		this.allocations.delete(allocId);
		this.totalBytes = Math.max(0, this.totalBytes - entry.record.byteSize);
		this.kindTotals[entry.record.kind] = Math.max(
			0,
			(this.kindTotals[entry.record.kind] ?? 0) - entry.record.byteSize,
		);
		if (this.totalBytes < this.softLimitBytes * 0.85) {
			this.softWarned = false;
		}
		try {
			entry.onRelease?.();
		} catch {
			// Ignore release hook failure
		}
		this.emitStats();
		return true;
	}

	public releaseByTag(tagPrefix: string, exact = false): number {
		let count = 0;
		const matchingIds: string[] = [];
		for (const [id, entry] of this.allocations) {
			if (exact ? entry.record.tag === tagPrefix : entry.record.tag.startsWith(tagPrefix)) {
				matchingIds.push(id);
			}
		}
		for (const id of matchingIds) {
			if (this.release(id)) count++;
		}
		return count;
	}

	public releaseAll(): void {
		const ids = Array.from(this.allocations.keys());
		for (const id of ids) {
			this.release(id);
		}
		this.softWarned = false;
	}

	public getStats(): LargeDataAllocatorTypes.AllocatorStats {
		return {
			totalBytes: this.totalBytes,
			peakBytes: this.peakBytes,
			activeCount: this.allocations.size,
			softLimitBytes: this.softLimitBytes,
			hardLimitBytes: this.hardLimitBytes,
			byKind: { ...this.kindTotals },
			entries: Array.from(this.allocations.values()).map((a) => ({ ...a.record })),
		};
	}

	public subscribe(listener: StatsListener): () => void {
		this.statsListeners.add(listener);
		listener(this.getStats());
		return () => {
			this.statsListeners.delete(listener);
		};
	}

	public subscribeWarnings(listener: WarningListener): () => void {
		this.warningListeners.add(listener);
		return () => {
			this.warningListeners.delete(listener);
		};
	}

	private emitStats(): void {
		if (this.statsListeners.size === 0) return;
		const snap = this.getStats();
		for (const l of this.statsListeners) {
			l(snap);
		}
	}

	private emitWarning(warning: LargeDataAllocatorTypes.AllocatorWarning): void {
		for (const l of this.warningListeners) {
			l(warning);
		}
	}
}
