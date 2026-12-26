const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
	let c = i;
	for (let j = 0; j < 8; j++) {
		c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	}
	CRC32_TABLE[i] = c >>> 0;
}

export const Crc32Utils = {
	computeCrc32(bytes: Uint8Array): number {
		let crc = 0xffffffff;
		for (let i = 0; i < bytes.length; i++) {
			crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
		}
		return (crc ^ 0xffffffff) >>> 0;
	},

	computeCrc32Hex(bytes: Uint8Array): string {
		return Crc32Utils.computeCrc32(bytes).toString(16).padStart(8, "0");
	},

	verifyChecksums(
		entries: Record<string, Uint8Array>,
		expectedMap: Record<string, string>,
	): Array<{ path: string; expected: string; actual: string | null }> {
		const mismatches: Array<{ path: string; expected: string; actual: string | null }> = [];
		for (const [rawPath, expectedHex] of Object.entries(expectedMap)) {
			const clean = rawPath.replace(/^\/+/, "");
			const bytes = entries[clean];
			if (!bytes) {
				mismatches.push({ path: clean, expected: expectedHex, actual: null });
				continue;
			}
			const actual = Crc32Utils.computeCrc32Hex(bytes);
			if (actual.toLowerCase() !== expectedHex.trim().toLowerCase()) {
				mismatches.push({ path: clean, expected: expectedHex, actual });
			}
		}
		return mismatches;
	},
};
