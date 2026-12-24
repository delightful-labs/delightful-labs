import { workerCommandScope, workerSessionRevision } from 'delightful-local-first/worker/scope'
import { workerCloseCommand } from 'delightful-local-first/worker/application-protocol'
import { z } from 'zod'
import { annotationCommandSchema } from '../../annotations/schema.js'
import { organizationRequestSchema, libraryViews } from '../../capture/organization.js'
import { uuidSchema } from '../../validation/values.js'
import { readerPreferenceChangeSchema } from '../../reader/schema.js'
import { epubImportRequestSchema } from '../../epub/contracts.js'
import { bookRequestSchema, bookAttachmentSchema } from '../../epub/reader-contracts.js'
function identified<T extends string>(type: T) {
	return z.object({ type: z.literal(type), id: uuidSchema })
}
function simple<T extends string>(type: T) {
	return z.object({ type: z.literal(type) })
}
export const libraryIntentSchema = z.discriminatedUnion('type', [
	bookRequestSchema.extend({ type: z.literal('OPEN_BOOK') }),
	z.object({ type: z.literal('CLOSE_BOOK'), requestId: bookRequestSchema.shape.requestId }),
	epubImportRequestSchema.extend({ type: z.literal('IMPORT_EPUB') }),
	z.object({
		type: z.literal('CANCEL_IMPORT'),
		operationId: epubImportRequestSchema.shape.operationId
	}),
	z.object({
		type: z.literal('ANNOTATION'),
		command: annotationCommandSchema,
		book: bookAttachmentSchema.optional()
	}),
	z.object({ type: z.literal('ADD'), url: z.string().max(8192) }),
	identified('OPEN'),
	identified('RETRY'),
	identified('RETRY_IMAGE'),
	z.object({ type: z.literal('IMAGE_ERROR'), id: z.string().max(8192), url: z.string().max(8192) }),
	simple('CANCEL'),
	simple('CLOSE_READER'),
	simple('SEARCH_OPEN'),
	simple('RETRY_SEARCH'),
	z.object({ type: z.literal('QUERY'), query: z.string().max(8192) }),
	z.object({ type: z.literal('FILTER'), view: z.enum(libraryViews), favorites: z.boolean() }),
	z.object({ type: z.literal('TAG_FILTER'), keys: z.array(z.string().max(512)).max(64) }),
	z.object({ type: z.literal('ORGANIZE'), request: organizationRequestSchema }),
	z.object({
		type: z.literal('READER_EVENT'),
		event: z.discriminatedUnion('type', [
			z.object({ type: z.literal('CHANGE'), change: readerPreferenceChangeSchema }),
			z.object({ type: z.enum(['REFLOW', 'DETACH', 'FOCUS', 'SHOW_CONTROLS']) })
		])
	})
])
export type LibraryIntent = z.infer<typeof libraryIntentSchema>
// Native actor-session identity, independent of a selected library's UI scope.
const identityCommandScope = workerSessionRevision
export const commandSchema = z.discriminatedUnion('type', [
	z.strictObject({
		type: z.literal('ATPROTO'),
		scope: identityCommandScope,
		handle: z.string().min(1).max(1024),
		authorizationScope: z.enum(['atproto', 'atproto repo:at.margin.note']).optional()
	}),
	workerCloseCommand,
	z.strictObject({ type: z.literal('CONNECTIVITY'), online: z.boolean() }),
	z.strictObject({
		type: z.literal('ACCOUNT'),
		scope: identityCommandScope,
		event: z.discriminatedUnion('type', [
			z.strictObject({ type: z.enum(['CREATE', 'LOGOUT', 'RETRY']) }),
			z.strictObject({ type: z.literal('RESTORE'), phrase: z.string().max(4096) })
		])
	}),
	z.strictObject({
		type: z.literal('LIBRARY'),
		scope: workerCommandScope,
		requestId: z.string().uuid(),
		event: libraryIntentSchema
	}),
	z.strictObject({ type: z.literal('MORE'), scope: workerCommandScope }),
	z.strictObject({
		type: z.literal('TAG_EDIT'),
		scope: workerCommandScope,
		id: uuidSchema.optional()
	}),
	z.strictObject({
		type: z.literal('ATTACH'),
		book: bookAttachmentSchema.optional(),
		scope: workerCommandScope,
		documentId: z.string().uuid(),
		images: z.array(z.string().max(24 * 1024)).max(250),
		port: z.instanceof(MessagePort),
		fullscreen: z.strictObject({ supported: z.boolean(), active: z.boolean() })
	}),
	z.strictObject({
		type: z.literal('TAG_FORM'),
		requestId: z.string().uuid(),
		scope: workerCommandScope,
		event: z.discriminatedUnion('type', [
			z.strictObject({ type: z.literal('RESET') }),
			z.strictObject({
				type: z.literal('SELECT'),
				id: z.string().uuid(),
				ids: z.array(z.string().uuid()).max(4096),
				newTag: z.strictObject({ id: z.string().uuid(), name: z.string().max(256) }).optional()
			})
		])
	})
])
export type RuntimeCommand = z.infer<typeof commandSchema>
