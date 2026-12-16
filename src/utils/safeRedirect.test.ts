import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { safeRedirect } from './safeRedirect';

const mocks = vi.hoisted(() => ({ devMode: false, notify: vi.fn() }));

vi.mock('@/config', () => ({
	get DEV_MODE() {
		return mocks.devMode;
	},
}));

vi.mock('@/context/notifier', () => ({ notify: mocks.notify }));

vi.mock('@/i18n', () => ({ default: { t: (key: string) => key } }));

const START_HREF = 'https://wallet.test/';

describe('safeRedirect', () => {
	let location: { href: string };

	beforeEach(() => {
		mocks.devMode = false;
		mocks.notify.mockClear();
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
		expect(mocks.notify).not.toHaveBeenCalled();
	});

	it('notifies the user when a redirect is blocked', () => {
		safeRedirect('javascript:alert(1)');
		expect(mocks.notify).toHaveBeenCalledExactlyOnceWith('error', {
			title: 'notifications.redirectBlocked.title',
			message: 'notifications.redirectBlocked.message',
		});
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
