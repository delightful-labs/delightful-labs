import { qualifyColdOfflineWrite } from '../../../packages/local-first/fixtures/foundation/cold-offline.js'
import { financeFixture } from './helpers/worker-fixture.js'
import { chromium, expect, test, type Page } from '@playwright/test'
import { seedTransaction } from './helpers/transactions.js'
import { readFile, truncate, writeFile } from 'node:fs/promises'

async function attachmentState(page: Page, transactionId: string) {
	return financeFixture(page, 'transaction-attachments.e2e:5', transactionId)
}

async function findTransactionByDescription(page: Page, description: string) {
	return financeFixture(page, 'transaction-attachments.e2e:32', description)
}

const onePixelPng = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==',
	'base64'
)

function pdfReceipt() {
	const content = 'BT /F1 12 Tf 20 100 Td (PDF receipt fixture) Tj ET\n'
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
		`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`
	]
	let value = '%PDF-1.4\n'
	const offsets = objects.map((object, index) => {
		const offset = Buffer.byteLength(value)
		value += `${index + 1} 0 obj\n${object}\nendobj\n`
		return offset
	})
	const crossReference = Buffer.byteLength(value)
	value += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF\n`
	return Buffer.from(value)
}

test(
	'retains PDF bytes and offline attachment changes through full browser restarts',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ baseURL }, testInfo) => {
		if (!baseURL) throw new Error('Missing isolated Finance URL')
		const profile = testInfo.outputPath('pdf-profile')
		let context = await chromium.launchPersistentContext(profile, { baseURL })
		try {
			let page = await context.newPage()
			const seed = await seedTransaction(page)
			const bytes = pdfReceipt()
			const route = `/expenses/${seed.id}`
			await page.goto(route)
			await page
				.getByLabel('Add Attachments', { exact: true })
				.setInputFiles({ name: 'first.pdf', mimeType: 'application/pdf', buffer: bytes })
			await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect.poll(() => attachmentState(page, seed.id)).toHaveLength(1)
			await page.evaluate(async () => {
				await navigator.serviceWorker.ready
			})
			await expect
				.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
				.toBe(true)
			await qualifyColdOfflineWrite({
				close: () => context.close(),
				reopenOffline: async () => {
					context = await chromium.launchPersistentContext(profile, { baseURL, offline: true })
					page = await context.newPage()
				},
				write: async () => {
					await page.goto(route)
					await page
						.getByRole('button', { name: 'Attachment details: first.pdf', exact: true })
						.click()
					let dialog = page.getByRole('dialog', { name: 'first.pdf', exact: true })
					let url = await dialog
						.getByRole('link', { name: 'Open Attachment', exact: true })
						.getAttribute('href')
					if (!url) throw new Error('Missing cold offline PDF URL')
					expect(
						await page.evaluate(
							async (source) => [...new Uint8Array(await (await fetch(source)).arrayBuffer())],
							url
						)
					).toEqual([...bytes])
					await page.keyboard.press('Escape')
					await page
						.getByLabel('Add Attachments', { exact: true })
						.setInputFiles({ name: 'offline.pdf', mimeType: 'application/pdf', buffer: bytes })
					await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
					await expect.poll(() => attachmentState(page, seed.id)).toHaveLength(2)
				},
				read: async () => {
					await page.goto(route)
					const ordered = page.getByRole('button', { name: /^Attachment details:/ })
					await expect(ordered).toHaveCount(2)
					await expect(ordered.nth(0)).toHaveAccessibleName('Attachment details: first.pdf')
					await expect(ordered.nth(1)).toHaveAccessibleName('Attachment details: offline.pdf')
					await page
						.getByRole('button', { name: 'Attachment details: offline.pdf', exact: true })
						.click()
					const dialog = page.getByRole('dialog', { name: 'offline.pdf', exact: true })
					const url = await dialog
						.getByRole('link', { name: 'Open Attachment', exact: true })
						.getAttribute('href')
					if (!url) throw new Error('Missing persisted offline PDF URL')
					expect(
						await page.evaluate(
							async (source) => [...new Uint8Array(await (await fetch(source)).arrayBuffer())],
							url
						)
					).toEqual([...bytes])
				},
				reconnect: async () => {
					const rows = await attachmentState(page, seed.id)
					const added = rows.find((row) => row.fileName === 'offline.pdf')
					if (!added) throw new Error('Missing offline attachment after restart')
					await context.setOffline(false)
					// Reconnect can refuse a remote read while Jazz renews the credential.
					// Retry the read and exact-byte assertion within the existing sync budget.
					await expect(async () => {
						const file = await financeFixture(page, 'transaction-attachments.e2e:104', added.fileId)
						expect({ mimeType: file?.mimeType, bytes: Object.values(file?.data ?? {}) }).toEqual({
							mimeType: 'application/pdf',
							bytes: [...bytes]
						})
					}).toPass({ timeout: 15_000 })
				}
			})
		} finally {
			await context.close()
		}
	}
)

test(
	'stores, opens, downloads and removes a PDF without image processing',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		const bytes = pdfReceipt()
		await page.goto(`/expenses/${seed.id}`)
		const main = page.getByRole('main')
		const input = main.getByLabel('Add Attachments', { exact: true })
		await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,application/pdf')
		await input.setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: bytes })
		await page.getByRole('button', { name: 'Attachment details: receipt.pdf', exact: true }).click()
		let dialog = page.getByRole('dialog', { name: 'receipt.pdf', exact: true })
		await expect(dialog.getByRole('img')).toHaveCount(0)
		await expect(dialog.getByRole('button', { name: 'Edit Image', exact: true })).toHaveCount(0)
		await expect(
			dialog.getByRole('link', { name: 'Open Attachment', exact: true })
		).toHaveAttribute('target', '_blank')
		await page.keyboard.press('Escape')
		await main.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect.poll(() => attachmentState(page, seed.id)).toHaveLength(1)
		const [stored] = await attachmentState(page, seed.id)
		expect(stored).toMatchObject({
			fileName: 'receipt.pdf',
			mimeType: 'application/pdf',
			bytes: [...bytes]
		})
		await page.reload()
		await page.getByRole('button', { name: 'Attachment details: receipt.pdf', exact: true }).click()
		dialog = page.getByRole('dialog', { name: 'receipt.pdf', exact: true })
		await expect(dialog.getByRole('img')).toHaveCount(0)
		await expect(dialog.getByRole('button', { name: 'Edit Image', exact: true })).toHaveCount(0)
		const open = dialog.getByRole('link', { name: 'Open Attachment', exact: true })
		const href = await open.getAttribute('href')
		if (!href) throw new Error('Missing PDF object URL')
		const read = await page.evaluate(async (url) => {
			const response = await fetch(url)
			return {
				type: response.headers.get('content-type'),
				bytes: [...new Uint8Array(await response.arrayBuffer())]
			}
		}, href)
		expect(read).toEqual({ type: 'application/pdf', bytes: [...bytes] })
		const [download] = await Promise.all([
			page.waitForEvent('download'),
			dialog.getByRole('link', { name: 'Download Attachment', exact: true }).click()
		])
		expect(download.suggestedFilename()).toBe('receipt.pdf')
		const downloadedPath = await download.path()
		if (!downloadedPath) throw new Error('Missing downloaded PDF')
		expect(await readFile(downloadedPath)).toEqual(bytes)
		await dialog.getByRole('button', { name: 'Remove receipt.pdf', exact: true }).click()
		await expect.poll(() => attachmentState(page, seed.id)).toHaveLength(0)
	}
)

test(
	'creates an image attachment, downloads it, and removes only its transaction link',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await page.goto('/expenses/new')
		const main = page.getByRole('main')
		await expect(main.getByLabel('Amount', { exact: true })).toBeEnabled()
		await main.getByRole('combobox', { name: 'Account', exact: true }).selectOption(seed.accountId)
		await main.getByLabel('Category', { exact: true }).selectOption(seed.categoryId)
		await main.getByLabel('Amount', { exact: true }).fill('12.34')
		await main.getByLabel('Description', { exact: true }).fill('Image receipt')
		await main.locator('input[type="file"]').setInputFiles({
			name: 'receipt.png',
			mimeType: 'image/png',
			buffer: onePixelPng
		})
		await expect
			.poll(() =>
				main
					.locator('input[type="file"]')
					.evaluate((input: HTMLInputElement) => input.files?.length)
			)
			.toBe(1)
		await main.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await page.waitForURL(/\/expenses(?:\?|$)/)
		await expect.poll(() => findTransactionByDescription(page, 'Image receipt')).toBeTruthy()
		const transactionId = await findTransactionByDescription(page, 'Image receipt')
		if (!transactionId) throw new Error('Saved transaction was not found')
		await page.goto(`/expenses/${transactionId}`)
		const information = page.getByRole('button', {
			name: 'Attachment details: receipt.png',
			exact: true
		})
		await information.focus()
		await information.press('Enter')
		const filename = page.getByRole('link', { name: 'receipt.png', exact: true })
		await expect(filename).toBeVisible()
		const preview = page.getByRole('dialog', { name: 'receipt.png', exact: true })
		await expect(preview.getByRole('img', { name: 'Preview of receipt.png' })).toBeVisible()
		const [download] = await Promise.all([page.waitForEvent('download'), filename.click()])
		expect(download.suggestedFilename()).toBe('receipt.png')
		const [attached] = await attachmentState(page, transactionId)
		expect(attached).toMatchObject({ fileName: 'receipt.png', mimeType: 'image/png' })
		expect(attached?.bytes.length).toBeGreaterThan(0)
		const fileId = attached?.fileId
		if (!fileId || !attached) throw new Error('Uploaded file was not found')

		await page.keyboard.press('Escape')
		await expect(information).toBeFocused()
		await information.press('Enter')
		await page.getByRole('button', { name: 'Remove receipt.png', exact: true }).focus()
		await page.getByRole('button', { name: 'Remove receipt.png', exact: true }).press('Enter')
		await expect.poll(() => attachmentState(page, transactionId)).toHaveLength(0)
		if (!fileId || !attached) throw new Error('Uploaded file was not found')
		// Local unlink acknowledgement precedes authority synchronization. Verify
		// the file policy against the server instead of a cached local observation.
		await expect
			.poll(() => financeFixture(page, 'transaction-attachments.e2e:104', fileId))
			.toBeNull()
		// Reattaching the original reference proves removal retained the same file
		// and bytes, without relying on a mismatched cross-transaction reference.
		const reattached = await financeFixture(page, 'transaction-attachments.e2e:118', {
			fileId,
			transactionId
		})
		expect(reattached.id).toBe(fileId)
		expect(reattached.bytes).toEqual(attached.bytes)
	}
)

test(
	'accumulates images beside the picker, removes a draft, and restores saved previews after reload',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await page.goto(`/expenses/${seed.id}`)
		const imageInput = page.locator('main input[type="file"]')
		await expect(imageInput).toBeEnabled()
		await imageInput.setInputFiles({
			name: 'edited.png',
			mimeType: 'image/png',
			buffer: onePixelPng
		})
		await expect(imageInput).toHaveAttribute('multiple', '')
		await imageInput.setInputFiles({
			name: 'second.png',
			mimeType: 'image/png',
			buffer: onePixelPng
		})
		await expect(page.getByRole('img', { name: 'edited.png', exact: true })).toBeVisible()
		await expect(page.getByRole('img', { name: 'second.png', exact: true })).toBeVisible()
		const inputBounds = await imageInput.boundingBox()
		const firstBounds = await page
			.getByRole('img', { name: 'edited.png', exact: true })
			.boundingBox()
		if (!inputBounds || !firstBounds) throw new Error('Missing picker or preview')
		expect(firstBounds.x + firstBounds.width).toBeLessThanOrEqual(inputBounds.x)
		await page.getByRole('button', { name: 'Attachment details: second.png', exact: true }).click()
		await page.getByRole('button', { name: 'Remove Attachment: second.png', exact: true }).focus()
		await page.keyboard.press('Enter')
		await expect(imageInput).toBeFocused()
		await expect(page.getByRole('img', { name: 'second.png', exact: true })).toHaveCount(0)

		await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect(page.getByRole('img', { name: 'Preview of edited.png' })).toBeVisible()
		await expect.poll(() => attachmentState(page, seed.id)).toHaveLength(1)
		await page.reload()
		await expect(page.getByRole('img', { name: 'Preview of edited.png' })).toBeVisible()
	}
)

test(
	'shows shared form feedback when selected images exceed the per-transaction limit',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ page }) => {
		await seedTransaction(page)
		await page.goto('/expenses/new')
		const main = page.getByRole('main')
		await main.getByLabel('Amount', { exact: true }).fill('12.34')
		await expect(
			main.getByText(
				'JPEG, PNG, WebP, or PDF files. Up to five attachments per transaction. Up to 50 MiB per file.'
			)
		).toBeVisible()
		await main.locator('input[type="file"]').setInputFiles(
			Array.from({ length: 6 }, (_, index) => ({
				name: `receipt-${index}.png`,
				mimeType: 'image/png',
				buffer: onePixelPng
			}))
		)
		await main.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect(main.locator('#transaction-attachments-error')).toContainText(
			'Check the form and try again.'
		)
	}
)

test(
	'shows shared form feedback for unsupported and oversized image selections',
	{ tag: ['@transactions', '@transaction-edit', '@attachments'] },
	async ({ page }, testInfo) => {
		await seedTransaction(page)
		// Playwright's in-memory uploads are capped at 50 MiB. Use a real file to
		// exercise Finance's rejection of a receipt one byte over its own limit.
		const oversized = testInfo.outputPath('oversized.png')
		await writeFile(oversized, onePixelPng)
		await truncate(oversized, 50 * 1024 * 1024 + 1)
		const selections = [
			{
				name: 'receipt.svg',
				mimeType: 'image/svg+xml',
				buffer: Buffer.from('<svg></svg>')
			},
			oversized
		]
		for (const selection of selections) {
			await page.goto('/expenses/new')
			const main = page.getByRole('main')
			await main.getByLabel('Amount', { exact: true }).fill('12.34')
			await main.locator('input[type="file"]').setInputFiles(selection)
			await main.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(main.locator('#transaction-attachments-error')).toContainText(
				'Check the form and try again.'
			)
		}
	}
)
