import { types } from 'xstate'
import type { Document } from '../../capture/document-schema.js'
import type { EpubStorageDraft } from '../../epub/storage.js'
import {
	transactionDomainModel,
	domainContext,
	type DomainRead,
	type DomainMutation,
	type DomainReceipt
} from './domain-model.js'

export type EpubStorageFacts = {
	draft: EpubStorageDraft
	libraryAvailable: boolean
	document: Document | null
}
export function createEpubStorageDomain(io: {
	read: DomainRead<EpubStorageDraft, EpubStorageFacts>
	insert: DomainMutation<EpubStorageDraft>
	receipt: DomainReceipt
}) {
	const model = transactionDomainModel(io.read, 'EPUB attachment unavailable').extend({
		states: {
			reading: {},
			assessing: {},
			readyNew: { schemas: { context: types<{ facts: EpubStorageFacts }>() } },
			readyExisting: { schemas: { context: types<{ facts: EpubStorageFacts }>() } },
			staging: { schemas: { context: types<{ facts: EpubStorageFacts }>() } },
			blocked: {},
			done: {}
		},
		guards: {
			libraryAvailable: (_, { facts }: { facts: EpubStorageFacts }) => facts.libraryAvailable,
			newDocument: (_, { facts }: { facts: EpubStorageFacts }) => facts.document === null,
			exactBook: (_, { facts }: { facts: EpubStorageFacts }) =>
				facts.document?.epub?.id === facts.draft.epubId &&
				facts.document.epub.archiveHash === facts.draft.archiveHash &&
				facts.document.epub.sourceBytes === facts.draft.archive.byteLength
		}
	})
	return model.createMachine({
		id: 'epub-storage-domain',
		initial: 'reading',
		context: domainContext<EpubStorageDraft, EpubStorageFacts>,
		output: ({ context }) => io.receipt(context.resource),
		states: {
			reading: {
				invoke: {
					src: 'read',
					input: ({ context }) => context,
					onDone: ({ event }) => ({ target: 'assessing', context: { facts: event.output } })
				}
			},
			assessing: {
				type: 'choice',
				choice: (args) => {
					const facts = args.context.facts
					if (!facts || !args.guards.libraryAvailable(args, { facts })) return { target: 'blocked' }
					if (args.guards.newDocument(args, { facts })) return { target: 'readyNew' }
					return args.guards.exactBook(args, { facts })
						? { target: 'readyExisting' }
						: { target: 'blocked' }
				}
			},
			readyNew: {
				entry: (args, enq) => {
					enq(() => args.actions.allow(args))
				},
				on: { STAGE: { target: 'staging' } }
			},
			readyExisting: {
				entry: (args, enq) => {
					enq(() => args.actions.allow(args))
				},
				on: { STAGE: { target: 'done' } }
			},
			staging: {
				entry: (args, enq) => {
					enq(() => io.insert(args.context.resource, args.context.attempt.draft))
					enq.sendTo(args.self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			blocked: {
				entry: (args, enq) => {
					enq(() => args.actions.block(args))
				}
			},
			done: { type: 'final' }
		}
	})
}
