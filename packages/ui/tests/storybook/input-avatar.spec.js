import { expect, test } from '@playwright/test'

import {
	image,
	openImageInput as open,
	openPreview
} from './image-input-helpers.js'

test('tile opens a preview with pointer and keyboard, with replacement inside the modal', async ({
	page
}) => {
	await open(page)
	const input = page.getByLabel('Avatar', { exact: true })
	// Seed the preview; the native chooser interaction under test is replacement below.
	await input.setInputFiles(image())
	const trigger = page.getByRole('button', {
		name: 'File information: image.png',
		exact: true
	})
	await trigger.click()
	const dialog = page.getByRole('dialog', { name: 'image.png', exact: true })
	await expect(
		dialog.getByRole('img', { name: 'image.png', exact: true })
	).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(dialog).toBeHidden()
	await expect(trigger).toBeFocused()
	await trigger.press('Space')
	await expect(dialog).toBeVisible()
	const replacement = dialog.getByLabel('Avatar', { exact: true })
	await replacement.focus()
	await expect(replacement).toBeFocused()
	const picker = page.waitForEvent('filechooser')
	await replacement.press('Enter')
	await (await picker).setFiles(image('new-avatar.png'))
	await expect(dialog).toBeHidden()
	await expect(page.getByRole('status')).toHaveText('new-avatar.png')
})

test('single image replaces the picker in place without moving surrounding content', async ({
	page
}) => {
	await open(page)
	const input = page.getByLabel('Avatar', { exact: true })
	await expect(input).not.toHaveAttribute('multiple')
	const before = await input.boundingBox()
	const below = await page.getByRole('status').boundingBox()
	const picker = page.waitForEvent('filechooser')
	await input.focus()
	await page.keyboard.press('Enter')
	await (await picker).setFiles(image())
	await expect(page.locator('img')).toBeVisible()
	expect(await page.locator('img').boundingBox()).toEqual(
		await page
			.getByRole('button', { name: 'File information: image.png', exact: true })
			.boundingBox()
	)
	expect(
		await page
			.getByRole('button', { name: 'File information: image.png', exact: true })
			.boundingBox()
	).toEqual(before)
	await expect(page.locator('input[type="file"]')).toHaveCount(1)
	expect(await page.getByRole('status').boundingBox()).toEqual(below)
	await openPreview(page, 'image.png')
	await page.getByRole('button', { name: 'Remove', exact: true }).click()
	await expect(input).toBeFocused()
	await expect(input).toHaveValue('')
	expect(await input.boundingBox()).toEqual(before)
	expect(await page.getByRole('status').boundingBox()).toEqual(below)
})

test('visible field label names the input and button labels can be customized', async ({
	page
}) => {
	await page.goto('/iframe.html?id=inputs-avatar--custom-labels&viewMode=story')
	const input = page.getByLabel('Profile photo', { exact: true })
	await expect(input).toHaveAccessibleName('Profile photo')
	await expect(page.locator('label')).toHaveText('Profile photo')
	const picker = page.waitForEvent('filechooser')
	await page.locator('label').click()
	await (await picker).setFiles(image())
	await openPreview(page, 'image.png')
	await page.getByRole('button', { name: 'Delete photo', exact: true }).click()
	await expect(input).toBeFocused()
	await expect(input).toHaveValue('')
})
