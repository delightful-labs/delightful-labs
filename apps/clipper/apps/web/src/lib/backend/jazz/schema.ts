import { tagFields, assignmentFields } from 'delightful-tags/schema'
import { epubSchema, epubChapterSchema, epubResourceSchema } from '../../epub/schema.js'
import {
	encodedResumePositionSchema,
	encodedBookResumePositionSchema
} from '../../reader/schema.js'
import { preferenceSchemas, defaultPreferences } from '../../reader/preferences.js'
import { schema as s } from 'jazz-tools'
import { nativeRangeSchema } from '../../annotations/schema.js'
import { publicationLifecycleSchema } from '../../annotations/publication.js'
import { z } from 'zod'
import { tables as authTables } from './auth-schema.js'
import { captureSourceSchema } from '../../capture/article-schema.js'
import { documentReadingStatusSchema } from '../../capture/document-schema.js'

function nativeEnumValues<Value extends string>(values: Value[]): [Value, ...Value[]] {
	const [first, ...rest] = values
	if (first === undefined) throw new Error('Empty enum')
	return [first, ...rest]
}
export const schema = s.defineSchema({
	...authTables,
	publications: s.table(
		{
			libraryId: s.uuid(),
			highlightId: s.uuid().optional(),
			noteId: s.uuid().optional(),
			publishingDid: s.string(),
			lifecycle: s.json(publicationLifecycleSchema)
		},
		{
			library: s.rel('libraries', 'libraryId'),
			highlight: s.rel('highlights', 'highlightId'),
			note: s.rel('notes', 'noteId')
		}
	),
	notes: s.table(
		{
			libraryId: s.uuid(),
			documentId: s.uuid(),
			source: s.string().optional(),
			highlightId: s.uuid().optional(),
			text: s.string().merge('text').default('')
		},
		{
			library: s.rel('libraries', 'libraryId'),
			document: s.rel('libraryDocuments', 'documentId'),
			highlight: s.rel('highlights', 'highlightId')
		}
	),
	highlights: s.table(
		{ libraryId: s.uuid(), documentId: s.uuid(), source: s.string() },
		{
			library: s.rel('libraries', 'libraryId'),
			document: s.rel('libraryDocuments', 'documentId'),
			anchors: s.reverse('highlightAnchors', 'highlight'),
			notes: s.reverse('notes', 'highlight')
		}
	),
	highlightAnchors: s.table(
		{
			highlightId: s.uuid(),
			documentId: s.uuid().optional(),
			chapterId: s.uuid().optional(),
			epubId: s.uuid().optional(),
			kind: s.enum('source', 'reader'),
			normalizationVersion: s.string(),
			textHash: s.string(),
			textLengthCodePoints: s.int().optional(),
			sourceDate: s.timestamp().optional(),
			range: s.json(nativeRangeSchema),
			sourceCodePointPosition: s
				.json(
					z
						.object({
							start: z.number().int().nonnegative(),
							end: z.number().int().nonnegative()
						})
						.nullable()
				)
				.optional()
		},
		{
			highlight: s.rel('highlights', 'highlightId'),
			chapter: s.rel('epubChapters', 'chapterId'),
			document: s.rel('libraryDocuments', 'documentId'),
			epub: s.rel('epubs', 'epubId')
		}
	),
	articleImages: s.table(
		{
			libraryId: s.uuid(),
			articleId: s.uuid(),
			sourceUrl: s.string(),
			status: s.string(),
			assetId: s.uuid().optional(),
			retryable: s.boolean()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			article: s.rel('articles', 'articleId'),
			asset: s.rel('assets', 'assetId')
		}
	),
	tags: s.table(
		{
			libraryId: s.uuid(),
			...tagFields(s)
		},
		{ library: s.rel('libraries', 'libraryId'), memberships: s.reverse('documentTags', 'tag') }
	),
	documentTags: s.table(
		{ libraryId: s.uuid(), documentId: s.uuid(), ...assignmentFields(s) },
		{
			library: s.rel('libraries', 'libraryId'),
			document: s.rel('libraryDocuments', 'documentId'),
			tag: s.rel('tags', 'tagId')
		}
	),
	libraryDocuments: s.table(
		{
			libraryId: s.uuid(),
			sourceUrl: s.string().optional(),
			readingProgress: s.float().default(0),
			resumePosition: s.json(encodedResumePositionSchema.nullable()).optional().default(null),
			epubResumePosition: s
				.json(encodedBookResumePositionSchema.nullable())
				.optional()
				.default(null),
			status: s.enum(...nativeEnumValues(documentReadingStatusSchema.options)).default('inbox'),
			favorite: s.boolean().default(false),
			trashed: s.boolean().default(false),
			attachmentId: s.uuid().optional(),
			epubId: s.uuid().optional()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			attachment: s.rel('articles', 'attachmentId'),
			epub: s.rel('epubs', 'epubId'),
			captures: s.reverse('documentCaptures', 'document')
		}
	),
	documentCaptures: s.table(
		{
			libraryId: s.uuid(),
			documentId: s.uuid(),
			operationId: s.uuid().optional(),
			failure: s.string().optional()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			document: s.rel('libraryDocuments', 'documentId')
		}
	),
	sites: s.table(
		{
			libraryId: s.uuid(),
			origin: s.string(),
			name: s.string().optional(),
			faviconId: s.uuid().optional()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			favicon: s.rel('assets', 'faviconId')
		}
	),
	articles: s.table(
		{
			libraryId: s.uuid(),
			operationId: s.uuid(),
			title: s.string(),
			excerpt: s.string().optional(),
			author: s.string().optional(),
			publishedAt: s.string().optional(),
			language: s.string().optional(),
			siteId: s.uuid().optional(),
			source: s.json(captureSourceSchema.nullable()).optional(),
			html: s.string(),
			text: s.string()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			operation: s.rel('storageOperations', 'operationId'),
			site: s.rel('sites', 'siteId')
		}
	),
	libraries: s.table(
		{
			ownerId: s.uuid(),
			bootstrapVersion: s.string(),
			readerTheme: s
				.enum(...nativeEnumValues(preferenceSchemas.theme.options))
				.default(defaultPreferences.theme),
			readerFont: s
				.enum(...nativeEnumValues(preferenceSchemas.font.options))
				.default(defaultPreferences.font),
			readerSize: s.int().default(defaultPreferences.size),
			readerSpacing: s.float().default(defaultPreferences.spacing),
			readerWidth: s.int().default(defaultPreferences.width)
		},
		{ publications: s.reverse('publications', 'library') }
	),
	epubs: s.table(
		{
			libraryId: s.uuid(),
			operationId: s.uuid(),
			archiveId: s.uuid(),
			archiveHash: s.string(),
			sourceBytes: s.int(),
			metadata: s.json(epubSchema.shape.metadata),
			spine: s.json(epubSchema.shape.spine),
			preparationVersion: s.enum(epubSchema.shape.preparationVersion.value),
			navigation: s.json(epubSchema.shape.navigation)
		},
		{
			library: s.rel('libraries', 'libraryId'),
			operation: s.rel('storageOperations', 'operationId'),
			archive: s.rel('assets', 'archiveId'),
			chapters: s.reverse('epubChapters', 'epub'),
			resources: s.reverse('epubResources', 'epub')
		}
	),
	epubChapters: s.table(
		{
			libraryId: s.uuid(),
			epubId: s.uuid(),
			path: s.string(),
			index: s.int(),
			linear: s.boolean(),
			html: s.string(),
			text: s.string(),
			textHash: s.string(),
			preparationVersion: s.enum(epubSchema.shape.preparationVersion.value),
			fragments: s.json(epubChapterSchema.shape.fragments)
		},
		{ library: s.rel('libraries', 'libraryId'), epub: s.rel('epubs', 'epubId') }
	),
	epubResources: s.table(
		{
			libraryId: s.uuid(),
			epubId: s.uuid(),
			assetId: s.uuid(),
			path: s.string(),
			mediaType: s.enum(...nativeEnumValues(epubResourceSchema.shape.mediaType.options)),
			byteLength: s.int()
		},
		{
			library: s.rel('libraries', 'libraryId'),
			epub: s.rel('epubs', 'epubId'),
			asset: s.rel('assets', 'assetId')
		}
	),
	storageOperations: s.table(
		{ libraryId: s.uuid(), payloadHash: s.string() },
		{ library: s.rel('libraries', 'libraryId') }
	),
	assets: s.table(
		{ libraryId: s.uuid(), operationId: s.uuid(), mediaType: s.string(), payload: s.bytes() },
		{
			library: s.rel('libraries', 'libraryId'),
			operation: s.rel('storageOperations', 'operationId')
		}
	)
})
