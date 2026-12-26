export namespace LargeDataAllocatorTypes {
	export type AllocationKind =
		| "texture"
		| "terrain_heightfield"
		| "terrain_paint"
		| "mesh_buffer"
		| "gpu_render_target"
		| "history_snapshot"
		| "binary_asset"
		| "audio_buffer"
		| "baked_obj";

	export interface AllocationRecord {
		id: string;
		tag: string;
		kind: AllocationKind;
		byteSize: number;
		createdAtMs: number;
		meta?: string;
	}

	export interface AllocatorWarning {
		id: string;
		severity: "warning" | "error";
		title: string;
		message: string;
		totalBytes: number;
		limitBytes: number;
		timestampMs: number;
	}

	export interface AllocatorStats {
		totalBytes: number;
		peakBytes: number;
		activeCount: number;
		softLimitBytes: number;
		hardLimitBytes: number;
		byKind: Record<AllocationKind, number>;
		entries: AllocationRecord[];
	}
}
