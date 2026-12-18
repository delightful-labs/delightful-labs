import { expect, test } from '@playwright/test'
import {
	image,
	png,
	openImageInput,
	openPreview
} from './image-input-helpers.js'

for (const { story, label, removeLabel } of [
	{ story: 'image', label: 'Image', removeLabel: 'Remove image' },
	{ story: 'avatar', label: 'Avatar', removeLabel: 'Remove' }
]) {
	test.describe(label, () => {
		test('selection, replacement, removal and preview URL cleanup', async ({
			page
		}) => {
			await openImageInput(page, story, label)
			const input = page.getByLabel(label, { exact: true })
			await input.setInputFiles(image())
			await expect(page.getByRole('status')).toHaveText('image.png')
			await expect(page.locator('img')).toBeVisible()
			await expect
				.poll(() =>
					page
						.locator('img')
						.evaluate((img) =>
							img instanceof HTMLImageElement ? img.naturalWidth : 0
						)
				)
				.toBe(1)
			await input.setInputFiles(image('replacement.png'))
			await expect(page.getByRole('status')).toHaveText('replacement.png')
			if (story === 'avatar') await openPreview(page, 'replacement.png')
			await page.getByRole('button', { name: removeLabel, exact: true }).focus()
			await page.keyboard.press('Enter')
			await expect(input).toBeFocused()
			await expect(page.getByRole('status')).toHaveText('No image')
			await expect(page.locator('img')).toHaveCount(0)
			await expect(input).toHaveValue('')
			await input.setInputFiles(image())
			await page.getByRole('button', { name: 'Toggle component' }).click()
			await expect
				.poll(() =>
					page.evaluate(() => {
						const { created, revoked } =
							/** @type {{imageUrls: {created: string[], revoked: string[]}}} */ (
								/** @type {unknown} */ (window)
							).imageUrls
						return (
							created.length > 0 &&
							created.every((url) => revoked.includes(url))
						)
					})
				)
				.toBe(true)
		})

		test('form submission, required validation, parent updates and reset', async ({
			page
		}) => {
			await openImageInput(page, story, label)
			const input = page.getByLabel(label, { exact: true })
			await page.getByRole('button', { name: 'Submit', exact: true }).click()
			await expect(input).toBeFocused()
			await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
				'No submission yet.'
			)
			await input.setInputFiles(image())
			await page.getByRole('button', { name: 'Submit', exact: true }).click()
			await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
				`image.png: ${png.length} bytes`
			)
			await page.getByRole('button', { name: 'Set image', exact: true }).click()
			await expect(page.getByRole('status')).toHaveText('parent.png')
			await expect(page.locator('img')).toHaveCount(0)
			await page.getByRole('button', { name: 'Submit', exact: true }).click()
			await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
				'parent.png: 13 bytes'
			)
			await page
				.getByRole('button', { name: 'Clear image', exact: true })
				.click()
			await expect(input).toHaveValue('')
			await input.setInputFiles(image())
			await page.getByRole('button', { name: 'Reset', exact: true }).click()
			await expect(page.getByRole('status')).toHaveText('No image')
			await expect(input).toHaveValue('')
		})

		test('disabled selection and removal, label association and narrow layout', async ({
			page
		}) => {
			await openImageInput(page, story, label)
			const input = page.getByLabel(label, { exact: true })
			if (story === 'avatar') await input.click()
			else await page.locator('label').click()
			await expect(input).toBeFocused()
			const filename = `${'long-image-filename-'.repeat(12)}.png`
			await input.setInputFiles(image(filename))
			await page.getByRole('button', { name: 'Toggle disabled' }).click()
			await expect(input).toBeDisabled()
			if (story === 'avatar') await openPreview(page, filename)
			await expect(
				page.getByRole('button', { name: removeLabel, exact: true })
			).toBeDisabled()
			if (story === 'avatar')
				await page
					.getByRole('dialog', { name: filename, exact: true })
					.getByRole('button', { name: 'Close', exact: true })
					.click()
			await page.getByRole('button', { name: 'Submit', exact: true }).click()
			await expect(page.locator('pre[aria-live="polite"]')).toHaveText(
				'No image field'
			)
			await page.setViewportSize({ width: 375, height: 800 })
			await expect(page.locator('img')).toBeVisible()
			for (const locator of [
				story === 'avatar'
					? page.getByRole('button', {
							name: `File information: ${filename}`,
							exact: true
						})
					: input,
				page.locator('img')
			]) {
				const box = await locator.boundingBox()
				if (!box) throw new Error('Expected visible image input or preview')
				expect(box.x).toBeGreaterThanOrEqual(0)
				expect(box.x + box.width).toBeLessThanOrEqual(375)
			}
		})
	})
}
