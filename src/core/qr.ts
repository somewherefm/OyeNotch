/**
 * Self-contained, zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode,
 * Error Correction Level M, Versions 1–9, up to 180 UTF-8 bytes).
 *
 * Shared by Phase 5 (Dev Cockpit LAN QR share) and Phase 9 (Phone Bridge).
 */

export interface QrMatrix {
	version: number;
	size: number;
	/** Row-major boolean grid (`true` = dark module). */
	modules: boolean[];
}

interface VersionSpec {
	version: number;
	totalCodewords: number;
	ecPerBlock: number;
	/** [numBlocks, dataCodewordsPerBlock] groups for EC Level M. */
	groups: [number, number][];
	alignment: number[];
}

/** ISO/IEC 18004 Table 9 specs for Error Correction Level M, Versions 1–9. */
const SPECS: VersionSpec[] = [
	{ version: 1, totalCodewords: 26, ecPerBlock: 10, groups: [[1, 16]], alignment: [] },
	{ version: 2, totalCodewords: 44, ecPerBlock: 16, groups: [[1, 28]], alignment: [6, 18] },
	{ version: 3, totalCodewords: 70, ecPerBlock: 26, groups: [[1, 44]], alignment: [6, 22] },
	{ version: 4, totalCodewords: 100, ecPerBlock: 18, groups: [[2, 32]], alignment: [6, 26] },
	{ version: 5, totalCodewords: 134, ecPerBlock: 24, groups: [[2, 43]], alignment: [6, 30] },
	{ version: 6, totalCodewords: 172, ecPerBlock: 16, groups: [[4, 27]], alignment: [6, 34] },
	{ version: 7, totalCodewords: 196, ecPerBlock: 18, groups: [[4, 31]], alignment: [6, 22, 38] },
	{
		version: 8,
		totalCodewords: 242,
		ecPerBlock: 22,
		groups: [
			[2, 38],
			[2, 39],
		],
		alignment: [6, 24, 42],
	},
	{
		version: 9,
		totalCodewords: 292,
		ecPerBlock: 22,
		groups: [
			[3, 36],
			[2, 37],
		],
		alignment: [6, 26, 46],
	},
];

/** Maximum UTF-8 byte length supported by Version 9 EC Level M (180 bytes). */
export const MAX_QR_BYTES = 180;

// --- GF(256) arithmetic (primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 = 0x11d) ---

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
	let x = 1;
	for (let i = 0; i < 255; i++) {
		GF_EXP[i] = x;
		GF_LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) {
		GF_EXP[i] = GF_EXP[i - 255];
	}
})();

export function gfMul(a: number, b: number): number {
	if (a === 0 || b === 0) return 0;
	return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
	let poly = new Uint8Array([1]);
	for (let i = 0; i < degree; i++) {
		const next = new Uint8Array(poly.length + 1);
		const factor = GF_EXP[i];
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j];
			next[j + 1] ^= gfMul(poly[j], factor);
		}
		poly = next;
	}
	return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
	const gen = rsGenerator(ecCount);
	const rem = new Uint8Array(ecCount);
	for (let i = 0; i < data.length; i++) {
		const factor = data[i] ^ rem[0];
		rem.copyWithin(0, 1);
		rem[ecCount - 1] = 0;
		for (let j = 0; j < ecCount; j++) {
			rem[j] ^= gfMul(gen[j + 1], factor);
		}
	}
	return rem;
}

function totalDataCodewords(spec: VersionSpec): number {
	return spec.groups.reduce((sum, [count, size]) => sum + count * size, 0);
}

function pickSpec(byteLength: number): VersionSpec {
	// Byte mode header for V1–V9 is 4 mode bits + 8 length bits = 12 bits (2 bytes overhead max).
	const neededBits = 4 + 8 + byteLength * 8;
	const spec = SPECS.find((s) => totalDataCodewords(s) * 8 >= neededBits);
	if (!spec) {
		throw new Error(`QR payload too long (${byteLength} bytes; max ${MAX_QR_BYTES})`);
	}
	return spec;
}

function buildDataCodewords(bytes: Uint8Array, dataCapacity: number): Uint8Array {
	const bits: number[] = [];
	const push = (val: number, len: number) => {
		for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
	};

	// Mode 0100 (Byte), 8-bit character count (valid for V1–V9).
	push(0b0100, 4);
	push(bytes.length, 8);
	for (const b of bytes) push(b, 8);

	const maxBits = dataCapacity * 8;
	const termLen = Math.min(4, maxBits - bits.length);
	for (let i = 0; i < termLen; i++) bits.push(0);
	while (bits.length % 8 !== 0) bits.push(0);

	const out = new Uint8Array(dataCapacity);
	let offset = 0;
	for (let i = 0; i < bits.length; i += 8) {
		let byte = 0;
		for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
		out[offset++] = byte;
	}
	let padToggle = 0;
	while (offset < dataCapacity) {
		out[offset++] = padToggle === 0 ? 0xec : 0x11;
		padToggle ^= 1;
	}
	return out;
}

function interleaveCodewords(data: Uint8Array, spec: VersionSpec): Uint8Array {
	const dataBlocks: Uint8Array[] = [];
	const ecBlocks: Uint8Array[] = [];
	let offset = 0;
	for (const [count, len] of spec.groups) {
		for (let i = 0; i < count; i++) {
			const block = data.slice(offset, offset + len);
			offset += len;
			dataBlocks.push(block);
			ecBlocks.push(rsRemainder(block, spec.ecPerBlock));
		}
	}

	const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
	const out = new Uint8Array(spec.totalCodewords);
	let pos = 0;
	for (let i = 0; i < maxDataLen; i++) {
		for (const block of dataBlocks) {
			if (i < block.length) out[pos++] = block[i];
		}
	}
	for (let i = 0; i < spec.ecPerBlock; i++) {
		for (const block of ecBlocks) {
			out[pos++] = block[i];
		}
	}
	return out;
}

// --- Matrix construction & masking ---

function formatBits(mask: number): number {
	// EC Level M = 0b00, 3-bit mask.
	const data = (0b00 << 3) | (mask & 0b111);
	let rem = data << 10;
	for (let i = 4; i >= 0; i--) {
		if (rem & (1 << (i + 10))) {
			rem ^= 0x537 << i;
		}
	}
	return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
	let rem = version << 12;
	for (let i = 5; i >= 0; i--) {
		if (rem & (1 << (i + 12))) {
			rem ^= 0x1f25 << i;
		}
	}
	return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
	switch (mask) {
		case 0:
			return (r + c) % 2 === 0;
		case 1:
			return r % 2 === 0;
		case 2:
			return c % 3 === 0;
		case 3:
			return (r + c) % 3 === 0;
		case 4:
			return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
		case 5:
			return ((r * c) % 2) + ((r * c) % 3) === 0;
		case 6:
			return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
		case 7:
			return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
		default:
			return false;
	}
}

function buildBaseMatrix(spec: VersionSpec): { size: number; modules: boolean[]; isFn: boolean[] } {
	const size = spec.version * 4 + 17;
	const modules = new Array<boolean>(size * size).fill(false);
	const isFn = new Array<boolean>(size * size).fill(false);

	const setFn = (r: number, c: number, dark: boolean) => {
		if (r < 0 || r >= size || c < 0 || c >= size) return;
		const idx = r * size + c;
		modules[idx] = dark;
		isFn[idx] = true;
	};

	const drawFinder = (top: number, left: number) => {
		for (let dr = -1; dr <= 7; dr++) {
			for (let dc = -1; dc <= 7; dc++) {
				const r = top + dr;
				const c = left + dc;
				if (r < 0 || r >= size || c < 0 || c >= size) continue;
				const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
				const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
				const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
				setFn(r, c, inOuter && (onBorder || inCenter));
			}
		}
	};

	drawFinder(0, 0);
	drawFinder(0, size - 7);
	drawFinder(size - 7, 0);

	// Timing patterns.
	for (let i = 8; i < size - 8; i++) {
		setFn(6, i, i % 2 === 0);
		setFn(i, 6, i % 2 === 0);
	}

	// Alignment patterns (skipping centers that overlap the 3 finders).
	const pts = spec.alignment;
	for (const cr of pts) {
		for (const cc of pts) {
			const overlapsFinder = (cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8);
			if (overlapsFinder) continue;
			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++) {
					const dist = Math.max(Math.abs(dr), Math.abs(dc));
					setFn(cr + dr, cc + dc, dist === 0 || dist === 2);
				}
			}
		}
	}

	// Reserve format info cells and fixed dark module.
	for (let i = 0; i <= 8; i++) {
		if (i !== 6) {
			setFn(8, i, false);
			setFn(i, 8, false);
		}
	}
	for (let i = size - 8; i < size; i++) {
		setFn(8, i, false);
		setFn(i, 8, false);
	}
	setFn(size - 8, 8, true);

	// Version info blocks (Versions 7–9).
	if (spec.version >= 7) {
		const vBits = versionBits(spec.version);
		for (let i = 0; i < 18; i++) {
			const dark = ((vBits >>> i) & 1) === 1;
			const a = Math.floor(i / 3);
			const b = size - 11 + (i % 3);
			setFn(b, a, dark);
			setFn(a, b, dark);
		}
	}

	return { size, modules, isFn };
}

function writeFormat(size: number, modules: boolean[], mask: number) {
	const bits = formatBits(mask);
	const set = (r: number, c: number, bitIndex: number) => {
		modules[r * size + c] = ((bits >>> bitIndex) & 1) === 1;
	};
	// Copy 1 (top-left).
	const c1: [number, number][] = [
		[8, 0],
		[8, 1],
		[8, 2],
		[8, 3],
		[8, 4],
		[8, 5],
		[8, 7],
		[8, 8],
		[7, 8],
		[5, 8],
		[4, 8],
		[3, 8],
		[2, 8],
		[1, 8],
		[0, 8],
	];
	for (let i = 0; i < 15; i++) {
		const [r, c] = c1[i];
		set(r, c, 14 - i);
	}
	// Copy 2 (bottom-left + top-right).
	for (let i = 0; i < 7; i++) {
		set(size - 1 - i, 8, 14 - i);
	}
	for (let i = 0; i < 8; i++) {
		set(8, size - 8 + i, 7 - i);
	}
}

function placeCodewords(size: number, modules: boolean[], isFn: boolean[], codewords: Uint8Array) {
	let bitIndex = 0;
	const totalBits = codewords.length * 8;
	let upward = true;

	for (let col = size - 1; col >= 1; col -= 2) {
		if (col === 6) col = 5;
		for (let step = 0; step < size; step++) {
			const r = upward ? size - 1 - step : step;
			for (let dx = 0; dx < 2; dx++) {
				const c = col - dx;
				const idx = r * size + c;
				if (isFn[idx]) continue;
				const dark = bitIndex < totalBits ? ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1 : false;
				modules[idx] = dark;
				bitIndex++;
			}
		}
		upward = !upward;
	}
}

/** ISO/IEC 18004 Section 7.8.3.1 penalty score (lower is better). */
function penaltyScore(size: number, modules: boolean[]): number {
	let score = 0;
	const at = (r: number, c: number) => modules[r * size + c];

	// Rule 1: adjacent runs of 5+ same-color modules in rows and columns.
	for (let r = 0; r < size; r++) {
		let rowRun = 1;
		let colRun = 1;
		for (let c = 1; c < size; c++) {
			if (at(r, c) === at(r, c - 1)) rowRun++;
			else {
				if (rowRun >= 5) score += 3 + (rowRun - 5);
				rowRun = 1;
			}
			if (at(c, r) === at(c - 1, r)) colRun++;
			else {
				if (colRun >= 5) score += 3 + (colRun - 5);
				colRun = 1;
			}
		}
		if (rowRun >= 5) score += 3 + (rowRun - 5);
		if (colRun >= 5) score += 3 + (colRun - 5);
	}

	// Rule 2: 2x2 same-color blocks.
	for (let r = 0; r < size - 1; r++) {
		for (let c = 0; c < size - 1; c++) {
			const v = at(r, c);
			if (v === at(r, c + 1) && v === at(r + 1, c) && v === at(r + 1, c + 1)) {
				score += 3;
			}
		}
	}

	// Rule 3: finder-like 1:1:3:1:1 patterns flanked by 4 light modules.
	const matchPattern = (arr: boolean[], i: number) => {
		const p1 =
			arr[i] &&
			!arr[i + 1] &&
			arr[i + 2] &&
			arr[i + 3] &&
			arr[i + 4] &&
			!arr[i + 5] &&
			arr[i + 6] &&
			!arr[i + 7] &&
			!arr[i + 8] &&
			!arr[i + 9] &&
			!arr[i + 10];
		const p2 =
			!arr[i] &&
			!arr[i + 1] &&
			!arr[i + 2] &&
			!arr[i + 3] &&
			arr[i + 4] &&
			!arr[i + 5] &&
			arr[i + 6] &&
			arr[i + 7] &&
			arr[i + 8] &&
			!arr[i + 9] &&
			arr[i + 10];
		return p1 || p2;
	};
	const line = new Array<boolean>(size);
	for (let r = 0; r < size; r++) {
		for (let c = 0; c < size; c++) line[c] = at(r, c);
		for (let i = 0; i <= size - 11; i++) {
			if (matchPattern(line, i)) score += 40;
		}
		for (let c = 0; c < size; c++) line[c] = at(c, r);
		for (let i = 0; i <= size - 11; i++) {
			if (matchPattern(line, i)) score += 40;
		}
	}

	// Rule 4: balance of dark modules vs 50%.
	let dark = 0;
	for (const m of modules) if (m) dark++;
	const pct = (dark * 100) / modules.length;
	const dev = Math.max(Math.abs(Math.floor(pct / 5) * 5 - 50), Math.abs(Math.ceil(pct / 5) * 5 - 50));
	score += (dev / 5) * 10;

	return score;
}

/** Encodes a UTF-8 string into an ISO/IEC 18004 QR Code matrix (EC Level M). */
export function encodeQr(text: string): QrMatrix {
	const bytes = new TextEncoder().encode(text);
	const spec = pickSpec(bytes.length);
	const data = buildDataCodewords(bytes, totalDataCodewords(spec));
	const codewords = interleaveCodewords(data, spec);
	const { size, modules: base, isFn } = buildBaseMatrix(spec);
	placeCodewords(size, base, isFn, codewords);

	let bestMask = 0;
	let bestPenalty = Number.POSITIVE_INFINITY;
	let bestModules = base;

	for (let mask = 0; mask < 8; mask++) {
		const candidate = base.slice();
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				const idx = r * size + c;
				if (!isFn[idx] && maskBit(mask, r, c)) {
					candidate[idx] = !candidate[idx];
				}
			}
		}
		writeFormat(size, candidate, mask);
		const p = penaltyScore(size, candidate);
		if (p < bestPenalty) {
			bestPenalty = p;
			bestMask = mask;
			bestModules = candidate;
		}
	}

	void bestMask;
	return { version: spec.version, size, modules: bestModules };
}

/** Exposed solely for independent decode-verification tests. */
export const _qrInternals = { SPECS, maskBit, formatBits, versionBits };
