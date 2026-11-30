import { expect, test } from '@playwright/test'
import { image } from './image-input-helpers.js'

for (const item of [
	{ story: 'image', label: 'Image', empty: 'No image' },
	{ story: 'avatar', label: 'Avatar', empty: 'No image' },
	{ story: 'images', label: 'Images', empty: 'No images' }
]) {
	test(`${item.label} reset follows its current native form and respects cancellation`, async ({
		page
	}) => {
		await page.goto(
			`/iframe.html?id=inputs-${item.story}--bound-form&viewMode=story`
		)
		const input = page.getByLabel(item.label, { exact: true })
		await input.setInputFiles(image('owned.png'))
		await expect(page.getByRole('status')).toHaveText('owned.png')
		await input.evaluate((node) => {
			const external = document.createElement('form')
			external.id = 'external-image-reset'
			document.body.append(external)
			node.setAttribute('form', external.id)
		})
		await page.getByRole('button', { name: 'Reset', exact: true }).click()
		await expect(page.getByRole('status')).toHaveText('owned.png')
		await page.evaluate(() => {
			const form = document.getElementById('external-image-reset')
			if (!(form instanceof HTMLFormElement))
				throw new Error('Missing associated form')
			form.addEventListener('reset', (event) => event.preventDefault(), {
				once: true
			})
			form.reset()
		})
		await expect(page.getByRole('status')).toHaveText('owned.png')
		await page.evaluate(() => {
			const form = document.getElementById('external-image-reset')
			if (!(form instanceof HTMLFormElement))
				throw new Error('Missing associated form')
			form.reset()
		})
		await expect(page.getByRole('status')).toHaveText(item.empty)
		await expect(input).toHaveValue('')
	})
}
