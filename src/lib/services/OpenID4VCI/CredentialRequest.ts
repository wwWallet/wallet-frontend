import {
	compactDecrypt,
	CompactEncrypt,
	CompactJWEHeaderParameters,
	exportJWK,
	generateKeyPair,
	importJWK,
	JWK,
	KeyLike,
} from 'jose';
import { generateDPoP } from '../../utils/dpop';
import { useHttpProxy } from '../HttpProxy/HttpProxy';
import { useOpenID4VCIHelper } from '../OpenID4VCIHelper';
import { useCallback, useMemo, useRef } from 'react';
import { useSessionContext } from '@/context/SessionContext';
import { OpenidCredentialIssuerMetadata } from 'wallet-common';
import { OPENID4VCI_MAX_ACCEPTED_BATCH_SIZE } from '@/config';

/**
 * Compression options for jose v4 using native Browser/Node CompressionStream API.
 * This satisfies the 'deflateRaw' and 'inflateRaw' requirements for zip: "DEF".
 */
export const compressionOptions = {
	deflateRaw: async (data: Uint8Array): Promise<Uint8Array> => {
		const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
	inflateRaw: async (data: Uint8Array): Promise<Uint8Array> => {
		const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
};

function isDpopNonceChallenge(response: { status: number; headers: Record<string, unknown> }): boolean {
	const authenticate = response.headers['www-authenticate'];
	return (
		response.status >= 400 &&
		typeof authenticate === 'string' &&
		(authenticate.includes('invalid_dpop_proof') || authenticate.includes('use_dpop_nonce')) &&
		typeof response.headers['dpop-nonce'] === 'string'
	);
}

export function useCredentialRequest() {
	const httpProxy = useHttpProxy();
	const openID4VCIHelper = useOpenID4VCIHelper();
	const { keystore, api } = useSessionContext();

	const credentialEndpointURLRef = useRef<string | null>(null);
	const deferredCredentialEndpointURLRef = useRef<string | null>(null);
	const accessTokenRef = useRef<string | null>(null);
	const cNonceRef = useRef<string | null>(null);
	const dpopNonceRef = useRef<string | null>(null);
	const dpopPrivateKeyRef = useRef<KeyLike | null>(null);
	const dpopPublicKeyJwkRef = useRef<JWK | null>(null);
	const jtiRef = useRef<string | null>(null);
	const credentialIssuerIdentifierRef = useRef<string | null>(null);
	const credentialConfigurationIdRef = useRef<string | null>(null);

	const credentialIssuerMetadataRef = useRef<{ metadata: OpenidCredentialIssuerMetadata } | null>(null);

	const { post, updatePrivateData } = api;

	const requestKeyAttestation = useCallback(
		async (jwks: JWK[], nonce: string | null) => {
			try {
				const response = await post('/wallet-provider/key-attestation/generate', {
					jwks,
					openid4vci: {
						nonce: nonce,
					},
				});
				const { key_attestation } = response.data;
				if (!key_attestation || typeof key_attestation != 'string') {
					console.log('Cannot parse key_attestation from wallet-backend-server');
					return null;
				}
				return { key_attestation };
			} catch (err) {
				console.log(err);
				return null;
			}
		},
		[post],
	);

	const httpHeaders = useMemo<Record<string, string>>(
		() => ({
			'Content-Type': 'application/json',
		}),
		[],
	);

	const setCredentialEndpoint = useCallback((endpoint: string | null) => {
		deferredCredentialEndpointURLRef.current = null;
		credentialEndpointURLRef.current = endpoint;
	}, []);

	const setDeferredCredentialEndpoint = useCallback((endpoint: string | null) => {
		credentialEndpointURLRef.current = null;
		deferredCredentialEndpointURLRef.current = endpoint;
	}, []);

	const setCNonce = useCallback((cNonce: string) => {
		cNonceRef.current = cNonce;
	}, []);

	const setAccessToken = useCallback(
		(at: string) => {
			accessTokenRef.current = at;
			httpHeaders['Authorization'] = `Bearer ${at}`;
		},
		[httpHeaders],
	);

	const resetDpop = useCallback(() => {
		dpopPrivateKeyRef.current = null;
		dpopPublicKeyJwkRef.current = null;
		dpopNonceRef.current = null;
		jtiRef.current = null;
		delete httpHeaders['dpop'];
	}, [httpHeaders]);

	const setDpopNonce = useCallback((dpopNonce: string) => {
		dpopNonceRef.current = dpopNonce;
	}, []);

	const setDpopPrivateKey = useCallback((sk: KeyLike) => {
		dpopPrivateKeyRef.current = sk;
	}, []);

	const setDpopPublicKeyJwk = useCallback((jwk: JWK) => {
		dpopPublicKeyJwkRef.current = jwk;
	}, []);

	const setDpopJti = useCallback((id: string) => {
		jtiRef.current = id;
	}, []);

	const setCredentialConfigurationId = useCallback((id: string) => {
		credentialConfigurationIdRef.current = id;
	}, []);

	const setDpopHeader = useCallback(async () => {
		const credentialEndpointURL = credentialEndpointURLRef.current ?? deferredCredentialEndpointURLRef.current;
		const dpopPublicKeyJwk = dpopPublicKeyJwkRef.current;
		if (!dpopPublicKeyJwk) {
			return;
		}
		const jti = jtiRef.current;
		const dpopNonce = dpopNonceRef.current;
		const accessToken = accessTokenRef.current;
		const dpopPrivateKey = dpopPrivateKeyRef.current;

		if (!credentialEndpointURL || !dpopPrivateKey || !dpopPublicKeyJwk || !jti) {
			throw new Error('Missing required parameters for DPoP header');
		}

		if (!dpopPublicKeyJwk) {
			throw new Error('CredentialRequest: dpopPublicKeyJwk was not defined');
		}

		const credentialEndpointDPoP = await generateDPoP(
			dpopPrivateKey,
			dpopPublicKeyJwk,
			'POST',
			credentialEndpointURL,
			dpopNonce ?? undefined,
			accessToken ?? undefined,
		);

		httpHeaders['Authorization'] = `DPoP ${accessToken}`;
		httpHeaders['dpop'] = credentialEndpointDPoP;
	}, [httpHeaders]);

	const setCredentialIssuerIdentifier = useCallback((id: string) => {
		credentialIssuerIdentifierRef.current = id;
	}, []);

	// Keep encryption negotiation and response enforcement identical for both endpoints.
	const sendCredentialRequest = useCallback(
		async (
			endpoint: string,
			metadata: OpenidCredentialIssuerMetadata,
			credentialEndpointBody: Record<string, unknown>,
			deferred: boolean,
		) => {
			let credentialRequestEncryptionRequested = false;
			let credentialRequestEncryptionAlg: string | undefined;
			let credentialRequestEncryptionEnc: string | undefined;
			let credentialRequestEncryptionZip: string | undefined;

			if (metadata.credential_request_encryption) {
				credentialRequestEncryptionRequested = true;

				const credentialRequestEncryptionRequired = metadata.credential_request_encryption.encryption_required;

				const credentialRequestEncryptionSupportedErrors = [];

				const credentialRequestWalletSupportedAlg = ['ECDH-ES'];
				const credentialRequestIssuerSupportedAlg = metadata.credential_request_encryption.jwks.keys.map((k) => k.alg);
				credentialRequestEncryptionAlg = credentialRequestWalletSupportedAlg.find((alg) =>
					credentialRequestIssuerSupportedAlg.includes(alg),
				);
				if (!credentialRequestEncryptionAlg) {
					credentialRequestEncryptionSupportedErrors.push(
						`No supported credential_request_encryption keys found. Keys using Alg values[${credentialRequestWalletSupportedAlg.join(', ')}] are supported.`,
					);
				}

				const credentialRequestWalletSupportedEnc = ['A128GCM', 'A256GCM'];
				const credentialRequestIssuerSupportedEnc = metadata.credential_request_encryption.enc_values_supported;
				credentialRequestEncryptionEnc = credentialRequestWalletSupportedEnc.find((enc) =>
					credentialRequestIssuerSupportedEnc.includes(enc),
				);
				if (!credentialRequestEncryptionEnc) {
					credentialRequestEncryptionSupportedErrors.push(
						`Unsupported credential_request_encryption.enc_values_supported. [${credentialRequestWalletSupportedEnc.join(', ')}] are supported.`,
					);
				}

				if (metadata.credential_request_encryption.zip_values_supported) {
					const credentialRequestWalletSupportedZip = ['DEF'];
					const credentialRequestIssuerSupportedZip = metadata.credential_request_encryption.zip_values_supported;
					credentialRequestEncryptionZip = credentialRequestWalletSupportedZip.find((zip) =>
						credentialRequestIssuerSupportedZip.includes(zip),
					);
				}

				if (credentialRequestEncryptionSupportedErrors.length > 0) {
					if (credentialRequestEncryptionRequired) {
						throw new Error(
							'Credential request encryption requirements not met: ' +
								credentialRequestEncryptionSupportedErrors.join('; '),
						);
					} else {
						credentialRequestEncryptionRequested = false;
					}
				}
			}

			let credentialResponseEncryptionRequested = false;
			let credentialResponseEncryptionAlg: string | undefined;
			let credentialResponseEncryptionEnc: string | undefined;
			let credentialResponseEncryptionZip: string | undefined;
			let ephemeralKeypair: Awaited<ReturnType<typeof generateKeyPair>> | undefined;

			if (metadata.credential_response_encryption) {
				credentialResponseEncryptionRequested = true;

				const credentialResponseEncryptionRequired = metadata.credential_response_encryption.encryption_required;

				const credentialResponseEncryptionSupportedErrors = [];

				const credentialResponseWalletSupportedAlg = ['ECDH-ES'];
				const credentialResponseIssuerSupportedAlg = metadata.credential_response_encryption.alg_values_supported;
				credentialResponseEncryptionAlg = credentialResponseWalletSupportedAlg.find((alg) =>
					credentialResponseIssuerSupportedAlg.includes(alg),
				);
				if (!credentialResponseEncryptionAlg) {
					credentialResponseEncryptionSupportedErrors.push(
						`Unsupported credential_response_encryption.alg_values_supported. [${credentialResponseWalletSupportedAlg.join(', ')}] are supported`,
					);
				}

				const credentialResponseWalletSupportedEnc = ['A128CBC-HS256', 'A128GCM', 'A256GCM'];
				const credentialResponseIssuerSupportedEnc = metadata.credential_response_encryption.enc_values_supported;
				credentialResponseEncryptionEnc = credentialResponseWalletSupportedEnc.find((enc) =>
					credentialResponseIssuerSupportedEnc.includes(enc),
				);
				if (!credentialResponseEncryptionEnc) {
					credentialResponseEncryptionSupportedErrors.push(
						`Unsupported credential_response_encryption.enc_values_supported. [${credentialResponseWalletSupportedEnc.join(', ')}] are supported`,
					);
				}

				if (metadata.credential_response_encryption.zip_values_supported) {
					const credentialResponseWalletSupportedZip = ['DEF'];
					const credentialResponseIssuerSupportedZip = metadata.credential_response_encryption.zip_values_supported;
					credentialResponseEncryptionZip = credentialResponseWalletSupportedZip.find((zip) =>
						credentialResponseIssuerSupportedZip.includes(zip),
					);
				}

				if (credentialResponseEncryptionSupportedErrors.length > 0) {
					if (credentialResponseEncryptionRequired) {
						throw new Error(
							'Credential response encryption requirements not met: ' +
								credentialResponseEncryptionSupportedErrors.join('; '),
						);
					} else {
						credentialResponseEncryptionRequested = false;
					}
				}
			}

			// OID4VCI 9.1 requires encrypted deferred requests when a response key is supplied.
			if (deferred && credentialResponseEncryptionRequested && !credentialRequestEncryptionRequested) {
				if (metadata.credential_response_encryption?.encryption_required) {
					throw new Error('Deferred response encryption requires supported request encryption');
				}
				credentialResponseEncryptionRequested = false;
			}

			if (credentialResponseEncryptionRequested) {
				if (!credentialResponseEncryptionAlg || !credentialResponseEncryptionEnc) {
					throw new Error('Credential response encryption parameters are not set');
				}

				ephemeralKeypair = await generateKeyPair(credentialResponseEncryptionAlg);

				const ephemeralPublicKeyJwk = await exportJWK(ephemeralKeypair.publicKey);
				credentialEndpointBody.credential_response_encryption = {
					alg: credentialResponseEncryptionAlg,
					enc: credentialResponseEncryptionEnc,
					...(credentialResponseEncryptionZip ? { zip: credentialResponseEncryptionZip } : {}),
					jwk: {
						...ephemeralPublicKeyJwk,
						alg: credentialResponseEncryptionAlg,
						use: 'enc',
					},
				};
			}

			let credentialRequestContentType: string;
			let credentialRequestBody: string | object;
			if (credentialRequestEncryptionRequested) {
				if (
					!metadata.credential_request_encryption ||
					!credentialRequestEncryptionAlg ||
					!credentialRequestEncryptionEnc
				) {
					throw new Error('Credential request encryption parameters are not set');
				}
				const jwk = metadata.credential_request_encryption.jwks.keys.find(
					(k) => k.alg === credentialRequestEncryptionAlg,
				);
				if (!jwk) {
					throw new Error('Credential request encryption key is not set');
				}
				const clientPublicKey = await importJWK(jwk, credentialRequestEncryptionAlg);

				const encryptor = new CompactEncrypt(new TextEncoder().encode(JSON.stringify(credentialEndpointBody)));

				const protectedHeader: CompactJWEHeaderParameters = {
					alg: credentialRequestEncryptionAlg,
					...(jwk.kid ? { kid: jwk.kid } : {}),
					enc: credentialRequestEncryptionEnc,
				};
				if (credentialRequestEncryptionZip) {
					protectedHeader.zip = credentialRequestEncryptionZip;
				}

				const jwe = await encryptor.setProtectedHeader(protectedHeader).encrypt(clientPublicKey, compressionOptions);

				credentialRequestContentType = 'application/jwt';
				credentialRequestBody = jwe;
			} else {
				credentialRequestContentType = 'application/json';
				credentialRequestBody = credentialEndpointBody;
			}
			const requestHeaders = {
				...httpHeaders,
				'Content-Type': credentialRequestContentType,
			};
			const credentialResponse = await httpProxy.post(endpoint, credentialRequestBody, requestHeaders);
			const contentType = credentialResponse.headers['Content-Type'] ?? credentialResponse.headers['content-type'];
			const encrypted =
				typeof contentType === 'string' && contentType.split(';', 1)[0].trim().toLowerCase() === 'application/jwt';
			if (credentialResponseEncryptionRequested && encrypted) {
				try {
					if (!ephemeralKeypair) {
						throw new Error('Credential response encryption keypair is not set');
					}
					const { plaintext } = await compactDecrypt(
						credentialResponse.data as string,
						ephemeralKeypair.privateKey,
						compressionOptions,
					);
					credentialResponse.data = JSON.parse(new TextDecoder().decode(plaintext));
				} catch {
					throw new Error('Credential Response decryption failed');
				}
			} else if (
				credentialResponseEncryptionRequested &&
				credentialResponse.status >= 200 &&
				credentialResponse.status < 300
			) {
				throw new Error('Credential Response was expected to be encrypted');
			}
			return credentialResponse;
		},
		[httpProxy, httpHeaders],
	);

	const executeDeferredFetch = useCallback(
		async (transactionId: string): Promise<{ credentialResponse: any }> => {
			try {
				const endpoint = deferredCredentialEndpointURLRef.current;
				const issuer = credentialIssuerIdentifierRef.current;
				if (!endpoint || !issuer) {
					throw new Error('Missing required parameters for deferred credential request');
				}
				// Deferred transactions can outlive cached encryption settings and issuer keys.
				const issuerMetadata = await openID4VCIHelper.getCredentialIssuerMetadata(issuer, false);
				if (!issuerMetadata) {
					throw new Error('Missing issuer metadata');
				}
				const { metadata } = issuerMetadata;
				let credentialResponse = await sendCredentialRequest(
					endpoint,
					metadata,
					{ transaction_id: transactionId },
					true,
				);
				// Retry a nonce challenge once; return persistent protocol errors to the polling caller.
				if (dpopPublicKeyJwkRef.current && isDpopNonceChallenge(credentialResponse)) {
					setDpopNonce(credentialResponse.headers['dpop-nonce'] as string);
					await setDpopHeader();
					credentialResponse = await sendCredentialRequest(endpoint, metadata, { transaction_id: transactionId }, true);
				}
				return { credentialResponse };
			} catch {
				throw new Error('Deferred Credential Request failed');
			}
		},
		[sendCredentialRequest, openID4VCIHelper, setDpopNonce, setDpopHeader],
	);

	const execute = useCallback(
		async (
			credentialConfigurationId: string,
			proofType: 'jwt' | 'attestation',
			cachedProofs?: unknown[],
		): Promise<{ credentialResponse: any }> => {
			console.log('Executing credential request...');
			const credentialIssuerIdentifier = credentialIssuerIdentifierRef.current;
			const c_nonce = cNonceRef.current;
			const credentialEndpointURL = credentialEndpointURLRef.current;
			if (!credentialIssuerIdentifier || !credentialEndpointURL) {
				throw new Error('Missing required parameters for credential request');
			}

			const [credentialIssuerMetadata, clientId] = await Promise.all([
				openID4VCIHelper.getCredentialIssuerMetadata(credentialIssuerIdentifier),
				proofType === 'jwt' ? openID4VCIHelper.getClientId(credentialIssuerIdentifier) : Promise.resolve(null),
			]);
			if (!credentialIssuerMetadata) {
				throw new Error('Missing issuer metadata');
			}

			const credentialEndpointBody = {} as any;
			const numberOfProofs =
				credentialIssuerMetadata.metadata.batch_credential_issuance?.batch_size &&
				credentialIssuerMetadata.metadata.batch_credential_issuance?.batch_size > OPENID4VCI_MAX_ACCEPTED_BATCH_SIZE
					? OPENID4VCI_MAX_ACCEPTED_BATCH_SIZE
					: (credentialIssuerMetadata.metadata.batch_credential_issuance?.batch_size ?? 1);
			let proofs:
				| {
						nonce?: string;
						issuer: string;
						audience: string;
				  }[]
				| null = null;
			let keyAttestation: string | null = null;

			let proofsToSend: string[] = [];

			try {
				if (proofType === 'jwt') {
					if (!clientId) {
						throw new Error('Missing client id for JWT proof');
					}
					const inputs = [];
					for (let i = 0; i < numberOfProofs; i++) {
						inputs.push({
							nonce: c_nonce ?? undefined,
							issuer: clientId.client_id,
							audience: credentialIssuerMetadata.metadata.credential_issuer,
						});
					}
					proofs = inputs;
				} else if (proofType === 'attestation') {
					const numberOfKeypairsToGenerate = numberOfProofs;
					const [{ keypairs }, newPrivateData, keystoreCommit] =
						await keystore.generateKeypairs(numberOfKeypairsToGenerate);
					await updatePrivateData(newPrivateData);
					await keystoreCommit();
					const publicKeys = keypairs.map((kp) => kp.publicKey);

					const requestKeyAttestationResponse = await requestKeyAttestation(publicKeys, c_nonce);
					if (!requestKeyAttestationResponse) {
						throw new Error('Failed to get key attestation from wallet-backend-server');
					}
					keyAttestation = requestKeyAttestationResponse.key_attestation;
				}

				if (cachedProofs || proofs) {
					if (cachedProofs) {
						proofsToSend = cachedProofs as string[];
					} else if (!cachedProofs && proofs) {
						const [{ proof_jwts }, newPrivateData, keystoreCommit] = await keystore.generateOpenid4vciProofs(proofs);
						await updatePrivateData(newPrivateData);
						await keystoreCommit();
						proofsToSend = proof_jwts;
					}

					credentialEndpointBody.proofs = {
						jwt: proofsToSend,
					};
				} else if (keyAttestation) {
					credentialEndpointBody.proofs = {
						attestation: [keyAttestation],
					};
				} else {
					throw new Error('Nor proofs, nor keyAttestation was defined before sending CredentialRequest');
				}
			} catch (err) {
				console.error(err);
				throw new Error('Failed to generate proof');
			}

			credentialIssuerMetadataRef.current = credentialIssuerMetadata;

			credentialEndpointBody.credential_configuration_id = credentialConfigurationId;

			const credentialResponse = await sendCredentialRequest(
				credentialEndpointURL,
				credentialIssuerMetadata.metadata,
				credentialEndpointBody,
				false,
			);
			if (credentialResponse.status >= 400) {
				if (isDpopNonceChallenge(credentialResponse)) {
					console.log('Calling credentialRequest with new dpop-nonce....');

					setDpopNonce(credentialResponse.headers?.['dpop-nonce'] as string);
					await setDpopHeader();
					// response.headers['dpop-nonce'] = credentialResponse.err.headers["dpop-nonce"];
					return await execute(credentialConfigurationId, proofType, proofsToSend);
				}
				throw new Error('Credential Request failed');
			}

			// const credentialResponseData = credentialResponse.data as { credentials: { credential: string }[] };

			// receivedCredentialsArrayRef.current = credentialArray;
			return { credentialResponse };
		},
		[
			updatePrivateData,
			keystore,
			openID4VCIHelper,
			setDpopHeader,
			setDpopNonce,
			sendCredentialRequest,
			requestKeyAttestation,
		],
	);

	return useMemo(
		() => ({
			setCredentialEndpoint,
			setDeferredCredentialEndpoint,
			setCNonce,
			setAccessToken,
			resetDpop,
			setDpopNonce,
			setDpopPrivateKey,
			setDpopPublicKeyJwk,
			setDpopJti,
			setCredentialConfigurationId,
			setDpopHeader,
			setCredentialIssuerIdentifier,
			executeDeferredFetch,
			execute,
		}),
		[
			setCredentialEndpoint,
			setDeferredCredentialEndpoint,
			setCNonce,
			setAccessToken,
			resetDpop,
			setDpopNonce,
			setDpopPrivateKey,
			setDpopPublicKeyJwk,
			setDpopJti,
			setCredentialConfigurationId,
			setDpopHeader,
			setCredentialIssuerIdentifier,
			executeDeferredFetch,
			execute,
		],
	);
}
