import { z } from 'zod'
import { base64Size, decodeBase64, encodeBase64 } from './binary.js'
import { parsePayloadJson } from './json.js'
import {
	createArchivePayloadError,
	payloadLimits,
	resolvePayloadLimits,
	type PayloadLimits
} from './types.js'

const utf8 = new TextEncoder()
export const envelopeBytesLimit = 64 * 1024 * 1024
export function envelopeVersion(limits: PayloadLimits): 1 | 2 {
	return limits.payloadBytes > payloadLimits.payloadBytes ||
		limits.attachmentBytes > payloadLimits.attachmentBytes ||
		limits.totalAttachmentBytes > payloadLimits.totalAttachmentBytes
		? 2
		: 1
}
export function envelopeByteLimit(limits: PayloadLimits) {
	return Math.max(envelopeBytesLimit, Math.ceil((limits.payloadBytes + 16) / 3) * 4 + 1024)
}
export function envelopePayloadLimits(version: 1 | 2, limits: PayloadLimits): PayloadLimits {
	return version === 2
		? limits
		: {
				...limits,
				payloadBytes: Math.min(limits.payloadBytes, payloadLimits.payloadBytes),
				attachmentBytes: Math.min(limits.attachmentBytes, payloadLimits.attachmentBytes),
				totalAttachmentBytes: Math.min(
					limits.totalAttachmentBytes,
					payloadLimits.totalAttachmentBytes
				)
			}
}
const common = { magic: z.literal('DLF-BACKUP'), version: z.union([z.literal(1), z.literal(2)]) }
const passwordHeader = z
	.strictObject({
		...common,
		protection: z.literal('password'),
		kdf: z.literal('PBKDF2-HMAC-SHA-256'),
		iterations: z.literal(600000),
		salt: z.string().length(24),
		cipher: z.literal('AES-256-GCM'),
		iv: z.string().length(16),
		tagBits: z.literal(128)
	})
	.readonly()
export type PasswordHeader = z.output<typeof passwordHeader>
export type Envelope = ReturnType<typeof parseEnvelope>
export type EnvelopeMode = 'sealPlain' | 'sealPassword' | 'openPlain' | 'openPassword'
export type EnvelopeErrorCode =
	| 'invalidEnvelope'
	| 'authenticationFailed'
	| 'integrityMismatch'
	| 'invalidPassword'
	| 'resourceReleased'
	| 'operationInUse'
	| 'cryptoFailed'
export function createArchiveEnvelopeError(code: EnvelopeErrorCode) {
	return Object.assign(new Error(code), { name: 'ArchiveEnvelopeError', code })
}
export function isArchiveEnvelopeError(
	error: unknown
): error is ReturnType<typeof createArchiveEnvelopeError> {
	return (
		error instanceof Error &&
		error.name === 'ArchiveEnvelopeError' &&
		'code' in error &&
		(error.code === 'invalidEnvelope' ||
			error.code === 'authenticationFailed' ||
			error.code === 'integrityMismatch' ||
			error.code === 'invalidPassword' ||
			error.code === 'resourceReleased' ||
			error.code === 'operationInUse' ||
			error.code === 'cryptoFailed')
	)
}

export function parseEnvelope(bytes: Uint8Array, limits: PayloadLimits) {
	if (bytes.byteLength > envelopeByteLimit(limits)) throw createArchivePayloadError('limitExceeded')
	let source: string
	try {
		source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
	} catch {
		throw createArchivePayloadError('invalidEncoding')
	}
	if (source.charCodeAt(0) === 0xfeff) throw createArchivePayloadError('invalidEncoding')
	const schema = z.discriminatedUnion('protection', [
		z
			.strictObject({
				...common,
				protection: z.literal('none'),
				payload: z.string().max(Math.ceil(limits.payloadBytes / 3) * 4),
				sha256: z.string().regex(/^[0-9a-f]{64}$/)
			})
			.readonly(),
		passwordHeader
			.unwrap()
			.extend({ payload: z.string().max(Math.ceil((limits.payloadBytes + 16) / 3) * 4) })
			.readonly()
	])
	const result = schema.safeParse(parsePayloadJson(source, { ...limits, depth: 4, jsonValues: 32 }))
	if (!result.success) throw createArchiveEnvelopeError('invalidEnvelope')
	const envelope = result.data
	if (envelope.version === 1 && bytes.byteLength > envelopeBytesLimit)
		throw createArchivePayloadError('limitExceeded')
	if (envelope.protection === 'password') {
		if (
			base64Size(envelope.salt, 16) !== 16 ||
			base64Size(envelope.iv, 12) !== 12 ||
			base64Size(
				envelope.payload,
				envelopePayloadLimits(envelope.version, limits).payloadBytes + 16
			) < 16
		)
			throw createArchiveEnvelopeError('invalidEnvelope')
	} else base64Size(envelope.payload, envelopePayloadLimits(envelope.version, limits).payloadBytes)
	return envelope
}

export function newPasswordHeader(limits: PayloadLimits = resolvePayloadLimits()): PasswordHeader {
	return Object.freeze({
		magic: 'DLF-BACKUP',
		version: envelopeVersion(limits),
		protection: 'password',
		kdf: 'PBKDF2-HMAC-SHA-256',
		iterations: 600000,
		salt: encodeBase64(crypto.getRandomValues(new Uint8Array(16))),
		cipher: 'AES-256-GCM',
		iv: encodeBase64(crypto.getRandomValues(new Uint8Array(12))),
		tagBits: 128
	})
}

export function authenticatedHeader(header: PasswordHeader): Uint8Array<ArrayBuffer> {
	return utf8.encode(
		JSON.stringify([
			header.magic,
			header.version,
			header.protection,
			header.kdf,
			header.iterations,
			header.salt,
			header.cipher,
			header.iv,
			header.tagBits
		])
	)
}

export function gcmOptions(header: PasswordHeader): AesGcmParams {
	return {
		name: 'AES-GCM',
		iv: decodeBase64(header.iv, 12),
		additionalData: authenticatedHeader(header),
		tagLength: 128
	}
}

export function formatEnvelope(
	value: object,
	limits: PayloadLimits = resolvePayloadLimits()
): Uint8Array<ArrayBuffer> {
	const text = JSON.stringify(value)
	if (text.length > envelopeByteLimit(limits)) throw createArchivePayloadError('limitExceeded')
	const bytes = utf8.encode(text)
	if (bytes.length > envelopeByteLimit(limits)) throw createArchivePayloadError('limitExceeded')
	return bytes
}
