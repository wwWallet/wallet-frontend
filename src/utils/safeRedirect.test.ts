import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { safeRedirect } from './safeRedirect';

const mocks = vi.hoisted(() => ({ devMode: false }));

vi.mock('@/config', () => ({
	get DEV_MODE() {
		return mocks.devMode;
	},
}));

const START_HREF = 'https://wallet.test/';

describe('safeRedirect', () => {
	let location: { href: string };

	beforeEach(() => {
		mocks.devMode = false;
		location = { href: START_HREF };
		vi.stubGlobal('location', location);
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('redirects to https URLs', () => {
		safeRedirect('https://issuer.example.com/authorize');
		expect(location.href).toBe('https://issuer.example.com/authorize');
	});

	it('blocks http URLs outside dev mode', () => {
		safeRedirect('http://issuer.example.com/authorize');
		expect(location.href).toBe(START_HREF);
	});

	it('allows http URLs in dev mode', () => {
		mocks.devMode = true;
		safeRedirect('http://localhost:8003/authorize');
		expect(location.href).toBe('http://localhost:8003/authorize');
	});

	it('blocks javascript URLs', () => {
		safeRedirect('javascript:alert(1)');
		expect(location.href).toBe(START_HREF);
	});

	it('blocks invalid or missing URLs', () => {
		safeRedirect('/settings');
		safeRedirect('');
		safeRedirect(undefined);
		safeRedirect(null);
		expect(location.href).toBe(START_HREF);
	});
});
