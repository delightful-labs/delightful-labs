import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
	await page.goto('/iframe.html?id=management-tags--management&viewMode=story')
})
test('keeps protected rows visible without mutation controls', async ({
	page
}) => {
	await page.goto('/iframe.html?id=management-tags--protected&viewMode=story')
	const protectedRow = page.getByRole('row', {
		name: 'System category',
		exact: true
	})
	await expect(protectedRow).toBeVisible()
	await expect(protectedRow.getByRole('button')).toHaveCount(0)
	await expect(
		page.getByRole('button', { name: 'Edit Custom category', exact: true })
	).toBeVisible()
})
test('searches labels and preserves the same record through rename and archive/restore', async ({
	page
}) => {
	await page.getByRole('button', { name: 'Edit Work', exact: true }).click()
	await page.getByRole('textbox', { name: 'Tags', exact: true }).fill('Straße')
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await page.getByRole('button', { name: 'Cancel', exact: true }).click()
	await page.getByRole('searchbox', { name: 'Search tags' }).fill('STRASSE')
	await expect(
		page.getByRole('rowheader', { name: 'Straße', exact: true })
	).toBeVisible()
	await page
		.getByRole('button', { name: 'Archive Straße', exact: true })
		.click()
	await expect(
		page.getByRole('rowheader', { name: 'Straße', exact: true })
	).toHaveCount(0)
	await expect(
		page.getByRole('searchbox', { name: 'Search tags' })
	).toBeFocused()
	await page.getByRole('radio', { name: 'Archived only', exact: true }).check()
	await page
		.getByRole('button', { name: 'Restore Straße', exact: true })
		.click()
	await page
		.getByRole('radio', { name: 'Default (not archived)', exact: true })
		.check()
	await expect(
		page.getByRole('rowheader', { name: 'Straße', exact: true })
	).toBeVisible()
})
test('requires a separate confirmation before deleting a global tag', async ({
	page
}) => {
	await page.getByRole('button', { name: 'Delete Work', exact: true }).click()
	const confirmation = page.getByRole('dialog', { name: 'Delete Work' })
	await confirmation
		.getByRole('button', { name: 'Cancel', exact: true })
		.click()
	await expect(
		page.getByRole('rowheader', { name: 'Work', exact: true })
	).toBeVisible()
	await page.getByRole('button', { name: 'Delete Work', exact: true }).click()
	await confirmation
		.getByRole('button', { name: 'Delete Work', exact: true })
		.click()
	await expect(
		page.getByRole('rowheader', { name: 'Work', exact: true })
	).toHaveCount(0)
	await expect(
		page.getByRole('group', { name: 'Archive status', exact: true })
	).toBeVisible()
	await expect(
		page.getByRole('searchbox', { name: 'Search tags' })
	).toBeFocused()
	await page.getByRole('radio', { name: 'Archived only', exact: true }).check()
	await page.getByRole('button', { name: 'Delete Past', exact: true }).click()
	await page
		.getByRole('dialog', { name: 'Delete Past' })
		.getByRole('button', { name: 'Delete Past', exact: true })
		.click()
	await expect(
		page.getByRole('group', { name: 'Archive status', exact: true })
	).toHaveCount(0)
	await expect(
		page.getByRole('searchbox', { name: 'Search tags' })
	).toBeFocused()
})
