import { MediaCompressionTypes } from "./MediaCompressionTypes";

function quantizeChannelValue(v: number, bits: 4 | 5 | 6 | 8): number {
	if (bits >= 8) return v;
	const levels = (1 << bits) - 1;
	const q = Math.round((v / 255) * levels);
	return Math.max(0, Math.min(255, Math.round((q / levels) * 255)));
}

function estimateDataUrlBytes(dataUrl: string): number {
	const comma = dataUrl.indexOf(",");
	if (comma === -1) return dataUrl.length;
	const header = dataUrl.slice(0, comma);
	const body = dataUrl.slice(comma + 1);
	if (header.includes(";base64")) {
		const pad = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
		return Math.max(0, Math.floor((body.length * 3) / 4) - pad);
	}
	return body.length;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
	const comma = dataUrl.indexOf(",");
	const body = comma === -1 ? dataUrl : dataUrl.slice(comma + 1);
	const bin = atob(body);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

function uint8ArrayToDataUrl(bytes: Uint8Array, mimeType: string): string {
	let bin = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		const sub = bytes.subarray(i, Math.min(i + chunk, bytes.length));
		bin += String.fromCharCode(...sub);
	}
	return `data:${mimeType};base64,${btoa(bin)}`;
}

export const MediaCompression = {
	estimateDataUrlBytes,

	/**
	 * Pure RGBA buffer downscaler + color-space bit depth reducer.
	 * Works in both headless unit tests and browser canvases.
	 */
	quantizeRgbaBuffer(
		rgba: Uint8ClampedArray,
		srcWidth: number,
		srcHeight: number,
		scaleFactor: number,
		colorBitsPerChannel: 4 | 5 | 6 | 8,
		maxDimension = 2048,
	): { rgba: Uint8ClampedArray; width: number; height: number } {
		const safeScale = Math.max(0.05, Math.min(1, scaleFactor));
		let dstW = Math.max(1, Math.round(srcWidth * safeScale));
		let dstH = Math.max(1, Math.round(srcHeight * safeScale));
		if (maxDimension > 0 && (dstW > maxDimension || dstH > maxDimension)) {
			const cap = maxDimension / Math.max(dstW, dstH);
			dstW = Math.max(1, Math.round(dstW * cap));
			dstH = Math.max(1, Math.round(dstH * cap));
		}

		const out = new Uint8ClampedArray(dstW * dstH * 4);
		for (let y = 0; y < dstH; y++) {
			const sy = Math.min(srcHeight - 1, Math.floor((y / dstH) * srcHeight));
			for (let x = 0; x < dstW; x++) {
				const sx = Math.min(srcWidth - 1, Math.floor((x / dstW) * srcWidth));
				const srcOff = (sy * srcWidth + sx) * 4;
				const dstOff = (y * dstW + x) * 4;
				out[dstOff] = quantizeChannelValue(rgba[srcOff], colorBitsPerChannel);
				out[dstOff + 1] = quantizeChannelValue(rgba[srcOff + 1], colorBitsPerChannel);
				out[dstOff + 2] = quantizeChannelValue(rgba[srcOff + 2], colorBitsPerChannel);
				out[dstOff + 3] = rgba[srcOff + 3];
			}
		}
		return { rgba: out, width: dstW, height: dstH };
	},

	async compressTextureDataUrl(
		dataUrl: string,
		options: MediaCompressionTypes.ImageCompressionOptions,
	): Promise<MediaCompressionTypes.ImageCompressionResult> {
		const originalBytes = estimateDataUrlBytes(dataUrl);
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error("Failed to load image for compression"));
			el.src = dataUrl;
		});

		const srcCanvas = document.createElement("canvas");
		srcCanvas.width = Math.max(1, img.naturalWidth || img.width || 64);
		srcCanvas.height = Math.max(1, img.naturalHeight || img.height || 64);
		const srcCtx = srcCanvas.getContext("2d");
		if (!srcCtx) {
			return {
				dataUrl,
				mimeType: options.format,
				width: srcCanvas.width,
				height: srcCanvas.height,
				originalBytes,
				compressedBytes: originalBytes,
			};
		}
		srcCtx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
		const srcImgData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
		const quantized = MediaCompression.quantizeRgbaBuffer(
			srcImgData.data,
			srcCanvas.width,
			srcCanvas.height,
			options.scaleFactor,
			options.colorBitsPerChannel,
			options.maxDimension ?? 2048,
		);

		const dstCanvas = document.createElement("canvas");
		dstCanvas.width = quantized.width;
		dstCanvas.height = quantized.height;
		const dstCtx = dstCanvas.getContext("2d");
		if (dstCtx) {
			const outImg = new ImageData(new Uint8ClampedArray(quantized.rgba), quantized.width, quantized.height);
			dstCtx.putImageData(outImg, 0, 0);
		}
		const quality = Math.max(0.1, Math.min(1, options.quality));
		let outUrl = dstCanvas.toDataURL(options.format, quality);
		let outMime: string = options.format;
		if (!outUrl.startsWith(`data:${options.format}`) && options.format === "image/webp") {
			outUrl = dstCanvas.toDataURL("image/png");
			outMime = "image/png";
		}
		return {
			dataUrl: outUrl,
			mimeType: outMime,
			width: quantized.width,
			height: quantized.height,
			originalBytes,
			compressedBytes: estimateDataUrlBytes(outUrl),
		};
	},

	parseWavPcm(bytes: Uint8Array): MediaCompressionTypes.DecodedPcmAudio | null {
		if (bytes.length < 44) return null;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const tag = (off: number) =>
			String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
		if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;

		let offset = 12;
		let channels = 1;
		let sampleRate = 44100;
		let bitsPerSample = 16;
		let audioFormat = 1;
		let dataStart = -1;
		let dataSize = 0;

		while (offset + 8 <= bytes.length) {
			const chunkId = tag(offset);
			const chunkSize = view.getUint32(offset + 4, true);
			const bodyOff = offset + 8;
			if (chunkId === "fmt " && chunkSize >= 16 && bodyOff + 16 <= bytes.length) {
				audioFormat = view.getUint16(bodyOff, true);
				channels = Math.max(1, view.getUint16(bodyOff + 2, true));
				sampleRate = Math.max(1000, view.getUint32(bodyOff + 4, true));
				bitsPerSample = view.getUint16(bodyOff + 14, true);
			} else if (chunkId === "data") {
				dataStart = bodyOff;
				dataSize = Math.min(chunkSize, bytes.length - bodyOff);
				break;
			}
			offset += 8 + chunkSize + (chunkSize % 2);
		}

		if (audioFormat !== 1 || dataStart < 0 || dataSize <= 0) return null;
		const bytesPerSample = Math.max(1, bitsPerSample >> 3);
		const totalSamples = Math.floor(dataSize / bytesPerSample);
		const samples = new Float32Array(totalSamples);

		for (let i = 0; i < totalSamples; i++) {
			const p = dataStart + i * bytesPerSample;
			if (bitsPerSample === 8) {
				samples[i] = (bytes[p] - 128) / 128;
			} else if (bitsPerSample === 16) {
				samples[i] = view.getInt16(p, true) / 32768;
			} else {
				return null;
			}
		}

		return { sampleRate, bitsPerSample, channels, samples };
	},

	encodeWavPcm(
		interleaved: Float32Array,
		sampleRate: number,
		channels: 1 | 2,
		bitsPerSample: 8 | 16,
	): Uint8Array {
		const bytesPerSample = bitsPerSample >> 3;
		const dataSize = interleaved.length * bytesPerSample;
		const out = new Uint8Array(44 + dataSize);
		const view = new DataView(out.buffer);
		const writeStr = (off: number, s: string) => {
			for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
		};

		writeStr(0, "RIFF");
		view.setUint32(4, 36 + dataSize, true);
		writeStr(8, "WAVE");
		writeStr(12, "fmt ");
		view.setUint32(16, 16, true);
		view.setUint16(20, 1, true);
		view.setUint16(22, channels, true);
		view.setUint32(24, sampleRate, true);
		view.setUint32(28, sampleRate * channels * bytesPerSample, true);
		view.setUint16(32, channels * bytesPerSample, true);
		view.setUint16(34, bitsPerSample, true);
		writeStr(36, "data");
		view.setUint32(40, dataSize, true);

		for (let i = 0; i < interleaved.length; i++) {
			const clamped = Math.max(-1, Math.min(1, interleaved[i]));
			if (bitsPerSample === 8) {
				out[44 + i] = Math.max(0, Math.min(255, Math.round(clamped * 127 + 128)));
			} else {
				view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
			}
		}
		return out;
	},

	compressDecodedPcm(
		decoded: MediaCompressionTypes.DecodedPcmAudio,
		options: MediaCompressionTypes.AudioCompressionOptions,
	): {
		wavBytes: Uint8Array;
		sampleRate: number;
		bitsPerSample: 8 | 16;
		channels: 1 | 2;
		bitrateKbps: number;
	} {
		const targetRate = Math.max(4000, Math.min(48000, Math.round(options.targetSampleRate)));
		const targetChannels: 1 | 2 = options.channels === 2 ? 2 : 1;
		const targetBits: 8 | 16 = options.bitsPerSample === 8 ? 8 : 16;
		const gain = options.gain ?? 1;

		const srcFrames = Math.max(1, Math.floor(decoded.samples.length / Math.max(1, decoded.channels)));
		const dstFrames = Math.max(1, Math.round((srcFrames * targetRate) / Math.max(1, decoded.sampleRate)));
		const outSamples = new Float32Array(dstFrames * targetChannels);

		const readFrameChannel = (frameIdx: number, ch: number): number => {
			const f = Math.max(0, Math.min(srcFrames - 1, frameIdx));
			if (decoded.channels === 1) {
				return decoded.samples[f] ?? 0;
			}
			if (ch === -1) {
				let sum = 0;
				for (let c = 0; c < decoded.channels; c++) {
					sum += decoded.samples[f * decoded.channels + c] ?? 0;
				}
				return sum / decoded.channels;
			}
			const mappedCh = Math.min(decoded.channels - 1, ch);
			return decoded.samples[f * decoded.channels + mappedCh] ?? 0;
		};

		for (let i = 0; i < dstFrames; i++) {
			const srcPos = dstFrames > 1 ? (i * (srcFrames - 1)) / (dstFrames - 1) : 0;
			const f0 = Math.floor(srcPos);
			const f1 = Math.min(srcFrames - 1, f0 + 1);
			const frac = srcPos - f0;

			if (targetChannels === 1) {
				const s0 = readFrameChannel(f0, -1);
				const s1 = readFrameChannel(f1, -1);
				outSamples[i] = (s0 + (s1 - s0) * frac) * gain;
			} else {
				for (let ch = 0; ch < 2; ch++) {
					const s0 = readFrameChannel(f0, ch);
					const s1 = readFrameChannel(f1, ch);
					outSamples[i * 2 + ch] = (s0 + (s1 - s0) * frac) * gain;
				}
			}
		}

		const wavBytes = MediaCompression.encodeWavPcm(outSamples, targetRate, targetChannels, targetBits);
		const bitrateKbps = Math.round((targetRate * targetChannels * targetBits) / 1000);
		return {
			wavBytes,
			sampleRate: targetRate,
			bitsPerSample: targetBits,
			channels: targetChannels,
			bitrateKbps,
		};
	},

	async compressAudioDataUrl(
		dataUrl: string,
		options: MediaCompressionTypes.AudioCompressionOptions,
	): Promise<MediaCompressionTypes.AudioCompressionResult> {
		const rawBytes = dataUrlToUint8Array(dataUrl);
		const originalBytes = rawBytes.length;

		let decoded = MediaCompression.parseWavPcm(rawBytes);
		if (!decoded && typeof AudioContext !== "undefined") {
			const ctx = new AudioContext();
			try {
				const copy = rawBytes.slice().buffer;
				const buf = await ctx.decodeAudioData(copy);
				const channels = Math.max(1, Math.min(2, buf.numberOfChannels));
				const interleaved = new Float32Array(buf.length * channels);
				for (let ch = 0; ch < channels; ch++) {
					const data = buf.getChannelData(ch);
					for (let i = 0; i < buf.length; i++) {
						interleaved[i * channels + ch] = data[i];
					}
				}
				decoded = {
					sampleRate: buf.sampleRate,
					bitsPerSample: 16,
					channels,
					samples: interleaved,
				};
			} finally {
				await ctx.close();
			}
		}

		if (!decoded) {
			throw new Error("Unsupported or unreadable audio format for PCM compression.");
		}

		const compressed = MediaCompression.compressDecodedPcm(decoded, options);
		const outUrl = uint8ArrayToDataUrl(compressed.wavBytes, "audio/wav");
		return {
			dataUrl: outUrl,
			mimeType: "audio/wav",
			sampleRate: compressed.sampleRate,
			bitsPerSample: compressed.bitsPerSample,
			channels: compressed.channels,
			bitrateKbps: compressed.bitrateKbps,
			originalBytes,
			compressedBytes: compressed.wavBytes.length,
		};
	},
};
