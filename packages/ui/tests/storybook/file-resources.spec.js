import { expect, test } from '@playwright/test'
import { image, openImageInput } from './image-input-helpers.js'

for (const { story, label, empty } of [
	{ story: 'image', label: 'Image', empty: 'No image' },
	{ story: 'avatar', label: 'Avatar', empty: 'No image' },
	{ story: 'images', label: 'Images', empty: 'No images' }
]) {
	test(`${label}: canceled reset and live form reassociation preserve native files`, async ({
		page
	}) => {
		await openImageInput(page, story, label)
		const input = page.getByLabel(label, { exact: true })
		await input.setInputFiles(image())
		await input.evaluate((node) => {
			if (!(node instanceof HTMLInputElement) || !node.form)
				throw new Error('Missing input/form')
			node.form.addEventListener('reset', (event) => event.preventDefault(), {
				once: true
			})
		})
		await page.getByRole('button', { name: 'Reset', exact: true }).click()
		await expect(page.getByRole('status')).toHaveText('image.png')
		expect(await input.inputValue()).toContain('image.png')
		await input.evaluate((node) => {
			const form = document.createElement('form')
			form.id = 'reassociated-form'
			document.body.append(form)
			node.setAttribute('form', form.id)
		})
		await page.getByRole('button', { name: 'Reset', exact: true }).click()
		await expect(page.getByRole('status')).toHaveText('image.png')
		expect(await input.inputValue()).toContain('image.png')
		await input.evaluate((node) => {
			if (!(node instanceof HTMLInputElement) || !node.form)
				throw new Error('Missing input/form')
			node.form.reset()
		})
		await expect(page.getByRole('status')).toHaveText(empty)
		await expect(input).toHaveValue('')
	})

	test(`${label}: unmount cancels queued reset delivery`, async ({ page }) => {
		await openImageInput(page, story, label)
		const input = page.getByLabel(label, { exact: true })
		await input.setInputFiles(image())
		await input.evaluate((node) => {
			if (!(node instanceof HTMLInputElement) || !node.form)
				throw new Error('Missing input/form')
			const toggle = [...document.querySelectorAll('button')].find(
				(button) => button.textContent?.trim() === 'Toggle component'
			)
			if (!toggle) throw new Error('Missing toggle')
			node.form.reset()
			toggle.click()
		})
		await expect(input).toHaveCount(0)
		await expect(page.getByRole('status')).toHaveText('image.png')
		await page
			.getByRole('button', { name: 'Toggle component', exact: true })
			.click()
		expect(await input.inputValue()).toContain('image.png')
	})
}

test('preview replacement revokes owned URLs and leaves supplied URLs usable', async ({
	page
}) => {
	await openImageInput(page)
	await page.goto('/iframe.html?id=tests-filepreview--default&viewMode=story')
	const preview = page.getByRole('img', { name: 'image.png', exact: true })
	await expect(preview).toBeVisible()
	const external = await preview.getAttribute('src')
	await page.getByRole('button', { name: 'Set image', exact: true }).click()
	await expect(preview).not.toHaveAttribute('src', external ?? '')
	const owned = await preview.getAttribute('src')
	await page.getByRole('button', { name: 'Clear image', exact: true }).click()
	await expect(preview).toHaveAttribute('src', external ?? '')
	await page
		.getByRole('button', { name: 'Toggle component', exact: true })
		.click()
	await expect(preview).toHaveCount(0)
	expect(await page.evaluate(() => Reflect.get(window, 'imageUrls'))).toEqual({
		created: [external, owned],
		revoked: [owned]
	})
	await page
		.getByRole('button', { name: 'Toggle component', exact: true })
		.click()
	await expect
		.poll(() =>
			preview.evaluate((node) =>
				node instanceof HTMLImageElement ? node.naturalWidth : 0
			)
		)
		.toBe(1)
})
