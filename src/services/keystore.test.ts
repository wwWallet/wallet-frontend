import { assert, describe, it } from 'vitest';
import * as jose from 'jose';

import * as util from '@cef-ebsi/key-did-resolver/dist/util.js';

import type { WebauthnPrfEncryptionKeyInfoV2 } from './keystore.js';
import * as keystore from './keystore.js';
import { fromBase64, jsonParseTaggedBinary, stringifyTaggedBinary, toBase64, toBase64Url } from '../util';
import { DidKeyVersion } from '../config.js';

async function asyncAssertThrows(fn: () => Promise<any>, message: string): Promise<unknown> {
	try {
		await fn();
	} catch (e) {
		return e;
	}
	assert.fail(message);
}

function mockPrfCredential({ id, prfOutput }: { id: Uint8Array; prfOutput: Uint8Array }): PublicKeyCredential {
	return {
		id: toBase64Url(id),
		rawId: id.buffer,
		getClientExtensionResults: () => ({ prf: { results: { first: prfOutput.buffer } } }),
		response: {
			getTransports: (): AuthenticatorTransport[] => [],
		},
	} as unknown as PublicKeyCredential;
}

describe('The keystore', () => {
	it('can initialize the key store with a PRF key.', async () => {
		const prfSalt = fromBase64('kgUVc/5jaq9GQbheeqvzX73xue7rAEtJh+UpW9VOVZ0=');
		const mockCredential = mockPrfCredential({
			id: fromBase64('kgUVc/5jaq9GQbheeqvzX73xue7rAEtJh+UpW9VOVZ0='),
			prfOutput: fromBase64('kgUVc/5jaq9GQbheeqvzX73xue7rAEtJh+UpW9VOVZ0='),
		});
		const { mainKey, keyInfo } = await keystore.initPrf(mockCredential, prfSalt, async () => false);
		const { privateData } = await keystore.init(mainKey, keyInfo);
		const unlocked = await keystore.unlockPrf(privateData, mockCredential, async () => false);
		assert.isNotNull(unlocked);
		assert.isNotNull(keystore.getKeysHeader(unlocked.privateData).prfKeys[0]);
	});

	it('can decrypt a container encrypted with a V2 PRF key.', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BLOz9XVZgYGrlg0vLSIWqNGyR6d5H2Djy9BlIb6bBhUIvRUSw9MU_CFmEwtDP9nRGZhQTdn0_rBmhUSvczY5Xq0"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"mX8ltiUrf9mcAVNvGsGRPNApPznShZuT6OVVwGOhlN9jCVwTdfnibQ"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}],"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiaXYiOiJHaVBvaHA3N2ZjTGdjQUk2IiwidGFnIjoiandra0JsZ3poNU9hQTlVRHZ2WjZZUSJ9.Yq3lXLcWG3r8BM3cJrSRnVoeTe8ExoOfx4G4-mDE-AQ.LIW70vnZ-sLVxOJN.ZfSpTX7wmo-wRjjTBzYkHThcFY4d3upjg19y3AeBfIxmwuu9OJA60bAk-_-e_-OWkeb1ucOyJej_W5-xvEZwoh-30yHxeZEG6iGL1QS__6RZ56EX-rgaGAG65A_AjF-On_7_4IGNY5wuAnmb3HEYdiMFSx-IA1vqox-cNjra7HPLYfpMJq7HABTTO0nnQkgp_K3kNrFazLXbMU97dL39UoYk0L6fAN6DLJi0ngaTO6SYS6jMZ6dIS45Bny0OkqLC51rBpMsvXvlCnKg-skmTuzovWqNepKRiSKwlfwXpRSal5bNDDK4U8pQkDD2qs93Stk5ZJgOL0enP-Ydq8XQ_E3nz-bUdnmmrNme5yqpdxF8UF61zQrG4oMGh9bi_rtA1-xnAp4S3pA53mS0G_3Z1fLEsk7Bl1gOWvxAQBIUetc0NePIl8JMm-3ayZiewK20JUfwYFgLPKJx2cPIBWJRVRYHVIMCvIKDJzQU9jnDQrv7njA2d0t3r_kXlw2w56rpWUixZhR6jivTOOf5tPN3zpBCgyMWiki7GBYBPnFcoLUfTYMKUWxEfqL4owRIYA15MzmsM6XuTvCBar-9sa13n4B8gBEZ0KUWxopeyGh1lKkOgrQq1y742hGUkUZcptgkZWSSUTo2rIiBXbZsiNmjBUE7bfSw5Y3kUYrrSsAwJ1K-kao0dxi45yYw9-hUcyWk2nZiY3BJfmOKAXh7a8dyf13JQg7HCdsCL-B32hG63l6x4ePHjx-46vMS3I6EDvUkRo3YdtV7Ed6WExrCz6-TmKluAHDt1LuuWFZ6uPz-T4PVBw2LpUEL7ijull3RM0bblL1xWSrzU3hV5XjOm6UhVJQt36hfdCCt0MOr6_L2CJMsoGLqZKSMprfhqcm9KfgdfOWtpMPuaeg1uSuEjhE4MZ2sdogIetMboCG7pdzXsAwXtqDARkIoqYZDfuD5IPVO3fXED7G5-umg0UqgYGV1TwjoiPc9paHET8AZbvm5ZGe0bruipGZayZZVdjdXjq8zpJrMnMDQYMD9dZKmq8u4kvFBWA_1PZhvxHKKpom2ZiQILRTUMLFbwsIrfcomjtcnSPvmfl4cnlv0c4gXOF7SXRMRWDgmPfh-iwlVIFLOgVJZp0PjBeukYjUczf_VbP53a1YDhso9Hxr1TiqrDFIt3b0IDYrHsBPfH6UkYdp53pnbidh0fPSffNUxLqi9wqLi1VuN3QYx8nkktH-1T8WKWcXlXu6YyMvdu3u5CIMf3Iu9KS8IFQt0j0ciSa4U_c2zRfV_1QoX8fTeRUUY2G1f6jtSahlrQ1RF1mQ0i_dbNQV3n6WCB2WiFKrEE46MlrvsKYnyenba2Buh-NXKyEU4ZbC0x4hbcUyOkxKMMlQb5tAY5DnOvUW5Yz7RiWoaUSxexb6N3F39ZAgMnBoT6E8KfZt0AXkYVlVHb0olywp6l9VAXU_1doCHXMfX9M57OZHZ0tlwRDZPXWxXCp95GBddV5Ga2vLPbOu-D6jalWWeblZ7U8KOAVkrcySHv5Wr8FAVGinshGSDZQRnfSoe8d1Le-TSMc5xL4FSf7iJ4CbKWl5k5blYqEKC2bVK3kYBX3DofcRsXsjeuVPgxGoFuIfTbYEP7sFnbzSzTLkuXMj4SyGbWryvuTAvu_cbYKHm3XaWuX3piSQO26UB0NKWXVJtnCrqe1bscOxvS281cYceLoLatQroRwg.sxVqxz76jcSvdKUtHbxXwA"}',
		);

		const unlocked = await keystore.unlockPrf(
			privateData,
			mockPrfCredential({
				id: privateData.prfKeys[0].credentialId,
				prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
			}),
			async () => false,
		);
		assert.strictEqual(unlocked.privateData, privateData);

		await asyncAssertThrows(
			() =>
				keystore.unlockPrf(
					privateData,
					mockPrfCredential({
						id: privateData.prfKeys[0].credentialId,
						prfOutput: fromBase64('1WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
					}),
					async () => false,
				),
			'Expected unlock with incorrect PRF output to fail',
		);
	});

	it('can decrypt a container encrypted with the exported main key.', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BO0r1YqTq1byBj1GNOsWcRnCdFwTmBf2FFVDz-LQy6BkgVvpMsa2M29OLT0GRP7flMefxOxwLEcZOLGjhicZVvI"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiemlwIjoiREVGIiwiaXYiOiJhcGJFaFhNNElsN3MxM0t1IiwidGFnIjoiVnMwd0duRkxHQ2F3b0FxQzNEdnNUZyJ9.cKxxQcxibsPPw31DX39weJnoGr0JgMObvi62yP4IoEw.Vv5oWUepNG-F27PJ.ALn4omIcOfCPpbgPFpReOB2xxHqDi02W9BP3OlUKbWYXYbSZWuuQsFSYao-PZpMfhbHnxdBeTCxzPzpFcc4-OnvZ1556IcKQtKAuzvqFGi9LTelg6xFk0lq0WeCsf_n0pc532kYChAfTVs7apPG1di10yaernjDYKfHdYpZ-5BTr3tv78waRTto02qag-3ssbczE5AvgYPfhPSY1-T_Q8aJYhgoKUG0MjCw03iiN8WacypR_QC41MsC2beglLBVXY_HTKoNKOoU6iJXeLEDr8Xdw0aLh_5XRlZdQqyjWrwnJSAOQhz-20mAXwrhnJuVexWLXYC41nPU1OP9aDCGd9j6DU9phDhY2elIRw7KETygxrNmZe3Vq3_tZmvRTIj18gRokfokWWympQG7YNp6ije8WK9lEP5EDH1NizHTnvEuQoD_DFLEpJDVheny9nprumbS_IKOoK6HH_RdJ9N9SgAJRG7KyMuyiHLap97X_aGJyFXNuC5dyQz6y9cAmkOMLD_lQ3cdmTecXgQe93AKbH9UmGzVjStoCbfVe1HGMSEY-pJTLMhGaq7mk_jVQp-8C8FVwCpNQb3CriwXRHKD-IvTYDfCjP2TPU91gvop1A0-2NnMApsgJGSHkuWlxL8HgXARAxkNxFVU2ikwUXGPVHGBkhUxyIWgymt1qKAIrm4ptJM2mRmCWq7ZkpEN_oKzfpBFFmTwPAH_UZnU5KdaxYg_K8FVPVhCtrDrhQSpmR_pV6iMUw_soLg0zJlg4xsUMC-J5rexRYZOKp31yxouDGstyysbg8e7oKVippJD7ukDFZyWT7PduVKjU3eWhjl2Cq4I8ixAq94DzfQLvcqwacGHtjulBRKvRVn6ngNjrlIOrRrsa7BKQ98F8cECDSJtjeJje4yIDTpHEmzL2HYNcEOTjBAFKm176AE7rD5sfwmkIN0UgkfatXkOoB6ZiehTkbvo2waOVWZeH3qXlB1F7_3mEjAsCDvjxAuKzV-OfO85HkUwW5-Fsl17qZRaSI9oDiFGvVhgu6atrKnJNj0I_MmFi9_Y3JGqJJc8ujTKPtBYOKOVeYZCY56vQzynvB4W-RL2KsHut3hsVEgdnSo7W2XeklFCCtCG3XUBf5LqXJiICnL2jT4e6B-oRMisq7ISNBCZKrkeJPwqACNP-PQelRz4ZWUMmleKi_0UnvzzNXSLBzq_TiV5yxi__cKrF2pa9CywhM66Uj7_MB0Yl8UIG191zmuLLLjBtuqZQdCpXEE-8loFq9uFvVcRsJ53c_WZ0P7hwKph8fkCIsYkJaiTRNp_sKURyfe8Hb-qaqP8wXFUvZFGaVklt_kMuoNARww.sclR-u9U7g4XxFE2xsop1w","prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"3tp_Thkg4i2gWohSlR2Kt4pWVcMsEPbYT53tZKO8yRwGvZG4YTSSiQ"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}]}',
		);

		const { mainKey } = await keystore.unlockPrf(
			privateData,
			mockPrfCredential({
				id: privateData.prfKeys[0].credentialId,
				prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
			}),
			async () => false,
		);
		const exportedMainKey = new Uint8Array(await keystore.exportMainKey(mainKey));
		const [privateDataContent, mainKey2] = await keystore.openPrivateData(mainKey, privateData);
		const { publicKey } = privateDataContent.S.keypairs[0].keypair;
		assert.isDefined(publicKey);
		assert.isNotNull(publicKey);
		assert.isDefined(mainKey2);
		assert.isNotNull(mainKey2);

		await asyncAssertThrows(
			async () =>
				keystore.openPrivateData(
					await keystore.importMainKey(new Uint8Array([exportedMainKey[0] ^ 0x01, ...exportedMainKey.slice(1)])),
					privateData,
				),
			'Expected unlock with incorrect main key to fail',
		);
	});

	describe('can create an Openid4vci proof signed with a newly generated private key and DID key version', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BFm-RFcimzyS6wOxemDkt6XAcENO1BxEn9ZVZ35RGdlGP1tINyvX6u5dC5qyzW7gfVG78HT_K-GNbkLCZPWFoqE"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiemlwIjoiREVGIiwiaXYiOiJOeEJUNERpdmFwMjZMVFVRIiwidGFnIjoicHJib0E0UkFhejM1MENPSUxZLTk4ZyJ9.2PVKLTaLfjznxeE0ndrCRi227pYDnxlTbCj-4JtFRr4.38H3OozAwNemb2ea.-Ki9ewAvCe81vco1d4apDx1EcmjxIXOsXUGo5BUIBo_5bLgn8_wHaBpKsiunzBmKWLCJJmPCtw-tedEIFJpx2YWt4ddgAKTS1NOAbgNewsXbl-sT0TQz4bKrQQSa9NjOgYSJKHuFO_DYsZ-qFgM2T_vsKFBJVGkH1aESMNLEXtO88egH_1Y2vFH3.d_ATJNGbXOYuK50YKGabxg","prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"w9IWkrQsdneGibXWk7pTZNXwBXapzPckGy3qcsGCm4dneEXfAv_Mag"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}]}',
		);

		const mockCredential = mockPrfCredential({
			id: privateData.prfKeys[0].credentialId,
			prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
		});
		const { mainKey } = await keystore.unlockPrf(privateData, mockCredential, async () => false);
		const test = async (didKeyVersion: DidKeyVersion) => {
			const [{ proof_jwts }, [newPrivateData, newMainKey]] = await keystore.generateOpenid4vciProofs(
				[privateData, mainKey],
				didKeyVersion,
				'test-nonce',
				'test-audience',
				'test-issuer',
			);
			const [, , calculatedState] = await keystore.openPrivateData(newMainKey, newPrivateData);
			const { kid, publicKey: publicKeyJwk } = calculatedState.keypairs[0].keypair;
			const publicKey = await jose.importJWK(publicKeyJwk);
			const { protectedHeader } = await jose.jwtVerify(proof_jwts[0], publicKey, {
				audience: 'test-audience',
				issuer: 'test-issuer',
			});
			if (!protectedHeader.jwk) {
				assert.fail('Expected proof JWT to include a public JWK');
			}
			assert.equal(await jose.calculateJwkThumbprint(protectedHeader.jwk), kid);
		};
		it('p256-pub.', async () => test('p256-pub'));
		it('jwk_jcs-pub.', async () => test('jwk_jcs-pub'));
		it('without a DID key version.', async () => test(undefined));
	});

	describe('can generate and store new credential keypairs on request with DID key version', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BFo3mLRQURJvF-N3NTn9flC_WTDumOmXkB6gPC3sb_93qgXG0Tu7ISa__ATepeze97Zo1woL535rIxuiu9QuK6k"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiemlwIjoiREVGIiwiaXYiOiJFRUgyMzZyNjMtYlJsdUJJIiwidGFnIjoia2M2VktlVDVNUjlBMHo3NFEzc09jdyJ9.e3H5ATY4cXWynd0ZtRc08VccNxDzbHsDhAOnOIYwzto.p6NgdzvYcyrWw1bz.CSUzfMiJHqM0Logkd4jK2DWXneDoO5N0aG5hyQmPefh_AFzRyy522eIMbv4sWbW7k5Jh4Bk0TdixbV7vqhipjMwt7-MxVy_KNCxmbcTksJDuJP1_PYC-UdDDL2at6d257zyM6ifGj_j-EB9eaONMCWZHcxygu7V-6QjUNkhEaFQ8L-FuKG7DXWC6.eWtf1VMcgdJI0pMpJJ6HZg","prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"HhnP44CDw2G0BohgopLoIfM2EbZte8txHjgKOp1XJ6dEW5UJWN044g"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}]}',
		);

		const mockCredential = mockPrfCredential({
			id: privateData.prfKeys[0].credentialId,
			prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
		});
		const { mainKey } = await keystore.unlockPrf(privateData, mockCredential, async () => false);
		const numKeys = 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 3);
		const test = async (didKeyVersion: DidKeyVersion) => {
			const [{ keypairs }, [newPrivateData, newMainKey]] = await keystore.generateKeypairs(
				[privateData, mainKey],
				didKeyVersion,
				numKeys,
			);
			assert.equal(keypairs.length, numKeys);
			const [, , calculatedState] = await keystore.openPrivateData(newMainKey, newPrivateData);
			for (const { kid, publicKey, privateKey } of keypairs) {
				const { publicKey: storedPublicKey } = calculatedState.keypairs.filter((keypair) => keypair.kid === kid)[0]
					.keypair;
				assert.deepEqual(publicKey, storedPublicKey);
				assert.isOk(privateKey);
			}
		};
		it('p256-pub.', async () => test('p256-pub'));
		it('jwk_jcs-pub.', async () => test('jwk_jcs-pub'));
	});

	it('does not change the existing PRF key when adding a new PRF key.', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BLOz9XVZgYGrlg0vLSIWqNGyR6d5H2Djy9BlIb6bBhUIvRUSw9MU_CFmEwtDP9nRGZhQTdn0_rBmhUSvczY5Xq0"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"mX8ltiUrf9mcAVNvGsGRPNApPznShZuT6OVVwGOhlN9jCVwTdfnibQ"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}],"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiaXYiOiJHaVBvaHA3N2ZjTGdjQUk2IiwidGFnIjoiandra0JsZ3poNU9hQTlVRHZ2WjZZUSJ9.Yq3lXLcWG3r8BM3cJrSRnVoeTe8ExoOfx4G4-mDE-AQ.LIW70vnZ-sLVxOJN.ZfSpTX7wmo-wRjjTBzYkHThcFY4d3upjg19y3AeBfIxmwuu9OJA60bAk-_-e_-OWkeb1ucOyJej_W5-xvEZwoh-30yHxeZEG6iGL1QS__6RZ56EX-rgaGAG65A_AjF-On_7_4IGNY5wuAnmb3HEYdiMFSx-IA1vqox-cNjra7HPLYfpMJq7HABTTO0nnQkgp_K3kNrFazLXbMU97dL39UoYk0L6fAN6DLJi0ngaTO6SYS6jMZ6dIS45Bny0OkqLC51rBpMsvXvlCnKg-skmTuzovWqNepKRiSKwlfwXpRSal5bNDDK4U8pQkDD2qs93Stk5ZJgOL0enP-Ydq8XQ_E3nz-bUdnmmrNme5yqpdxF8UF61zQrG4oMGh9bi_rtA1-xnAp4S3pA53mS0G_3Z1fLEsk7Bl1gOWvxAQBIUetc0NePIl8JMm-3ayZiewK20JUfwYFgLPKJx2cPIBWJRVRYHVIMCvIKDJzQU9jnDQrv7njA2d0t3r_kXlw2w56rpWUixZhR6jivTOOf5tPN3zpBCgyMWiki7GBYBPnFcoLUfTYMKUWxEfqL4owRIYA15MzmsM6XuTvCBar-9sa13n4B8gBEZ0KUWxopeyGh1lKkOgrQq1y742hGUkUZcptgkZWSSUTo2rIiBXbZsiNmjBUE7bfSw5Y3kUYrrSsAwJ1K-kao0dxi45yYw9-hUcyWk2nZiY3BJfmOKAXh7a8dyf13JQg7HCdsCL-B32hG63l6x4ePHjx-46vMS3I6EDvUkRo3YdtV7Ed6WExrCz6-TmKluAHDt1LuuWFZ6uPz-T4PVBw2LpUEL7ijull3RM0bblL1xWSrzU3hV5XjOm6UhVJQt36hfdCCt0MOr6_L2CJMsoGLqZKSMprfhqcm9KfgdfOWtpMPuaeg1uSuEjhE4MZ2sdogIetMboCG7pdzXsAwXtqDARkIoqYZDfuD5IPVO3fXED7G5-umg0UqgYGV1TwjoiPc9paHET8AZbvm5ZGe0bruipGZayZZVdjdXjq8zpJrMnMDQYMD9dZKmq8u4kvFBWA_1PZhvxHKKpom2ZiQILRTUMLFbwsIrfcomjtcnSPvmfl4cnlv0c4gXOF7SXRMRWDgmPfh-iwlVIFLOgVJZp0PjBeukYjUczf_VbP53a1YDhso9Hxr1TiqrDFIt3b0IDYrHsBPfH6UkYdp53pnbidh0fPSffNUxLqi9wqLi1VuN3QYx8nkktH-1T8WKWcXlXu6YyMvdu3u5CIMf3Iu9KS8IFQt0j0ciSa4U_c2zRfV_1QoX8fTeRUUY2G1f6jtSahlrQ1RF1mQ0i_dbNQV3n6WCB2WiFKrEE46MlrvsKYnyenba2Buh-NXKyEU4ZbC0x4hbcUyOkxKMMlQb5tAY5DnOvUW5Yz7RiWoaUSxexb6N3F39ZAgMnBoT6E8KfZt0AXkYVlVHb0olywp6l9VAXU_1doCHXMfX9M57OZHZ0tlwRDZPXWxXCp95GBddV5Ga2vLPbOu-D6jalWWeblZ7U8KOAVkrcySHv5Wr8FAVGinshGSDZQRnfSoe8d1Le-TSMc5xL4FSf7iJ4CbKWl5k5blYqEKC2bVK3kYBX3DofcRsXsjeuVPgxGoFuIfTbYEP7sFnbzSzTLkuXMj4SyGbWryvuTAvu_cbYKHm3XaWuX3piSQO26UB0NKWXVJtnCrqe1bscOxvS281cYceLoLatQroRwg.sxVqxz76jcSvdKUtHbxXwA"}',
		);
		assert.strictEqual(privateData.prfKeys.length, 1);

		const { mainKey } = await keystore.unlockPrf(
			privateData,
			mockPrfCredential({
				id: privateData.prfKeys[0].credentialId,
				prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
			}),
			async () => false,
		);

		const newCredentialId = fromBase64('iy755++V64pc9quxa20eVs2mwwwsJcbmlql0OKHMpA1w/hWAlMIPjosYmgJuh0Y+');
		const newPrivateData = await keystore.addPrf(
			privateData,
			mockPrfCredential({
				id: newCredentialId,
				prfOutput: fromBase64('GaxIW4JdJT1WT2tltTHzoNnSpjGQNokmHmJbe9DxlSg='),
			}),
			mainKey,
			async () => false,
		);
		const newKeysHeader = keystore.getKeysHeader(newPrivateData);

		assert.deepEqual(privateData.prfKeys[0], newKeysHeader.prfKeys[0]);
		assert.strictEqual(newKeysHeader.prfKeys.length, 2);
		assert.strictEqual(toBase64(newKeysHeader.prfKeys[1].credentialId), toBase64(newCredentialId));
	});

	describe('can update the contents and rotate the main key of a container encrypted with multiple PRF keys,', async () => {
		const privateData: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BPGPApb-2gb0BS_53fmPitfDQXECEC5Bh6hobkMrur0waeYS2CKf-8jW7o2NIwuUcByY1IuvoXZJxl8VWLOt3-c"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiemlwIjoiREVGIiwiaXYiOiI0QTNpM2o4VzJUbDc4VXdVIiwidGFnIjoidWFTNmJGcFlobENyNUNMUUYxdjZCUSJ9.C7ay43kwENs7XorQCdflrEkhMTduUlMWxN6zV9MnkkU.H0vb3Qn6ofN9URh5.2hhgaYJ4Y1w-11v3UCyYftcxjSEmBDRQt7OQQhmNw48d8Riuzp7UiFtrf-_-OSav0aGDo0rnwHJZegkqNRvbJKYR1U2RtWX4KNJjKkjtzhLdfpsViaV3v1qkO_1OINZgHNCFdUxQ1w0Jw-AoEttagJlRJGqyVKiQpa5DZNqnhSqUnHrTo8Fd9191DIeSXMx4Qf9RQZTosj8mXbAleSvBnd2tcpjZR3hGxRojtzqhGfPFc2Az8_onwEJycazcJ6o5hJPhTEEugxd7AApIkKOkIG8iMBZ04LD-qJC-IFcHbtZTm9NivnWKqpzKReH664eOqxNvd7KGoIsqlstYpXLZHm5DZnvwHyq2-QiO6oM9X9CzU8-gyOqaulIC6kaw4gpeah446dr8TIv3wc1_MJFjsMyW0HoTkyObZaRor0swppsT1mv5sWX5n236vGvrbJaPh2pucUqPRlxvTZoWHNNahMhS3MOkONYtPAN82bJrBdCL-qMk2HVoe6kA33IcA_hZSpEetIGIFYpbJqOSoOSCMXJVvac8JR6B8pPVu9z0NE7bcw2eYj_sQZcECUxZdnKOWuCS7t9dTZnuJPy9IE8spX5YOkg8wSadrVGuaAi60Ne6EgLd2LZw3cS8wNxFWLRm8SXV42hSEL29FX8-fA_ucc36mRPShPdxTApe5-QmXuq1zAIYm8btBv6iGKfsVe8DIRmAPseqHcYHpcvbAm8HgdDkS_oboH6WUWS-UGRZhmn2zj7lzBWjv5Whyt_sSqAhXhfloGVGLsN5SAYjiFp7UXfCZQzfBP2qkItX3DTxCeHrYOFTavoSfidyQKZuwTqxJ1lZv80m8rGqvgdy1HOjYNxYmtgVJkftZviMp93XnwfGWYuOGY9ctFVwqdYha8S8Ksho0lvsp3v6s-35CPyVMziugiqrzyHL9s7c3y30-HHDa15Bd5qXCnbs9Mt6gA97fYHqv8XzY_7fwSh9Q6BTbgBU_Pgo73ia21Cb_HgzgMw6czOi9f3kL3o61V5ebnMZxoFuq7oIBgfPAR7KLtXTen6qjm-wgVEBn5Q1MGtkiCy8FUJM4vo5LPa1mEU8pFb1MAAqkIDEyqiEm3Xm55DhkWeekQ2phbvVPb09JOQIncsZ1HtsqMSYeHFfUvb68YyR0fR7vJuQrT83OtyC21-SuJtzSeg_4eg3m5ucy7-fAp4Aow83rCskDmh9W-sM-If5d-BjxodJRH92poxMGHPVh0sU7FNYee_bAFoOWudOziii-_L8rh2DkPzwykh2sx5RZ44b_Vbl4HgpKGsUcM4QwIfaIbwA3_4FQ_rS8-mh3hkx-_JEn9m6xvXQvBA.034U-n9tzMzt9EJ38IZ5UQ","prfKeys":[{"credentialId":{"$b64u":"0MM_YI2iaGiTFuXdH8yZZO61DvthovXBPbFkz8UHzeEeO-xFfUkEbUSp7MkjuJOy"},"prfSalt":{"$b64u":"Gb1xFiZySV1Capojuk7Daf-O11e0G-kyhAoYEc_eKvM"},"hkdfSalt":{"$b64u":"m8CFJBtxAaUFvrdHjnoU8mxmX62CKula6IIrHPVEp7E"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BFBM0vAWx2NAvslZq3alSvO4pZ18Mcvo_NibPFEQtautmS1vBSNpODG5ayxoG3p2JzV1MpjXJpAHrz8JKnE2QQo"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"aw7WMubFXy8PJJX3NkSWGfOjgWORbUzUEcIjlaZFI1iqjsIBA32lWKoeI-yKzOfYA6Bhir6IFUIazuZNL1DGitHxrSjG70X5dQwEM5Kkp2QCqRw5FaAGleRy7jT52n2gG_f-qHqYgdG0o-E6kSuB-B57AJiXeaDmu7OKeXKmSiMwADroRzHc3T4UpgA_RW4YQRcjs0iJm0Qs5KZpgAyRkqRbIYPXqWJGj1w_M1WqNLKqdiNkQpdZpgnrTxQ8OzZDkUZd-rT5jIXVjfdNZ0BrtTwKEFtx6XwMTBd4r3rcZvM80MI"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"gBnENnHFsW_xAiZu"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"ct58PxxRdES8cpheJqIzC_Lc4fZG2tM-2MkcthsEM7vKFld3E7Ol0Q"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}},{"credentialId":{"$b64u":"U1ZjVB_LEZqOBm10kf39OVwBTdJkLjHikpUftRR5wL_tD08GC_0QHkzcxKNYY-eO"},"prfSalt":{"$b64u":"6MRed82OBXJ1WQ9aPnZMSQ_CGehNZKr9ABa0ACMqIcY"},"hkdfSalt":{"$b64u":"xfKHBNmx7EJ239xbvBE0HCIuWqsB3H28VNoXbQI7CZg"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BPXK4Q-vU4safIHDJEsmM6cZqquBRzeTJAr_lxKXoYC4lkz02WFvyFJkWIA9jrim6ok1yHSppSJBa2l6Hb9lQB8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"pr8DoqE8Nz9S_2OS-Vu2RZNK-M9JxLWib-R6aDALkBYIxssChWrkN-vEAnpTgOe0lQGkTAEx07ENmg4LvCGAZkHEz581WBlD6MOn4Hqh8OP_CuvajmtM6hNH72qozHsu2QnvUtMUxtIxSrY8Y4sZVlGLtCyjtnmm9MLNSlFcsTpIk_pWi_BzTv-mgos6r-InAxeIgyJir7muOj0OxR4P-gKKGYC6lMp5qK_Ixgc3x_z9w9-tUwJ2TPUjCLX-MsBn00wunsz36pCRjM2RuB90IbmdSEHDRXZ0NMFaHRlktRZsYZ8"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"KBOix07YMFCJEg5I"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"5qaTznI_S1ZaR2F5Dyt0j-W8xBTj7zJVeiMCL2IOTbt_hohk5QVXbg"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}]}',
		);

		const prfOutput1 = fromBase64('Pt83hCqtFqYOmZ0EUt4wG8ptn4N6rphOn1ujw83FbA4=');
		const prfOutput2 = fromBase64('GbdCV4TxlvI10cSAyK61zDxe1WGpiTJUAVVXScZlxKE=');

		const mockCredential1 = mockPrfCredential({
			id: privateData.prfKeys[0].credentialId,
			prfOutput: prfOutput1,
		});
		const [prfKey1, prfKeyInfo1] = (await keystore.getPrfKey(privateData, mockCredential1, async () => false)) as [
			CryptoKey,
			WebauthnPrfEncryptionKeyInfoV2,
			any,
		];

		const mockCredential2 = mockPrfCredential({
			id: privateData.prfKeys[1].credentialId,
			prfOutput: prfOutput2,
		});
		const [prfKey2, prfKeyInfo2] = (await keystore.getPrfKey(privateData, mockCredential2, async () => false)) as [
			CryptoKey,
			WebauthnPrfEncryptionKeyInfoV2,
			any,
		];

		const oldMainKeys = [
			await keystore.unwrapKey(prfKey1, privateData.mainKey, prfKeyInfo1, true),
			await keystore.unwrapKey(prfKey2, privateData.mainKey, prfKeyInfo2, true),
		];

		for (const oldMainKey of oldMainKeys) {
			const unlocked = await keystore.unlock(oldMainKey, privateData);
			assert.isNotNull(unlocked, 'Expected to be able to unlock keystore with existing key');
		}

		it('when the update is a no-op.', async () => {
			const [newPrivateData, newMainKey] = await keystore.updatePrivateData(
				[privateData, oldMainKeys[0]],
				async (privateData) =>
					// No-op
					privateData,
			);
			const newKeysHeader = keystore.getKeysHeader(newPrivateData);

			for (const oldMainKey of oldMainKeys) {
				await asyncAssertThrows(
					() => keystore.unlock(oldMainKey, newPrivateData),
					'Expected failure to unlock keystore with old key',
				);
			}
			const newUnlocked = await keystore.unlock(newMainKey, newPrivateData);
			assert.isDefined(newUnlocked?.privateData, 'Expected to be able to unlock new keystore with new main key');

			assert.deepEqual(privateData.prfKeys[0].keypair, newKeysHeader.prfKeys[0].keypair);
			assert.deepEqual(privateData.prfKeys[1].keypair, newKeysHeader.prfKeys[1].keypair);
			assert.equal(
				toBase64Url(privateData.prfKeys[0].credentialId),
				toBase64Url(newKeysHeader.prfKeys[0].credentialId),
			);
			assert.equal(
				toBase64Url(privateData.prfKeys[1].credentialId),
				toBase64Url(newKeysHeader.prfKeys[1].credentialId),
			);

			for (const unlocked of [
				await keystore.unlockPrf(newPrivateData, mockCredential1, async () => false),
				await keystore.unlockPrf(newPrivateData, mockCredential2, async () => false),
			]) {
				assert.isNotNull(unlocked, 'Expected to be able to unlock new keystore with new key');
			}
		});

		it("when the update replaces the user's key pair.", async () => {
			const [newPrivateData, newMainKey] = await keystore.updatePrivateData(
				[privateData, oldMainKeys[0]],
				async (privateData) => {
					const { publicKey, privateKey } = await crypto.subtle.generateKey(
						{ name: 'ECDSA', namedCurve: 'P-256' },
						true,
						['sign', 'verify'],
					);
					const publicKeyJwk: jose.JWK = (await crypto.subtle.exportKey('jwk', publicKey)) as jose.JWK;
					const privateKeyJwk: jose.JWK = (await crypto.subtle.exportKey('jwk', privateKey)) as jose.JWK;
					const did = util.createDid(publicKeyJwk);
					const kid = did;
					const firstKeyPair = privateData.S.keypairs[0];
					firstKeyPair.kid = kid;
					firstKeyPair.keypair = {
						publicKey: publicKeyJwk,
						kid,
						did,
						alg: 'ES256',
						// verificationMethod: did + "#" + did.split(':')[2],
						privateKey: privateKeyJwk,
					};
					return privateData;
				},
			);
			const newKeysHeader = keystore.getKeysHeader(newPrivateData);

			for (const oldMainKey of oldMainKeys) {
				await asyncAssertThrows(
					() => keystore.unlock(oldMainKey, newPrivateData),
					'Expected failure to unlock keystore with old key',
				);
			}
			const newUnlocked = await keystore.unlock(newMainKey, newPrivateData);
			assert.isDefined(newUnlocked?.privateData, 'Expected to be able to unlock new keystore with new main key');

			assert.deepEqual(privateData.prfKeys[0].keypair, newKeysHeader.prfKeys[0].keypair);
			assert.deepEqual(privateData.prfKeys[1].keypair, newKeysHeader.prfKeys[1].keypair);
			assert.strictEqual(
				toBase64Url(privateData.prfKeys[0].credentialId),
				toBase64Url(newKeysHeader.prfKeys[0].credentialId),
			);
			assert.strictEqual(
				toBase64Url(privateData.prfKeys[1].credentialId),
				toBase64Url(newKeysHeader.prfKeys[1].credentialId),
			);

			const oldUnlocked = await keystore.unlockPrf(privateData, mockCredential1, async () => false);
			const [oldPrivateDataContent, ,] = await keystore.openPrivateData(oldUnlocked.mainKey, oldUnlocked.privateData);
			const oldKid = oldPrivateDataContent.S.keypairs[0].kid;

			for (const unlocked of [
				await keystore.unlockPrf(newPrivateData, mockCredential1, async () => false),
				await keystore.unlockPrf(newPrivateData, mockCredential2, async () => false),
			]) {
				assert.isNotNull(unlocked, 'Expected to be able to unlock new keystore with new key');
				const [privateDataContent] = await keystore.openPrivateData(unlocked.mainKey, unlocked.privateData);
				const newKid = privateDataContent.S.keypairs[0].kid;
				assert.notStrictEqual(
					privateDataContent.S.keypairs.filter((k) => k.kid === newKid)[0].kid,
					oldPrivateDataContent.S.keypairs.filter((k) => k.kid === oldKid)[0].kid,
				);
				assert.notDeepEqual(
					privateDataContent.S.keypairs.filter((k) => k.kid === newKid)[0].keypair.publicKey,
					oldPrivateDataContent.S.keypairs.filter((k) => k.kid === oldKid)[0].keypair.publicKey,
				);
			}
		});
	});

	it('does not encrypt updates to unauthenticated PRF keys injected into a v1 encryption envelope.', async () => {
		const privateDataV0: keystore.EncryptedContainerV0 = jsonParseTaggedBinary(
			'{"mainKey":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BLOz9XVZgYGrlg0vLSIWqNGyR6d5H2Djy9BlIb6bBhUIvRUSw9MU_CFmEwtDP9nRGZhQTdn0_rBmhUSvczY5Xq0"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"unwrapKey":{"format":"raw","unwrapAlgo":"AES-KW","unwrappedKeyAlgo":{"name":"AES-GCM","length":256}}},"prfKeys":[{"credentialId":{"$b64u":"L36kS042hbgmDGkvMt_8abWT0n93IxW5HQB5YKfq0W0nPZQDehu07Qk9L0Aw5C76"},"prfSalt":{"$b64u":"_JMrkAUh64gigXqI--DWoUlgP3zqTCLS2uQASAhutxA"},"hkdfSalt":{"$b64u":"j_sssVxuQMTXzzUj5899uAxVVIEf87FFT6Vrn-ckPxw"},"hkdfInfo":{"$b64u":"ZURpcGxvbWFzIFBSRg"},"algorithm":{"name":"AES-GCM","length":256},"keypair":{"publicKey":{"importKey":{"format":"raw","keyData":{"$b64u":"BAnaAJXU1ja9ddHcWBVqDpLBQWY4wF3KB1Av92rqFdfWx6XWKSzNLsgKlrZnLJN7xo3pOwhJTXAXqxowPykzvx8"},"algorithm":{"name":"ECDH","namedCurve":"P-256"}}},"privateKey":{"unwrapKey":{"format":"jwk","wrappedKey":{"$b64u":"FWhWa7XO_Mqjpr0FhyR_HZcJmgcpoPIsOSdPllVNmsGnnALJ6rj1278lxTW-HEOAsdxUK2K7njciF2e7L4nsGu0ZJ4LqsXkD7a47YLJ75hg9nH1kesbPunyS7rGBsVtKI9WxiZYxDwhiIqIPYRDGJbUXJQG-zunxo1KERsu4me_rsBmOuwqfesDvMllrm1wTY-R0h7UhIpFa2wTCXmW7pRPx3Pbvw7GAhWBBd6hpvWsUsOtCGSN9ujw6IUi5itB8xAcMCB2KbRuCicJa0MCsnyOOtUnsG-YzJFr4W-0FNT8UGvM"},"unwrapAlgo":{"name":"AES-GCM","iv":{"$b64u":"MbbvhJZyE8YP710b"}},"unwrappedKeyAlgo":{"name":"ECDH","namedCurve":"P-256"}}}},"unwrapKey":{"wrappedKey":{"$b64u":"mX8ltiUrf9mcAVNvGsGRPNApPznShZuT6OVVwGOhlN9jCVwTdfnibQ"},"unwrappingKey":{"deriveKey":{"algorithm":{"name":"ECDH"},"derivedKeyAlgorithm":{"name":"AES-KW","length":256}}}}}],"jwe":"eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiaXYiOiJHaVBvaHA3N2ZjTGdjQUk2IiwidGFnIjoiandra0JsZ3poNU9hQTlVRHZ2WjZZUSJ9.Yq3lXLcWG3r8BM3cJrSRnVoeTe8ExoOfx4G4-mDE-AQ.LIW70vnZ-sLVxOJN.ZfSpTX7wmo-wRjjTBzYkHThcFY4d3upjg19y3AeBfIxmwuu9OJA60bAk-_-e_-OWkeb1ucOyJej_W5-xvEZwoh-30yHxeZEG6iGL1QS__6RZ56EX-rgaGAG65A_AjF-On_7_4IGNY5wuAnmb3HEYdiMFSx-IA1vqox-cNjra7HPLYfpMJq7HABTTO0nnQkgp_K3kNrFazLXbMU97dL39UoYk0L6fAN6DLJi0ngaTO6SYS6jMZ6dIS45Bny0OkqLC51rBpMsvXvlCnKg-skmTuzovWqNepKRiSKwlfwXpRSal5bNDDK4U8pQkDD2qs93Stk5ZJgOL0enP-Ydq8XQ_E3nz-bUdnmmrNme5yqpdxF8UF61zQrG4oMGh9bi_rtA1-xnAp4S3pA53mS0G_3Z1fLEsk7Bl1gOWvxAQBIUetc0NePIl8JMm-3ayZiewK20JUfwYFgLPKJx2cPIBWJRVRYHVIMCvIKDJzQU9jnDQrv7njA2d0t3r_kXlw2w56rpWUixZhR6jivTOOf5tPN3zpBCgyMWiki7GBYBPnFcoLUfTYMKUWxEfqL4owRIYA15MzmsM6XuTvCBar-9sa13n4B8gBEZ0KUWxopeyGh1lKkOgrQq1y742hGUkUZcptgkZWSSUTo2rIiBXbZsiNmjBUE7bfSw5Y3kUYrrSsAwJ1K-kao0dxi45yYw9-hUcyWk2nZiY3BJfmOKAXh7a8dyf13JQg7HCdsCL-B32hG63l6x4ePHjx-46vMS3I6EDvUkRo3YdtV7Ed6WExrCz6-TmKluAHDt1LuuWFZ6uPz-T4PVBw2LpUEL7ijull3RM0bblL1xWSrzU3hV5XjOm6UhVJQt36hfdCCt0MOr6_L2CJMsoGLqZKSMprfhqcm9KfgdfOWtpMPuaeg1uSuEjhE4MZ2sdogIetMboCG7pdzXsAwXtqDARkIoqYZDfuD5IPVO3fXED7G5-umg0UqgYGV1TwjoiPc9paHET8AZbvm5ZGe0bruipGZayZZVdjdXjq8zpJrMnMDQYMD9dZKmq8u4kvFBWA_1PZhvxHKKpom2ZiQILRTUMLFbwsIrfcomjtcnSPvmfl4cnlv0c4gXOF7SXRMRWDgmPfh-iwlVIFLOgVJZp0PjBeukYjUczf_VbP53a1YDhso9Hxr1TiqrDFIt3b0IDYrHsBPfH6UkYdp53pnbidh0fPSffNUxLqi9wqLi1VuN3QYx8nkktH-1T8WKWcXlXu6YyMvdu3u5CIMf3Iu9KS8IFQt0j0ciSa4U_c2zRfV_1QoX8fTeRUUY2G1f6jtSahlrQ1RF1mQ0i_dbNQV3n6WCB2WiFKrEE46MlrvsKYnyenba2Buh-NXKyEU4ZbC0x4hbcUyOkxKMMlQb5tAY5DnOvUW5Yz7RiWoaUSxexb6N3F39ZAgMnBoT6E8KfZt0AXkYVlVHb0olywp6l9VAXU_1doCHXMfX9M57OZHZ0tlwRDZPXWxXCp95GBddV5Ga2vLPbOu-D6jalWWeblZ7U8KOAVkrcySHv5Wr8FAVGinshGSDZQRnfSoe8d1Le-TSMc5xL4FSf7iJ4CbKWl5k5blYqEKC2bVK3kYBX3DofcRsXsjeuVPgxGoFuIfTbYEP7sFnbzSzTLkuXMj4SyGbWryvuTAvu_cbYKHm3XaWuX3piSQO26UB0NKWXVJtnCrqe1bscOxvS281cYceLoLatQroRwg.sxVqxz76jcSvdKUtHbxXwA"}',
		);
		assert.strictEqual(privateDataV0.prfKeys.length, 1);

		const credential1 = mockPrfCredential({
			id: privateDataV0.prfKeys[0].credentialId,
			prfOutput: fromBase64('2WEuykvYBxHGT2RCAoVrsPnkUl+T/tOQZbliln7bNmM='),
		});
		const { mainKey } = await keystore.unlockPrf(privateDataV0, credential1, async () => false);

		const credential2 = mockPrfCredential({
			id: fromBase64('iy755++V64pc9quxa20eVs2mwwwsJcbmlql0OKHMpA1w/hWAlMIPjosYmgJuh0Y+'),
			prfOutput: fromBase64('GaxIW4JdJT1WT2tltTHzoNnSpjGQNokmHmJbe9DxlSg='),
		});
		const credential3 = mockPrfCredential({
			id: fromBase64('TORD6R89QENY9dLnXQFIMiC0Ry3voXO1IQuNd3Gonqvts6QxVldMJge6I8L9qqPH'),
			prfOutput: fromBase64('KAqXsQ2N9iGOvi+oWj2j7YNNmB2XSlawtCfoShzFeh0='),
		});

		const impostorMainKeyPlaceholder = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
			'encrypt',
		]);
		const prfKey2 = await keystore.createPrfKey(
			credential2,
			new Uint8Array([]), // Ignored by mockPrfCredential
			privateDataV0.mainKey, // Public value
			impostorMainKeyPlaceholder, // Won't be used, createPrfKey just needs a key to wrap
			async () => false,
		);
		const prfKey3 = await keystore.createPrfKey(
			credential3,
			new Uint8Array([]), // Ignored by mockPrfCredential
			privateDataV0.mainKey, // Public value
			impostorMainKeyPlaceholder, // Won't be used, createPrfKey just needs a key to wrap
			async () => false,
		);

		await asyncAssertThrows(
			() => keystore.unlockPrf(privateDataV0, credential2, async () => false),
			'Expected unknown prfKey2 to fail to decrypt container',
		);
		await asyncAssertThrows(
			() => keystore.unlockPrf(privateDataV0, credential3, async () => false),
			'Expected unknown prfKey3 to fail to decrypt container',
		);

		const injectedPrivateData = {
			...privateDataV0,
			prfKeys: [...privateDataV0.prfKeys, prfKey2],
		};

		await asyncAssertThrows(
			() => keystore.unlockPrf(injectedPrivateData, credential2, async () => false),
			'Expected injected prfKey2 to fail to decrypt container',
		);
		await asyncAssertThrows(
			() => keystore.unlockPrf(injectedPrivateData, credential3, async () => false),
			'Expected unknown prfKey3 to fail to decrypt container',
		);

		// Make a legitimate (modeled by knowing mainKey in this call) change (no-op
		// in this test) to the encrypted privateData, but starting from a
		// privateData envelope with prfKey2 injected by an attacker with write
		// access to a stored privateData envelope (for example the backend server,
		// or an "evil neighbor" user on the same machine where the victim has
		// logged in to the wallet and has their encrypted privateData cached
		// locally) but without access to the current mainKey (modeled by using
		// dummy values in the createPrfKey call above). This rotates the mainKey
		// and re-encrypts the privateData to all of the user's prfKeys. If prfKeys
		// is unauthenticated, then this includes the impostor prfKey2 injected by
		// the attacker. This attack works on v0 containers whose prfKeys are not
		// integrity protected.
		const [privateData2] = await keystore.updatePrivateData(
			[injectedPrivateData, mainKey],
			async (privateData) => privateData,
		);

		await keystore.unlockPrf(privateData2, credential2, async () => false);
		await asyncAssertThrows(
			() => keystore.unlockPrf(privateData2, credential3, async () => false),
			'Expected unknown prfKey3 to fail to decrypt re-encrypted container',
		);

		function reassemblePrivateDataWithPrfKeys(
			original: string,
			injectPrfKeys: WebauthnPrfEncryptionKeyInfoV2[],
		): string {
			const originalHeader = jose.decodeProtectedHeader(original);
			const tail = privateData2.split('.').slice(1);
			return [
				toBase64Url(
					new TextEncoder().encode(
						JSON.stringify({
							...originalHeader,
							'org.wwwallet': {
								...(originalHeader['org.wwwallet'] as any),
								prfKeys: stringifyTaggedBinary([...(originalHeader['org.wwwallet'] as any).prfKeys, ...injectPrfKeys]),
							},
						}),
					),
				),
				...tail,
			].join('.');
		}

		const reassembledPrivateData2 = reassemblePrivateDataWithPrfKeys(privateData2, []);
		const injectedPrivateData2 = reassemblePrivateDataWithPrfKeys(privateData2, [prfKey3]);

		// Check that re-encoding the protected header without changes succeeds decryption,
		// to ensure that the injected unlock doesn't fail for some other unrelated reason.
		await keystore.unlockPrf(reassembledPrivateData2, credential1, async () => false);
		await keystore.unlockPrf(reassembledPrivateData2, credential2, async () => false);

		{
			const err = await asyncAssertThrows(
				() => keystore.unlockPrf(injectedPrivateData2, credential1, async () => false),
				'Expected honest decryption with credential1 to fail with injected prfKey3',
			);
			assert.instanceOf(err, jose.errors.JWEDecryptionFailed);
		}
		{
			const err = await asyncAssertThrows(
				() => keystore.unlockPrf(injectedPrivateData2, credential2, async () => false),
				'Expected malicious decryption with credential2 to fail with injected prfKey3',
			);
			assert.instanceOf(err, jose.errors.JWEDecryptionFailed);
		}
		{
			const err = await asyncAssertThrows(
				() => keystore.unlockPrf(injectedPrivateData2, credential3, async () => false),
				'Expected malicious decryption with credential3 to fail with injected prfKey3',
			);
			assert.instanceOf(err, DOMException);
			assert.strictEqual(err.name, 'OperationError');
		}
	});
});
