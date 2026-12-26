import test from "node:test";
import assert from "node:assert/strict";
import { MediaCompression } from "./MediaCompression";

test("quantizeRgbaBuffer downscales dimensions and reduces RGB bit depth", () => {
	const src = new Uint8ClampedArray(8 * 8 * 4);
	for (let i = 0; i < 64; i++) {
		src[i * 4] = 123;
		src[i * 4 + 1] = 201;
		src[i * 4 + 2] = 44;
		src[i * 4 + 3] = 255;
	}
	const out = MediaCompression.quantizeRgbaBuffer(src, 8, 8, 0.5, 4);
	assert.equal(out.width, 4);
	assert.equal(out.height, 4);
	assert.equal(out.rgba.length, 4 * 4 * 4);
	// 4-bit quantization snaps to multiples of 255/15 (=17)
	assert.equal(out.rgba[0] % 17, 0);
	assert.equal(out.rgba[1] % 17, 0);
	assert.equal(out.rgba[3], 255);
});

test("compressDecodedPcm shrinks WAV sample rate, channels, and bit depth accurately", () => {
	const srcRate = 44100;
	const frames = 441;
	const stereo = new Float32Array(frames * 2);
	for (let i = 0; i < frames; i++) {
		const s = Math.sin((i / frames) * Math.PI * 2) * 0.8;
		stereo[i * 2] = s;
		stereo[i * 2 + 1] = s * 0.5;
	}
	const originalWav = MediaCompression.encodeWavPcm(stereo, srcRate, 2, 16);
	const parsed = MediaCompression.parseWavPcm(originalWav);
	assert.ok(parsed);
	assert.equal(parsed.channels, 2);
	assert.equal(parsed.sampleRate, 44100);

	const compressed = MediaCompression.compressDecodedPcm(parsed, {
		targetSampleRate: 11025,
		bitsPerSample: 8,
		channels: 1,
	});
	assert.ok(compressed.wavBytes.length < originalWav.length * 0.25);
	assert.equal(compressed.bitrateKbps, Math.round((11025 * 1 * 8) / 1000));

	const reparsed = MediaCompression.parseWavPcm(compressed.wavBytes);
	assert.ok(reparsed);
	assert.equal(reparsed.sampleRate, 11025);
	assert.equal(reparsed.bitsPerSample, 8);
	assert.equal(reparsed.channels, 1);
});
