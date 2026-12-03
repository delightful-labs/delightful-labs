import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
	await page.goto('/iframe.html?id=inputs-file--bound-form&viewMode=story')
	await expect(page.getByLabel('File', { exact: true })).toBeVisible()
})

test('preserves native validation, submission, replacement, parent updates and reset', async ({
	page
}) => {
	const input = page.getByLabel('File', { exact: true })
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(input).toBeFocused()
	await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
		'No submission yet.'
	)
	await input.setInputFiles({
		name: 'book.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from('book')
	})
	await expect(page.getByRole('status')).toHaveText('book.epub')
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
		'book.epub: 4 bytes'
	)
	await input.setInputFiles({
		name: 'replacement.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from('new')
	})
	await expect(page.getByRole('status')).toHaveText('replacement.epub')
	await page.getByRole('button', { name: 'Set file', exact: true }).click()
	await expect(page.getByRole('status')).toHaveText('parent.epub')
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
		'parent.epub: 6 bytes'
	)
	await page.getByRole('button', { name: 'Clear file', exact: true }).click()
	await expect(input).toHaveValue('')
	await input.setInputFiles({
		name: 'book.epub',
		mimeType: 'application/epub+zip',
		buffer: Buffer.from('book')
	})
	await page.getByRole('button', { name: 'Reset', exact: true }).click()
	await expect(input).toHaveValue('')
	await expect(page.getByRole('status')).toHaveText('No file')
})

test('keeps label focus, disabled form semantics and narrow native layout', async ({
	page
}) => {
	const input = page.getByLabel('File', { exact: true })
	await page.locator('label').click()
	await expect(input).toBeFocused()
	await input.setInputFiles({
		name: `${'long-name-'.repeat(20)}.epub`,
		mimeType: 'application/epub+zip',
		buffer: Buffer.from('book')
	})
	await page.setViewportSize({ width: 375, height: 800 })
	const box = await input.boundingBox()
	if (!box) throw new Error('Missing file input')
	expect(box.x).toBeGreaterThanOrEqual(0)
	expect(box.x + box.width).toBeLessThanOrEqual(375)
	await page
		.getByRole('button', { name: 'Toggle disabled', exact: true })
		.click()
	await expect(input).toBeDisabled()
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
		'No file field'
	)
})
