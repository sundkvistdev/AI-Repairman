import test from "node:test";
import assert from "node:assert/strict";
import { BitmapPixelFont } from "./BitmapPixelFont";

test("BitmapPixelFont generates a valid SFNT TrueType binary", () => {
	const bytes = BitmapPixelFont.buildTrueTypeBytes();
	assert.ok(bytes.length > 500, "TTF bytes should contain full table payload");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	// SFNT version 1.0
	assert.equal(view.getUint32(0), 0x00010000);
	const numTables = view.getUint16(4);
	assert.equal(numTables, 10);

	// Verify tables are alphabetically sorted and checksumAdjustment is coherent
	const tags: string[] = [];
	let headOffset = -1;
	for (let i = 0; i < numTables; i++) {
		const off = 12 + i * 16;
		const tag = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
		tags.push(tag);
		if (tag === "head") {
			headOffset = view.getUint32(off + 8);
		}
	}
	assert.deepEqual(tags, [...tags].sort());
	assert.ok(headOffset > 0);
	assert.equal(view.getUint32(headOffset + 12), 0x5f0f3cf5); // TrueType magic number

	// Verify whole-file checksum == 0xB1B0AFBA
	let sum = 0;
	for (let i = 0; i + 3 < bytes.length; i += 4) {
		sum = (sum + view.getUint32(i)) >>> 0;
	}
	assert.equal(sum, 0xb1b0afba);
});

