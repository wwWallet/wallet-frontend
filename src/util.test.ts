import { assert, describe, it } from 'vitest';
import { compareBy, toU8 } from './util';

describe('toU8', () => {
	it('maintains the range of ArrayBuffer views converted to Uint8Array.', async () => {
		const a = crypto.getRandomValues(new Uint16Array(16));
		const b = new Uint32Array(a.buffer, 4, 4);
		const c = new Uint8Array(a.buffer, 6, 4);
		const a8 = toU8(a);
		const b8 = toU8(b);
		const c8 = toU8(c);

		assert.equal(a.length, 16);
		assert.equal(a.byteLength, 32);
		assert.equal(b.length, 4);
		assert.equal(b.byteLength, 16);
		assert.equal(c.length, 4);
		assert.equal(c.byteLength, 4);

		assert.equal(a8.length, 32);
		assert.equal(a8.byteLength, 32);
		assert.equal(b8.length, 16);
		assert.equal(b8.byteLength, 16);
		assert.equal(c8.length, 4);
		assert.equal(c8.byteLength, 4);
	});
});

describe('compareBy', () => {
	it('sorts by Date objects as expected.', async () => {
		const a = new Date('2025-08-27T00:00:00Z');
		const b = new Date('2025-08-28T00:00:00Z');
		const c = new Date('2025-08-29T00:00:00Z');
		const list = [{ t: c }, { t: a }, { t: b }];
		const comp = compareBy((o: { t: Date }) => o.t);
		assert.deepEqual(
			list.flatMap((a) => list.map((b) => comp(a, b))),
			[0, 1, 1, -1, 0, -1, -1, 1, 0],
		);
		list.sort(comp);
		assert.deepEqual(list, [{ t: a }, { t: b }, { t: c }]);
	});
});
