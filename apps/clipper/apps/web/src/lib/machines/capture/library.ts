import { articleStatuses } from '../../capture/organization.js'
import type { LibraryControlLabels } from '../../contracts/library.js'
import type { ComponentProps } from 'svelte'
import type { TagManager } from 'delightful-ui'
import {
	emptyLibraryIndex,
	reconcileLibraryIndex,
	indexedRow,
	type LibraryIndex
} from '../../capture/library-index.js'
import { createBoundObservationLogic } from 'delightful-local-first/data/observation-workflow'
import { createOwnedOperation } from 'delightful-local-first/lifecycle/operation/workflow'
import {
	bookReaderMachine,
	selectBookReadingAttachment,
	selectBookReaderView
} from '../../epub/reader-machine.js'
import type { EpubImportInput } from '../../epub/import-machine.js'
import type { EpubImportOutcome, EpubImportResult } from '../../epub/contracts.js'
import type { ObservationReleaseOutcome } from 'delightful-local-first/data/observation-workflow'
import { publicationCleanupMachine } from '../../annotations/publication-cleanup.js'
import { annotationsMachine, selectAnnotations } from '../../annotations/machine.js'
import { documentReadingProgress } from '../../reader/schema.js'
import type { EventPayload } from '../events.js'
import { types, createCallbackLogic, setup, matchesState, type SnapshotFrom } from 'xstate'
import { imageQueueMachine } from '../../images/queue-machine.js'
import { readerExperienceMachine, selectReaderExperience } from '../reader/experience.js'
import type { FakeDataOutcome } from '../../samples/machine.js'

import {
	canRequestOrganization,
	isTagManagementRequest,
	libraryViews,
	matchesLibraryFilter
} from '../../capture/organization.js'
import type { OrganizationRequest, LibraryView } from '../../capture/organization.js'
import { z } from 'zod'
import { createSearchMachine, selectSearchView } from '../../search/machine.js'
import { querySchema } from '../../search/schema.js'
import { matchesTags } from '../../capture/tags.js'
import { readingProgressText } from '../reader/experience.js'
import { action, noun, t, namedAction } from '../../localization/index.js'
import { bookHref } from '../../epub/routes.js'
import { normalizedSource } from '../../capture/source.js'
import { stateFeedback } from '../../contracts/feedback.js'
import type { WorkflowMessage } from '../../contracts/feedback.js'
import type {
	LibraryCapability,
	LibraryEvent,
	SaveRef,
	FakeDataRef
} from '../../contracts/library.js'
import type { ArticleSaveResult, LibraryArticle, ArticleContent } from '../../contracts/articles.js'
import type { QueueControl } from '../../contracts/article-worker.js'
import type { ReadResult } from '../../contracts/storage.js'
import { syncOwnerMachine } from '../storage/sync-owner.js'
import { readRecordMachine } from '../storage/read.js'
function required<T>(v: T | undefined): T {
	if (v === undefined) throw new Error('Library unavailable')
	return v
}
function saveOutcome(result: ArticleSaveResult | FakeDataOutcome): ArticleSaveResult {
	if (typeof result === 'string') throw new Error('Expected article write outcome')
	return result
}
function savedResult(value: ArticleSaveResult | FakeDataOutcome) {
	const result = saveOutcome(value)
	if (result.kind !== 'saved' && result.kind !== 'duplicate')
		throw new Error('Expected locally saved result')
	return result
}
type Event =
	| { type: 'TAG_ROWS'; rows: import('../../capture/tags.js').NativeTag[] }
	| { type: 'TAG_ROWS_FAILED' }
	| LibraryEvent
	| { type: 'CAPTURE_UPDATED' | 'CAPTURE_SAVED' }
	| { type: 'WATCH_RECEIPTS'; result: ArticleSaveResult }
	| {
			type: 'WRITE_DONE'
			actorId: string
			output: ArticleSaveResult | FakeDataOutcome
	  }
	| { type: 'WRITE_ERROR'; actorId: string; error: unknown }
type WriteReport = Extract<Event, { type: 'WRITE_DONE' | 'WRITE_ERROR' }>
type LibraryInput = LibraryCapability & {
	/** The account host owns native release and must observe disposal failure before completion. */
	reportDisposalFailure?: (error: unknown) => void
}
type Context = {
	managedTags: import('../../capture/tags.js').NativeTag[]

	bookRequestId: string
	epubRequest: EpubImportInput | undefined
	epubGeneration: number
	epubResult: EpubImportResult | undefined
	fakeDataRef: FakeDataRef | undefined
	organizationRef: SaveRef | undefined
	organizationRequest: OrganizationRequest | undefined
	organizationId: string
	organizationOperations: Record<string, string>
	view: LibraryView
	favorites: boolean
	selectedTags: string[]
	query: string
	capability: LibraryInput | undefined
	saveRef: SaveRef | undefined
	url: string
	content: ArticleContent | undefined
	captureId: string
	captureReady: boolean
	readerId: string
	readerGeneration: number
	reader: ReadResult | undefined
	rows: LibraryArticle[]
	rowIndex: LibraryIndex
	listFailed: boolean
	sync: Record<string, 'pending' | 'accepted' | 'rejected'>
	failure: string
	backgroundId: string
	backgroundCancelable: boolean
	background: Record<string, WorkflowMessage>
}
function hasWatchableReceipts(result: ArticleSaveResult) {
	if (result.kind !== 'saved' && result.kind !== 'duplicate') return false
	return result.receipts.length > 0
}
function shouldReopenReader(context: Context, rows: LibraryArticle[]) {
	if (!context.readerId) return false
	if (context.reader?.kind === 'available') return false
	return rows.some((row) => row.id === context.readerId && !!row.readable)
}
function isValidSourceUrl(url: string) {
	try {
		normalizedSource(url)
		return true
	} catch {
		return false
	}
}
function articleControlLabels(row: LibraryArticle) {
	return {
		progress: readingProgressText(row.readingProgress),
		manage: row.contentKind === 'epub' ? action('manage', 'book') : t('library.article_actions'),
		retry: t('actions.retry'),
		status: t('library.status_label'),
		statuses: articleStatuses.map((value) => ({ value, label: t(`library.views.${value}`) })),
		favorite: t(row.favorite ? 'library.unfavorite' : 'library.favorite'),
		trash: row.trashed ? action('restore', 'article') : action('move_to', 'trash'),
		tags: noun('tag', 2)
	}
}
export type ArticleControlLabels = ReturnType<typeof articleControlLabels>
type Meta = {
	libraryLabels?: LibraryControlLabels
	tagLabels?: ComponentProps<typeof TagManager>['labels']
	channel?: string
	name?: string
	variant?: WorkflowMessage['variant']
	priority?: number
	message?: (c: Context) => WorkflowMessage
	display?: true
}
function organizationStatuses(context: Context, documentId: string) {
	return Object.entries(context.organizationOperations)
		.filter(([, id]) => id === documentId)
		.map(([operationId]) => context.sync[operationId])
}
const actors = {
	tagSubscription: createCallbackLogic<never, LibraryInput | undefined>(({ input, sendBack }) =>
		input?.subscribeTags?.(
			(rows) => sendBack({ type: 'TAG_ROWS', rows }),
			() => sendBack({ type: 'TAG_ROWS_FAILED' })
		)
	),
	bookReader: bookReaderMachine,
	epubImport: createOwnedOperation<EpubImportInput, EpubImportOutcome, { type: 'SHUTDOWN' }>(),
	annotations: annotationsMachine,
	publicationCleanup: publicationCleanupMachine,
	readerExperience: readerExperienceMachine,
	images: imageQueueMachine,
	search: createSearchMachine(),
	collection: createBoundObservationLogic<
		LibraryArticle[],
		LibraryInput | undefined,
		| Extract<LibraryEvent, { type: 'ROWS' | 'LIST_FAILED' }>
		| {
				type: 'COLLECTION_RELEASED'
				input: LibraryInput | undefined
				outcome: ObservationReleaseOutcome
		  }
	>({
		observe: (input, publish, failed) => input?.subscribe(publish, failed),
		observed: (_input, rows) => ({ type: 'ROWS', rows }),
		failed: () => ({ type: 'LIST_FAILED' }),
		disposalFailed: (input, error) => input?.reportDisposalFailure?.(error),
		released: (input, outcome) => ({ type: 'COLLECTION_RELEASED', input, outcome })
	}),
	worker: createCallbackLogic<QueueControl, LibraryCapability | undefined>(
		({ input, receive, sendBack }) => {
			if (!input) {
				sendBack({ type: 'BACKGROUND_CLOSED' })
				return
			}
			try {
				const resource = input.worker(sendBack)
				receive(resource.send)
				return () => {
					void resource.stop()
				}
			} catch {
				sendBack({ type: 'BACKGROUND_ERROR' })
				sendBack({ type: 'BACKGROUND_CLOSED' })
				return
			}
		}
	),
	receipts: syncOwnerMachine,
	read: readRecordMachine
}
export const libraryMachine = setup({
	schemas: {
		context: types<Context>(),
		events: {
			TAG_ROWS: types<{ rows: import('../../capture/tags.js').NativeTag[] }>(),
			TAG_ROWS_FAILED: types(),
			ATTACH_BOOK: types<EventPayload<Event, 'ATTACH_BOOK'>>(),
			OPEN_BOOK: types<EventPayload<Event, 'OPEN_BOOK'>>(),
			CLOSE_BOOK: types<EventPayload<Event, 'CLOSE_BOOK'>>(),
			IMPORT_EPUB: types<EventPayload<Event, 'IMPORT_EPUB'>>(),
			CANCEL_IMPORT: types<EventPayload<Event, 'CANCEL_IMPORT'>>(),
			ANNOTATION: types<EventPayload<Event, 'ANNOTATION'>>(),
			WRITE_DONE: types<{ actorId: string; output: ArticleSaveResult | FakeDataOutcome }>(),
			WRITE_ERROR: types<{ actorId: string; error: unknown }>(),
			RETRY_IMAGE: types<EventPayload<Event, 'RETRY_IMAGE'>>(),
			IMAGE_ERROR: types<EventPayload<Event, 'IMAGE_ERROR'>>(),
			READER_EVENT: types<EventPayload<Event, 'READER_EVENT'>>(),
			ORGANIZE: types<EventPayload<Event, 'ORGANIZE'>>(),
			FILTER: types<EventPayload<Event, 'FILTER'>>(),
			TAG_FILTER: types<EventPayload<Event, 'TAG_FILTER'>>(),
			QUERY: types<EventPayload<Event, 'QUERY'>>(),
			RETRY_SEARCH: types<EventPayload<Event, 'RETRY_SEARCH'>>(),
			SEARCH_OPEN: types<EventPayload<Event, 'SEARCH_OPEN'>>(),
			READ_RESULT: types<EventPayload<Event, 'READ_RESULT'>>(),
			SYNC: types<EventPayload<Event, 'SYNC'>>(),
			BACKGROUND_STATUS: types<EventPayload<Event, 'BACKGROUND_STATUS'>>(),
			BACKGROUND_SAVED: types<EventPayload<Event, 'BACKGROUND_SAVED'>>(),
			BACKGROUND_CLOSED: types<EventPayload<Event, 'BACKGROUND_CLOSED'>>(),
			BACKGROUND_ERROR: types<EventPayload<Event, 'BACKGROUND_ERROR'>>(),
			ADD: types<EventPayload<Event, 'ADD'>>(),
			CANCEL: types<EventPayload<Event, 'CANCEL'>>(),
			SHUTDOWN: types<EventPayload<Event, 'SHUTDOWN'>>(),
			CLOSE_READER: types<EventPayload<Event, 'CLOSE_READER'>>(),
			OPEN: types<EventPayload<Event, 'OPEN'>>(),
			RETRY: types<EventPayload<Event, 'RETRY'>>(),
			ROWS: types<EventPayload<Event, 'ROWS'>>(),
			LIST_FAILED: types<EventPayload<Event, 'LIST_FAILED'>>(),
			COLLECTION_RELEASED: types<{
				input: LibraryInput | undefined
				outcome: ObservationReleaseOutcome
			}>(),
			CAPTURE_SAVED: types<EventPayload<Event, 'CAPTURE_SAVED'>>(),
			WATCH_RECEIPTS: types<EventPayload<Event, 'WATCH_RECEIPTS'>>()
		},
		internalEvents: { CAPTURE_UPDATED: types() },
		input: types<LibraryInput | undefined>(),
		output: types<{ outcome: 'released' | 'unresolved' }>(),
		meta: types<Meta>(),
		tags: types<string>(),
		children: {
			tagSubscription: types<import('xstate').ActorRefFrom<typeof actors.tagSubscription>>(),
			bookReader: types<import('xstate').ActorRefFrom<typeof bookReaderMachine>>(),
			epubImport: types<import('xstate').ActorRefFrom<(typeof actors)['epubImport']>>(),
			annotations: types<import('xstate').ActorRefFrom<typeof annotationsMachine>>(),
			publicationCleanup: types<import('xstate').ActorRefFrom<typeof publicationCleanupMachine>>(),
			readerExperience: types<import('xstate').ActorRefFrom<(typeof actors)['readerExperience']>>(),
			images: types<import('xstate').ActorRefFrom<(typeof actors)['images']>>(),
			search: types<import('xstate').ActorRefFrom<(typeof actors)['search']>>(),
			collection: types<import('xstate').ActorRefFrom<(typeof actors)['collection']>>(),
			worker: types<import('xstate').ActorRefFrom<(typeof actors)['worker']>>(),
			receipts: types<import('xstate').ActorRefFrom<(typeof actors)['receipts']>>(),
			read: types<import('xstate').ActorRefFrom<(typeof actors)['read']>>()
		}
	},
	actors,
	guards: {
		searchSupported: ({ context }: { context: Context }) =>
			context.capability?.search !== undefined,
		isReaderAvailable: ({ context }: { context: Context }) => context.reader?.kind === 'available',
		isOrganizationRejected: ({ context }: { context: Context }) =>
			organizationStatuses(context, context.organizationId).includes('rejected'),
		isOrganizationPending: ({ context }: { context: Context }) =>
			organizationStatuses(context, context.organizationId).includes('pending'),
		isOrganizationSynced: ({ context }: { context: Context }) =>
			organizationStatuses(context, context.organizationId).includes('accepted'),
		hasCaptureBackground: ({ context }: { context: Context }) =>
			!!context.background[context.captureId],
		isDuplicateCapture: ({ context }: { context: Context }) => context.failure === 'duplicate',
		isCaptureSynced: ({ context }: { context: Context }) =>
			context.sync[context.captureId] === 'accepted',
		isCaptureRejected: ({ context }: { context: Context }) =>
			context.sync[context.captureId] === 'rejected',
		accepting: ({ value }: { value: import('xstate').StateValue }) =>
			matchesState({ running: { control: 'active' } }, value),
		closing: ({ value }: { value: import('xstate').StateValue }) =>
			matchesState({ running: { control: 'closing' } }, value),
		writing: ({ value }: { value: import('xstate').StateValue }) =>
			matchesState({ running: { capture: 'saving' } }, value),
		organizing: ({ value }: { value: import('xstate').StateValue }) =>
			matchesState({ running: { organization: 'writing' } }, value),
		readInFlight: ({ value }: { value: import('xstate').StateValue }) =>
			matchesState({ running: { reading: 'loading' } }, value)
	},
	actions: {
		updateRows: ({ context, event }: { context: Context; event: Event }) => {
			if (event.type !== 'ROWS') throw new Error('Expected collection rows')
			return {
				context: {
					rows: event.rows,
					rowIndex: reconcileLibraryIndex(context.rowIndex, event.rows),
					background: Object.fromEntries(
						Object.entries(context.background).filter(
							([id, message]) =>
								!(
									message.variant === 'error' &&
									event.rows.some((r) => r.id === id && r.readable && !r.failure)
								)
						)
					),
					listFailed: false,
					captureReady:
						context.captureReady ||
						event.rows.some((r) => r.id === context.captureId && !!r.readable)
				}
			}
		}
	}
}).createMachine({
	id: 'library',
	meta: {
		libraryLabels: {
			heading: t('library.heading'),
			openTags: action('open', 'tag', 2),
			search: action('search', 'article', 2),
			filter: action('filter', 'article', 2),
			retry: t('actions.retry'),
			tags: noun('tag', 2),
			tag: noun('tag'),
			addTag: action('add', 'tag'),
			more: action('show', 'article', 2),
			capture: {
				add: action('add', 'link'),
				restore: action('restore', 'article'),
				url: t('capture.url_label'),
				close: t('actions.close')
			},
			import: {
				add: action('import', 'book'),
				open: action('open', 'book'),
				cancel: t('actions.cancel')
			},
			filters: {
				status: t('library.status_label'),
				tags: noun('tag', 2),
				favorites: t('library.views.favorites'),
				options: libraryViews.map((value) => ({
					value,
					label: value === 'trash' ? noun('trash') : t(`library.views.${value}`)
				}))
			}
		},
		tagLabels: {
			name: noun('tag', 2),
			search: action('search', 'tag', 2),
			filter: t('library.status_label'),
			actions: t('labels.actions'),
			active: t('archive_filter.active'),
			archived: t('archive_filter.archived'),
			all: t('archive_filter.all'),
			save: action('save', 'tag'),
			cancel: t('actions.cancel')
		}
	},
	initial: 'running',
	context: ({ input }) => ({
		capability: input,
		bookRequestId: '',
		epubRequest: undefined,
		epubGeneration: 0,
		epubResult: undefined,
		fakeDataRef: undefined,
		organizationRef: undefined,
		organizationRequest: undefined,
		organizationId: '',
		organizationOperations: {},
		view: 'all',
		favorites: false,
		selectedTags: [],
		query: '',
		saveRef: undefined,
		url: '',
		content: undefined,
		captureId: '',
		captureReady: false,
		readerId: '',
		readerGeneration: 0,
		reader: undefined,
		rows: [],
		managedTags: [],
		rowIndex: emptyLibraryIndex(),
		listFailed: false,
		sync: {},
		failure: '',
		backgroundId: '',
		backgroundCancelable: false,
		background: {}
	}),
	states: {
		running: {
			type: 'parallel',
			invoke: [
				{
					id: 'tagSubscription',
					src: 'tagSubscription',
					input: ({ context }) => context.capability,
					onError: (_, enq) => {
						enq.raise({ type: 'TAG_ROWS_FAILED' })
					}
				},
				{
					id: 'worker',
					src: 'worker',
					input: ({ context }: { context: Context }) => context.capability
				},
				{ id: 'receipts', src: 'receipts', input: ({ self }) => ({ reportTo: self }) }
			],
			always: (args) => {
				if (
					!(
						matchesState({ running: { control: 'closing' } }, args.value) &&
						matchesState({ running: { annotationLifecycle: 'closed' } }, args.value) &&
						(matchesState({ running: { publicationLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { publicationLifecycle: 'failed' } }, args.value)) &&
						matchesState({ running: { fakeDataLifecycle: 'closed' } }, args.value) &&
						(matchesState({ running: { bookReaderLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { bookReaderLifecycle: 'failed' } }, args.value)) &&
						(matchesState({ running: { searchLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { searchLifecycle: 'unsupported' } }, args.value)) &&
						(matchesState({ running: { imageLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { imageLifecycle: 'failed' } }, args.value)) &&
						(matchesState({ running: { readerLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { readerLifecycle: 'failed' } }, args.value)) &&
						!matchesState({ running: { capture: 'saving' } }, args.value) &&
						!matchesState({ running: { organization: 'writing' } }, args.value) &&
						!matchesState({ running: { epubImport: 'importing' } }, args.value) &&
						(matchesState({ running: { workerLifecycle: 'closed' } }, args.value) ||
							matchesState({ running: { workerLifecycle: { failed: 'closed' } } }, args.value))
					)
				)
					return
				if (matchesState({ running: { collectionLifecycle: 'released' } }, args.value))
					return { target: 'closed' }
				if (matchesState({ running: { collectionLifecycle: 'unresolved' } }, args.value))
					return { target: 'unresolved' }
			},
			on: {
				ANNOTATION: (args, enq) => {
					if (
						!matchesState(
							{ running: { control: 'active', annotationLifecycle: 'active' } },
							args.value
						) ||
						!args.context.capability?.isCurrent()
					)
						return
					const command = args.event.command
					if (args.event.book) {
						const snapshot = args.children.bookReader?.getSnapshot()
						const reading = selectBookReadingAttachment(snapshot, args.event.book)
						const book = selectBookReaderView(snapshot)
						if (
							!reading ||
							book.kind !== 'available' ||
							(command.type !== 'CLOSE' && command.documentId !== book.content.book.id)
						)
							return
						if (command.type === 'OPEN' || command.type === 'HIGHLIGHT') {
							if (command.text !== reading.context.text) return
							enq.sendTo('annotations', {
								...command,
								chapter: {
									id: reading.context.chapter.id,
									epubId: book.content.book.epub.id,
									preparationVersion: reading.context.chapter.preparationVersion,
									textHash: reading.context.chapter.textHash
								}
							})
						} else enq.sendTo('annotations', command)
						return
					}
					if (
						command.type === 'CLOSE' &&
						selectAnnotations(args.children.annotations?.getSnapshot()).chapterId
					)
						return
					if ((command.type === 'OPEN' || command.type === 'HIGHLIGHT') && command.chapter) return
					if (
						command.type !== 'CLOSE' &&
						(args.context.reader?.kind !== 'available' ||
							args.context.reader.document.id !== command.documentId)
					)
						return
					enq.sendTo('annotations', command)
				},
				ATTACH_BOOK: ({ context, children, event, value }, enq) => {
					const reading = selectBookReadingAttachment(
						children.bookReader?.getSnapshot(),
						event.target
					)
					if (
						!reading ||
						context.bookRequestId !== event.target.requestId ||
						!context.capability?.isCurrent() ||
						!matchesState({ running: { control: 'active' } }, value) ||
						!matchesState({ running: { readerLifecycle: 'active' } }, value) ||
						children.bookReader?.getSnapshot().context.content?.book.id !== event.documentId
					) {
						enq(() => event.surface.lifecycle?.released())
						return
					}
					enq.sendTo('readerExperience', {
						type: 'ATTACH_SURFACE',
						surface: event.surface,
						documentId: event.documentId,
						sources: [],
						book: reading.context
					})
				},
				READER_EVENT: (args, enq) => {
					const { context, event } = args
					if (
						matchesState({ running: { control: 'active' } }, args.value) &&
						!!context.capability?.isCurrent() &&
						matchesState({ running: { readerLifecycle: 'active' } }, args.value) &&
						matchesState({ running: { imageLifecycle: 'active' } }, args.value)
					) {
						enq.sendTo('readerExperience', event.event)
						if (event.event.type === 'ATTACH_SURFACE') {
							if (
								context.reader?.kind === 'available' &&
								context.reader.document.id === event.event.documentId
							)
								enq.sendTo('images', {
									type: 'ATTACH_ARTICLE',
									articleId: context.reader.attachment.id,
									sources: event.event.sources
								})
						} else if (
							event.event.type !== 'ATTACH' &&
							event.event.type !== 'DOCUMENTS' &&
							event.event.type !== 'PREFERENCES'
						)
							enq.sendTo('images', event.event)
						return {}
					}
					if (
						matchesState({ running: { control: 'active' } }, args.value) &&
						!!context.capability?.isCurrent() &&
						matchesState({ running: { readerLifecycle: 'active' } }, args.value)
					) {
						enq.sendTo('readerExperience', event.event)
						return {}
					}
					if (event.event.type === 'ATTACH_SURFACE')
						enq(() => {
							if (event.event.type === 'ATTACH_SURFACE') event.event.surface.lifecycle?.released()
						})
				},

				QUERY: (args, enq) => {
					const { context, event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!context.capability?.isCurrent() &&
							!!context.capability?.search &&
							querySchema.safeParse(event.query).success
						)
					)
						return
					enq.sendTo('search', { type: 'QUERY', query: event.query })
					return { context: { query: event.query } }
				},
				SEARCH_OPEN: (args, enq) => {
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!args.context.capability?.isCurrent()
						)
					)
						return
					enq.sendTo('search', { type: 'ACTIVATE' })
				},
				RETRY_SEARCH: (args, enq) => {
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!args.context.capability?.isCurrent()
						)
					)
						return
					enq.sendTo('search', { type: 'RETRY' })
				},
				TAG_FILTER: (args) => {
					const { event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!args.context.capability?.isCurrent() &&
							z.array(z.string().min(1).max(512)).max(64).safeParse(event.keys).success
						)
					)
						return
					return { context: { selectedTags: [...new Set(event.keys)] } }
				},
				FILTER: (args) => {
					const { event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!args.context.capability?.isCurrent() &&
							libraryViews.includes(event.view) &&
							typeof event.favorites === 'boolean'
						)
					)
						return
					return { context: { view: event.view, favorites: event.favorites } }
				},
				WATCH_RECEIPTS: (args, enq) => {
					const { context, event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!context.capability?.isCurrent() &&
							hasWatchableReceipts(event.result)
						)
					)
						return
					enq.sendTo('receipts', {
						type: 'WATCH',
						id: event.result.operationId,
						receipts: savedResult(event.result).receipts
					})
					enq.raise({ type: 'CAPTURE_UPDATED' })
					return {
						context: {
							sync: {
								...context.sync,
								[event.result.operationId]: 'pending'
							}
						}
					}
				},
				ROWS: (args, enq) => {
					if (!args.guards.accepting(args) || !args.context.capability?.isCurrent()) return
					const reopen =
						!args.guards.readInFlight(args) && shouldReopenReader(args.context, args.event.rows)
					const patch = args.actions.updateRows(args).context
					enq.sendTo('search', { type: 'ROWS', rows: patch.rows })
					enq.raise({ type: 'CAPTURE_UPDATED' })
					if (reopen) enq.raise({ type: 'OPEN', id: args.context.readerId })
					return { context: patch }
				},
				LIST_FAILED: () => {
					return { context: { listFailed: true } }
				},
				BACKGROUND_STATUS: (args, enq) => {
					const { context, event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!context.capability?.isCurrent()
						)
					)
						return
					enq.raise({ type: 'CAPTURE_UPDATED' })
					return {
						context: {
							backgroundId: event.id,
							backgroundCancelable: event.cancelable,
							background: {
								...context.background,
								[event.id]: event.message
							}
						}
					}
				},
				BACKGROUND_SAVED: (args, enq) => {
					const { context, event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!context.capability?.isCurrent()
						)
					)
						return
					enq.raise({ type: 'WATCH_RECEIPTS', result: saveOutcome(args.event.result) })
					enq.raise({ type: 'CAPTURE_UPDATED' })
					return {
						context: {
							background: Object.fromEntries(
								Object.entries(context.background).filter(
									([id]) =>
										!(
											id === event.result.operationId &&
											'ready' in event.result &&
											event.result.ready
										)
								)
							),
							captureReady:
								context.captureReady ||
								(event.result.operationId === context.captureId &&
									'ready' in event.result &&
									event.result.ready === true)
						}
					}
				},
				RETRY: (args, enq) => {
					if (!matchesState({ running: { control: 'active' } }, args.value)) return
					enq.sendTo('worker', { type: 'RETRY', id: args.event.id })
				},
				SYNC: (args, enq) => {
					const { context, event } = args
					if (
						!(
							matchesState({ running: { control: 'active' } }, args.value) &&
							!!context.capability?.isCurrent()
						)
					)
						return
					enq.raise({ type: 'CAPTURE_UPDATED' })
					return {
						context: {
							sync: { ...context.sync, [event.id]: event.status }
						}
					}
				}
			},
			states: {
				imageLifecycle: {
					initial: 'active',
					states: {
						active: {
							invoke: {
								id: 'images',
								src: 'images',
								input: ({ context }: { context: Context }) => ({
									capability: context.capability?.images
								}),
								onSnapshot: {},
								onDone: { target: 'closed' },
								onError: { target: 'failed' }
							},
							on: {
								SHUTDOWN: (args, enq) => {
									enq.sendTo('images', { type: 'SHUTDOWN' })
								},
								CLOSE_READER: (args, enq) => {
									enq.sendTo('images', { type: 'DETACH' })
								},
								IMAGE_ERROR: (args, enq) => {
									if (
										!(
											matchesState({ running: { control: 'active' } }, args.value) &&
											!!args.context.capability?.isCurrent()
										)
									)
										return
									const { event } = args
									enq.sendTo('images', {
										type: 'IMAGE_ERROR',
										id: event.id,
										url: event.url
									})
								},
								RETRY_IMAGE: (args, enq) => {
									if (
										!(
											matchesState({ running: { control: 'active' } }, args.value) &&
											!!args.context.capability?.isCurrent()
										)
									)
										return
									enq.sendTo('images', { type: 'RETRY', id: args.event.id })
								}
							}
						},
						closed: {},
						failed: {}
					}
				},
				bookReaderLifecycle: {
					initial: 'active',
					states: {
						active: {
							invoke: {
								id: 'bookReader',
								src: 'bookReader',
								input: ({ context }: { context: Context }) => ({
									capability: context.capability?.bookReader
								}),
								onSnapshot: {},
								onDone: { target: 'closed' },
								onError: { target: 'failed' }
							},
							on: {
								OPEN_BOOK: ({ context, children, event, value }, enq) => {
									if (
										!matchesState({ running: { control: 'active' } }, value) ||
										!context.capability?.isCurrent() ||
										!context.capability.bookReader
									)
										return
									enq.raise({ type: 'CLOSE_READER' })
									enq.sendTo('annotations', { type: 'CLOSE' })
									const resume = selectReaderExperience(children.readerExperience?.getSnapshot())
										.positions[event.id]
									enq.sendTo('bookReader', {
										...event,
										...(resume?.version === 2 ? { resume } : {})
									})
									return { context: { bookRequestId: event.requestId } }
								},
								CLOSE_BOOK: ({ context, event, value }, enq) => {
									if (event.requestId !== context.bookRequestId) return
									enq.sendTo('bookReader', event)
									enq.sendTo('annotations', { type: 'CLOSE' })
									if (matchesState({ running: { readerLifecycle: 'active' } }, value))
										enq.sendTo('readerExperience', { type: 'DETACH' })
									return { context: { bookRequestId: '' } }
								},
								OPEN: (_, enq) => {
									enq.sendTo('bookReader', { type: 'CLEAR' })
									return { context: { bookRequestId: '' } }
								},
								SHUTDOWN: (_, enq) => {
									enq.sendTo('bookReader', { type: 'SHUTDOWN' })
								}
							}
						},
						closed: {},
						failed: {
							meta: {
								channel: 'book',
								name: t('status.unavailable_subject', { subject: noun('book') }),
								variant: 'error'
							}
						}
					}
				},
				readerLifecycle: {
					initial: 'active',
					states: {
						active: {
							invoke: {
								id: 'readerExperience',
								src: 'readerExperience',
								input: ({ context }: { context: Context }) => ({
									capability: context.capability?.reader
								}),
								onSnapshot: {},
								onDone: { target: 'closed' },
								onError: { target: 'failed' }
							},
							on: {
								CLOSE_READER: (args, enq) => {
									enq.sendTo('readerExperience', { type: 'SHOW_CONTROLS' })
								},
								SHUTDOWN: (args, enq) => {
									enq.sendTo('readerExperience', { type: 'SHUTDOWN' })
								}
							}
						},
						closed: {},
						failed: {
							meta: {
								channel: 'reader',
								name: t('reader.data_unavailable'),
								variant: 'error'
							}
						}
					}
				},
				fakeDataLifecycle: {
					initial: 'checking',
					states: {
						checking: {
							type: 'choice',
							choice: (args) => {
								if (args.context.capability?.spawnFakeData) {
									return { target: 'active' }
								}
								return { target: 'closed' }
							}
						},
						active: {
							entry: (args, enq) => {
								const { context } = args
								const ref = required(context.capability?.spawnFakeData)(enq.spawn)
								enq.subscribeTo(ref, {
									done: (output): WriteReport => ({
										type: 'WRITE_DONE',
										actorId: ref.id,
										output
									}),
									error: (error): WriteReport => ({
										type: 'WRITE_ERROR',
										actorId: ref.id,
										error
									})
								})
								return { context: { fakeDataRef: ref } }
							},
							on: {
								WRITE_DONE: (args) => {
									if (!(args.event.actorId === args.context.fakeDataRef?.id)) return
									return { target: 'closed' }
								},
								WRITE_ERROR: (args) => {
									if (!(args.event.actorId === args.context.fakeDataRef?.id)) return
									return { target: 'closed' }
								},
								SHUTDOWN: (args, enq) => {
									enq.sendTo(required(args.context.fakeDataRef), {
										type: 'SHUTDOWN'
									})
								}
							}
						},
						closed: {}
					}
				},
				globalTagAvailability: {
					initial: 'observing',
					on: {
						TAG_ROWS: ({ context, event }) => ({
							target: '.ready',
							context: {
								managedTags: event.rows,
								selectedTags: context.selectedTags
							}
						}),
						TAG_ROWS_FAILED: () => ({ target: '.failed', context: { managedTags: [] } })
					},
					states: { observing: {}, ready: {}, failed: {} }
				},
				epubImport: {
					initial: 'idle',
					on: {
						IMPORT_EPUB: ({ context, event, value }) => {
							if (
								!matchesState({ running: { control: 'active' } }, value) ||
								matchesState({ running: { epubImport: 'importing' } }, value) ||
								matchesState({ running: { epubImport: 'unknown' } }, value) ||
								!context.capability?.isCurrent() ||
								!context.capability.spawnEpubImport ||
								context.epubGeneration >= Number.MAX_SAFE_INTEGER
							)
								return
							const generation = context.epubGeneration + 1
							return {
								target: '.importing',
								context: {
									epubGeneration: generation,
									epubRequest: { operationId: event.operationId, file: event.file, generation },
									epubResult: undefined
								}
							}
						}
					},
					states: {
						idle: {},
						importing: {
							meta: { channel: 'epubImport', name: action('importing', 'book'), variant: 'info' },
							initial: 'active',
							invoke: {
								id: 'epubImport',
								src: 'epubImport',
								input: ({ context }: { context: Context }) => ({
									operationId: required(context.epubRequest).operationId,
									input: required(context.epubRequest),
									spawn: required(required(context.capability).spawnEpubImport)
								}),
								onDone: (args, enq) => {
									const { context, event, value } = args
									const completed: EpubImportResult =
										event.output.kind === 'completed'
											? event.output.output.result
											: { kind: 'unknown', operationId: required(context.epubRequest).operationId }
									const result: EpubImportResult =
										completed.kind !== 'unknown' &&
										matchesState({ running: { epubImport: { importing: 'draining' } } }, value)
											? {
													kind: 'cancelled',
													operationId: required(context.epubRequest).operationId
												}
											: completed
									const visible =
										matchesState({ running: { control: 'active' } }, value) &&
										context.capability?.isCurrent()
									if (
										visible &&
										event.output.kind === 'completed' &&
										event.output.output.receipts.length
									) {
										enq.sendTo('receipts', {
											type: 'WATCH',
											id: result.operationId,
											receipts: event.output.output.receipts
										})
									}
									return {
										target: result.kind === 'unknown' ? 'unknown' : 'idle',
										context: { epubRequest: undefined, epubResult: visible ? result : undefined }
									}
								},
								onError: ({ context }: { context: Context }) => ({
									target: 'unknown',
									context: {
										epubRequest: undefined,
										epubResult: {
											kind: 'unknown',
											operationId: required(context.epubRequest).operationId
										}
									}
								})
							},
							states: {
								active: {
									on: {
										CANCEL_IMPORT: ({ context, event }, enq) => {
											if (event.operationId !== context.epubRequest?.operationId) return
											enq.sendTo('epubImport', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
											return { target: 'draining' }
										},
										SHUTDOWN: (_, enq) => {
											enq.sendTo('epubImport', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
											return { target: 'draining' }
										}
									}
								},
								draining: {}
							}
						},
						unknown: {}
					}
				},
				organization: {
					initial: 'idle',
					on: {
						ORGANIZE: (args) => {
							const { context, event } = args
							if (
								!(
									matchesState({ running: { control: 'active' } }, args.value) &&
									!!context.capability?.isCurrent() &&
									!matchesState({ running: { organization: 'writing' } }, args.value) &&
									!!context.capability?.spawnOrganization &&
									matchesState({ running: { collectionLifecycle: 'active' } }, args.value) &&
									canRequestOrganization(context.rows, event.request) &&
									(!isTagManagementRequest(event.request) ||
										matchesState({ running: { globalTagAvailability: 'ready' } }, args.value))
								)
							)
								return
							return {
								target: '.writing',
								context: {
									organizationRequest: { ...event.request },
									organizationId: event.request.id
								}
							}
						}
					},
					states: {
						idle: {},
						writing: {
							meta: {
								channel: 'organization',
								name: t('capture.status.saving'),
								variant: 'info'
							},
							initial: 'active',
							entry: (args, enq) => {
								const { context } = args
								const ref = required(required(context.capability).spawnOrganization)(
									enq.spawn,
									required(context.organizationRequest)
								)
								enq.subscribeTo(ref, {
									done: (output): WriteReport => ({
										type: 'WRITE_DONE',
										actorId: ref.id,
										output
									}),
									error: (error): WriteReport => ({
										type: 'WRITE_ERROR',
										actorId: ref.id,
										error
									})
								})
								return { context: { organizationRef: ref } }
							},
							exit: (args, enq) => {
								enq.stop(required(args.context.organizationRef))
								return { context: { organizationRef: undefined, organizationRequest: undefined } }
							},
							states: {
								active: {
									on: {
										SHUTDOWN: (args, enq) => {
											enq.sendTo(required(args.context.organizationRef), {
												type: 'SHUTDOWN'
											})
											return { target: 'stopping' }
										}
									}
								},
								stopping: {}
							},
							on: {
								WRITE_DONE: (args, enq) => {
									const { context, event } = args
									if (
										matchesState({ running: { control: 'closing' } }, args.value) &&
										event.actorId === context.organizationRef?.id
									) {
										return { target: 'idle' }
									}
									if (
										event.actorId === context.organizationRef?.id &&
										saveOutcome(event.output).kind === 'saved'
									) {
										enq.raise({ type: 'WATCH_RECEIPTS', result: saveOutcome(args.event.output) })
										return {
											target: 'saved',
											context: {
												organizationOperations: {
													...context.organizationOperations,
													[saveOutcome(event.output).operationId]: context.organizationId
												}
											}
										}
									}
									if (
										event.actorId === context.organizationRef?.id &&
										saveOutcome(event.output).kind === 'unknown'
									) {
										return { target: 'unknown' }
									}
									if (event.actorId === context.organizationRef?.id) {
										const result = saveOutcome(event.output)
										if (result.kind === 'blocked' && result.reason === 'invalidName')
											return { target: 'tagInvalidName' }
										if (result.kind === 'blocked' && result.reason === 'duplicateName')
											return { target: 'tagConflict' }
										return { target: 'failed' }
									}
								},
								WRITE_ERROR: (args) => {
									if (!(args.event.actorId === args.context.organizationRef?.id)) return
									return { target: 'unknown' }
								}
							}
						},
						saved: {
							initial: 'deciding',
							on: { CAPTURE_UPDATED: { target: '.deciding' } },
							states: {
								deciding: {
									type: 'choice',
									choice: (args) => {
										if (args.guards.isOrganizationRejected(args)) {
											return { target: 'rejected' }
										}
										if (args.guards.isOrganizationPending(args)) {
											return { target: 'pending' }
										}
										if (args.guards.isOrganizationSynced(args)) {
											return { target: 'synced' }
										}
										return { target: 'local' }
									}
								},
								local: {
									meta: {
										channel: 'organization',
										name: t('capture.status.saved'),
										variant: 'info'
									}
								},
								pending: {
									meta: {
										channel: 'organization',
										name: t('library.sync_pending'),
										variant: 'info'
									}
								},
								synced: {
									meta: {
										channel: 'organization',
										name: t('capture.status.synced'),
										variant: 'info'
									}
								},
								rejected: {
									meta: {
										channel: 'organization',
										name: t('capture.status.rejected'),
										variant: 'error'
									}
								}
							}
						},
						tagInvalidName: {
							meta: {
								channel: 'organization',
								name: t('forms.enter_subject', { subject: noun('tag') }),
								variant: 'error'
							}
						},
						tagConflict: {
							meta: { channel: 'organization', name: t('forms.duplicate_name'), variant: 'error' }
						},
						unknown: {
							meta: {
								channel: 'organization',
								name: t('capture.status.unknown'),
								variant: 'error'
							}
						},
						failed: {
							meta: {
								channel: 'organization',
								name: t('capture.status.save_failed'),
								variant: 'error'
							}
						}
					}
				},
				annotationLifecycle: {
					initial: 'active',
					invoke: {
						id: 'annotations',
						src: 'annotations',
						input: ({ context }) => ({ capability: context.capability?.annotations }),
						onSnapshot: {},
						onDone: { target: '.closed' },
						onError: { target: '.failed' }
					},
					states: {
						active: {
							on: {
								SHUTDOWN: (_args, enq) => {
									enq.sendTo('annotations', { type: 'SHUTDOWN' })
								}
							}
						},
						closed: {},
						failed: {}
					}
				},
				publicationLifecycle: {
					initial: 'active',
					invoke: {
						id: 'publicationCleanup',
						src: 'publicationCleanup',
						input: ({ context }) => ({ capability: context.capability?.publicationCleanup }),
						onDone: { target: '.closed' },
						onError: { target: '.failed' }
					},
					states: {
						active: {
							on: {
								SHUTDOWN: (_args, enq) => enq.sendTo('publicationCleanup', { type: 'SHUTDOWN' })
							}
						},
						closed: {},
						failed: {}
					}
				},
				searchLifecycle: {
					initial: 'admitting',
					invoke: {
						id: 'search',
						src: 'search',
						input: ({ context }) => ({ capability: context.capability?.search }),
						onSnapshot: {},
						onDone: { target: '.closed' },
						onError: { target: '.blocked' }
					},
					states: {
						admitting: {
							type: 'choice',
							choice: (args) =>
								args.guards.searchSupported(args) ? { target: 'active' } : { target: 'unsupported' }
						},
						active: {
							on: {
								SHUTDOWN: (_args, enq) => {
									enq.sendTo('search', { type: 'STOP' })
								}
							}
						},
						// No corpus/worker capability was admitted; this child cannot own a
						// native read. Its idle invocation exits with the library.
						unsupported: {},
						blocked: { meta: { name: t('library.search_failed'), variant: 'error' } },
						closed: {}
					}
				},
				collectionLifecycle: {
					id: 'library-collection-lifecycle',
					initial: 'active',
					states: {
						active: {
							initial: 'observing',
							invoke: {
								id: 'collection',
								src: 'collection',
								input: ({ context }) => context.capability
							},
							states: {
								observing: {
									on: {
										SHUTDOWN: (_, enq) => {
											enq.sendTo('collection', { type: 'RELEASE' })
											return { target: 'releasing' }
										}
									}
								},
								releasing: {
									on: {
										COLLECTION_RELEASED: ({ context, event }) => {
											if (event.input !== context.capability) return
											return {
												target:
													event.outcome === 'released'
														? '#library-collection-released'
														: '#library-collection-unresolved'
											}
										}
									}
								}
							}
						},
						failed: { on: { SHUTDOWN: { target: 'released' } } },
						released: { id: 'library-collection-released' },
						unresolved: { id: 'library-collection-unresolved' }
					}
				},
				control: {
					initial: 'active',
					states: {
						active: {
							on: {
								SHUTDOWN: (args, enq) => {
									enq.sendTo('worker', { type: 'STOP' })
									enq.sendTo('receipts', { type: 'SHUTDOWN' })
									const patch = {
										reader: undefined,
										rows: [],
										managedTags: [],
										rowIndex: emptyLibraryIndex(),
										query: '',
										selectedTags: [],
										url: '',
										content: undefined,
										sync: {},
										background: {},
										backgroundCancelable: false
									}
									return { target: 'closing', context: patch }
								}
							}
						},
						closing: {}
					}
				},
				workerLifecycle: {
					initial: 'active',
					states: {
						active: {
							on: {
								BACKGROUND_CLOSED: { target: 'closed' },
								BACKGROUND_ERROR: (args) => {
									if (!matchesState({ running: { control: 'active' } }, args.value)) return
									return { target: 'failed' }
								}
							}
						},
						failed: {
							meta: {
								name: t('capture.status.failed'),
								variant: 'error',
								channel: 'capture',
								priority: 1
							},
							initial: 'active',
							states: {
								active: {
									on: {
										BACKGROUND_CLOSED: { target: 'closed' },
										CAPTURE_SAVED: { target: '#library.running.workerLifecycle.active' },
										ADD: (args) => {
											if (
												!(
													matchesState({ running: { control: 'active' } }, args.value) &&
													!!args.context.capability?.isCurrent() &&
													!matchesState({ running: { capture: 'saving' } }, args.value)
												)
											)
												return
											return { target: '#library.running.workerLifecycle.active' }
										}
									}
								},
								closed: {
									on: {
										CAPTURE_SAVED: { target: '#library.running.workerLifecycle.closed' },
										ADD: (args) => {
											if (
												!(
													matchesState({ running: { control: 'active' } }, args.value) &&
													!!args.context.capability?.isCurrent() &&
													!matchesState({ running: { capture: 'saving' } }, args.value)
												)
											)
												return
											return { target: '#library.running.workerLifecycle.closed' }
										}
									}
								}
							}
						},
						closed: {}
					}
				},
				capture: {
					initial: 'idle',
					on: {
						ADD: (args) => {
							const { event } = args
							if (
								matchesState({ running: { control: 'active' } }, args.value) &&
								!!args.context.capability?.isCurrent() &&
								!matchesState({ running: { capture: 'saving' } }, args.value) &&
								isValidSourceUrl(event.url)
							) {
								return {
									target: '.saving',
									context: {
										url: event.url,
										content: event.content,
										failure: '',
										captureReady: false
									}
								}
							}
							if (
								matchesState({ running: { control: 'active' } }, args.value) &&
								!matchesState({ running: { capture: 'saving' } }, args.value)
							) {
								return { target: '.invalidUrl' }
							}
						},
						CANCEL: (args, enq) => {
							const { context } = args
							if (
								!(
									!matchesState({ running: { capture: 'saving' } }, args.value) &&
									matchesState({ running: { control: 'active' } }, args.value) &&
									context.backgroundCancelable
								)
							)
								return
							enq.sendTo('worker', {
								type: 'CANCEL',
								id: context.backgroundId
							})
						}
					},
					states: {
						idle: {},
						saving: {
							meta: {
								name: t('capture.status.saving'),
								variant: 'info',
								channel: 'capture'
							},
							initial: 'active',
							entry: (args, enq) => {
								const { context } = args
								const ref = required(context.capability).spawnSave(enq.spawn, {
									url: context.url,
									...(context.content ? { content: context.content } : {})
								})
								enq.subscribeTo(ref, {
									done: (output): WriteReport => ({
										type: 'WRITE_DONE',
										actorId: ref.id,
										output
									}),
									error: (error): WriteReport => ({
										type: 'WRITE_ERROR',
										actorId: ref.id,
										error
									})
								})
								return { context: { saveRef: ref } }
							},
							exit: (args, enq) => {
								enq.stop(required(args.context.saveRef))
								return { context: { saveRef: undefined, content: undefined } }
							},
							states: {
								active: {
									on: {
										SHUTDOWN: (args, enq) => {
											enq.sendTo(required(args.context.saveRef), {
												type: 'SHUTDOWN'
											})
											return { target: 'stopping' }
										},
										CANCEL: (args, enq) => {
											enq.sendTo(required(args.context.saveRef), {
												type: 'SHUTDOWN'
											})
											return { target: 'stopping' }
										}
									}
								},
								stopping: {}
							},
							on: {
								WRITE_DONE: (args, enq) => {
									const { context, event } = args
									if (
										matchesState({ running: { control: 'closing' } }, args.value) &&
										event.actorId === context.saveRef?.id
									) {
										return { target: 'canceled' }
									}
									if (
										event.actorId === context.saveRef?.id &&
										(saveOutcome(event.output).kind === 'saved' ||
											saveOutcome(event.output).kind === 'duplicate')
									) {
										enq.raise({ type: 'WATCH_RECEIPTS', result: saveOutcome(args.event.output) })
										enq.raise({ type: 'CAPTURE_SAVED' })
										return {
											target: 'saved',
											context: {
												captureId: saveOutcome(event.output).operationId,
												captureReady: savedResult(event.output).ready === true,
												failure: saveOutcome(event.output).kind === 'duplicate' ? 'duplicate' : ''
											}
										}
									}
									if (
										event.actorId === context.saveRef?.id &&
										saveOutcome(event.output).kind === 'interrupted'
									) {
										return { target: 'canceled' }
									}
									if (
										event.actorId === context.saveRef?.id &&
										saveOutcome(event.output).kind === 'failed'
									) {
										return { target: 'failed' }
									}
									if (event.actorId === context.saveRef?.id) {
										return {
											target: 'uncertain',
											context: { captureId: saveOutcome(event.output).operationId }
										}
									}
								},
								WRITE_ERROR: (args) => {
									if (!(args.event.actorId === args.context.saveRef?.id)) return
									return { target: 'uncertain' }
								}
							}
						},
						saved: {
							initial: 'deciding',
							on: { CAPTURE_UPDATED: { target: '.deciding' } },
							states: {
								deciding: {
									type: 'choice',
									choice: (args) => {
										if (args.guards.hasCaptureBackground(args)) {
											return { target: 'background' }
										}
										if (args.guards.isDuplicateCapture(args)) {
											return { target: 'duplicate' }
										}
										if (args.guards.isCaptureSynced(args)) {
											return { target: 'synced' }
										}
										if (args.guards.isCaptureRejected(args)) {
											return { target: 'rejected' }
										}
										return { target: 'local' }
									}
								},
								local: {
									meta: { name: t('capture.status.saved'), variant: 'info', channel: 'capture' }
								},
								duplicate: {
									meta: {
										name: t('capture.status.duplicate'),
										variant: 'info',
										channel: 'capture',
										display: true
									}
								},
								synced: {
									meta: { name: t('capture.status.synced'), variant: 'info', channel: 'capture' }
								},
								rejected: {
									meta: {
										name: t('capture.status.rejected'),
										variant: 'error',
										channel: 'capture',
										priority: 2,
										display: true
									}
								},
								background: {
									meta: {
										channel: 'capture',
										message: (context) => required(context.background[context.captureId])
									}
								}
							}
						},
						invalidUrl: {
							meta: {
								name: t('capture.errors.invalid_url'),
								variant: 'error',
								channel: 'capture',
								priority: 2,
								display: true
							}
						},
						failed: {
							meta: {
								name: t('capture.status.save_failed'),
								variant: 'error',
								channel: 'capture',
								priority: 2,
								display: true
							}
						},
						uncertain: {
							meta: {
								name: t('capture.status.unknown'),
								variant: 'error',
								channel: 'capture',
								priority: 2,
								display: true
							}
						},
						canceled: {
							meta: {
								name: t('capture.status.canceled'),
								variant: 'info',
								channel: 'capture'
							}
						}
					}
				},
				reading: {
					initial: 'empty',
					on: {
						OPEN: (args) => {
							const { context } = args
							if (
								!(
									matchesState({ running: { control: 'active' } }, args.value) &&
									!!context.capability?.isCurrent()
								)
							)
								return
							return {
								target: '.loading',
								context: {
									readerId: args.event.id,
									readerGeneration: context.readerGeneration + 1,
									reader: undefined
								}
							}
						},
						CLOSE_READER: (args) => {
							return {
								target: '.empty',
								context: {
									readerId: '',
									reader: undefined,
									readerGeneration: args.context.readerGeneration + 1
								}
							}
						},
						READ_RESULT: (args) => {
							const { context, event } = args
							if (
								!(
									matchesState({ running: { control: 'active' } }, args.value) &&
									!!context.capability?.isCurrent() &&
									event.generation === context.readerGeneration
								)
							)
								return
							return { target: '.shown', context: { reader: event.result } }
						}
					},
					states: {
						empty: {},
						loading: {
							meta: { channel: 'reader', name: t('reader.loading'), variant: 'info' },
							invoke: {
								id: 'read',
								src: 'read',
								input: ({ context, self }) => ({
									capability: required(context.capability).read,
									id: context.readerId,
									generation: context.readerGeneration,
									reportTo: self
								}),
								onError: () => {
									return { target: 'shown', context: { reader: { kind: 'unavailable' } } }
								}
							}
						},
						shown: {
							initial: 'deciding',
							states: {
								deciding: {
									type: 'choice',
									choice: (args) => {
										if (args.guards.isReaderAvailable(args)) {
											return { target: 'available' }
										}
										return { target: 'unavailable' }
									}
								},
								available: {},
								unavailable: {
									meta: {
										channel: 'reader',
										name: t('reader.unavailable'),
										variant: 'error'
									}
								}
							}
						}
					}
				}
			}
		},
		// Preserve the original capability as custody evidence after an unresolved native release.
		unresolved: { type: 'final', output: { outcome: 'unresolved' } },
		closed: {
			type: 'final',
			output: { outcome: 'released' },
			entry: () => {
				return {
					context: {
						capability: undefined,
						bookRequestId: '',
						epubRequest: undefined,
						epubResult: undefined,
						fakeDataRef: undefined,
						organizationRef: undefined,
						organizationRequest: undefined,
						organizationId: '',
						organizationOperations: {},
						reader: undefined,
						rows: [],
						managedTags: [],
						rowIndex: emptyLibraryIndex(),
						selectedTags: [],
						query: '',
						sync: {},
						background: {},
						url: '',
						content: undefined,
						captureId: '',
						failure: ''
					}
				}
			}
		}
	}
})
type LibrarySnapshot = SnapshotFrom<typeof libraryMachine>
function visibleLibrary(snapshot: LibrarySnapshot | undefined) {
	return (
		snapshot?.status === 'active' &&
		snapshot.matches({ running: { control: 'active' } }) &&
		snapshot.context.capability?.isCurrent() === true
	)
}
/** State metadata owns both the detailed status and whether Add Link displays it. */
function selectCaptureFeedback(snapshot: LibrarySnapshot | undefined) {
	const states = visibleLibrary(snapshot) && snapshot ? Object.values(snapshot.getMeta()) : []
	const forwarded = states.find((state) => state?.channel === 'capture' && state.message)
	return {
		status:
			stateFeedback(states, 'capture') ??
			(snapshot ? forwarded?.message?.(snapshot.context) : undefined),
		message: stateFeedback(
			states.filter((state) => state?.display),
			'capture'
		)
	}
}
export function selectLibraryReaderExperience(snapshot: LibrarySnapshot | undefined) {
	return selectReaderExperience(
		visibleLibrary(snapshot) ? snapshot?.children.readerExperience?.getSnapshot() : undefined
	)
}
export function selectLibraryReaderView(snapshot: LibrarySnapshot | undefined) {
	const visible = visibleLibrary(snapshot)
	return {
		readerExperience: selectLibraryReaderExperience(snapshot),
		annotations: selectAnnotations(
			visible ? snapshot?.children.annotations?.getSnapshot() : undefined
		),
		imageViews: visible ? (snapshot?.children.images?.getSnapshot().context.views ?? {}) : {},
		readerMessage: !snapshot
			? ({ text: t('reader.loading'), variant: 'info' } satisfies WorkflowMessage)
			: visible
				? stateFeedback(Object.values(snapshot.getMeta()), 'reader')
				: undefined,
		canOrganize:
			visible &&
			!!snapshot?.context.capability?.spawnOrganization &&
			!snapshot?.matches({ running: { organization: 'writing' } })
	}
}
export function selectLibraryCaptureView(snapshot: LibrarySnapshot | undefined) {
	const visible = visibleLibrary(snapshot)
	const c = snapshot?.context
	const captured = visible && c?.captureId ? indexedRow(c.rows, c.rowIndex, c.captureId) : undefined
	return {
		restoreCaptureId: captured?.trashed ? captured.id : undefined,
		canOrganize:
			visible &&
			!!c?.capability?.spawnOrganization &&
			!snapshot?.matches({ running: { organization: 'writing' } }),
		message: selectCaptureFeedback(snapshot).message,
		status: selectCaptureFeedback(snapshot).status
	}
}
type Membership = { ids: string[] }
const memberships = new WeakMap<LibraryIndex, { inputs: readonly unknown[]; value: Membership }>()
const rowViews = new WeakMap<
	Membership,
	{
		source: LibraryArticle[]
		progress: Record<string, number>
		limit: number
		rows: LibraryArticle[]
	}
>()
const rowProgressViews = new WeakMap<LibraryArticle, { progress: number; view: LibraryArticle }>()
function selectMembership(c: Context, resultIds: string[] | undefined): Membership {
	const inputs = [c.view, c.favorites, c.selectedTags, c.query, resultIds]
	const cached = memberships.get(c.rowIndex)
	if (cached?.inputs.every((value, i) => value === inputs[i])) return cached.value
	const matches = c.rowIndex.metadata.filter(
		(row) => matchesLibraryFilter(row, c.view, c.favorites) && matchesTags(row, c.selectedTags)
	)
	const ids = c.query.trim()
		? (() => {
				const allowed = new Set(matches.map((row) => row.id))
				return resultIds?.filter((id) => allowed.has(id)) ?? []
			})()
		: matches.map((row) => row.id)
	const value = { ids }
	memberships.set(c.rowIndex, { inputs, value })
	return value
}
function selectRows(
	c: Context,
	membership: Membership,
	progress: Record<string, number>,
	limit: number
) {
	const cached = rowViews.get(membership)
	if (cached?.source === c.rows && cached.progress === progress && cached.limit === limit)
		return cached.rows
	const rows = membership.ids.slice(0, limit).flatMap((id) => {
		const row = indexedRow(c.rows, c.rowIndex, id)
		if (!row) return []
		const value = documentReadingProgress(row, progress)
		if (value === row.readingProgress) return [row]
		const cached = rowProgressViews.get(row)
		if (cached?.progress === value) return [cached.view]
		const view = { ...row, readingProgress: value }
		rowProgressViews.set(row, { progress: value, view })
		return [view]
	})
	rowViews.set(membership, { source: c.rows, progress, limit, rows })
	return rows
}
export function selectLibraryRow(snapshot: LibrarySnapshot | undefined, id: string) {
	return snapshot && visibleLibrary(snapshot)
		? indexedRow(snapshot.context.rows, snapshot.context.rowIndex, id)
		: undefined
}
export function selectLibraryBindingData(snapshot: LibrarySnapshot | undefined) {
	return {
		active: visibleLibrary(snapshot),
		documentId:
			snapshot && visibleLibrary(snapshot) && snapshot.context.reader?.kind === 'available'
				? snapshot.context.reader.document.id
				: undefined,
		tags: snapshot && visibleLibrary(snapshot) ? snapshot.context.rowIndex.tags : {}
	}
}
export function selectLibraryView(
	snapshot: SnapshotFrom<typeof libraryMachine> | undefined,
	_gatewayEnabled = true,
	limit = Infinity
) {
	const c = snapshot?.context
	const visible =
		!!c &&
		snapshot.matches({ running: { control: 'active' } }) &&
		snapshot.status === 'active' &&
		!!c.capability?.isCurrent()
	const meta = visible ? Object.values(snapshot.getMeta()) : []
	const capture = selectCaptureFeedback(snapshot)
	const search = selectSearchView(visible ? snapshot.children.search?.getSnapshot() : undefined)
	const resultIds = search.query === c?.query ? search.ids : undefined
	const captured = visible ? indexedRow(c.rows, c.rowIndex, c.captureId) : undefined

	const readerExperience = selectLibraryReaderExperience(snapshot)
	const membership = visible ? selectMembership(c, resultIds) : undefined
	const rows =
		visible && membership ? selectRows(c, membership, readerExperience.progress, limit) : []
	const readable = visible ? c.rowIndex.readable : {}
	const total = membership?.ids.length ?? 0
	const importResult = visible ? c.epubResult : undefined
	const importMessage: WorkflowMessage | undefined =
		stateFeedback(meta, 'epubImport') ??
		(importResult?.kind === 'unknown'
			? { text: t('status.save_unknown'), variant: 'error' }
			: importResult?.kind === 'failed'
				? {
						text:
							importResult.code === 'limitExceeded'
								? t('errors.too_large_subject', { subject: noun('book') })
								: t('status.unavailable_subject', { subject: noun('book') }),
						variant: 'error'
					}
				: undefined)

	return {
		epubImport: visible
			? {
					operationId: c.epubRequest?.operationId ?? c.epubResult?.operationId,
					busy: snapshot.matches({ running: { epubImport: 'importing' } }),
					canImport:
						!!c.capability?.spawnEpubImport &&
						snapshot.matches({ running: { epubImport: 'idle' } }),
					canCancel: snapshot.matches({ running: { epubImport: { importing: 'active' } } }),
					message: importMessage,
					href: importResult?.kind === 'available' ? bookHref(importResult.documentId) : undefined,
					result: c.epubResult
				}
			: undefined,
		imageViews: visible ? (snapshot?.children.images?.getSnapshot().context.views ?? {}) : {},
		readerExperience,
		annotations: selectAnnotations(
			visible ? snapshot?.children.annotations?.getSnapshot() : undefined
		),
		rows,
		total,
		search,
		restoreCaptureId: captured?.trashed ? captured.id : undefined,
		tags: visible ? (c.rows[0]?.tagVocabulary ?? []) : [],
		canManageTags:
			visible &&
			!!c.capability?.spawnOrganization &&
			snapshot.matches({ running: { collectionLifecycle: 'active' } }) &&
			snapshot.matches({ running: { globalTagAvailability: 'ready' } }) &&
			!snapshot.matches({ running: { organization: 'writing' } }),
		labels: required(libraryMachine.config.meta?.libraryLabels),
		articleLabels: Object.fromEntries(rows.map((row) => [row.id, articleControlLabels(row)])),
		tagLabels: required(libraryMachine.config.meta?.tagLabels),
		managedTags: visible
			? c.managedTags.map(({ id, name, archivedAt }) => ({
					id,
					name,
					archived: !!archivedAt,
					actions: {
						edit: namedAction('edit', name),
						archive: namedAction('archive', name),
						restore: namedAction('restore', name),
						delete: namedAction('delete', name)
					}
				}))
			: [],
		organizationMessage: stateFeedback(meta, 'organization'),
		bookMessage: stateFeedback(meta, 'book'),
		canOrganize:
			visible &&
			!!c.capability?.spawnOrganization &&
			!snapshot.matches({ running: { organization: 'writing' } }),
		captureFeedback: capture.message,
		captureMessage: capture.status,
		readerMessage: !snapshot
			? ({ text: t('reader.loading'), variant: 'info' } satisfies WorkflowMessage)
			: visible
				? stateFeedback(meta, 'reader')
				: undefined,
		listMessage:
			visible && c.listFailed
				? ({ text: t('library.list_failed'), variant: 'error' } satisfies WorkflowMessage)
				: undefined,
		emptyMessage:
			visible && !total && (!c.query.trim() || resultIds !== undefined)
				? {
						text: t(c.rows.length ? 'library.filtered_empty' : 'library.empty'),
						variant: 'info'
					}
				: undefined,
		readable,
		canOpenCapture:
			visible && c.captureReady && !c.background[c.captureId] && captured?.trashed !== true,
		canCancel:
			visible &&
			snapshot.can({ type: 'CANCEL' }) &&
			(snapshot.matches({ running: { capture: 'saving' } }) || c.backgroundCancelable)
	}
}
