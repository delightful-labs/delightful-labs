import { prepareLibraryView } from '../../localization/library.js'
import { afterEach, expect, it, vi } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import NativeView from './fixtures/NativeView.svelte'
import { selectLibraryView } from '../../machines/capture/library.js'
import { selectBookReaderView } from '../../epub/reader-machine.js'
import { selectTagFormView } from '../../machines/capture/tag-form.js'
import type { WorkflowMessage } from '../../contracts/feedback.js'
import { openApplicationClient, type WorkerReply } from './client.js'
import { commandSchema } from './protocol.js'
import type { LibraryRender } from './views.js'

const cleanups: (() => void | Promise<void>)[] = []
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
	vi.unstubAllGlobals()
})

function render(scope = crypto.randomUUID()): LibraryRender {
	return {
		bookReader: selectBookReaderView(undefined),
		bookRevision: '',
		scope,
		accountScope: crypto.randomUUID(),
		rows: [],
		total: 0,
		hasMore: false,
		listMessage: undefined,
		view: { ...prepareLibraryView(selectLibraryView(undefined)), canOrganize: true },
		filters: { query: '', view: 'all', favorites: false, selectedTags: [] },
		canAdd: true,
		readerId: '',
		reader: undefined,
		readerProgress: undefined,
		readerProgressText: undefined,
		readerRevision: '',
		tagArticle: undefined,
		article: undefined,
		sourceUrl: undefined,
		tagForm: selectTagFormView(undefined)
	}
}

function fixture() {
	const worker: {
		onmessage: ((event: { data: WorkerReply }) => void) | null
		onerror: (() => void) | null
		onmessageerror: (() => void) | null
		postMessage: ReturnType<typeof vi.fn<(message: unknown) => void>>
		terminate: ReturnType<typeof vi.fn<() => void>>
	} = {
		onmessage: null,
		onerror: null,
		onmessageerror: null,
		postMessage: vi.fn(),
		terminate: vi.fn()
	}
	vi.stubGlobal('Worker', function () {
		return worker
	})
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
		})
	)
	vi.stubGlobal('navigator', { onLine: true })
	const failed = vi.fn()
	const app = openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed
	})
	cleanups.push(() => {
		app.close()
		worker.onmessage?.({ data: { type: 'CLOSED' } })
	})
	const initial = render()
	const binding = app.library(initial)
	return { app, worker, failed, initial, binding, client: binding.client }
}

function attach(client: ReturnType<typeof fixture>['client']) {
	const target = document.createElement('div')
	document.body.append(target)
	const component = mount(NativeView, { target, props: { client } })
	flushSync()
	let detached = false
	const detach = async () => {
		if (detached) return
		detached = true
		await unmount(component)
		target.remove()
	}
	cleanups.push(detach)
	return { target, detach }
}

it('renders initial values, updates and the current value after remount', async () => {
	const f = fixture()
	const first = attach(f.client)
	expect(first.target.querySelector('output')?.textContent).toBe('true')
	f.binding.update({ ...f.initial, hasMore: true, canAdd: false })
	flushSync()
	expect(first.target.querySelector('output')?.textContent).toBe('false')
	await first.detach()
	f.binding.update(f.initial)
	const second = attach(f.client)
	expect(second.target.querySelector('output')?.textContent).toBe('true')
	await second.detach()
})

it('uses one native subscription for multiple field reads and releases it on unmount', async () => {
	const f = fixture()
	const subscribe = vi.spyOn(f.client, 'subscribe')
	const mounted = attach(f.client)
	expect(subscribe).toHaveBeenCalledTimes(1)
	const subscription = subscribe.mock.results[0]?.value
	if (!subscription) throw new Error('Missing client subscription')
	const release = vi.spyOn(subscription, 'unsubscribe')
	await mounted.detach()
	expect(release).toHaveBeenCalledTimes(1)
	expect(f.worker.terminate).not.toHaveBeenCalled()
	f.client.send({ type: 'ADD', url: 'https://example.invalid/article' })
	expect(f.worker.postMessage).toHaveBeenLastCalledWith(
		expect.objectContaining({ type: 'LIBRARY', scope: f.initial.scope }),
		[]
	)
})

it('renders receipt-based suppression until the actual client receives its receipt', async () => {
	const f = fixture()
	const mounted = attach(f.client)
	const value = () => mounted.target.querySelector('output[aria-label="Can organize"]')?.textContent
	expect(value()).toBe('true')
	f.client.send({
		type: 'ORGANIZE',
		request: { id: crypto.randomUUID(), field: 'trashed', value: false }
	})
	flushSync()
	expect(value()).toBe('false')
	const message = commandSchema.parse(f.worker.postMessage.mock.lastCall?.[0])
	if (message.type !== 'LIBRARY') throw new Error('Missing library command')
	f.worker.onmessage?.({
		data: { type: 'RECEIVED', scope: f.initial.scope, requestId: message.requestId }
	})
	flushSync()
	expect(value()).toBe('true')
	await mounted.detach()
})

it('masks import and cancellation until dispatch acknowledgement, then uses Worker capability', () => {
	const f = fixture()
	const idle = {
		operationId: undefined,
		busy: false,
		canImport: true,
		canCancel: false,
		message: undefined,
		href: undefined,
		result: undefined
	}
	f.binding.update({ ...f.initial, view: { ...f.initial.view, epubImport: idle } })
	f.client.send({ type: 'IMPORT_EPUB', operationId: crypto.randomUUID(), file: new Blob(['book']) })
	expect(f.client.getView().view.epubImport?.canImport).toBe(false)
	const command = commandSchema.parse(f.worker.postMessage.mock.lastCall?.[0])
	if (command.type !== 'LIBRARY' || command.event.type !== 'IMPORT_EPUB')
		throw new Error('Missing import command')
	const active = {
		...idle,
		operationId: command.event.operationId,
		busy: true,
		canImport: false,
		canCancel: true
	}
	f.binding.update({ ...f.initial, view: { ...f.initial.view, epubImport: active } })
	expect(f.client.getView().view.epubImport?.canCancel).toBe(false)
	f.worker.onmessage?.({
		data: { type: 'RECEIVED', scope: f.initial.scope, requestId: command.requestId }
	})
	expect(f.client.getView().view.epubImport?.canImport).toBe(false)
	expect(f.client.getView().view.epubImport?.canCancel).toBe(true)
	f.client.send({ type: 'CANCEL_IMPORT', operationId: command.event.operationId })
	expect(f.client.getView().view.epubImport?.canCancel).toBe(false)
	const cancel = commandSchema.parse(f.worker.postMessage.mock.lastCall?.[0])
	if (cancel.type !== 'LIBRARY') throw new Error('Missing cancel command')
	f.binding.update({
		...f.initial,
		view: { ...f.initial.view, epubImport: { ...active, canCancel: false } }
	})
	f.worker.onmessage?.({
		data: { type: 'RECEIVED', scope: f.initial.scope, requestId: cancel.requestId }
	})
	expect(f.client.getView().view.epubImport?.canCancel).toBe(false)
})

it('renders cloned feedback, changed severity and wording, and removal without a comparator', async () => {
	const f = fixture()
	const mounted = attach(f.client)
	for (const message of [
		{ text: 'First', variant: 'info' },
		{ text: 'First', variant: 'info' },
		{ text: 'First', variant: 'error' },
		{ text: 'Translated', variant: 'error' },
		undefined
	] satisfies (WorkflowMessage | undefined)[]) {
		const previous = mounted.target.querySelector('[role="status"]')
		f.binding.update({ ...f.initial, view: { ...f.initial.view, captureFeedback: message } })
		flushSync()
		const status = mounted.target.querySelector('[role="status"]')
		expect(status?.textContent).toBe(message?.text)
		expect(status?.getAttribute('data-variant')).toBe(message?.variant)
		if (previous && message) expect(status).toBe(previous)
	}
	await mounted.detach()
})

it('isolates A → B → A mounts and leaves shutdown with the application owner', async () => {
	const f = fixture()
	const firstA = attach(f.client)
	await firstA.detach()
	const b = attach(f.app.library(render()).client)
	await b.detach()
	const current = attach(f.app.library(render()).client)
	f.binding.update({ ...f.initial, canAdd: false })
	flushSync()
	expect(current.target.querySelector('output')?.textContent).toBe('true')
	await current.detach()
	f.app.close()
	expect(f.worker.terminate).not.toHaveBeenCalled()
	f.worker.onmessage?.({ data: { type: 'CLOSED' } })
	expect(f.worker.terminate).toHaveBeenCalledTimes(1)
})

it('hands pending annotations from scoped transport receipts to worker durability', () => {
	const f = fixture()
	const initial = {
		...f.initial,
		view: {
			...f.initial.view,
			annotations: {
				...f.initial.view.annotations,
				message: { text: 'Previously synced', variant: 'info' } satisfies WorkflowMessage
			}
		}
	}
	f.binding.update(initial)
	for (const command of [
		{ type: 'OPEN', documentId: crypto.randomUUID(), text: 'Read only.' },
		{ type: 'PREVIEW_NOTE', documentId: crypto.randomUUID(), id: crypto.randomUUID() },
		{ type: 'PREVIEW_HIGHLIGHT', documentId: crypto.randomUUID(), id: crypto.randomUUID() },
		{ type: 'CLOSE_PREVIEW', documentId: crypto.randomUUID(), requestId: 1 },
		{ type: 'CLOSE' }
	] satisfies import('../../annotations/schema.js').AnnotationCommand[]) {
		f.client.send({ type: 'ANNOTATION', command })
		expect(f.client.getView().view.annotations.pending).toBe(false)
		expect(f.client.getView().view.annotations.message?.text).toBe('Previously synced')
	}
	f.client.send({
		type: 'ANNOTATION',
		command: {
			type: 'EDIT_NOTE',
			documentId: crypto.randomUUID(),
			id: crypto.randomUUID(),
			text: 'New text.',
			editedFrom: ''
		}
	})
	expect(f.client.getView().view.annotations.pending).toBe(true)
	expect(f.client.getView().view.annotations.message).toBeUndefined()
	const other = f.app.library(render())
	expect(other.client.getView().view.annotations.pending).toBe(false)
	f.binding.update({
		...initial,
		view: {
			...initial.view,
			annotations: {
				...initial.view.annotations,
				pending: true,
				message: { text: 'Saving', variant: 'info' }
			}
		}
	})
	const message = commandSchema.parse(f.worker.postMessage.mock.lastCall?.[0])
	if (message.type !== 'LIBRARY') throw new Error('Missing annotation command')
	f.worker.onmessage?.({
		data: { type: 'RECEIVED', scope: f.initial.scope, requestId: message.requestId }
	})
	expect(f.client.getView().view.annotations.pending).toBe(true)
	expect(f.client.getView().view.annotations.message?.text).toBe('Saving')
	f.binding.update(initial)
	expect(f.client.getView().view.annotations.pending).toBe(false)
	expect(f.client.getView().view.annotations.message?.text).toBe('Previously synced')
})

it('replays pending admission and receipt changes that occurred with no rendered subscribers', () => {
	const f = fixture()
	const before = f.client.subscribe(() => {})
	before.unsubscribe()
	f.client.send({
		type: 'ORGANIZE',
		request: { id: crypto.randomUUID(), field: 'trashed', value: false }
	})
	const received = commandSchema.parse(f.worker.postMessage.mock.lastCall?.[0])
	if (received.type !== 'LIBRARY') throw new Error('Missing library command')
	const pending = vi.fn<(value: LibraryRender) => void>()
	const waiting = f.client.subscribe(pending)
	expect(pending).toHaveBeenCalledOnce()
	expect(pending.mock.lastCall?.[0].view.canOrganize).toBe(false)
	waiting.unsubscribe()
	f.worker.onmessage?.({
		data: { type: 'RECEIVED', scope: f.initial.scope, requestId: received.requestId }
	})
	const settled = vi.fn<(value: LibraryRender) => void>()
	const resumed = f.client.subscribe(settled)
	expect(settled).toHaveBeenCalledOnce()
	expect(settled.mock.lastCall?.[0].view.canOrganize).toBe(true)
	resumed.unsubscribe()
	expect(f.worker.terminate).not.toHaveBeenCalled()
})

it('keeps subscriptions independent when the same renderer is subscribed twice', () => {
	const f = fixture()
	const changed = vi.fn<(value: LibraryRender) => void>()
	const first = f.client.subscribe(changed),
		second = f.client.subscribe(changed)
	expect(changed).toHaveBeenCalledTimes(2)
	first.unsubscribe()
	f.binding.update({ ...f.initial, canAdd: false })
	expect(changed).toHaveBeenCalledTimes(3)
	expect(changed.mock.lastCall?.[0].canAdd).toBe(false)
	second.unsubscribe()
	f.binding.update(f.initial)
	expect(changed).toHaveBeenCalledTimes(3)
	expect(f.client.getView().canAdd).toBe(true)
	expect(f.worker.terminate).not.toHaveBeenCalled()
})
