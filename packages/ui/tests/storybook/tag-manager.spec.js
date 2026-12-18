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

for (const change of [
	'Protect row',
	'Prevent deletion',
	'Protect list',
	'Hide deletion',
	'Remove row'
]) {
	test(`withdraws an open deletion when its source changes: ${change}`, async ({
		page
	}) => {
		await page.goto(
			'/iframe.html?id=tests-tagmanagerupdates--default&viewMode=story'
		)
		await page.getByRole('button', { name: 'Delete Work', exact: true }).click()
		const confirmation = page.getByRole('dialog', {
			name: 'Delete Work',
			exact: true
		})
		const deletion = confirmation.getByRole('button', {
			name: 'Delete Work',
			exact: true
		})
		await expect(deletion).toBeEnabled()
		// Simulate an external data/access update while the modal makes its
		// background inert; this setup action is not a user interaction.
		await page
			.getByRole('button', { name: change, exact: true })
			.evaluate((button) => {
				if (!(button instanceof HTMLButtonElement))
					throw new Error('Expected update button')
				button.click()
			})
		if (change === 'Remove row') {
			await expect(
				page
					.getByRole('dialog')
					.getByRole('button', { name: 'Delete Work', exact: true })
			).toHaveCount(0)
		} else {
			await expect(deletion).toBeDisabled()
		}
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Cancel', exact: true })
			.click()
		await expect(page.getByRole('dialog')).not.toBeVisible()
		await expect(page.getByLabel('Mutation count', { exact: true })).toHaveText(
			'0'
		)
	})
}

test('hides deletion while preserving rename and archive controls', async ({
	page
}) => {
	await page.goto(
		'/iframe.html?id=tests-tagmanagerupdates--default&viewMode=story'
	)
	await page.getByRole('button', { name: 'Hide deletion', exact: true }).click()
	await expect(
		page.getByRole('button', { name: 'Delete Work', exact: true })
	).toHaveCount(0)
	await expect(
		page.getByRole('button', { name: 'Edit Work', exact: true })
	).toBeEnabled()
	await expect(
		page.getByRole('button', { name: 'Archive Work', exact: true })
	).toBeEnabled()
	await page.getByRole('button', { name: 'Archive Work', exact: true }).click()
	await expect(page.getByLabel('Mutation count', { exact: true })).toHaveText(
		'1'
	)
})
