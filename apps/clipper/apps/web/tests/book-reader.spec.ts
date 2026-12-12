import { expectLibraryReady } from './account-ui.js'
import { test } from './seed-fixture.js'
import { expect, type Page } from '@playwright/test'
import type { projectReaderState } from '../src/lib/reader/schema.js'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { startLocalJazzServer } from './browser-core.js'
import { app } from '../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { readingControls, closeReadingControls } from './reader-ui.js'

declare global {
	interface Window {
		bookUrlEvidence: { created: string[]; revoked: string[] }
	}
}
let authority: Awaited<ReturnType<typeof startLocalJazzServer>> | undefined
let directory: string | undefined
let archive: number[] = []
test.beforeAll(async () => {
	const response = await fetch(
		'https://raw.githubusercontent.com/futurepress/epub.js/eee359d0790002115a1156a9833c54f4bcd44c1d/test/fixtures/alice.epub'
	)
	if (!response.ok) throw new Error('Pinned book fixture download failed')
	const bytes = new Uint8Array(await response.arrayBuffer())
	expect(createHash('sha256').update(bytes).digest('hex')).toBe(
		'deeca92b3705f7a23dad92f2d59d37369450a4336d7931aa5a28d5641f5f4f3c'
	)
	archive = [...bytes]
	directory = await mkdtemp(join(tmpdir(), 'clipper-book-reader-browser-'))
	authority = await startLocalJazzServer({
		appId: '2db98ae3-fcf1-41e8-b7d3-9818496bde60',
		host: '127.0.0.1',
		port: 5181,
		dataDir: directory,
		schema: app,
		permissions
	})
})
test.afterAll(async () => {
	await authority?.stop()
	if (directory) await rm(directory, { recursive: true, force: true })
})

test('imports a real book through Workers and reads chapters, images, contents and preferences on its document route', async ({
	page
}) => {
	await page.addInitScript(() => {
		const created: string[] = [],
			revoked: string[] = []
		window.bookUrlEvidence = { created, revoked }
		const create = URL.createObjectURL.bind(URL),
			revoke = URL.revokeObjectURL.bind(URL)
		URL.createObjectURL = (object) => {
			const url = create(object)
			if (object instanceof Blob && object.type.startsWith('image/')) created.push(url)
			return url
		}
		URL.revokeObjectURL = (url) => {
			revoked.push(url)
			revoke(url)
		}
	})
	await page.goto('/')
	await expectLibraryReady(page)
	const input = page.getByLabel('Import book', { exact: true })
	await expect(input).toBeEnabled()
	await input.setInputFiles({
		name: 'alice.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
	const id = new URL(page.url()).pathname.split('/')[2]
	if (!id) throw new Error('Missing imported book route')
	const title = "Alice's Adventures in Wonderland"
	await expect(page).toHaveURL(new RegExp(`/books/${id}$`))
	await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
	const image = page.getByRole('article').locator('img').first()
	await image.scrollIntoViewIfNeeded()
	await expect
		.poll(() =>
			image.evaluate(
				(image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
			)
		)
		.toBe(true)
	const originalUrls = await page.evaluate(() => [...window.bookUrlEvidence.created])
	expect(originalUrls.length).toBeGreaterThan(0)
	await page.getByRole('link', { name: 'Next chapter', exact: true }).click()
	await expect(page).toHaveURL(new RegExp(`/books/${id}\\?chapter=OPS%2Fchapter_001.xhtml$`))
	await expect
		.poll(() =>
			page.evaluate(
				(urls) => urls.every((url) => window.bookUrlEvidence.revoked.includes(url)),
				originalUrls
			)
		)
		.toBe(true)
	await page.goto(`/books/${id}?chapter=OPS%2Ftoc.xhtml`)
	await page.getByRole('article').locator('a[href*="chapter_001.xhtml"]').first().click()
	await expect(
		page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
	).toBeVisible()
	await page.goto(`/books/${id}?chapter=OPS%2Fchapter_001.xhtml#pgepubid00004`)
	await expect(
		page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
	).toBeFocused()
	const controls = await readingControls(page)
	await controls.getByLabel('Font family', { exact: true }).selectOption('sans')
	await controls.getByRole('slider', { name: 'Font size', exact: true }).press('End')
	await controls.getByText('Table of contents', { exact: true }).click()
	await controls.getByRole('link', { name: 'The Pool Of Tears', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'The Pool Of Tears', exact: true })).toBeVisible()
	await page.getByRole('link', { name: 'Previous chapter', exact: true }).click()
	await expect(
		page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
	).toBeVisible()
	await page.reload()
	const reopened = await readingControls(page)
	await expect(reopened.getByLabel('Font family', { exact: true })).toHaveValue('sans')
	await expect(reopened.getByRole('slider', { name: 'Font size', exact: true })).toHaveValue('32')
	await closeReadingControls(page)
	await readingControls(page)
	await page.getByRole('link', { name: 'Open library', exact: true }).click()
	await expect(page.getByRole('link', { name: title, exact: true })).toHaveCount(1)
	await expect(input).toBeEnabled()
	await input.setInputFiles({
		name: 'same-bytes-different-name.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(new RegExp(`/books/${id}$`))
	await page.setViewportSize({ width: 390, height: 844 })
	const mobile = await readingControls(page)
	await mobile.getByText('Table of contents', { exact: true }).click()
	const titlePage = mobile.getByRole('link', { name: 'Title Page', exact: true })
	await titlePage.focus()
	await titlePage.press('Enter')
	await expect(page).toHaveURL(new RegExp(`/books/${id}\\?chapter=OPS%2Ftitlepage.xhtml$`))
	await expect(page.getByRole('button', { name: 'Reading controls', exact: true })).toHaveAttribute(
		'aria-expanded',
		'false'
	)
	await readingControls(page)
	await page.getByRole('link', { name: 'Open library', exact: true }).click()
	await expect(page.getByRole('link', { name: title, exact: true })).toHaveCount(1)
	await page.getByRole('button', { name: 'Manage book', exact: true }).click()
	await page.getByRole('button', { name: 'Move to Trash', exact: true }).click()
	await expect(page.getByRole('link', { name: title, exact: true })).toHaveCount(0)
	await expect(input).toBeEnabled()
	await input.setInputFiles({
		name: 'restore.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(new RegExp(`/books/${id}$`))
	await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
	await page.goto(`/books/${id}?chapter=..%2Fescape.xhtml`)
	await expect(page.getByText('book unavailable', { exact: true })).toBeVisible()
	await page.goto('/')
	await expect(page.getByRole('link', { name: title, exact: true })).toHaveCount(1)
})

test('refuses invalid local files with Worker feedback and clears the picker for an explicit retry', async ({
	page
}) => {
	await page.goto('/')
	const input = page.getByLabel('Import book', { exact: true })
	await expect(input).toBeEnabled()
	await input.setInputFiles({
		name: 'invalid.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from('not an EPUB')
	})
	await expect(page.getByRole('alert').filter({ hasText: 'book unavailable' })).toBeVisible()
	await expect(input).toBeEnabled()
	await expect(input).toHaveValue('')
	await expect(page).toHaveURL(/\/$/u)
	await expect(
		page.getByRole('link', { name: "Alice's Adventures in Wonderland", exact: true })
	).toHaveCount(0)
	await input.setInputFiles({
		name: 'alice.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
	await expect(
		page.getByRole('heading', { name: "Alice's Adventures in Wonderland", exact: true })
	).toBeVisible()
})

async function readingState(page: Page): Promise<ReturnType<typeof projectReaderState>> {
	return page.evaluate(async () => {
		const path = '/tests/reader-driver.ts'
		return (await import(/* @vite-ignore */ path)).readingState()
	})
}
async function visibleBookParagraph(page: Page) {
	return page.getByRole('main').evaluate((main) => {
		const bounds = main.getBoundingClientRect()
		return Array.from(main.querySelectorAll('article p')).find((paragraph) => {
			const range = document.createRange()
			range.selectNodeContents(paragraph)
			return Array.from(range.getClientRects()).some(
				(rect) => rect.bottom > bounds.top && rect.top < bounds.bottom
			)
		})?.textContent
	})
}

test('saves a real chapter location and whole-book progress, restores on reopen and preserves the passage through reflow', async ({
	page
}) => {
	await page.goto('/')
	await page.getByLabel('Import book', { exact: true }).setInputFiles({
		name: 'alice.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
	const route = new URL(page.url()).pathname,
		id = route.split('/')[2]
	if (!id) throw new Error('Missing book route')
	await page.goto(route + '?chapter=OPS%2Fchapter_001.xhtml')
	await expect(
		page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
	).toBeVisible()
	await closeReadingControls(page)
	await page.getByRole('main').hover({ position: { x: 2, y: 100 } })
	await page.mouse.wheel(0, 2400)
	await expect
		.poll(() => page.getByRole('main').evaluate((main) => main.scrollTop))
		.toBeGreaterThan(1500)
	await expect.poll(async () => (await readingState(page)).positions[id]?.version).toBe(2)
	const position = (await readingState(page)).positions[id]
	if (position?.version !== 2) throw new Error('Missing chapter position')
	expect(position.path).toBe('OPS/chapter_001.xhtml')
	expect(position.progress).toBeGreaterThan(0)
	expect(position.progress).toBeLessThan(1)
	const paragraph = await visibleBookParagraph(page)
	expect(paragraph).toBeTruthy()
	const controls = await readingControls(page)
	await controls.getByLabel('Font family', { exact: true }).selectOption('sans')
	await controls.getByRole('slider', { name: 'Font size', exact: true }).press('End')
	await closeReadingControls(page)
	await expect.poll(() => visibleBookParagraph(page)).toBe(paragraph)
	await page.setViewportSize({ width: 800, height: 700 })
	await expect.poll(() => visibleBookParagraph(page)).toBe(paragraph)
	await readingControls(page)
	await page.getByRole('link', { name: 'Open library', exact: true }).click()
	await page.getByRole('link', { name: "Alice's Adventures in Wonderland", exact: true }).click()
	await expect(page).toHaveURL(new RegExp(route + '$'))
	await expect.poll(() => visibleBookParagraph(page)).toBe(paragraph)
	await expect
		.poll(() => page.getByRole('main').evaluate((main) => main.scrollTop))
		.toBeGreaterThan(1000)
	await page.getByRole('main').hover({ position: { x: 2, y: 100 } })
	await page.mouse.wheel(0, -1800)
	await expect
		.poll(async () => (await readingState(page)).progress[id])
		.toBeLessThan(position.progress)
	await page.goto(route + '?chapter=OPS%2Fchapter_002.xhtml')
	await expect(page.getByRole('heading', { name: 'The Pool Of Tears', exact: true })).toBeVisible()
	await page.goto(route + '?chapter=OPS%2Fchapter_001.xhtml#pgepubid00004')
	await expect(
		page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
	).toBeFocused()
})

test('keeps private chapter highlights, book notes and attached notes through chapter navigation, reload and repeat import', async ({
	page
}) => {
	await page.goto('/')
	await page.getByLabel('Import book', { exact: true }).setInputFiles({
		name: 'alice.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
	const route = new URL(page.url()).pathname
	await page.goto(route + '?chapter=OPS%2Fchapter_001.xhtml')
	const region = page.getByRole('region', { name: 'highlights', exact: true })
	await expect(page.getByRole('button', { name: 'Add note', exact: true })).toBeEnabled()
	await page.getByRole('button', { name: 'Add note', exact: true }).click()
	const bookNote = region.getByRole('textbox', { name: 'note', exact: true }).first()
	await bookNote.fill('My private book note.')
	await expect(page.getByText('note synced', { exact: true })).toBeVisible()
	const paragraph = page
		.getByRole('article')
		.getByRole('paragraph')
		.filter({ hasText: 'Alice was beginning' })
		.first()
	await paragraph.scrollIntoViewIfNeeded()
	const quote = await paragraph.evaluate((node) => {
		const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
		let text = walker.nextNode()
		while (text && (text.textContent?.length ?? 0) < 60) text = walker.nextNode()
		if (!text) throw new Error('Missing book text')
		const range = document.createRange()
		range.setStart(text, 2)
		range.setEnd(text, 52)
		const selection = document.getSelection()
		if (!selection) throw new Error('Missing native selection')
		selection.removeAllRanges()
		selection.addRange(range)
		return range.toString()
	})
	await page.getByRole('button', { name: 'Add highlight', exact: true }).click()
	const group = region.getByRole('group', { name: 'highlight', exact: true })
	await expect(group.getByRole('blockquote')).toHaveText(quote)
	await group.getByRole('button', { name: 'Add note', exact: true }).click()
	await group.getByRole('textbox', { name: 'note', exact: true }).fill('My private passage note.')
	await expect(page.getByText('note synced', { exact: true })).toBeVisible()
	await expect(region).toHaveAttribute('aria-busy', 'false')
	await expect(page.getByRole('button', { name: 'Preview sharing', exact: true })).toHaveCount(0)
	await page.goto(route + '?chapter=OPS%2Fchapter_002.xhtml')
	await expect(bookNote).toHaveValue('My private book note.')
	await expect(group).toHaveCount(0)
	await page.goto(route + '?chapter=OPS%2Fchapter_001.xhtml')
	await expect(group.getByRole('blockquote')).toHaveText(quote)
	await expect(group.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
		'My private passage note.'
	)
	await expect
		.poll(() => page.evaluate(() => CSS.highlights.get('clipper-annotations')?.size))
		.toBe(1)
	await page.reload()
	await expect(group.getByRole('blockquote')).toHaveText(quote)
	await expect(bookNote).toHaveValue('My private book note.')
	await readingControls(page)
	await page.getByRole('link', { name: 'Open library', exact: true }).click()
	await page.getByLabel('Import book', { exact: true }).setInputFiles({
		name: 'repeat.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from(archive)
	})
	await expect(page).toHaveURL(new RegExp(route + '$'))
	await page.goto(route + '?chapter=OPS%2Fchapter_001.xhtml')
	await expect(group.getByRole('blockquote')).toHaveText(quote)
	await expect(group.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
		'My private passage note.'
	)
	await group.getByRole('button', { name: 'Remove note', exact: true }).click()
	await expect(group.getByRole('textbox')).toHaveCount(0)
	await group.getByRole('button', { name: 'Remove highlight', exact: true }).click()
	await expect(group).toHaveCount(0)
	await expect(bookNote).toHaveValue('My private book note.')
})

const compatibilityBooks = [
	{
		name: 'moby-dick',
		title: 'Moby-Dick',
		digest: '81bc079841a38e91a02a7776d04786a2fc311cfd300064e9fc533ce7c54cf7b4',
		chapterLabel: 'Chapter 1. Loomings.',
		chapterText: 'Call me Ishmael.',
		chapterPath: 'OPS/chapter_001.xhtml'
	},
	{
		name: 'childrens-literature',
		title: "Children's Literature",
		digest: '191d14d07bcaefde647e494256f73d789f265c8edc46c404320641b23c86b76a',
		chapterLabel: 'BIBLIOGRAPHY',
		chapterText: 'Why the Chimes Rang',
		chapterPath: 'EPUB/s04.xhtml'
	}
]
for (const sample of compatibilityBooks)
	test(`reads ${sample.name} with native keyboard import, mobile contents and editable notes`, async ({
		page
	}) => {
		const response = await fetch(
			`https://github.com/IDPF/epub3-samples/releases/download/20230704/${sample.name}.epub`
		)
		if (!response.ok) throw new Error('Pinned compatibility fixture unavailable')
		const bytes = Buffer.from(await response.arrayBuffer())
		expect(createHash('sha256').update(bytes).digest('hex')).toBe(sample.digest)
		await page.setViewportSize({ width: 320, height: 640 })
		await page.goto('/')
		const input = page.getByLabel('Import book', { exact: true })
		await expect(input).toBeEnabled()
		await input.focus()
		const choosing = page.waitForEvent('filechooser')
		await input.press('Space')
		await (
			await choosing
		).setFiles({ name: sample.name + '.epub', mimeType: 'application/epub+zip', buffer: bytes })
		await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
		await expect(page).toHaveTitle(sample.title)
		await expect(page.getByRole('navigation', { name: 'book', exact: true })).toBeVisible()
		await expect(
			page.getByRole('article').getByRole('heading', { name: sample.title, exact: true }).first()
		).toBeVisible()
		const cover = page.getByRole('article').locator('img').first()
		await expect
			.poll(() =>
				cover.evaluate(
					(image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
				)
			)
			.toBe(true)
		const toggle = page.getByRole('button', { name: 'Reading controls', exact: true })
		await toggle.focus()
		await toggle.press('Enter')
		const controls = page.getByRole('complementary', { name: 'Reading controls', exact: true })
		await expect(controls).toHaveAttribute('data-open', 'true')
		await controls.getByRole('slider', { name: 'Font size', exact: true }).focus()
		await controls.getByRole('slider', { name: 'Font size', exact: true }).press('End')
		await controls.locator('summary').filter({ hasText: 'Table of contents' }).focus()
		await controls.locator('summary').filter({ hasText: 'Table of contents' }).press('Enter')
		const target = controls.getByRole('link', { name: sample.chapterLabel, exact: true })
		await target.focus()
		await target.press('Enter')
		await expect(page).toHaveURL((url) => url.searchParams.get('chapter') === sample.chapterPath)
		await expect(toggle).toHaveAttribute('aria-expanded', 'false')
		await expect(controls).not.toBeVisible()
		await expect(page.getByRole('article')).toContainText(sample.chapterText)
		await expect
			.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth))
			.toBeLessThanOrEqual(1)
		await toggle.focus()
		await toggle.press('Enter')
		await expect(controls).toHaveAttribute('data-open', 'true')
		await page.keyboard.press('Tab')
		await expect
			.poll(() => controls.evaluate((panel) => panel.contains(panel.ownerDocument.activeElement)))
			.toBe(true)
		await page.keyboard.press('Escape')
		await expect(toggle).toHaveAttribute('aria-expanded', 'false')
		await expect(controls).not.toBeVisible()
		await expect(toggle).toBeFocused()
		const add = page.getByRole('button', { name: 'Add note', exact: true })
		await expect(add).toBeEnabled()
		await add.focus()
		await add.press('Enter')
		const note = page.getByRole('textbox', { name: 'note', exact: true })
		await expect(note).toBeEnabled()
		await note.focus()
		await note.pressSequentially('Keyboard book note.')
		await expect(note).toHaveValue('Keyboard book note.')
		await expect(page.getByText('note synced', { exact: true })).toBeVisible()
		await page.reload()
		// Reload starts a fresh Worker/WASM runtime before the note can be read.
		await expect(page.getByRole('article')).toContainText(sample.chapterText, { timeout: 30000 })
		await expect(note).toHaveValue('Keyboard book note.')
		await expect
			.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth))
			.toBeLessThanOrEqual(1)
	})
