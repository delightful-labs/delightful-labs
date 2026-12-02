import { fixtureDocument, fixtureAttachment } from '../../capture/fixtures.test-support.js'
import { Transaction } from 'jazz-tools'
import { expect, it, vi } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'

import type { TransactionResource } from '../../backend/jazz/transaction.js'
import { createDomainTransaction, type DomainSpawner } from './domain-transaction.js'
import { createContentIntentDomain, createContentPublicationDomain } from './content-domains.js'
import { createArticleAttachmentDomain } from './article-domains.js'
import { createOrganizationDomain } from './organization-domain.js'
import { createTagManagementDomain, type TagManagementFacts } from './tag-management-domain.js'
import { createImagePublicationDomain } from './image-domains.js'
import type { PreparedSave } from '../../contracts/storage.js'
import type { CaptureDocument, ArticleDraft } from '../../contracts/articles.js'
import type { OrganizationDraft } from './organize.js'
import type { ArticleImage, ReadyImageWrite } from '../../images/schema.js'
function fixture() {
	const order: string[] = [],
		receipt = { global: vi.fn(async () => {}) }
	const resource: TransactionResource = {
		tx: new Transaction('mergeable', () => {
			throw new Error('Domain stubs must not bind a native table')
		}),
		commit: () => {
			throw new Error('The DLF lifecycle owns commit')
		},
		global: async () => {}
	}
	const rollback = vi.fn(async () => true),
		commit = vi.fn(() => ({}))
	const leaf = (name: string) =>
		vi.fn(() => {
			order.push(name)
		})
	async function run<Draft>(domain: DomainSpawner<Draft>, draft: Draft) {
		const logic = createDomainTransaction<Draft, TransactionResource, object>(domain, {
			retainDetached: vi.fn(),
			open: () => resource,
			commit,
			persistLocal: async () => {},
			rollback
		})
		return toPromise(
			createActor(logic, {
				input: {
					attempt: {
						operationId: 'operation',
						workspaceId: 'workspace',
						membershipId: 'membership',
						draft
					}
				}
			}).start()
		)
	}
	return { order, receipt, leaf, run, commit, rollback, resource }
}
function content(_linked: boolean, hasSource = true): PreparedSave {
	return {
		documentId: 'article',
		intent: { id: 'operation', libraryId: 'library', payloadHash: 'hash' },
		attachment: fixtureAttachment(),
		...(hasSource
			? {
					source: {
						submittedUrl: 'https://example.com/',
						finalUrl: 'https://example.com/',
						provenance: 'test'
					}
				}
			: {})
	}
}
function article(operationId: string | null = null): CaptureDocument {
	return fixtureDocument({
		readingProgress: 0,
		resumePosition: null,
		favorite: false,
		status: 'inbox',
		id: 'article',
		libraryId: 'library',
		sourceUrl: 'https://example.com/',
		createdAt: new Date('2026-11-06'),
		attachment: null,
		operationId,
		failure: null
	})
}
it.each([
	{ linked: true, exists: false, expected: ['intent', 'create'] },
	{ linked: true, exists: true, expected: ['intent', 'bind'] }
])(
	'selects intent mutations from retained transaction facts: $expected',
	async ({ linked, exists, expected }) => {
		const f = fixture(),
			draft = content(linked)
		const result = await f.run(
			(spawn, input) =>
				spawn(
					createContentIntentDomain({
						read: async () => ({
							draft,
							operationId: 'operation',
							intent: null,
							article: exists ? article() : null
						}),
						insertIntent: f.leaf('intent'),
						createArticle: f.leaf('create'),
						bindArticle: f.leaf('bind'),
						receipt: () => f.receipt
					}),
					{ input }
				),
			draft
		)
		expect(result.settlement.kind).toBe('locallyPersisted')
		expect(f.order).toEqual(expected)
		expect(f.commit).toHaveBeenCalledOnce()
	}
)
it('publishes Article content before attaching it in the same selected transaction', async () => {
	const f = fixture(),
		draft = content(true)
	await f.run(
		(spawn, input) =>
			spawn(
				createContentPublicationDomain({
					read: async () => ({
						draft,
						operationId: 'operation',
						intent: draft.intent,
						article: article('operation')
					}),
					publishContent: f.leaf('content'),
					attachContent: f.leaf('attach'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(f.order).toEqual(['content', 'attach'])
	expect(f.receipt.global).not.toHaveBeenCalled()
})
it('blocks an existing intent on read completion before issuing any mutations', async () => {
	const f = fixture(),
		draft = content(true)
	const result = await f.run(
		(spawn, input) =>
			spawn(
				createContentIntentDomain({
					read: async () => ({
						draft,
						operationId: 'operation',
						intent: draft.intent,
						article: article()
					}),
					insertIntent: f.leaf('intent'),
					createArticle: f.leaf('create'),
					bindArticle: f.leaf('bind'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(result.outcome).toBe('blocked')
	expect(f.order).toEqual([])
	expect(f.commit).not.toHaveBeenCalled()
	expect(f.rollback).toHaveBeenCalledOnce()
})
it('blocks mismatched publication facts on read completion before issuing any mutations', async () => {
	const f = fixture(),
		draft = content(true)
	const result = await f.run(
		(spawn, input) =>
			spawn(
				createContentPublicationDomain({
					read: async () => ({
						draft,
						operationId: 'operation',
						intent: { ...draft.intent, payloadHash: 'other' },
						article: article('operation')
					}),
					publishContent: f.leaf('content'),
					attachContent: f.leaf('attach'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(result.outcome).toBe('blocked')
	expect(f.order).toEqual([])
	expect(f.commit).not.toHaveBeenCalled()
	expect(f.rollback).toHaveBeenCalledOnce()
})
it.each(['content', 'attach'] as const)(
	'rolls back a failed %s action without running later actions or completing the child',
	async (failure) => {
		const f = fixture(),
			draft = content(true)
		const receipt = vi.fn(() => f.receipt)
		const mutation = (name: string) => () => {
			f.order.push(name)
			if (name === failure) throw new Error('Native mutation failed')
		}
		const result = await f.run(
			(spawn, input) =>
				spawn(
					createContentPublicationDomain({
						read: async () => ({
							draft,
							operationId: 'operation',
							intent: draft.intent,
							article: article('operation')
						}),
						publishContent: mutation('content'),
						attachContent: mutation('attach'),
						receipt
					}),
					{ input }
				),
			draft
		)
		const sequence = ['content', 'attach']
		expect(f.order).toEqual(sequence.slice(0, sequence.indexOf(failure) + 1))
		expect(receipt).not.toHaveBeenCalled()
		expect(f.commit).not.toHaveBeenCalled()
		expect(f.rollback).toHaveBeenCalledOnce()
		expect(result.settlement.kind).toBe('notStarted')
	}
)
it.each([true, false])(
	'selects the attachment mutation from the retained article row (exists: %s)',
	async (exists) => {
		const f = fixture(),
			draft: ArticleDraft = { article: article(), target: 'document' }
		await f.run(
			(spawn, input) =>
				spawn(
					createArticleAttachmentDomain({
						read: async () => ({ draft, article: exists ? article() : null, available: true }),
						attachContent: f.leaf('attach'),
						createArticle: f.leaf('create'),
						receipt: () => f.receipt
					}),
					{ input }
				),
			draft
		)
		expect(f.order).toEqual([exists ? 'attach' : 'create'])
	}
)
it('returns a thrown native mutation to DLF without issuing attachment or provenance writes', async () => {
	const f = fixture(),
		draft = content(true)
	const result = await f.run(
		(spawn, input) =>
			spawn(
				createContentPublicationDomain({
					read: async () => ({
						draft,
						operationId: 'operation',
						intent: draft.intent,
						article: article('operation')
					}),
					publishContent: () => {
						throw new Error('native staging failed')
					},
					attachContent: f.leaf('attach'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(result.settlement.kind).toBe('notStarted')
	expect(f.order).toEqual([])
	expect(f.commit).not.toHaveBeenCalled()
	expect(f.rollback).toHaveBeenCalledOnce()
})
it.each(['scalar', 'tag'])('selects the %s mutation on the Document parent', async (kind) => {
	const f = fixture(),
		draft: OrganizationDraft =
			kind === 'tag'
				? {
						id: 'article',
						field: 'tag',
						value: 'Work',
						assigned: true,
						key: 'cf-1.1.2:work',
						tagId: 'tag',
						membershipId: 'membership'
					}
				: { id: 'article', field: 'favorite', value: true }
	await f.run(
		(spawn, input) =>
			spawn(
				createOrganizationDomain({
					read: async () => ({ draft, operationId: 'operation', document: {}, tag: null }),
					readTag: async (_, facts) => facts,
					insertVocabulary: f.leaf('vocabulary'),
					insertOrganization: f.leaf('scalar'),
					insertTag: f.leaf('tag'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(f.order).toEqual(kind === 'tag' ? ['vocabulary', 'tag'] : ['scalar'])
})
it('blocks a missing organization parent before issuing any mutation', async () => {
	const f = fixture(),
		draft: OrganizationDraft = { id: 'article', field: 'favorite', value: true }
	const result = await f.run(
		(spawn, input) =>
			spawn(
				createOrganizationDomain({
					read: async () => ({
						draft,
						operationId: 'operation',
						document: null,
						tag: null
					}),

					readTag: async (_, facts) => facts,
					insertVocabulary: f.leaf('vocabulary'),
					insertOrganization: f.leaf('scalar'),
					insertTag: f.leaf('tag'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(result.outcome).toBe('blocked')
	expect(f.order).toEqual([])
	expect(f.rollback).toHaveBeenCalledOnce()
})
it('uses the prepared image facts and stages intent, bytes and publication in order', async () => {
	const f = fixture()
	const image: ArticleImage = {
		id: 'image',
		libraryId: 'library',
		articleId: 'document',
		sourceUrl: 'https://example.com/image.png',
		status: 'pending',
		assetId: null,
		retryable: true
	}
	const draft: ReadyImageWrite = {
		kind: 'ready',
		image,
		result: { bytes: new Uint8Array([1]), mediaType: 'image/png', width: 1, height: 1 }
	}
	await f.run(
		(spawn, input) =>
			spawn(
				createImagePublicationDomain({
					read: async () => ({ draft, image, intent: null, hash: 'prepared hash' }),
					insertIntent: f.leaf('intent'),
					insertAsset: f.leaf('bytes'),
					publishImage: f.leaf('publish'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(f.order).toEqual(['intent', 'bytes', 'publish'])
})

it.each([false, true])(
	'acknowledges staging privately only after the selected mutation succeeds (throws=%s)',
	async (throws) => {
		const f = fixture(),
			draft = content(false),
			order: string[] = [],
			rejected = vi.fn()
		const receipt = vi.fn(() => {
			order.push('receipt')
			return f.receipt
		})
		const logic = createContentIntentDomain({
			read: async () => ({ draft, operationId: 'operation', intent: null, article: null }),
			insertIntent: () => {
				order.push('mutation')
				if (throws) throw new Error('Selected mutation failed')
			},
			createArticle: f.leaf('unexpected-create'),
			bindArticle: f.leaf('unexpected-bind'),
			receipt
		})
		const actor = createActor(logic, {
			input: {
				resource: f.resource,
				owner: { send: () => {} },
				attempt: {
					operationId: 'operation',
					workspaceId: 'workspace',
					membershipId: 'membership',
					draft
				}
			},
			onRejectedEvent: rejected
		})
		const result = toPromise(actor).catch(() => undefined)
		actor.start()
		await waitFor(actor, (s) => s.matches('ready'))
		Reflect.apply(actor.send, actor, [{ type: 'STAGED' }])
		expect(actor.getSnapshot().matches('ready')).toBe(true)
		expect(order).toEqual([])
		expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ reason: 'internalEvent' }))
		actor.send({ type: 'STAGE' })
		if (throws) {
			expect(await result).toBeUndefined()
			expect(order).toEqual(['mutation'])
			expect(receipt).not.toHaveBeenCalled()
		} else {
			expect(await result).toBe(f.receipt)
			expect(order).toEqual(['mutation', 'receipt'])
		}
		expect(rejected).toHaveBeenCalledOnce()
	}
)

it.each([
	{ field: 'tagName', duplicate: false, deleted: false, expected: 'succeeded' },
	{ field: 'tagName', duplicate: true, deleted: false, expected: 'blocked' },
	{ field: 'tagArchived', duplicate: true, deleted: false, expected: 'blocked' },
	{ field: 'tagDeleted', duplicate: false, deleted: true, expected: 'blocked' },
	{ field: 'tagDeleted', duplicate: false, deleted: false, expected: 'succeeded' }
] satisfies {
	field: 'tagName' | 'tagArchived' | 'tagDeleted'
	duplicate: boolean
	deleted: boolean
	expected: 'succeeded' | 'blocked'
}[])('assesses global $field with duplicate=$duplicate deleted=$deleted', async (scenario) => {
	const f = fixture()
	const draft: OrganizationDraft =
		scenario.field === 'tagName'
			? { id: 'existing', field: 'tagName', value: 'WORK' }
			: scenario.field === 'tagArchived'
				? { id: 'existing', field: 'tagArchived', value: false }
				: { id: 'existing', field: 'tagDeleted', value: true }
	const tag = {
		id: 'existing',
		key: 'cf-1.1.2:work',
		archivedAt: scenario.field === 'tagArchived' ? new Date() : null,
		deletedAt: scenario.deleted ? new Date() : null,
		membershipIds: ['retained']
	}
	const tags: TagManagementFacts['tags'] = scenario.duplicate
		? [tag, { ...tag, id: 'other', archivedAt: null, deletedAt: null }]
		: [tag]
	const result = await f.run(
		(spawn, input) =>
			spawn(
				createTagManagementDomain({
					read: async () => ({ draft, operationId: 'operation', tags }),
					stage: f.leaf('global-change'),
					receipt: () => f.receipt
				}),
				{ input }
			),
		draft
	)
	expect(result.outcome).toBe(scenario.expected)
	expect(f.order).toEqual(scenario.expected === 'succeeded' ? ['global-change'] : [])
	if (scenario.expected === 'blocked') expect(f.rollback).toHaveBeenCalledOnce()
})
