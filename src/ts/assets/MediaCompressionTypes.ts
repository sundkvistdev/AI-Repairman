export namespace MediaCompressionTypes {
	export type ImageFormatKind = "image/webp" | "image/jpeg" | "image/png";

	export interface ImageCompressionOptions {
		/** Resolution multiplier in (0.125 .. 1] */
		scaleFactor: number;
		/** Optional hard cap on width/height after scaling */
		maxDimension?: number;
		/** Bits per RGB channel (4=4096 colors, 5=32k, 6=262k, 8=16.7M) */
		colorBitsPerChannel: 4 | 5 | 6 | 8;
		format: ImageFormatKind;
		/** Encoder quality in (0.1 .. 1] for JPEG/WebP */
		quality: number;
	}

	export interface ImageCompressionResult {
		dataUrl: string;
		mimeType: string;
		width: number;
		height: number;
		originalBytes: number;
		compressedBytes: number;
	}

	export interface AudioCompressionOptions {
		/** Target sample rate in Hz (e.g. 44100, 22050, 16000, 11025, 8000) */
		targetSampleRate: number;
		/** PCM sample size in bits */
		bitsPerSample: 8 | 16;
		/** Output channels (1 = mono, 2 = stereo) */
		channels: 1 | 2;
		/** Output gain multiplier */
		gain?: number;
	}

	export interface DecodedPcmAudio {
		sampleRate: number;
		bitsPerSample: number;
		channels: number;
		samples: Float32Array;
	}

	export interface AudioCompressionResult {
		dataUrl: string;
		mimeType: string;
		sampleRate: number;
		bitsPerSample: 8 | 16;
		channels: 1 | 2;
		bitrateKbps: number;
		originalBytes: number;
		compressedBytes: number;
	}
}
