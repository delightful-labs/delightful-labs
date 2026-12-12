import { types, setup, createCallbackLogic, matchesState } from 'xstate'
import type { LibraryDocument, LibraryArticle } from '../../contracts/articles.js'
import type { NativeTag } from '../../capture/tags.js'
import {
	emptyCollectionProjection,
	projectCollection,
	type CollectionProjection
} from '../../capture/collection-projection.js'
type Subscribe<T> = (next: (rows: T[]) => void, error: () => void) => () => void
type Input = { next: (rows: LibraryArticle[]) => void; error: () => void }
type Capability = {
	isCurrent: () => boolean
	articles: Subscribe<LibraryDocument>
	tags?: Subscribe<NativeTag>
}
type Context = {
	articles: LibraryDocument[]
	tags: NativeTag[]
	callbacks: Input | undefined
	projection: CollectionProjection
}
const subscription = createCallbackLogic(() => {})
const output = createCallbackLogic<
	{ type: 'ROWS'; rows: LibraryArticle[] } | { type: 'ERROR' },
	Input
>(({ input, receive }) => {
	receive((event) => {
		if (event.type === 'ROWS') input.next(event.rows)
		else input.error()
	})
})
function emptySubscription<T>(next: (rows: T[]) => void, _error: () => void) {
	next([])
	return () => {}
}
const model = setup({
	schemas: {
		context: types<Context>(),
		input: types<Input>(),
		events: {
			ARTICLES: types<{ rows: LibraryDocument[] }>(),
			TAGS: types<{ rows: NativeTag[] }>(),
			ERROR: types<{}>(),
			STOP: types<{}>()
		},
		internalEvents: { UPDATED: types<{}>() },
		children: {
			articles: types<import('xstate').ActorRefFrom<typeof subscription>>(),
			tags: types<import('xstate').ActorRefFrom<typeof subscription>>(),
			output: types<import('xstate').ActorRefFrom<typeof output>>()
		}
	},
	actors: { articles: subscription, tags: subscription, output },
	guards: { current: (): boolean => false }
}).createMachine({
	id: 'article-collection',
	initial: 'observing',
	context: ({ input }) => ({
		articles: [],
		tags: [],
		callbacks: input,
		projection: emptyCollectionProjection()
	}),
	invoke: {
		id: 'output',
		src: 'output',
		input: ({ context }) => {
			if (!context.callbacks) throw new Error('Missing callbacks')
			return context.callbacks
		}
	},
	states: {
		observing: {
			type: 'parallel',
			invoke: [
				{ id: 'articles', src: 'articles', onError: { target: 'failed' } },
				{ id: 'tags', src: 'tags', onError: { target: 'failed' } }
			],
			on: { ERROR: { target: 'failed' }, STOP: { target: 'closed' } },
			states: {
				articles: {
					initial: 'pending',
					states: {
						pending: {
							on: { ARTICLES: (args) => (args.guards.current() ? { target: 'ready' } : undefined) }
						},
						ready: {}
					}
				},
				tags: {
					initial: 'pending',
					states: {
						pending: {
							on: { TAGS: (args) => (args.guards.current() ? { target: 'ready' } : undefined) }
						},
						ready: {}
					}
				},
				data: {
					on: {
						ARTICLES: (args, enq) => {
							if (!args.guards.current()) return
							enq.raise({ type: 'UPDATED' })
							return { context: { articles: args.event.rows } }
						},
						TAGS: (args, enq) => {
							if (!args.guards.current()) return
							enq.raise({ type: 'UPDATED' })
							return { context: { tags: args.event.rows } }
						}
					}
				},
				publication: {
					initial: 'idle',
					states: {
						idle: {
							on: {
								UPDATED: (args) => {
									if (
										!matchesState({ observing: { articles: 'ready' } }, args.value) ||
										!matchesState({ observing: { tags: 'ready' } }, args.value)
									)
										return
									return { target: 'coalescing' }
								}
							}
						},
						coalescing: {
							after: {
								0: (args, enq) => {
									if (args.guards.current()) {
										const { context } = args
										const projection = projectCollection(
											context.articles,
											context.tags,
											context.projection
										)
										if (
											context.projection.tags === undefined ||
											projection.rows !== context.projection.rows
										)
											enq.sendTo('output', { type: 'ROWS', rows: projection.rows })
										return { target: 'idle', context: { projection } }
									}
									return { target: 'idle' }
								}
							}
						}
					}
				}
			}
		},
		failed: {
			type: 'final',
			entry: (args, enq) => {
				if (args.guards.current()) enq.sendTo('output', { type: 'ERROR' })
				return {
					context: {
						articles: [],
						tags: [],
						callbacks: undefined,
						projection: emptyCollectionProjection()
					}
				}
			}
		},
		closed: {
			type: 'final',
			entry: () => ({
				context: {
					articles: [],
					tags: [],
					callbacks: undefined,
					projection: emptyCollectionProjection()
				}
			})
		}
	}
})
export function createArticleCollectionMachine(cap: Capability) {
	return model.provide({
		guards: { current: cap.isCurrent },
		actors: {
			articles: createCallbackLogic(({ sendBack }) =>
				cap.articles(
					(rows) => sendBack({ type: 'ARTICLES', rows }),
					() => sendBack({ type: 'ERROR' })
				)
			),
			tags: createCallbackLogic(({ sendBack }) =>
				(cap.tags ?? emptySubscription<NativeTag>)(
					(rows) => sendBack({ type: 'TAGS', rows }),
					() => sendBack({ type: 'ERROR' })
				)
			)
		}
	})
}
