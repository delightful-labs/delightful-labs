import { prepareLibraryView } from '../localization/library.js'
import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ImportBook from './ImportBook.svelte'
import { goto } from './fixtures/navigation.js'
import type { LibraryClient } from '../runtime/worker/client.js'
import type { LibraryRender } from '../runtime/worker/views.js'
import { selectLibraryView } from '../machines/capture/library.js'
import { selectBookReaderView } from '../epub/reader-machine.js'
import { selectTagFormView } from '../machines/capture/tag-form.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
	vi.clearAllMocks()
})
function fixture(initial?: LibraryRender['view']['epubImport']) {
	const idle = {
		operationId: undefined,
		canImport: true,
		canCancel: false,
		busy: false,
		message: undefined,
		href: undefined,
		result: undefined
	}
	let current: LibraryRender = {
		bookReader: selectBookReaderView(undefined),
		bookRevision: '',
		scope: crypto.randomUUID(),
		accountScope: crypto.randomUUID(),
		rows: [],
		total: 0,
		hasMore: false,
		listMessage: undefined,
		view: { ...prepareLibraryView(selectLibraryView(undefined)), epubImport: initial ?? idle },
		filters: { query: '', view: 'all', favorites: false, selectedTags: [] },
		canAdd: false,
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
	const listeners = new Set<(value: LibraryRender) => void>()
	const send = vi.fn<LibraryClient['send']>()
	const client: LibraryClient = {
		getView: () => current,
		subscribe: (changed) => {
			listeners.add(changed)
			changed(current)
			return {
				unsubscribe: () => {
					listeners.delete(changed)
				}
			}
		},
		send,
		authorizePublication: vi.fn(),
		more: vi.fn(),
		editTags: vi.fn(),
		tags: vi.fn(),
		attach: () => () => {}
	}
	const target = document.createElement('div')
	document.body.append(target)
	const component = mount(ImportBook, { target, props: { actor: client } })
	flushSync()
	const input = target.querySelector('input')
	if (!(input instanceof HTMLInputElement)) throw new Error('Missing import input')
	let detached = false
	const detach = async () => {
		if (detached) return
		detached = true
		await unmount(component)
		target.remove()
	}
	cleanups.push(detach)
	return {
		target,
		input,
		send,
		detach,
		idle,
		publish: (value: LibraryRender['view']['epubImport']) => {
			current = { ...current, view: { ...current.view, epubImport: value } }
			for (const changed of listeners) changed(current)
			flushSync()
		},
		select: (name = 'book.epub') => {
			const file = new File(['archive'], name, { type: 'application/epub+zip' })
			// jsdom lacks DataTransfer. Native selection/reset is qualified in Playwright.
			let selected = true
			Object.defineProperty(input, 'files', {
				configurable: true,
				get: () => (selected ? [file] : [])
			})
			Object.defineProperty(input, 'value', {
				configurable: true,
				get: () => (selected ? `C:\\fakepath\\${name}` : ''),
				set: (value: string) => {
					if (!value) selected = false
				}
			})
			input.dispatchEvent(new Event('input', { bubbles: true }))
			input.dispatchEvent(new Event('change', { bubbles: true }))
			flushSync()
			const command = send.mock.lastCall?.[0]
			if (command?.type !== 'IMPORT_EPUB') throw new Error('Missing import dispatch')
			return command
		}
	}
}
function completed(operationId: string) {
	const documentId = crypto.randomUUID()
	return {
		operationId,
		busy: false,
		canImport: true,
		canCancel: false,
		message: undefined,
		href: `/books/${documentId}`,
		result: { kind: 'available', operationId, documentId, source: 'imported' }
	} satisfies NonNullable<LibraryRender['view']['epubImport']>
}

it('sends the selected File, clears it, and navigates only once for its matching result', () => {
	const f = fixture(),
		command = f.select()
	expect(command.file).toBeInstanceOf(File)
	expect(f.input.value).toBe('')
	f.publish(completed(crypto.randomUUID()))
	expect(goto).not.toHaveBeenCalled()
	const available = completed(command.operationId)
	f.publish(available)
	expect(goto).toHaveBeenCalledExactlyOnceWith(available.href)
	f.publish({ ...available })
	expect(goto).toHaveBeenCalledOnce()
	expect(f.target.querySelector('a')?.textContent).toBe('Open book')
})

it('renders Worker feedback, cancels that operation and suppresses a queued success', () => {
	const f = fixture(),
		command = f.select()
	f.publish({
		...f.idle,
		operationId: command.operationId,
		busy: true,
		canImport: false,
		canCancel: true,
		message: { text: 'Importing book', variant: 'info' }
	})
	expect(f.input.disabled).toBe(true)
	expect(f.target.querySelector('[role="status"]')?.textContent).toContain('Importing book')
	const cancel = [...f.target.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === 'Cancel'
	)
	if (!cancel) throw new Error('Missing cancel button')
	cancel.click()
	expect(f.send).toHaveBeenLastCalledWith({
		type: 'CANCEL_IMPORT',
		operationId: command.operationId
	})
	f.publish(completed(command.operationId))
	expect(goto).not.toHaveBeenCalled()
	f.publish({ ...f.idle, message: { text: 'Worker-selected failure', variant: 'error' } })
	expect(f.target.querySelector('[role="alert"]')?.textContent).toContain('Worker-selected failure')
	expect(f.input.disabled).toBe(false)
})

it('withdraws navigation on unmount without cancelling the library-owned import', async () => {
	const first = fixture(),
		command = first.select()
	await first.detach()
	expect(first.send).toHaveBeenCalledOnce()
	first.publish(completed(command.operationId))
	const next = fixture(completed(command.operationId))
	expect(goto).not.toHaveBeenCalled()
	expect(next.target.querySelector('a')?.textContent).toBe('Open book')
})

it('does not dispatch a file while the current Worker projection refuses import', () => {
	const f = fixture()
	f.publish({ ...f.idle, canImport: false })
	Object.defineProperty(f.input, 'files', {
		configurable: true,
		value: [new File(['book'], 'book.epub')]
	})
	f.input.dispatchEvent(new Event('change', { bubbles: true }))
	flushSync()
	expect(f.send).not.toHaveBeenCalled()
})
