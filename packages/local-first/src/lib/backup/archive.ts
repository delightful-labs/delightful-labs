/** Portable payload codec only. Envelope crypto and domain validation are separate steps. */
export { encodeArchivePayload, parseArchivePayload } from './payload.js'
export {
	createArchivePayloadError,
	isArchivePayloadError,
	payloadLimits,
	payloadCeilings,
	type ArchiveAttachment,
	type ArchivePayload,
	type ArchivePayloadErrorCode,
	type ArchiveRecord,
	type ArchiveValue,
	type PayloadLimitOverrides,
	type PayloadLimits
} from './types.js'
