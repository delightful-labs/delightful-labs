import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	migrate: {
		highlightAnchors: {
			documentId: m.add.ref('libraryDocuments', { default: null }),
			chapterId: m.add.ref('epubChapters', { default: null }),
			epubId: m.add.ref('epubs', { default: null })
		}
	},
	fromHash: 'c8f9d08bfdaf',
	toHash: 'd2c88f38884b',
	from: {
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
				source: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"canonicalUrl":{"anyOf":[{"format":"uri","maxLength":8192,"type":"string"},{"type":"null"}]},"resolvedUrl":{"format":"uri","maxLength":8192,"type":"string"}},"required":["resolvedUrl","canonicalUrl"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional(),
				html: s.string(),
				text: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId'),
				site: s.rel('sites', 'siteId')
			}
		),
		assets: s.table(
			{
				libraryId: s.uuid(),
				operationId: s.uuid(),
				mediaType: s.string(),
				payload: s.bytes()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId')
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
				preparationVersion: s.enum('structural-1'),
				fragments: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":{"type":"string"},"propertyNames":{"type":"string"},"type":"object"}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				epub: s.rel('epubs', 'epubId')
			}
		),
		epubResources: s.table(
			{
				libraryId: s.uuid(),
				epubId: s.uuid(),
				assetId: s.uuid(),
				path: s.string(),
				mediaType: s.enum('image/png', 'image/jpeg', 'image/gif', 'image/webp'),
				byteLength: s.int()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				epub: s.rel('epubs', 'epubId'),
				asset: s.rel('assets', 'assetId')
			}
		),
		epubs: s.table(
			{
				libraryId: s.uuid(),
				operationId: s.uuid(),
				archiveId: s.uuid(),
				archiveHash: s.string(),
				sourceBytes: s.int(),
				metadata: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":false,"properties":{"creator":{"maxLength":4096,"type":"string"},"direction":{"enum":["ltr","rtl","auto"],"type":"string"},"identifier":{"maxLength":4096,"type":"string"},"language":{"maxLength":256,"type":"string"},"title":{"maxLength":4096,"type":"string"}},"required":["title","creator","language","identifier","direction"],"type":"object"}'
					)
				),
				spine: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","items":{"additionalProperties":false,"properties":{"index":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"linear":{"type":"boolean"},"path":{"maxLength":4096,"minLength":1,"type":"string"}},"required":["path","index","linear"],"type":"object"},"maxItems":5000,"minItems":1,"type":"array"}'
					)
				),
				preparationVersion: s.enum('structural-1'),
				navigation: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","items":{"additionalProperties":false,"properties":{"depth":{"maximum":64,"minimum":0,"type":"integer"},"fragment":{"maxLength":4096,"type":"string"},"label":{"maxLength":4096,"type":"string"},"path":{"maxLength":4096,"minLength":1,"type":"string"}},"required":["label","path","fragment","depth"],"type":"object"},"maxItems":5000,"type":"array"}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId'),
				archive: s.rel('assets', 'archiveId'),
				chapters: s.reverse('epubChapters', 'epub'),
				resources: s.reverse('epubResources', 'epub')
			}
		),
		highlightAnchors: s.table(
			{
				highlightId: s.uuid(),
				kind: s.enum('source', 'reader'),
				normalizationVersion: s.string(),
				textHash: s.string(),
				textLengthCodePoints: s.int().optional(),
				sourceDate: s.timestamp().optional(),
				range: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":false,"properties":{"after":{"type":"string"},"before":{"type":"string"},"end":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"matched":{"type":"string"},"start":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"version":{"maximum":9007199254740991,"minimum":0,"type":"integer"}},"required":["before","matched","after"],"type":"object"}'
					)
				),
				sourceCodePointPosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"end":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"start":{"maximum":9007199254740991,"minimum":0,"type":"integer"}},"required":["start","end"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional()
			},
			{
				highlight: s.rel('highlights', 'highlightId')
			}
		),
		highlights: s.table(
			{
				libraryId: s.uuid(),
				documentId: s.uuid(),
				source: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				document: s.rel('libraryDocuments', 'documentId'),
				anchors: s.reverse('highlightAnchors', 'highlight'),
				notes: s.reverse('notes', 'highlight')
			}
		),
		libraries: s.table(
			{
				ownerId: s.uuid(),
				bootstrapVersion: s.string(),
				readerTheme: s.enum('system', 'light', 'dark').default('system'),
				readerFont: s.enum('serif', 'sans').default('serif'),
				readerSize: s.int().default(20),
				readerSpacing: s.float().default(1.6),
				readerWidth: s.int().default(65)
			},
			{
				publications: s.reverse('publications', 'library')
			}
		),
		libraryDocuments: s.table(
			{
				libraryId: s.uuid(),
				sourceUrl: s.string().optional(),
				readingProgress: s.float().default(0),
				resumePosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"interactedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"offset":{"maximum":10000000,"minimum":0,"type":"integer"},"prefix":{"maxLength":48,"type":"string"},"quote":{"maxLength":160,"minLength":1,"type":"string"},"suffix":{"maxLength":48,"type":"string"},"version":{"const":1,"type":"number"}},"required":["version","offset","quote","prefix","suffix","interactedAt"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional()
					.default(null),
				epubResumePosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"chapterId":{"pattern":"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$","type":"string"},"interactedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"offset":{"maximum":10000000,"minimum":0,"type":"integer"},"path":{"maxLength":4096,"minLength":1,"type":"string"},"prefix":{"maxLength":48,"type":"string"},"preparationVersion":{"const":"structural-1","type":"string"},"quote":{"maxLength":160,"minLength":1,"type":"string"},"suffix":{"maxLength":48,"type":"string"},"textHash":{"pattern":"^[a-f0-9]{64}$","type":"string"},"version":{"const":2,"type":"number"}},"required":["version","offset","quote","prefix","suffix","interactedAt","chapterId","path","preparationVersion","textHash"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional()
					.default(null),
				status: s.enum('inbox', 'later', 'archive').default('inbox'),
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
		notes: s.table(
			{
				libraryId: s.uuid(),
				documentId: s.uuid(),
				source: s.string().optional(),
				highlightId: s.uuid().optional(),
				text: s.string().default('').merge('text')
			},
			{
				library: s.rel('libraries', 'libraryId'),
				document: s.rel('libraryDocuments', 'documentId'),
				highlight: s.rel('highlights', 'highlightId')
			}
		),
		publications: s.table(
			{
				libraryId: s.uuid(),
				highlightId: s.uuid().optional(),
				noteId: s.uuid().optional(),
				publishingDid: s.string(),
				lifecycle: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","oneOf":[{"additionalProperties":false,"properties":{"state":{"const":"private","type":"string"}},"required":["state"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"requested","type":"string"}},"required":["state"],"type":"object"},{"additionalProperties":false,"properties":{"record":{"oneOf":[{"additionalProperties":false,"properties":{"$type":{"const":"at.margin.note","type":"string"},"createdAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"modifiedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"motivation":{"const":"highlighting","type":"string"},"target":{"additionalProperties":false,"properties":{"selector":{"additionalProperties":false,"properties":{"exact":{"minLength":1,"type":"string"},"prefix":{"type":"string"},"suffix":{"type":"string"},"type":{"const":"TextQuoteSelector","type":"string"}},"required":["type","exact"],"type":"object"},"source":{"format":"uri","type":"string"}},"required":["source","selector"],"type":"object"}},"required":["$type","createdAt","motivation","target"],"type":"object"},{"additionalProperties":false,"properties":{"$type":{"const":"at.margin.note","type":"string"},"body":{"additionalProperties":false,"properties":{"format":{"const":"text/plain","type":"string"},"value":{"type":"string"}},"required":["value","format"],"type":"object"},"createdAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"modifiedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"motivation":{"const":"commenting","type":"string"},"target":{"additionalProperties":false,"properties":{"selector":{"additionalProperties":false,"properties":{"exact":{"minLength":1,"type":"string"},"prefix":{"type":"string"},"suffix":{"type":"string"},"type":{"const":"TextQuoteSelector","type":"string"}},"required":["type","exact"],"type":"object"},"source":{"format":"uri","type":"string"}},"required":["source"],"type":"object"}},"required":["$type","createdAt","motivation","target","body"],"type":"object"}]},"state":{"const":"issued","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri","record"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"published","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri"],"type":"object"},{"additionalProperties":false,"properties":{"cid":{"type":"string"},"state":{"const":"unpublishing","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri","cid"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"unpublished","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri"],"type":"object"}]}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				highlight: s.rel('highlights', 'highlightId'),
				note: s.rel('notes', 'noteId')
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
		storageOperations: s.table(
			{
				libraryId: s.uuid(),
				payloadHash: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId')
			}
		)
	},
	to: {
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
				source: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"canonicalUrl":{"anyOf":[{"format":"uri","maxLength":8192,"type":"string"},{"type":"null"}]},"resolvedUrl":{"format":"uri","maxLength":8192,"type":"string"}},"required":["resolvedUrl","canonicalUrl"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional(),
				html: s.string(),
				text: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId'),
				site: s.rel('sites', 'siteId')
			}
		),
		assets: s.table(
			{
				libraryId: s.uuid(),
				operationId: s.uuid(),
				mediaType: s.string(),
				payload: s.bytes()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId')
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
				preparationVersion: s.enum('structural-1'),
				fragments: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":{"type":"string"},"propertyNames":{"type":"string"},"type":"object"}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				epub: s.rel('epubs', 'epubId')
			}
		),
		epubResources: s.table(
			{
				libraryId: s.uuid(),
				epubId: s.uuid(),
				assetId: s.uuid(),
				path: s.string(),
				mediaType: s.enum('image/png', 'image/jpeg', 'image/gif', 'image/webp'),
				byteLength: s.int()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				epub: s.rel('epubs', 'epubId'),
				asset: s.rel('assets', 'assetId')
			}
		),
		epubs: s.table(
			{
				libraryId: s.uuid(),
				operationId: s.uuid(),
				archiveId: s.uuid(),
				archiveHash: s.string(),
				sourceBytes: s.int(),
				metadata: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":false,"properties":{"creator":{"maxLength":4096,"type":"string"},"direction":{"enum":["ltr","rtl","auto"],"type":"string"},"identifier":{"maxLength":4096,"type":"string"},"language":{"maxLength":256,"type":"string"},"title":{"maxLength":4096,"type":"string"}},"required":["title","creator","language","identifier","direction"],"type":"object"}'
					)
				),
				spine: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","items":{"additionalProperties":false,"properties":{"index":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"linear":{"type":"boolean"},"path":{"maxLength":4096,"minLength":1,"type":"string"}},"required":["path","index","linear"],"type":"object"},"maxItems":5000,"minItems":1,"type":"array"}'
					)
				),
				preparationVersion: s.enum('structural-1'),
				navigation: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","items":{"additionalProperties":false,"properties":{"depth":{"maximum":64,"minimum":0,"type":"integer"},"fragment":{"maxLength":4096,"type":"string"},"label":{"maxLength":4096,"type":"string"},"path":{"maxLength":4096,"minLength":1,"type":"string"}},"required":["label","path","fragment","depth"],"type":"object"},"maxItems":5000,"type":"array"}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				operation: s.rel('storageOperations', 'operationId'),
				archive: s.rel('assets', 'archiveId'),
				chapters: s.reverse('epubChapters', 'epub'),
				resources: s.reverse('epubResources', 'epub')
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
				range: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","additionalProperties":false,"properties":{"after":{"type":"string"},"before":{"type":"string"},"end":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"matched":{"type":"string"},"start":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"version":{"maximum":9007199254740991,"minimum":0,"type":"integer"}},"required":["before","matched","after"],"type":"object"}'
					)
				),
				sourceCodePointPosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"end":{"maximum":9007199254740991,"minimum":0,"type":"integer"},"start":{"maximum":9007199254740991,"minimum":0,"type":"integer"}},"required":["start","end"],"type":"object"},{"type":"null"}]}'
						)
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
		highlights: s.table(
			{
				libraryId: s.uuid(),
				documentId: s.uuid(),
				source: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId'),
				document: s.rel('libraryDocuments', 'documentId'),
				anchors: s.reverse('highlightAnchors', 'highlight'),
				notes: s.reverse('notes', 'highlight')
			}
		),
		libraries: s.table(
			{
				ownerId: s.uuid(),
				bootstrapVersion: s.string(),
				readerTheme: s.enum('system', 'light', 'dark').default('system'),
				readerFont: s.enum('serif', 'sans').default('serif'),
				readerSize: s.int().default(20),
				readerSpacing: s.float().default(1.6),
				readerWidth: s.int().default(65)
			},
			{
				publications: s.reverse('publications', 'library')
			}
		),
		libraryDocuments: s.table(
			{
				libraryId: s.uuid(),
				sourceUrl: s.string().optional(),
				readingProgress: s.float().default(0),
				resumePosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"interactedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"offset":{"maximum":10000000,"minimum":0,"type":"integer"},"prefix":{"maxLength":48,"type":"string"},"quote":{"maxLength":160,"minLength":1,"type":"string"},"suffix":{"maxLength":48,"type":"string"},"version":{"const":1,"type":"number"}},"required":["version","offset","quote","prefix","suffix","interactedAt"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional()
					.default(null),
				epubResumePosition: s
					.json(
						JSON.parse(
							'{"$schema":"http://json-schema.org/draft-07/schema#","anyOf":[{"additionalProperties":false,"properties":{"chapterId":{"pattern":"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$","type":"string"},"interactedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"offset":{"maximum":10000000,"minimum":0,"type":"integer"},"path":{"maxLength":4096,"minLength":1,"type":"string"},"prefix":{"maxLength":48,"type":"string"},"preparationVersion":{"const":"structural-1","type":"string"},"quote":{"maxLength":160,"minLength":1,"type":"string"},"suffix":{"maxLength":48,"type":"string"},"textHash":{"pattern":"^[a-f0-9]{64}$","type":"string"},"version":{"const":2,"type":"number"}},"required":["version","offset","quote","prefix","suffix","interactedAt","chapterId","path","preparationVersion","textHash"],"type":"object"},{"type":"null"}]}'
						)
					)
					.optional()
					.default(null),
				status: s.enum('inbox', 'later', 'archive').default('inbox'),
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
		notes: s.table(
			{
				libraryId: s.uuid(),
				documentId: s.uuid(),
				source: s.string().optional(),
				highlightId: s.uuid().optional(),
				text: s.string().default('').merge('text')
			},
			{
				library: s.rel('libraries', 'libraryId'),
				document: s.rel('libraryDocuments', 'documentId'),
				highlight: s.rel('highlights', 'highlightId')
			}
		),
		publications: s.table(
			{
				libraryId: s.uuid(),
				highlightId: s.uuid().optional(),
				noteId: s.uuid().optional(),
				publishingDid: s.string(),
				lifecycle: s.json(
					JSON.parse(
						'{"$schema":"http://json-schema.org/draft-07/schema#","oneOf":[{"additionalProperties":false,"properties":{"state":{"const":"private","type":"string"}},"required":["state"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"requested","type":"string"}},"required":["state"],"type":"object"},{"additionalProperties":false,"properties":{"record":{"oneOf":[{"additionalProperties":false,"properties":{"$type":{"const":"at.margin.note","type":"string"},"createdAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"modifiedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"motivation":{"const":"highlighting","type":"string"},"target":{"additionalProperties":false,"properties":{"selector":{"additionalProperties":false,"properties":{"exact":{"minLength":1,"type":"string"},"prefix":{"type":"string"},"suffix":{"type":"string"},"type":{"const":"TextQuoteSelector","type":"string"}},"required":["type","exact"],"type":"object"},"source":{"format":"uri","type":"string"}},"required":["source","selector"],"type":"object"}},"required":["$type","createdAt","motivation","target"],"type":"object"},{"additionalProperties":false,"properties":{"$type":{"const":"at.margin.note","type":"string"},"body":{"additionalProperties":false,"properties":{"format":{"const":"text/plain","type":"string"},"value":{"type":"string"}},"required":["value","format"],"type":"object"},"createdAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"modifiedAt":{"format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$","type":"string"},"motivation":{"const":"commenting","type":"string"},"target":{"additionalProperties":false,"properties":{"selector":{"additionalProperties":false,"properties":{"exact":{"minLength":1,"type":"string"},"prefix":{"type":"string"},"suffix":{"type":"string"},"type":{"const":"TextQuoteSelector","type":"string"}},"required":["type","exact"],"type":"object"},"source":{"format":"uri","type":"string"}},"required":["source"],"type":"object"}},"required":["$type","createdAt","motivation","target","body"],"type":"object"}]},"state":{"const":"issued","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri","record"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"published","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri"],"type":"object"},{"additionalProperties":false,"properties":{"cid":{"type":"string"},"state":{"const":"unpublishing","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri","cid"],"type":"object"},{"additionalProperties":false,"properties":{"state":{"const":"unpublished","type":"string"},"uri":{"maxLength":8192,"type":"string"}},"required":["state","uri"],"type":"object"}]}'
					)
				)
			},
			{
				library: s.rel('libraries', 'libraryId'),
				highlight: s.rel('highlights', 'highlightId'),
				note: s.rel('notes', 'noteId')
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
		storageOperations: s.table(
			{
				libraryId: s.uuid(),
				payloadHash: s.string()
			},
			{
				library: s.rel('libraries', 'libraryId')
			}
		)
	}
})
