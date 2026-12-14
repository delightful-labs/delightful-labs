import { readingProgressText } from '../machines/reader/experience.js'
import { createAsyncLogic, matchesState, setup, types, type SnapshotFrom } from 'xstate'
import { preparedChapterResourcePaths } from 'delightful-epub/prepared'
import { createLocalReadMachine } from '../machines/storage/local-read.js'
import { stateFeedback, type WorkflowMessage } from '../contracts/feedback.js'
import { action, noun, t } from '../localization/index.js'
import { bookHref } from './routes.js'
import { matchingBookResume, nativeBookResume, type BookReadingContext } from './position.js'
import { bookResumePositionSchema, type BookResumePosition } from '../reader/schema.js'
import {
	bookTargetSchema,
	bookRequestSchema,
	bookChapterPayloadSchema,
	type BookReaderCapability,
	type BookTarget,
	type ReaderBook,
	type BookChapter,
	type BookResource,
	type BookChapterPayload,
	type BookMetrics,
	type BookAttachmentIdentity
} from './reader-contracts.js'

type Context = {
	capability: BookReaderCapability | undefined
	target: BookTarget | undefined
	generation: number
	book: ReaderBook | undefined
	path: string
	chapter: BookChapter | undefined
	paths: string[]
	content: BookChapterPayload | undefined
	metrics: BookMetrics | undefined
	resume: BookResumePosition | undefined
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing book reader resource')
	return value
}
const document = createLocalReadMachine<ReaderBook>()
const chapter = createLocalReadMachine<BookChapter>()
const resources = createLocalReadMachine<BookResource[]>()
const metrics = createLocalReadMachine<BookMetrics>()
const index = createAsyncLogic({
	run: async ({ input }: { input: string }) => preparedChapterResourcePaths(input)
})

/** Read-only chapter lifetime. A replacement exits the old invokes and their scoped reports. */
export const bookReaderMachine = setup({
	schemas: {
		input: types<{ capability: BookReaderCapability | undefined }>(),
		context: types<Context>(),
		output: types<{ outcome: 'released' }>(),
		meta: types<import('../contracts/feedback.js').NamedState>(),
		events: {
			OPEN_BOOK: types<BookTarget & { resume?: BookResumePosition }>(),
			CLOSE_BOOK: types<{ requestId: string }>(),
			CLEAR: types(),
			SHUTDOWN: types()
		},
		children: {
			document: types<import('xstate').ActorRefFrom<typeof document>>(),
			chapter: types<import('xstate').ActorRefFrom<typeof chapter>>(),
			resources: types<import('xstate').ActorRefFrom<typeof resources>>(),
			index: types<import('xstate').ActorRefFrom<typeof index>>(),
			metrics: types<import('xstate').ActorRefFrom<typeof metrics>>()
		}
	},
	actors: { document, chapter, resources, index, metrics },
	guards: {
		current: ({ context }: { context: Context }) => context.capability?.isCurrent() === true,
		validSpine: (_args: unknown, book: ReaderBook) =>
			new Set(book.epub.spine.map((entry) => entry.path)).size === book.epub.spine.length &&
			book.epub.spine.every((entry, index) => entry.index === index)
	}
}).createMachine({
	id: 'book-reader',
	initial: 'idle',
	context: ({ input }) => ({
		capability: input.capability,
		target: undefined,
		generation: 0,
		book: undefined,
		path: '',
		chapter: undefined,
		paths: [],
		content: undefined,
		metrics: undefined,
		resume: undefined
	}),
	on: {
		OPEN_BOOK: (args) => {
			const request = bookRequestSchema.safeParse(args.event)
			if (
				!args.guards.current(args) ||
				!request.success ||
				args.context.generation >= Number.MAX_SAFE_INTEGER
			)
				return
			const target = bookTargetSchema.safeParse(request.data)
			if (!target.success)
				return {
					target: '.unavailable',
					context: {
						target: { id: request.data.id, requestId: request.data.requestId },
						generation: args.context.generation + 1
					}
				}
			return {
				target: '.reading',
				context: {
					target: target.data,
					generation: args.context.generation + 1,
					book: undefined,
					path: '',
					chapter: undefined,
					paths: [],
					content: undefined,
					metrics: undefined,
					resume: bookResumePositionSchema.safeParse(args.event.resume).data
				}
			}
		},
		CLOSE_BOOK: ({ context, event }) => {
			if (event.requestId !== context.target?.requestId) return
			return {
				target: '.idle',
				context: {
					target: undefined,
					book: undefined,
					path: '',
					chapter: undefined,
					paths: [],
					content: undefined,
					metrics: undefined,
					resume: undefined
				}
			}
		},
		CLEAR: {
			target: '.idle',
			context: {
				target: undefined,
				book: undefined,
				path: '',
				chapter: undefined,
				paths: [],
				content: undefined,
				metrics: undefined,
				resume: undefined
			}
		},
		SHUTDOWN: { target: '.closed' }
	},
	states: {
		idle: {},
		reading: {
			meta: { name: action('opening', 'book'), variant: 'info' },
			initial: 'document',
			states: {
				document: {
					invoke: {
						id: 'document',
						src: 'document',
						input: ({ context }) => ({
							isCurrent: required(context.capability).isCurrent,
							...(context.capability?.observeConnection
								? { observeConnection: context.capability.observeConnection }
								: {}),
							read: (signal: AbortSignal) =>
								required(context.capability).document(required(context.target).id, signal)
						}),
						onDone: (args) => {
							const book = args.event.output.row
							if (
								!args.guards.current(args) ||
								!book ||
								book.id !== args.context.target?.id ||
								!args.guards.validSpine(args, book)
							)
								return { target: '#book-reader.unavailable' }
							return { target: 'metrics', context: { book } }
						},
						onError: { target: '#book-reader.unavailable' }
					}
				},
				metrics: {
					invoke: {
						id: 'metrics',
						src: 'metrics',
						input: ({ context }) => ({
							isCurrent: required(context.capability).isCurrent,
							...(context.capability?.observeConnection
								? { observeConnection: context.capability.observeConnection }
								: {}),
							read: (signal: AbortSignal) =>
								required(context.capability).metrics(required(context.book), signal)
						}),
						onDone: ({ context, event }) => {
							const book = required(context.book),
								target = required(context.target)
							const metrics = event.output.row ?? undefined
							const resume = matchingBookResume(
								book,
								metrics,
								context.resume ?? book.resumePosition
							)
							const path =
								target.chapter ??
								(!target.fragment ? resume?.path : undefined) ??
								book.epub.spine.find((entry) => entry.linear)?.path ??
								book.epub.spine[0]?.path
							if (
								!context.capability?.isCurrent() ||
								!path ||
								!book.epub.spine.some((entry) => entry.path === path)
							)
								return { target: '#book-reader.unavailable' }
							return { target: 'chapter', context: { metrics, path, resume } }
						},
						onError: { target: '#book-reader.unavailable' }
					}
				},
				chapter: {
					invoke: {
						id: 'chapter',
						src: 'chapter',
						input: ({ context }) => ({
							isCurrent: required(context.capability).isCurrent,
							...(context.capability?.observeConnection
								? { observeConnection: context.capability.observeConnection }
								: {}),
							read: (signal: AbortSignal) =>
								required(context.capability).chapter(required(context.book), context.path, signal)
						}),
						onDone: (args) => {
							const chapter = args.event.output.row
							if (!args.guards.current(args) || !chapter)
								return { target: '#book-reader.unavailable' }
							return { target: 'indexing', context: { chapter } }
						},
						onError: { target: '#book-reader.unavailable' }
					}
				},
				indexing: {
					invoke: {
						id: 'index',
						src: 'index',
						input: ({ context }) => required(context.chapter).html,
						onDone: (args) =>
							args.guards.current(args)
								? { target: 'resources', context: { paths: args.event.output } }
								: { target: '#book-reader.unavailable' },
						onError: { target: '#book-reader.unavailable' }
					}
				},
				resources: {
					invoke: {
						id: 'resources',
						src: 'resources',
						input: ({ context }) => ({
							isCurrent: required(context.capability).isCurrent,
							...(context.capability?.observeConnection
								? { observeConnection: context.capability.observeConnection }
								: {}),
							read: (signal: AbortSignal) =>
								required(context.capability).resources(
									required(context.book),
									context.paths,
									signal
								)
						}),
						onDone: (args) => {
							if (!args.guards.current(args) || !args.event.output.row)
								return { target: '#book-reader.unavailable' }
							const {
								libraryId: _library,
								epubId: _epub,
								...chapter
							} = required(args.context.chapter)
							const content = bookChapterPayloadSchema.safeParse({
								book: args.context.book,
								chapter,
								resources: args.event.output.row
							})
							if (!content.success) return { target: '#book-reader.unavailable' }
							return {
								target: '#book-reader.available',
								context: { content: content.data, chapter: undefined, paths: [] }
							}
						},
						onError: { target: '#book-reader.unavailable' }
					}
				}
			}
		},
		available: {},
		unavailable: {
			meta: { name: t('status.unavailable_subject', { subject: noun('book') }), variant: 'error' },
			entry: () => ({
				context: {
					content: undefined,
					book: undefined,
					chapter: undefined,
					paths: [],
					path: '',
					metrics: undefined,
					resume: undefined
				}
			})
		},
		closed: {
			type: 'final',
			output: { outcome: 'released' },
			entry: () => ({
				context: {
					capability: undefined,
					target: undefined,
					content: undefined,
					book: undefined,
					chapter: undefined,
					paths: [],
					path: '',
					metrics: undefined,
					resume: undefined
				}
			})
		}
	}
})

/** Worker-only attachment facts; no other chapter's text crosses the DOM boundary. */
export function selectBookReadingAttachment(
	snapshot: SnapshotFrom<typeof bookReaderMachine> | undefined,
	identity?: BookAttachmentIdentity
): { identity: BookAttachmentIdentity; context: BookReadingContext } | undefined {
	if (!snapshot?.matches('available') || !snapshot.context.capability?.isCurrent()) return undefined
	const { content, metrics, target, generation, resume } = snapshot.context
	if (!content || !metrics || !target) return undefined
	const chapter = metrics.find(
		(entry) => entry.id === content.chapter.id && entry.path === content.chapter.path
	)
	if (
		!chapter ||
		chapter.extent !== content.chapter.text.length ||
		chapter.textHash !== content.chapter.textHash ||
		chapter.preparationVersion !== content.chapter.preparationVersion
	)
		return undefined
	const current = { requestId: target.requestId, generation, chapterId: chapter.id }
	if (
		identity &&
		(identity.requestId !== current.requestId ||
			identity.generation !== generation ||
			identity.chapterId !== chapter.id)
	)
		return undefined
	return {
		identity: current,
		context: {
			chapter,
			text: content.chapter.text,
			preceding: metrics
				.filter((entry) => entry.linear && entry.index < chapter.index)
				.reduce((sum, entry) => sum + entry.extent, 0),
			total: metrics.filter((entry) => entry.linear).reduce((sum, entry) => sum + entry.extent, 0),
			resume: !target.chapter && !target.fragment ? nativeBookResume(resume) : undefined,
			preserveInitialScroll: !!target.fragment
		}
	}
}

export type BookReaderView = {
	target: BookTarget | undefined
	generation: number
	message: WorkflowMessage | undefined
	title: string
} & (
	| {
			kind: 'available'
			content: BookChapterPayload
			progress: number
			progressText: string
			attachment: BookAttachmentIdentity | undefined
			contents: { label: string; href: string; depth: number }[]
			previous: string | undefined
			next: string | undefined
	  }
	| { kind: 'idle' | 'loading' | 'unavailable'; content?: never }
)
export function selectBookReaderView(
	snapshot: SnapshotFrom<typeof bookReaderMachine> | undefined
): BookReaderView {
	const current = snapshot?.status === 'active' && snapshot.context.capability?.isCurrent() === true
	const base = {
		target: current ? snapshot.context.target : undefined,
		generation: current ? snapshot.context.generation : 0,
		message: current ? stateFeedback(Object.values(snapshot.getMeta())) : undefined,
		title: noun('book')
	}
	if (current && snapshot.matches('available') && snapshot.context.content) {
		const content = snapshot.context.content
		const attachment = selectBookReadingAttachment(snapshot)
		const { spine, navigation, metadata } = content.book.epub
		const paths = new Set(spine.map((chapter) => chapter.path))
		const admitted = navigation.filter((entry) => paths.has(entry.path))
		const contents = admitted.length
			? admitted.map((entry) => ({
					label: entry.label,
					href: bookHref(content.book.id, entry.path, entry.fragment),
					depth: entry.depth
				}))
			: spine.map((entry) => ({
					label: entry.path,
					href: bookHref(content.book.id, entry.path),
					depth: 0
				}))
		const previous = spine[content.chapter.index - 1]
		const next = spine[content.chapter.index + 1]
		return {
			...base,
			message: attachment ? base.message : { text: t('reader.data_unavailable'), variant: 'error' },
			title: metadata.title || base.title,
			kind: 'available',
			content,
			progress: content.book.readingProgress,
			progressText: readingProgressText(content.book.readingProgress),
			attachment: attachment?.identity,
			contents,
			previous: previous ? bookHref(content.book.id, previous.path) : undefined,
			next: next ? bookHref(content.book.id, next.path) : undefined
		}
	}
	return {
		...base,
		kind:
			!current || snapshot.matches('idle')
				? 'idle'
				: matchesState('reading', snapshot.value)
					? 'loading'
					: 'unavailable'
	}
}
