import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Aes128Gcm, CipherSuite, HkdfSha256 } from '@hpke/core';
import { DhkemX25519HkdfSha256 } from '@hpke/dhkem-x25519';
import { encKnownFieldSection, encVarint } from './bhttp';
import {
	concat,
	encode2,
	encryptedHttpRequest,
	HpkeConfig,
	parseOhttpKeys,
	toArrayBuffer,
	toHex,
} from './ohttpHelpers';

const utf8 = (text: string) => new TextEncoder().encode(text);
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));

// Example exchange from RFC 9458, Appendix A
const GATEWAY_SECRET_KEY = fromHex('3c168975674b2fa8e465970b79c8dcf09f1c741626480bd4c6162fc5b6a98e1a');
const GATEWAY_PUBLIC_KEY = '31e1f05a740102115220e9af918f738674aec95f54db6e04eb705aae8e798155';
const KEY_CONFIG = fromHex(`010020${GATEWAY_PUBLIC_KEY}00080001000100010003`);
const RFC_REQUEST = fromHex(
	'010020000100014b28f881333e7c164ffc499ad9796f877f4e1051ee6d31bad1' +
		'9dec96c208b4726374e469135906992e1268c594d2a10c695d858c40a026e796' +
		'5e7d86b83dd440b2c0185204b4d63525',
);
const RFC_REQUEST_PLAINTEXT = '00034745540568747470730b6578616d706c652e636f6d012f';
const RFC_RESPONSE = 'c789e7151fcba46158ca84b04464910d86f9013e404feea014e7be4a441f234f857fbd';
const RFC_RESPONSE_PLAINTEXT = fromHex('0140c8');

// The gateway side of OHTTP: header (7 bytes) || encapsulated key (32 bytes) || ciphertext
const openRequest = async (message: Uint8Array) => {
	const suite = new CipherSuite({
		kem: new DhkemX25519HkdfSha256(),
		kdf: new HkdfSha256(),
		aead: new Aes128Gcm(),
	});
	const enc = message.slice(7, 39);
	const context = await suite.createRecipientContext({
		recipientKey: await suite.kem.deserializePrivateKey(toArrayBuffer(GATEWAY_SECRET_KEY)),
		enc: toArrayBuffer(enc),
		info: toArrayBuffer(concat(utf8('message/bhttp request'), Uint8Array.of(0), message.slice(0, 7))),
	});
	const plaintext = new Uint8Array(await context.open(toArrayBuffer(message.slice(39))));
	return { context, enc, plaintext };
};

const sealResponse = async (
	{ context, enc }: Awaited<ReturnType<typeof openRequest>>,
	response: Uint8Array,
	responseNonce: Uint8Array = crypto.getRandomValues(new Uint8Array(16)),
) => {
	const secret = await context.export(toArrayBuffer(utf8('message/bhttp response')), 16);
	const baseKey = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
	const derive = (label: string, length: number) =>
		crypto.subtle.deriveBits(
			{ name: 'HKDF', hash: 'SHA-256', salt: toArrayBuffer(concat(enc, responseNonce)), info: utf8(label) },
			baseKey,
			length * 8,
		);
	const key = await crypto.subtle.importKey('raw', await derive('key', 16), 'AES-GCM', false, ['encrypt']);
	const iv = await derive('nonce', 12);
	const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, toArrayBuffer(response));
	return concat(responseNonce, new Uint8Array(ciphertext));
};

const bhttpResponse = (status: number, body: string) =>
	concat(
		encVarint(1), // known-length response
		encVarint(status),
		encKnownFieldSection([['content-type', 'application/json']]),
		encVarint(utf8(body).length),
		utf8(body),
		encVarint(0), // no trailers
	);

const keysInfo = (): HpkeConfig => {
	const [{ keyId, kemId, publicKey, pairs }] = parseOhttpKeys(
		toArrayBuffer(concat(encode2(KEY_CONFIG.length), KEY_CONFIG)),
	);
	return { keyId, kemId, publicKey, pubHex: toHex(publicKey), ...pairs[0] };
};

const sendRequest = () =>
	encryptedHttpRequest('https://relay.test', keysInfo(), {
		method: 'POST',
		url: 'https://issuer.test/token?x=1',
		headers: { 'Content-Type': 'application/json' },
		body: { code: 'secret-code' },
	});

describe('ohttpHelpers', () => {
	beforeEach(() => {
		sessionStorage.setItem('appToken', JSON.stringify('app-token'));
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});

	afterEach(() => {
		sessionStorage.clear();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('parses the RFC 9458 example key config', () => {
		expect(keysInfo()).toMatchObject({ keyId: 1, kemId: 0x20, kdfId: 1, aeadId: 1, pubHex: GATEWAY_PUBLIC_KEY });
	});

	// Proves the test gateway follows the spec, so the round trip below is not just the library agreeing with itself
	it('has a test gateway that reproduces the RFC 9458 example exchange', async () => {
		const request = await openRequest(RFC_REQUEST);
		expect(toHex(request.plaintext)).toBe(RFC_REQUEST_PLAINTEXT);

		const responseNonce = fromHex(RFC_RESPONSE).slice(0, 16);
		expect(toHex(await sealResponse(request, RFC_RESPONSE_PLAINTEXT, responseNonce))).toBe(RFC_RESPONSE);
	});

	it('encrypts the request for the gateway and decrypts its response', async () => {
		let relayed = new Uint8Array();
		let received = '';
		const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
			relayed = new Uint8Array(init.body as ArrayBuffer);
			const request = await openRequest(relayed);
			received = new TextDecoder().decode(request.plaintext);
			return new Response(toArrayBuffer(await sealResponse(request, bhttpResponse(200, '{"ok":true}'))));
		});
		vi.stubGlobal('fetch', fetchMock);

		const response = await sendRequest();

		expect(fetchMock).toHaveBeenCalledWith('https://relay.test', expect.objectContaining({ method: 'POST' }));
		expect(new TextDecoder().decode(relayed)).not.toContain('secret-code');
		expect(received).toContain('issuer.test');
		expect(received).toContain('/token?x=1');
		expect(received).toContain('{"code":"secret-code"}');
		expect(response?.status).toBe(200);
		expect(new TextDecoder().decode(response?.body)).toBe('{"ok":true}');
	});

	it('rejects a response that was modified on the way back', async () => {
		vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
			const request = await openRequest(new Uint8Array(init.body as ArrayBuffer));
			const sealed = await sealResponse(request, bhttpResponse(200, '{"ok":true}'));
			sealed[sealed.length - 1] ^= 1;
			return new Response(toArrayBuffer(sealed));
		});

		await expect(sendRequest()).rejects.toMatchObject({ name: 'OperationError' });
	});
});
