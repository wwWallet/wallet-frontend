import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IOpenID4VCIClientStateRepository } from '@/lib/interfaces/IOpenID4VCIClientStateRepository';
import { useOpenID4VCI } from './OpenID4VCI';

const { executeDeferredFetch, resetDpop, setAccessToken } = vi.hoisted(() => ({
	executeDeferredFetch: vi.fn(),
	resetDpop: vi.fn(),
	setAccessToken: vi.fn(),
}));

vi.mock('@/config', () => ({
	OPENID4VCI_REDIRECT_URI: 'https://wallet.example/callback',
	OPENID4VCI_PROOF_TYPE_PRECEDENCE: 'jwt',
	OPENID4VCI_TRANSACTION_ID_POLLING_INTERVAL_IN_SECONDS: 5,
	OPENID4VCI_TRANSACTION_ID_LIFETIME_IN_SECONDS: 600,
}));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ search: '' }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/context/SessionContext', () => {
	const session = { api: { isLoggedIn: () => true }, keystore: {} };
	return { useSessionContext: () => session };
});
vi.mock('@/context/CredentialsContext', async () => {
	const { createContext } = await import('react');
	return { default: createContext({ credentialEngine: null }) };
});
vi.mock('@/context/notifier', () => ({ notify: vi.fn() }));
vi.mock('@/services/WalletStateUtils', () => ({ WalletStateUtils: {} }));
vi.mock('@/util', () => ({ fromBase64Url: vi.fn() }));
vi.mock('wallet-common', () => ({}));
vi.mock('../HttpProxy/HttpProxy', () => ({ useHttpProxy: () => null }));
vi.mock('../OpenID4VCIHelper', () => {
	const helper = {
		getCredentialIssuerMetadata: vi.fn().mockResolvedValue({
			metadata: { deferred_credential_endpoint: 'https://issuer.example/deferred' },
		}),
	};
	return { useOpenID4VCIHelper: () => helper };
});
vi.mock('./OAuth/PushedAuthorizationRequest', () => ({ usePushedAuthorizationRequest: () => null }));
vi.mock('./OAuth/TokenRequest', () => ({ useTokenRequest: () => null }));
vi.mock('./CredentialRequest', () => {
	const builder = {
		executeDeferredFetch,
		setDeferredCredentialEndpoint: vi.fn(),
		resetDpop,
		setAccessToken,
		setCredentialIssuerIdentifier: vi.fn(),
		setCredentialConfigurationId: vi.fn(),
	};
	return { useCredentialRequest: () => builder };
});

describe('deferred credential polling', () => {
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it.each([
		{ status: 202, data: { transaction_id: 'transaction', interval: 30 } },
		{ status: 400, data: { error: 'issuance_pending', interval: 30 } },
	])('schedules the next poll using the interval from HTTP $status', async (credentialResponse) => {
		vi.useFakeTimers();
		const now = 1_000;
		vi.setSystemTime(now * 1000);
		executeDeferredFetch.mockResolvedValue({ credentialResponse });

		let state = {
			created: now,
			credentialIssuerIdentifier: 'https://issuer.example',
			credentialConfigurationId: 'example',
			credentialEndpoint: { transactionId: 'transaction', nextPollAt: now },
			tokenResponse: { data: { access_token: 'access-token', expiration_timestamp: now + 300 } },
		};
		const updateState = vi.fn(async (updated: typeof state) => {
			state = updated;
		});
		const repository = {
			getAllStatesWithNonEmptyTransactionId: async () => [state],
			updateState,
			commitStateChanges: vi.fn().mockResolvedValue(undefined),
		} as unknown as IOpenID4VCIClientStateRepository;

		renderHook(() =>
			useOpenID4VCI({
				errorCallback: vi.fn(),
				showPopupConsent: vi.fn(),
				showMessagePopup: vi.fn(),
				openID4VCIClientStateRepository: repository,
			}),
		);

		await act(() => vi.advanceTimersByTimeAsync(5000));

		expect(resetDpop).toHaveBeenCalledExactlyOnceWith();
		expect(resetDpop).toHaveBeenCalledBefore(setAccessToken);
		expect(executeDeferredFetch).toHaveBeenCalledExactlyOnceWith('transaction');
		expect(updateState).toHaveBeenCalledWith(
			expect.objectContaining({
				credentialEndpoint: { transactionId: 'transaction', nextPollAt: now + 5 + 30 },
			}),
		);

		await act(() => vi.advanceTimersByTimeAsync(5000));

		expect(executeDeferredFetch).toHaveBeenCalledTimes(1);
	});
});
