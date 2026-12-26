const STORAGE_KEY = "samsoft.bitmapPixelFont.ttf.v1";

// Crisp 5x7 monospaced pixel-bitmap patterns for ASCII 32..126.
// Each row is 5 bits (MSB on left = x=0..4), top row y=6 down to baseline y=0.
const GLYPH_BITMAPS: Record<string, string[]> = {
	" ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
	"!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
	"\"": ["01010", "01010", "01010", "00000", "00000", "00000", "00000"],
	"#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
	"$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
	"%": ["11000", "11001", "00010", "00100", "01000", "10011", "00011"],
	"&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
	"'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
	"(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
	")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
	"*": ["00000", "00100", "10101", "01110", "10101", "00100", "00000"],
	"+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
	",": ["00000", "00000", "00000", "00000", "00000", "00100", "01000"],
	"-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
	".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
	"/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
	"0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
	"1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
	"2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
	"3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
	"4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
	"5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
	"6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
	"7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
	"8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
	"9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
	":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
	";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
	"<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
	"=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
	">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
	"?": ["01110", "10001", "00010", "00100", "00100", "00000", "00100"],
	"@": ["01110", "10001", "10111", "10101", "10111", "10000", "01110"],
	"A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
	"B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
	"C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
	"D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
	"E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
	"F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
	"G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
	"H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
	"I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
	"J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
	"K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
	"L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
	"M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
	"N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
	"O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
	"P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
	"Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
	"R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
	"S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
	"T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
	"U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
	"V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
	"W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
	"X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
	"Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
	"Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
	"[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
	"\\": ["10000", "01000", "01000", "00100", "00010", "00010", "00001"],
	"]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
	"^": ["00100", "01010", "10001", "00000", "00000", "00000", "00000"],
	"_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
	"`": ["01000", "00100", "00010", "00000", "00000", "00000", "00000"],
	"a": ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
	"b": ["10000", "10000", "10110", "11001", "10001", "10001", "11110"],
	"c": ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
	"d": ["00001", "00001", "01101", "10011", "10001", "10001", "01111"],
	"e": ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
	"f": ["00110", "01001", "01000", "11100", "01000", "01000", "01000"],
	"g": ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
	"h": ["10000", "10000", "10110", "11001", "10001", "10001", "10001"],
	"i": ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
	"j": ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
	"k": ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
	"l": ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
	"m": ["00000", "00000", "11010", "10101", "10101", "10001", "10001"],
	"n": ["00000", "00000", "10110", "11001", "10001", "10001", "10001"],
	"o": ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
	"p": ["00000", "11110", "10001", "10001", "11110", "10000", "10000"],
	"q": ["00000", "01101", "10011", "10001", "01111", "00001", "00001"],
	"r": ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
	"s": ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
	"t": ["01000", "01000", "11100", "01000", "01000", "01001", "00110"],
	"u": ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
	"v": ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
	"w": ["00000", "00000", "10001", "10001", "10101", "10101", "01010"],
	"x": ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
	"y": ["00000", "10001", "10001", "01111", "00001", "00001", "01110"],
	"z": ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
	"{": ["00010", "00100", "00100", "01000", "00100", "00100", "00010"],
	"|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
	"}": ["01000", "00100", "00100", "00010", "00100", "00100", "01000"],
	"~": ["00000", "00000", "01001", "10110", "00000", "00000", "00000"],
};

const DESCENDER_CHARS = new Set<string>(['g', 'j', 'p', 'q', 'y']);

interface PixelRect {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

class BinaryWriter {
	private buf: number[] = [];

	public u8(v: number): void {
		this.buf.push(v & 0xff);
	}

	public u16(v: number): void {
		this.buf.push((v >>> 8) & 0xff, v & 0xff);
	}

	public i16(v: number): void {
		this.u16(v < 0 ? 0x10000 + v : v);
	}

	public u32(v: number): void {
		this.buf.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
	}

	public ascii(str: string): void {
		for (let i = 0; i < str.length; i++) {
			this.u8(str.charCodeAt(i));
		}
	}

	public utf16be(str: string): void {
		for (let i = 0; i < str.length; i++) {
			this.u16(str.charCodeAt(i));
		}
	}

	public zeros(count: number): void {
		for (let i = 0; i < count; i++) {
			this.buf.push(0);
		}
	}

	public pad4(): void {
		while (this.buf.length % 4 !== 0) {
			this.buf.push(0);
		}
	}

	public bytes(arr: Uint8Array): void {
		for (let i = 0; i < arr.length; i++) {
			this.buf.push(arr[i]);
		}
	}

	public toUint8Array(): Uint8Array {
		return new Uint8Array(this.buf);
	}
}

export class BitmapPixelFont {
	private static installed: boolean = false;
	private static cachedBytes: Uint8Array | null = null;

	public static buildTrueTypeBytes(): Uint8Array {
		if (BitmapPixelFont.cachedBytes) {
			return BitmapPixelFont.cachedBytes;
		}
		const unitsPerEm = 512;
		const px = 64;
		const ascender = 448;
		const descender = -64;
		const lineGap = 64;

		// Glyph 0 = .notdef, then ASCII 32..126
		const glyphChars: string[] = ["\u0000"];
		for (let code = 32; code <= 126; code++) {
			glyphChars.push(String.fromCharCode(code));
		}

		const glyphRectsList: PixelRect[][] = [];
		const advanceWidths: number[] = [];
		const leftSideBearings: number[] = [];
		let maxPoints = 0;
		let maxContours = 0;
		let globalXMin = 0;
		let globalYMin = descender;
		let globalXMax = 384;
		let globalYMax = ascender;

		for (let gi = 0; gi < glyphChars.length; gi++) {
			const ch = glyphChars[gi];
			let rects: PixelRect[] = [];
			if (gi === 0) {
				// Hollow 5x7 notdef rectangle
				rects = [
					{ x0: 0, y0: 0, x1: 5 * px, y1: px },
					{ x0: 0, y0: 6 * px, x1: 5 * px, y1: 7 * px },
					{ x0: 0, y0: px, x1: px, y1: 6 * px },
					{ x0: 4 * px, y0: px, x1: 5 * px, y1: 6 * px },
				];
			} else {
				const rows = GLYPH_BITMAPS[ch] ?? GLYPH_BITMAPS[" "];
				const yShift = DESCENDER_CHARS.has(ch) ? -1 : 0;
				for (let r = 0; r < rows.length; r++) {
					const row = rows[r];
					const yBot = (6 - r + yShift) * px;
					const yTop = yBot + px;
					let c = 0;
					while (c < row.length) {
						if (row[c] === '1') {
							const startC = c;
							while (c < row.length && row[c] === '1') {
								c++;
							}
							rects.push({
								x0: startC * px,
								y0: yBot,
								x1: c * px,
								y1: yTop,
							});
						} else {
							c++;
						}
					}
				}
			}

			// Tight kerning: compute visual right edge for proportional-crisp readability
			let minX = 320;
			let maxX = 0;
			let minY = ascender;
			let maxY = descender;
			for (const rect of rects) {
				if (rect.x0 < minX) minX = rect.x0;
				if (rect.x1 > maxX) maxX = rect.x1;
				if (rect.y0 < minY) minY = rect.y0;
				if (rect.y1 > maxY) maxY = rect.y1;
			}
			if (rects.length === 0) {
				minX = 0;
				maxX = 0;
				minY = 0;
				maxY = 0;
			} else {
				// Shift glyph flush to lsb=0 and give kerned advanceWidth = width + 1px spacing
				for (const rect of rects) {
					rect.x0 -= minX;
					rect.x1 -= minX;
				}
				maxX -= minX;
				minX = 0;
			}

			const adv = rects.length === 0 ? 3 * px : maxX + px;
			advanceWidths.push(adv);
			leftSideBearings.push(0);
			glyphRectsList.push(rects);

			if (rects.length > maxContours) maxContours = rects.length;
			if (rects.length * 4 > maxPoints) maxPoints = rects.length * 4;
			if (maxX > globalXMax) globalXMax = maxX;
			if (minY < globalYMin) globalYMin = minY;
			if (maxY > globalYMax) globalYMax = maxY;
		}

		// Build glyf & loca
		const glyfWriter = new BinaryWriter();
		const locaOffsets: number[] = [];
		for (let gi = 0; gi < glyphRectsList.length; gi++) {
			const rects = glyphRectsList[gi];
			const startOffset = glyfWriter.toUint8Array().length;
			locaOffsets.push(startOffset);
			if (rects.length === 0) {
				continue;
			}
			let xMin = rects[0].x0;
			let yMin = rects[0].y0;
			let xMax = rects[0].x1;
			let yMax = rects[0].y1;
			for (const r of rects) {
				if (r.x0 < xMin) xMin = r.x0;
				if (r.y0 < yMin) yMin = r.y0;
				if (r.x1 > xMax) xMax = r.x1;
				if (r.y1 > yMax) yMax = r.y1;
			}
			glyfWriter.i16(rects.length);
			glyfWriter.i16(xMin);
			glyfWriter.i16(yMin);
			glyfWriter.i16(xMax);
			glyfWriter.i16(yMax);
			for (let c = 0; c < rects.length; c++) {
				glyfWriter.u16(c * 4 + 3);
			}
			glyfWriter.u16(0); // instructionLength

			const pts: Array<{ x: number; y: number }> = [];
			for (const r of rects) {
				// Clockwise winding in Y-up TrueType coords
				pts.push({ x: r.x0, y: r.y0 });
				pts.push({ x: r.x0, y: r.y1 });
				pts.push({ x: r.x1, y: r.y1 });
				pts.push({ x: r.x1, y: r.y0 });
			}
			for (let p = 0; p < pts.length; p++) {
				glyfWriter.u8(0x01); // on-curve, 16-bit x & y deltas
			}
			let prevX = 0;
			for (let p = 0; p < pts.length; p++) {
				glyfWriter.i16(pts[p].x - prevX);
				prevX = pts[p].x;
			}
			let prevY = 0;
			for (let p = 0; p < pts.length; p++) {
				glyfWriter.i16(pts[p].y - prevY);
				prevY = pts[p].y;
			}
			glyfWriter.pad4();
		}
		locaOffsets.push(glyfWriter.toUint8Array().length);
		const glyfBytes = glyfWriter.toUint8Array();

		const locaWriter = new BinaryWriter();
		for (const off of locaOffsets) {
			locaWriter.u32(off);
		}
		const locaBytes = locaWriter.toUint8Array();

		const hmtxWriter = new BinaryWriter();
		for (let gi = 0; gi < glyphChars.length; gi++) {
			hmtxWriter.u16(advanceWidths[gi]);
			hmtxWriter.i16(leftSideBearings[gi]);
		}
		const hmtxBytes = hmtxWriter.toUint8Array();

		const maxpWriter = new BinaryWriter();
		maxpWriter.u32(0x00010000);
		maxpWriter.u16(glyphChars.length);
		maxpWriter.u16(maxPoints);
		maxpWriter.u16(maxContours);
		maxpWriter.zeros(22);
		const maxpBytes = maxpWriter.toUint8Array();

		const hheaWriter = new BinaryWriter();
		hheaWriter.u32(0x00010000);
		hheaWriter.i16(ascender);
		hheaWriter.i16(descender);
		hheaWriter.i16(lineGap);
		hheaWriter.u16(384);
		hheaWriter.i16(0);
		hheaWriter.i16(0);
		hheaWriter.i16(globalXMax);
		hheaWriter.i16(1);
		hheaWriter.i16(0);
		hheaWriter.i16(0);
		hheaWriter.zeros(8);
		hheaWriter.i16(0);
		hheaWriter.u16(glyphChars.length);
		const hheaBytes = hheaWriter.toUint8Array();

		const os2Writer = new BinaryWriter();
		os2Writer.u16(3); // version 3
		os2Writer.i16(320); // xAvgCharWidth
		os2Writer.u16(400); // usWeightClass
		os2Writer.u16(5); // usWidthClass
		os2Writer.u16(0); // fsType
		os2Writer.i16(256); os2Writer.i16(256); os2Writer.i16(0); os2Writer.i16(192);
		os2Writer.i16(256); os2Writer.i16(256); os2Writer.i16(0); os2Writer.i16(256);
		os2Writer.i16(32); os2Writer.i16(192);
		os2Writer.i16(0x080a); // sFamilyClass (sans)
		os2Writer.bytes(new Uint8Array([2, 11, 5, 3, 2, 2, 2, 2, 2, 4])); // panose
		os2Writer.u32(1); os2Writer.u32(0); os2Writer.u32(0); os2Writer.u32(0);
		os2Writer.ascii("SMFT");
		os2Writer.u16(0x0040); // regular
		os2Writer.u16(32);
		os2Writer.u16(126);
		os2Writer.i16(ascender);
		os2Writer.i16(descender);
		os2Writer.i16(lineGap);
		os2Writer.u16(ascender);
		os2Writer.u16(Math.abs(descender));
		os2Writer.u32(1);
		os2Writer.u32(0);
		os2Writer.i16(320);
		os2Writer.i16(ascender);
		os2Writer.u16(0);
		os2Writer.u16(32);
		os2Writer.u16(0);
		const os2Bytes = os2Writer.toUint8Array();

		// cmap format 4
		const cmapWriter = new BinaryWriter();
		cmapWriter.u16(0); // version
		cmapWriter.u16(1); // numTables
		cmapWriter.u16(3); // platformID Windows
		cmapWriter.u16(1); // encodingID Unicode BMP
		cmapWriter.u32(12); // offset
		// Format 4 subtable (32 bytes)
		cmapWriter.u16(4);
		cmapWriter.u16(32);
		cmapWriter.u16(0);
		cmapWriter.u16(4); // segCountX2 = 2 * 2
		cmapWriter.u16(4); // searchRange
		cmapWriter.u16(1); // entrySelector
		cmapWriter.u16(0); // rangeShift
		cmapWriter.u16(126); cmapWriter.u16(0xffff); // endCode
		cmapWriter.u16(0); // reservedPad
		cmapWriter.u16(32); cmapWriter.u16(0xffff); // startCode
		cmapWriter.u16((1 - 32) & 0xffff); cmapWriter.u16(1); // idDelta
		cmapWriter.u16(0); cmapWriter.u16(0); // idRangeOffset
		const cmapBytes = cmapWriter.toUint8Array();

		// name table
		const records: Array<{ id: number; text: string }> = [
			{ id: 1, text: "SamsoftPixel" },
			{ id: 2, text: "Regular" },
			{ id: 3, text: "SamsoftPixel-Regular" },
			{ id: 4, text: "SamsoftPixel Regular" },
			{ id: 5, text: "Version 1.0" },
			{ id: 6, text: "SamsoftPixel-Regular" },
		];
		const strWriter = new BinaryWriter();
		const nameRecMeta: Array<{ id: number; len: number; off: number }> = [];
		for (const rec of records) {
			const off = strWriter.toUint8Array().length;
			strWriter.utf16be(rec.text);
			nameRecMeta.push({ id: rec.id, len: rec.text.length * 2, off });
		}
		const nameWriter = new BinaryWriter();
		nameWriter.u16(0); // format
		nameWriter.u16(nameRecMeta.length);
		nameWriter.u16(6 + nameRecMeta.length * 12);
		for (const rec of nameRecMeta) {
			nameWriter.u16(3); // Windows
			nameWriter.u16(1); // Unicode BMP
			nameWriter.u16(0x0409); // en-US
			nameWriter.u16(rec.id);
			nameWriter.u16(rec.len);
			nameWriter.u16(rec.off);
		}
		nameWriter.bytes(strWriter.toUint8Array());
		const nameBytes = nameWriter.toUint8Array();

		// post table (format 3.0)
		const postWriter = new BinaryWriter();
		postWriter.u32(0x00030000);
		postWriter.u32(0); // italicAngle
		postWriter.i16(-64);
		postWriter.i16(64);
		postWriter.u32(0);
		postWriter.zeros(16);
		const postBytes = postWriter.toUint8Array();

		// head table (54 bytes; checkSumAdjustment patched below)
		const headWriter = new BinaryWriter();
		headWriter.u32(0x00010000);
		headWriter.u32(0x00010000);
		headWriter.u32(0); // checkSumAdjustment placeholder
		headWriter.u32(0x5f0f3cf5);
		headWriter.u16(0x0003);
		headWriter.u16(unitsPerEm);
		headWriter.zeros(16);
		headWriter.i16(globalXMin);
		headWriter.i16(globalYMin);
		headWriter.i16(globalXMax);
		headWriter.i16(globalYMax);
		headWriter.u16(0);
		headWriter.u16(8);
		headWriter.i16(2);
		headWriter.i16(1); // long loca offsets
		headWriter.i16(0);
		const headBytes = headWriter.toUint8Array();

		const tables: Array<{ tag: string; data: Uint8Array }> = [
			{ tag: "OS/2", data: os2Bytes },
			{ tag: "cmap", data: cmapBytes },
			{ tag: "glyf", data: glyfBytes },
			{ tag: "head", data: headBytes },
			{ tag: "hhea", data: hheaBytes },
			{ tag: "hmtx", data: hmtxBytes },
			{ tag: "loca", data: locaBytes },
			{ tag: "maxp", data: maxpBytes },
			{ tag: "name", data: nameBytes },
			{ tag: "post", data: postBytes },
		];
		tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

		const numTables = tables.length;
		const headerSize = 12 + numTables * 16;
		let offset = headerSize;
		const paddedTables: Array<{ tag: string; padded: Uint8Array; origLen: number; checksum: number; offset: number }> = [];
		let headIndex = -1;

		for (let i = 0; i < tables.length; i++) {
			const t = tables[i];
			if (t.tag === "head") headIndex = i;
			const paddedLen = (t.data.length + 3) & ~3;
			const padded = new Uint8Array(paddedLen);
			padded.set(t.data, 0);
			paddedTables.push({
				tag: t.tag,
				padded,
				origLen: t.data.length,
				checksum: BitmapPixelFont.calcTableChecksum(padded),
				offset,
			});
			offset += paddedLen;
		}

		const out = new Uint8Array(offset);
		const view = new DataView(out.buffer);
		view.setUint32(0, 0x00010000);
		view.setUint16(4, numTables);
		const maxPow2 = 8; // <= 10
		view.setUint16(6, maxPow2 * 16);
		view.setUint16(8, 3);
		view.setUint16(10, numTables * 16 - maxPow2 * 16);

		let dirPos = 12;
		for (const t of paddedTables) {
			for (let c = 0; c < 4; c++) {
				out[dirPos + c] = t.tag.charCodeAt(c);
			}
			view.setUint32(dirPos + 4, t.checksum);
			view.setUint32(dirPos + 8, t.offset);
			view.setUint32(dirPos + 12, t.origLen);
			out.set(t.padded, t.offset);
			dirPos += 16;
		}

		if (headIndex >= 0) {
			const wholeChecksum = BitmapPixelFont.calcTableChecksum(out);
			const adjustment = (0xb1b0afba - wholeChecksum) >>> 0;
			view.setUint32(paddedTables[headIndex].offset + 8, adjustment);
		}

		BitmapPixelFont.cachedBytes = out;
		return out;
	}

	public static getOrCreatePersistedFontBytes(): Uint8Array {
		try {
			if (typeof localStorage !== "undefined") {
				const raw = localStorage.getItem(STORAGE_KEY);
				if (raw && raw.length > 64) {
					const binary = atob(raw);
					const bytes = new Uint8Array(binary.length);
					for (let i = 0; i < binary.length; i++) {
						bytes[i] = binary.charCodeAt(i);
					}
					if (bytes.length > 100) {
						return bytes;
					}
				}
			}
		} catch {
			// Ignore storage read errors
		}
		const generated = BitmapPixelFont.buildTrueTypeBytes();
		try {
			if (typeof localStorage !== "undefined") {
				let bin = "";
				for (let i = 0; i < generated.length; i++) {
					bin += String.fromCharCode(generated[i]);
				}
				localStorage.setItem(STORAGE_KEY, btoa(bin));
			}
		} catch {
			// Ignore storage quota errors
		}
		return generated;
	}

	public static async ensureInstalled(): Promise<boolean> {
		if (BitmapPixelFont.installed) {
			return true;
		}
		if (typeof document === "undefined" || typeof FontFace === "undefined") {
			return false;
		}
		try {
			const bytes = BitmapPixelFont.getOrCreatePersistedFontBytes();
			const copy = new Uint8Array(bytes.byteLength);
			copy.set(bytes);
			const face = new FontFace("SamsoftPixel", copy.buffer, {
				style: "normal",
				weight: "400",
			});
			await face.load();
			document.fonts.add(face);
			BitmapPixelFont.installed = true;
			return true;
		} catch {
			return false;
		}
	}

	private static calcTableChecksum(bytes: Uint8Array): number {
		let sum = 0;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		for (let i = 0; i + 3 < bytes.byteLength; i += 4) {
			sum = (sum + view.getUint32(i)) >>> 0;
		}
		return sum >>> 0;
	}
}

