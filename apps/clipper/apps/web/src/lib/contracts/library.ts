import type { OrganizationRequest, LibraryView } from '../capture/organization.js'
import type { ActorInstance, Snapshot } from 'xstate'
import type { ArticleSaveResult, LibraryArticle, SaveArticleRequest } from './articles.js'
import type { QueueOpen, QueueReport } from './article-worker.js'
import type { ReadCapabilities, ReadReport, SyncReport } from './storage.js'
export type SaveRef = ActorInstance<Snapshot<ArticleSaveResult>, { type: 'SHUTDOWN' }>
export type SaveSpawner = import('../machines/children.js').ChildSpawner
export type FakeDataRef = ActorInstance<
	Snapshot<import('../samples/machine.js').FakeDataOutcome>,
	{ type: 'SHUTDOWN' }
>
export type FakeDataSpawner = import('../machines/children.js').ChildSpawner
export type LibraryCapability = {
	subscribeTags?: (
		next: (tags: import('../capture/tags.js').NativeTag[]) => void,
		error: () => void
	) => () => void
	bookReader?: import('../epub/reader-contracts.js').BookReaderCapability
	spawnEpubImport?: (
		spawn: SaveSpawner,
		request: import('../epub/import-machine.js').EpubImportInput
	) => ActorInstance<
		Snapshot<import('../epub/contracts.js').EpubImportOutcome>,
		{ type: 'SHUTDOWN' }
	>
	publicationCleanup?: import('../backend/jazz/publication-cleanup.js').PublicationCleanupCapability
	annotations?: import('../backend/jazz/annotations.js').AnnotationCapability
	images?: import('./images.js').ImageCapability
	reader?: import('./reader.js').ReaderCapability
	spawnFakeData?: (spawn: FakeDataSpawner) => FakeDataRef
	search?: import('./search.js').SearchCapability
	spawnOrganization?: (spawn: SaveSpawner, request: OrganizationRequest) => SaveRef
	libraryId: string
	isCurrent: () => boolean
	spawnSave: (spawn: SaveSpawner, request: SaveArticleRequest) => SaveRef
	read: ReadCapabilities
	subscribe: (next: (rows: LibraryArticle[]) => void, error: () => void) => () => void
	worker: QueueOpen
}
export type LibraryEvent =
	| {
			type: 'ATTACH_BOOK'
			documentId: string
			target: import('../epub/reader-contracts.js').BookAttachmentIdentity
			surface: import('../reader/surface.js').ReaderSurface
	  }
	| ({ type: 'OPEN_BOOK' } & import('../epub/reader-contracts.js').BookTarget)
	| { type: 'CLOSE_BOOK'; requestId: string }
	| ({ type: 'IMPORT_EPUB' } & import('../epub/contracts.js').EpubImportRequest)
	| { type: 'CANCEL_IMPORT'; operationId: string }
	| {
			type: 'ANNOTATION'
			command: import('../annotations/schema.js').AnnotationCommand
			book?: import('../epub/reader-contracts.js').BookAttachmentIdentity | undefined
	  }
	| { type: 'RETRY_IMAGE'; id: string }
	| { type: 'IMAGE_ERROR'; id: string; url: string }
	| {
			type: 'READER_EVENT'
			event: import('../machines/reader/experience.js').ReaderExperienceEvent
	  }
	| { type: 'ORGANIZE'; request: OrganizationRequest }
	| { type: 'FILTER'; view: LibraryView; favorites: boolean }
	| { type: 'TAG_FILTER'; keys: string[] }
	| { type: 'QUERY'; query: string }
	| { type: 'RETRY_SEARCH' }
	| { type: 'SEARCH_OPEN' }
	| ReadReport
	| SyncReport
	| QueueReport
	| ({ type: 'ADD' } & SaveArticleRequest)
	| { type: 'CANCEL' }
	| { type: 'SHUTDOWN' }
	| { type: 'CLOSE_READER' }
	| { type: 'OPEN'; id: string }
	| { type: 'RETRY'; id: string }
	| { type: 'ROWS'; rows: LibraryArticle[] }
	| { type: 'LIST_FAILED' }

/** Translated controls published by the library owner alongside its current capabilities. */
export type LibraryControlLabels = {
	heading: string
	openTags: string
	search: string
	filter: string
	retry: string
	tags: string
	tag: string
	addTag: string
	more: string
	capture: { add: string; restore: string; url: string; close: string }
	import: { add: string; open: string; cancel: string }
	filters: {
		status: string
		tags: string
		favorites: string
		options: readonly { value: LibraryView; label: string }[]
	}
}
