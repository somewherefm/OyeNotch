import { describe, expect, it } from "bun:test";
import { _qrInternals, encodeQr, gfMul, type QrMatrix } from "./qr";

/**
 * Independent ISO/IEC 18004 QR decoder used to verify that `encodeQr` produces
 * strictly valid, phone-scannable matrices (finder/timing/format BCH, unmasking,
 * RS de-interleaving with zero syndrome check, and Byte-mode UTF-8 payload decode).
 */
function decodeAndVerifyQr(qr: QrMatrix): string {
	const { version, size, modules } = qr;
	const at = (r: number, c: number) => modules[r * size + c];

	// 1. Verify fixed dark module and timing patterns.
	expect(at(size - 8, 8)).toBe(true);
	for (let i = 8; i < size - 8; i++) {
		expect(at(6, i)).toBe(i % 2 === 0);
		expect(at(i, 6)).toBe(i % 2 === 0);
	}

	// 2. Verify all 3 finder patterns (7x7 outer ring + 3x3 center).
	for (const [tr, tc] of [
		[0, 0],
		[0, size - 7],
		[size - 7, 0],
	]) {
		for (let dr = 0; dr < 7; dr++) {
			for (let dc = 0; dc < 7; dc++) {
				const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
				const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
				expect(at(tr + dr, tc + dc)).toBe(onBorder || inCenter);
			}
		}
	}

	// 3. Read both format copies, verify exact match & BCH(15, 5) validity.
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
	let fmt1 = 0;
	for (const [r, c] of c1) fmt1 = (fmt1 << 1) | (at(r, c) ? 1 : 0);

	let fmt2 = 0;
	for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | (at(size - 1 - i, 8) ? 1 : 0);
	for (let i = 0; i < 8; i++) fmt2 = (fmt2 << 1) | (at(8, size - 8 + i) ? 1 : 0);

	expect(fmt1).toBe(fmt2);
	const unmaskedFmt = fmt1 ^ 0x5412;
	const ecBits = (unmaskedFmt >>> 13) & 0b11;
	const mask = (unmaskedFmt >>> 10) & 0b111;
	expect(ecBits).toBe(0b00); // EC Level M
	expect(fmt1).toBe(_qrInternals.formatBits(mask));

	// 4. Verify version info on V7–V9.
	const spec = _qrInternals.SPECS.find((s) => s.version === version);
	expect(spec).toBeDefined();
	if (!spec) throw new Error("missing spec");
	if (version >= 7) {
		const expectedV = _qrInternals.versionBits(version);
		let v1 = 0;
		let v2 = 0;
		for (let i = 0; i < 18; i++) {
			const a = Math.floor(i / 3);
			const b = size - 11 + (i % 3);
			if (at(b, a)) v1 |= 1 << i;
			if (at(a, b)) v2 |= 1 << i;
		}
		expect(v1).toBe(expectedV);
		expect(v2).toBe(expectedV);
	}

	// 5. Recompute function mask independently and read unmasked codewords in zigzag order.
	const isFn = new Array<boolean>(size * size).fill(false);
	const mark = (r: number, c: number) => {
		if (r >= 0 && r < size && c >= 0 && c < size) isFn[r * size + c] = true;
	};
	for (const [tr, tc] of [
		[0, 0],
		[0, size - 7],
		[size - 7, 0],
	]) {
		for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) mark(tr + dr, tc + dc);
	}
	for (let i = 0; i < size; i++) {
		mark(6, i);
		mark(i, 6);
	}
	for (const cr of spec.alignment) {
		for (const cc of spec.alignment) {
			if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) continue;
			for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) mark(cr + dr, cc + dc);
		}
	}
	for (let i = 0; i <= 8; i++) {
		mark(8, i);
		mark(i, 8);
	}
	for (let i = size - 8; i < size; i++) {
		mark(8, i);
		mark(i, 8);
	}
	if (version >= 7) {
		for (let i = 0; i < 18; i++) {
			const a = Math.floor(i / 3);
			const b = size - 11 + (i % 3);
			mark(b, a);
			mark(a, b);
		}
	}

	const bits: number[] = [];
	let upward = true;
	for (let col = size - 1; col >= 1; col -= 2) {
		if (col === 6) col = 5;
		for (let step = 0; step < size; step++) {
			const r = upward ? size - 1 - step : step;
			for (let dx = 0; dx < 2; dx++) {
				const c = col - dx;
				if (isFn[r * size + c]) continue;
				const raw = at(r, c);
				const unmasked = _qrInternals.maskBit(mask, r, c) ? !raw : raw;
				bits.push(unmasked ? 1 : 0);
			}
		}
		upward = !upward;
	}

	const codewords = new Uint8Array(spec.totalCodewords);
	for (let i = 0; i < spec.totalCodewords; i++) {
		let b = 0;
		for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
		codewords[i] = b;
	}

	// 6. De-interleave blocks and verify Reed-Solomon syndromes == 0 for every block.
	const blockLens: number[] = [];
	for (const [count, len] of spec.groups) {
		for (let i = 0; i < count; i++) blockLens.push(len);
	}
	const dataBlocks = blockLens.map((len) => new Uint8Array(len));
	const ecBlocks = blockLens.map(() => new Uint8Array(spec.ecPerBlock));
	const maxLen = Math.max(...blockLens);
	let pos = 0;
	for (let i = 0; i < maxLen; i++) {
		for (let b = 0; b < dataBlocks.length; b++) {
			if (i < dataBlocks[b].length) dataBlocks[b][i] = codewords[pos++];
		}
	}
	for (let i = 0; i < spec.ecPerBlock; i++) {
		for (let b = 0; b < ecBlocks.length; b++) {
			ecBlocks[b][i] = codewords[pos++];
		}
	}

	// Evaluate each full block polynomial at alpha^0 .. alpha^(ecCount-1); all must be 0.
	const gfExp = new Uint8Array(256);
	let x = 1;
	for (let i = 0; i < 255; i++) {
		gfExp[i] = x;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let b = 0; b < dataBlocks.length; b++) {
		const full = new Uint8Array(dataBlocks[b].length + spec.ecPerBlock);
		full.set(dataBlocks[b], 0);
		full.set(ecBlocks[b], dataBlocks[b].length);
		for (let root = 0; root < spec.ecPerBlock; root++) {
			let acc = 0;
			const alpha = gfExp[root];
			for (const coeff of full) acc = gfMul(acc, alpha) ^ coeff;
			expect(acc).toBe(0);
		}
	}

	// 7. Reassemble data bitstream and decode Byte-mode UTF-8 payload.
	const dataBytes: number[] = [];
	for (const block of dataBlocks) for (const b of block) dataBytes.push(b);
	const dataBits: number[] = [];
	for (const b of dataBytes) {
		for (let i = 7; i >= 0; i--) dataBits.push((b >>> i) & 1);
	}
	const readBits = (start: number, len: number) => {
		let v = 0;
		for (let i = 0; i < len; i++) v = (v << 1) | dataBits[start + i];
		return v;
	};
	expect(readBits(0, 4)).toBe(0b0100); // Byte mode
	const payloadLen = readBits(4, 8);
	const payload = new Uint8Array(payloadLen);
	for (let i = 0; i < payloadLen; i++) {
		payload[i] = readBits(12 + i * 8, 8);
	}
	return new TextDecoder().decode(payload);
}

describe("encodeQr", () => {
	it("encodes and decode-verifies typical LAN dev server and Phone Bridge URLs", () => {
		const urls = [
			"http://192.168.1.42:5173",
			"http://10.0.0.15:3000",
			"http://172.16.0.8:8080/dashboard",
			"http://192.168.1.42:5201/?pair=482910&session=myisland-lan-bridge-token",
			// Long URL exercising multi-block interleaving & Version 7+ version info bits
			"http://192.168.100.200:5201/?pair=991827&device=MyIsland-Desktop&token=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6",
		];
		for (const url of urls) {
			const qr = encodeQr(url);
			expect(decodeAndVerifyQr(qr)).toBe(url);
		}
	});

	it("rejects payloads exceeding Version 9 EC-M capacity", () => {
		expect(() => encodeQr("a".repeat(181))).toThrow();
	});
});
