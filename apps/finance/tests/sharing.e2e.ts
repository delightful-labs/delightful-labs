import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { z } from 'zod'
import { openAccountActions, openCreationModal } from './helpers/ui.js'

// Recovery phrases and invitation fragments must stay out of failure-page artifacts.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1'

const identity = z.strictObject({ accountId: z.uuid(), workspaceId: z.uuid() })
async function signIn(context: BrowserContext, name: string, origin: string) {
	const response = await context.request.post(`${origin}/__finance_fixture/authority`, {
		headers: { origin },
		data: { kind: 'session', name }
	})
	expect(response.status()).toBe(200)
	return identity.parse(await response.json())
}
async function prepareIdentity(
	context: BrowserContext,
	page: Page,
	name: string,
	origin: string,
	authentication: 'local-first' | 'provider'
) {
	if (authentication === 'provider') return signIn(context, name, origin)
	await page.goto('/account')
	await page.getByRole('textbox', { name: 'Display name', exact: true }).fill(name)
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(page.getByText('Profile Display name saved.', { exact: true })).toBeVisible()
	await page.getByRole('button', { name: 'Show Recovery phrase', exact: true }).click()
	const phrase = await page.getByLabel('Your recovery phrase', { exact: true }).inputValue()
	await page.getByRole('button', { name: 'Close', exact: true }).click()
	await page.goto('/login')
	await page.getByRole('textbox', { name: 'Recovery phrase', exact: true }).fill(phrase)
	await page.getByRole('button', { name: 'Login', exact: true }).click()
	await expect(page).toHaveURL((url) => url.pathname === '/')
	await page.goto('/settings/workspace')
	await expect(page).toHaveURL(
		(url) => z.uuid().safeParse(url.searchParams.get('workspace')).success
	)
	const workspaceId = z.uuid().parse(new URL(page.url()).searchParams.get('workspace'))
	await page.getByRole('textbox', { name: 'Workspace name', exact: true }).fill(`${name} workspace`)
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(page.getByText('Workspace settings saved.', { exact: true })).toBeVisible()
	expect((await context.cookies()).some((cookie) => cookie.name.includes('session_token'))).toBe(
		false
	)
	return { workspaceId }
}
async function manage(page: Page, workspaceId: string, name: string) {
	await page.goto(`/accounts?workspace=${workspaceId}`)
	const actions = await openAccountActions(page, name)
	await actions.getByRole('button', { name: `Share ${name}`, exact: true }).click()
	const dialog = page.getByRole('dialog', { name, exact: true })
	await expect(
		dialog.getByRole('checkbox', { name: 'Allow changes to Account settings' })
	).toBeVisible()
	return dialog
}

async function createCategory(page: Page, workspaceId: string, name: string) {
	await page.goto(`/settings/categories?workspace=${workspaceId}`)
	const form = await openCreationModal(page, 'Add Category')
	await form.getByLabel('Category name', { exact: true }).fill(name)
	await form.getByRole('button', { name: 'Add Category', exact: true }).click()
	await expect(form.getByRole('status')).toHaveText(`Category ${name} saved.`)
	await form.getByRole('button', { name: 'Close', exact: true }).click()
}
async function createTag(page: Page, workspaceId: string, name: string, category: string) {
	await page.goto(`/settings/tags?workspace=${workspaceId}`)
	const form = await openCreationModal(page, 'Add Tag')
	await form.getByLabel('Tag name', { exact: true }).fill(name)
	await form
		.getByLabel('Category', { exact: true })
		.selectOption({ label: `${category} (Expenses)` })
	await form.getByRole('button', { name: 'Add Tag', exact: true }).click()
	await expect(form.getByRole('status')).toHaveText(`Tag ${name} saved.`)
	await form.getByRole('button', { name: 'Close', exact: true }).click()
}
async function openCatalog(dialog: ReturnType<Page['getByRole']>, name: 'Categories' | 'Tags') {
	const disclosure = dialog.locator('details').filter({ hasText: name })
	await disclosure.locator('summary').focus()
	await disclosure.locator('summary').press('Enter')
	await expect(disclosure).toHaveAttribute('open', '')
	return disclosure
}
async function addExpense(page: Page, workspaceId: string, category: string, description: string) {
	await page.goto(`/expenses/new?workspace=${workspaceId}`)
	await page
		.getByRole('combobox', { name: 'Account', exact: true })
		.selectOption({ label: 'Shared checking · USD' })
	await page.getByLabel('Category', { exact: true }).selectOption({ label: category })
	await page.getByLabel('Amount', { exact: true }).fill('12.34')
	await page.getByLabel('Date', { exact: true }).fill('2026-12-12')
	await page.getByLabel('Description', { exact: true }).fill(description)
	await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
	await expect(page).toHaveURL((url) => url.pathname === '/expenses')
}
async function renameAndArchive(
	page: Page,
	workspaceId: string,
	kind: 'categories' | 'tags',
	name: string,
	renamed: string
) {
	await page.goto(`/settings/${kind}?workspace=${workspaceId}`)
	const row = page
		.getByRole('row')
		.filter({ has: page.getByRole('rowheader', { name, exact: true }) })
	await row.getByRole('button', { name: `Edit ${name}`, exact: true }).click()
	const dialog = page.getByRole('dialog', { name: /^Edit / })
	const field = dialog.getByRole('textbox', {
		name: kind === 'categories' ? 'Categories' : 'Tags',
		exact: true
	})
	await expect(field).toBeFocused()
	await field.fill(renamed)
	await dialog.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(dialog.getByRole('status')).toContainText(renamed)
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
	await expect(dialog).not.toBeVisible()
	const renamedRow = page
		.getByRole('row')
		.filter({ has: page.getByRole('rowheader', { name: renamed, exact: true }) })
	await expect(renamedRow).toBeVisible()
	await expect(
		renamedRow.getByRole('button', { name: `Edit ${renamed}`, exact: true })
	).toBeFocused()
	await expect(
		renamedRow.getByRole('button', { name: `Delete ${renamed}`, exact: true })
	).toHaveCount(0)
	await renamedRow.getByRole('button', { name: `Archive ${renamed}`, exact: true }).click()
	await expect(renamedRow).toHaveCount(0)
}

for (const authentication of ['local-first', 'provider'] satisfies ('local-first' | 'provider')[]) {
	test(`${authentication}: shares history and definitions, supports collaborator edits, removes access, and permits leaving`, async ({
		browser,
		baseURL
	}) => {
		if (!baseURL) throw new Error('Missing isolated sharing origin')
		const owner = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
		const recipient = await browser.newContext()
		try {
			const ownerPage = await owner.newPage()
			const recipientPage = await recipient.newPage()
			const errors: string[] = []
			for (const page of [ownerPage, recipientPage])
				page.on('pageerror', (error) =>
					errors.push(error.message.replace(/[A-Za-z0-9_-]{43}/g, '[redacted]'))
				)
			const ownerIdentity = await prepareIdentity(
				owner,
				ownerPage,
				'Sharing owner',
				baseURL,
				authentication
			)
			const recipientIdentity = await prepareIdentity(
				recipient,
				recipientPage,
				'Sharing recipient',
				baseURL,
				authentication
			)
			await ownerPage.goto(`/accounts?workspace=${ownerIdentity.workspaceId}`)
			const form = await openCreationModal(ownerPage, 'Add Account')
			await form.getByLabel('Account name').fill('Shared checking')
			await form.getByLabel('Account type').selectOption('bank')
			await form.getByRole('button', { name: 'Add Account', exact: true }).click()
			await expect(form.getByRole('status')).toHaveText('Account Shared checking saved.')
			await form.getByRole('button', { name: 'Close', exact: true }).click()
			console.log('Sharing browser: creating source definitions')
			await createCategory(ownerPage, ownerIdentity.workspaceId, 'Used category')
			await createCategory(ownerPage, ownerIdentity.workspaceId, 'Private unused category')
			await createCategory(ownerPage, ownerIdentity.workspaceId, 'Selected unused category')
			await createCategory(ownerPage, ownerIdentity.workspaceId, 'Tag parent')
			await createCategory(ownerPage, ownerIdentity.workspaceId, 'Later category')
			await createTag(ownerPage, ownerIdentity.workspaceId, 'Selected unused tag', 'Tag parent')
			// The account is still empty: availability does not require transaction use.
			const emptySharing = await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			await expect(
				emptySharing.getByRole('checkbox', { name: 'Selected unused category', exact: true })
			).not.toBeVisible()
			await openCatalog(emptySharing, 'Categories')
			await emptySharing
				.getByRole('checkbox', { name: 'Selected unused category', exact: true })
				.check()
			await openCatalog(emptySharing, 'Tags')
			await emptySharing.getByRole('checkbox', { name: 'Selected unused tag', exact: true }).check()
			await expect(
				emptySharing.getByRole('checkbox', { name: 'Tag parent', exact: true })
			).toBeChecked()
			await expect(
				emptySharing.getByRole('checkbox', { name: 'Tag parent', exact: true })
			).toBeDisabled()
			await emptySharing.getByRole('button', { name: 'Save', exact: true }).click()
			await expect(emptySharing.getByText('Account saved.', { exact: true })).toBeVisible()
			await expect(
				emptySharing.getByRole('checkbox', { name: 'Selected unused tag', exact: true })
			).toBeDisabled()
			await emptySharing.getByRole('button', { name: 'Close', exact: true }).click()
			console.log('Sharing browser: creating source history')
			await addExpense(ownerPage, ownerIdentity.workspaceId, 'Used category', 'Owner history')
			console.log('Sharing browser: issuing invitation')
			const sharing = await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			await expect(
				sharing.getByRole('checkbox', { name: 'Allow changes to Account settings', exact: true })
			).not.toBeChecked()
			await sharing
				.getByRole('checkbox', { name: 'Allow changes to Account settings', exact: true })
				.check()
			await ownerPage.keyboard.press('Escape')
			await expect(sharing).not.toBeVisible()
			await expect(
				ownerPage.getByRole('button', { name: 'Manage Shared checking', exact: true })
			).toBeFocused()
			await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			await expect(
				sharing.getByRole('checkbox', { name: 'Allow changes to Account settings', exact: true })
			).not.toBeChecked()
			await sharing.getByRole('button', { name: 'Share Shared checking', exact: true }).click()
			await expect(sharing.getByText('This link expires in 7 days.', { exact: true })).toBeVisible()
			await sharing.getByRole('button', { name: 'Copy Link', exact: true }).click()
			await expect(sharing.getByRole('status')).toHaveText('Done')
			// Keep the bearer in this private test variable; traces/screenshots are disabled.
			const link = await ownerPage.evaluate(() => navigator.clipboard.readText())
			expect(new URL(link).hash.length === 44).toBe(true)
			await sharing.getByRole('button', { name: 'Close', exact: true }).click()
			await expect(
				ownerPage.getByRole('button', { name: 'Manage Shared checking', exact: true })
			).toBeFocused()
			await recipientPage.goto(link)
			const review = recipientPage.getByRole('dialog', { name: 'Shared checking', exact: true })
			await expect(review).toBeVisible()
			expect(new URL(recipientPage.url()).hash === '').toBe(true)
			await expect(review.getByRole('checkbox')).toHaveCount(0)
			await expect(
				recipientPage.getByRole('main').getByRole('cell', { name: 'Shared checking', exact: true })
			).toHaveCount(0)
			await review.getByRole('button', { name: 'Accept Shared checking', exact: true }).click()
			await expect(recipientPage).toHaveURL(
				(url) => url.searchParams.get('workspace') === ownerIdentity.workspaceId
			)
			await recipientPage.goto(`/accounts?workspace=${ownerIdentity.workspaceId}`)
			await expect(
				recipientPage.getByRole('cell', { name: 'Shared checking', exact: true })
			).toBeVisible()
			const accountActions = await openAccountActions(recipientPage, 'Shared checking')
			await expect(
				accountActions.getByRole('button', { name: 'Archive', exact: true })
			).toHaveCount(0)
			await recipientPage.keyboard.press('Escape')
			await recipientPage.goto(`/settings/categories?workspace=${ownerIdentity.workspaceId}`)
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Used category', exact: true })
			).toBeVisible()
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Private unused category', exact: true })
			).toHaveCount(0)
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Selected unused category', exact: true })
			).toBeVisible()
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Tag parent', exact: true })
			).toBeVisible()
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Later category', exact: true })
			).toHaveCount(0)
			// Extend an accepted share without issuing another invitation.
			const existingSharing = await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			await openCatalog(existingSharing, 'Categories')
			await expect(
				existingSharing.getByRole('checkbox', { name: 'Used category', exact: true })
			).toBeChecked()
			await expect(
				existingSharing.getByRole('checkbox', { name: 'Used category', exact: true })
			).toBeDisabled()
			await existingSharing.getByRole('checkbox', { name: 'Later category', exact: true }).check()
			await existingSharing.getByRole('button', { name: 'Save', exact: true }).click()
			await expect(existingSharing.getByText('Account saved.', { exact: true })).toBeVisible()
			await existingSharing.getByRole('button', { name: 'Close', exact: true }).click()
			await recipientPage.reload()
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Later category', exact: true })
			).toBeVisible()
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Private unused category', exact: true })
			).toHaveCount(0)
			await recipientPage.goto(`/settings/tags?workspace=${ownerIdentity.workspaceId}`)
			await expect(
				recipientPage.getByRole('rowheader', { name: 'Selected unused tag', exact: true })
			).toBeVisible()
			console.log('Sharing browser: editing shared definitions')
			await createCategory(recipientPage, ownerIdentity.workspaceId, 'Collaborator category')
			await recipientPage.goto(`/settings/tags?workspace=${ownerIdentity.workspaceId}`)
			const tag = await openCreationModal(recipientPage, 'Add Tag')
			await tag.getByLabel('Tag name', { exact: true }).fill('Collaborator tag')
			await tag.getByRole('button', { name: 'Add Tag', exact: true }).click()
			await expect(tag.getByRole('status')).toHaveText('Tag Collaborator tag saved.')
			await tag.getByRole('button', { name: 'Close', exact: true }).click()
			console.log('Sharing browser: editing shared history')
			await recipientPage.goto(`/expenses?workspace=${ownerIdentity.workspaceId}`)
			await recipientPage.getByRole('link', { name: /Transaction details:.*Owner history/ }).click()
			await recipientPage
				.getByLabel('Memo (additional notes)', { exact: true })
				.fill('Edited by collaborator')
			await recipientPage.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(recipientPage.getByText('Transaction saved.', { exact: true })).toBeVisible()
			await recipientPage.reload()
			await expect(
				recipientPage.getByLabel('Memo (additional notes)', { exact: true })
			).toHaveValue('Edited by collaborator')
			await recipientPage.getByRole('button', { name: 'Delete Transaction', exact: true }).click()
			const deletion = recipientPage.getByRole('dialog', {
				name: 'Delete Transaction',
				exact: true
			})
			await deletion.getByRole('button', { name: 'Cancel', exact: true }).click()
			await expect(deletion).not.toBeVisible()
			await expect(
				recipientPage.getByRole('button', { name: 'Delete Transaction', exact: true })
			).toBeFocused()
			await recipientPage.getByRole('button', { name: 'Delete Transaction', exact: true }).click()
			await deletion.getByRole('button', { name: 'Delete Transaction', exact: true }).click()
			await expect(recipientPage.getByText('Saved', { exact: true })).toBeVisible()
			await recipientPage.goto(`/expenses?workspace=${ownerIdentity.workspaceId}`)
			await expect(
				recipientPage.getByRole('link', { name: /Transaction details:.*Owner history/ })
			).toHaveCount(0)
			await addExpense(
				recipientPage,
				ownerIdentity.workspaceId,
				'Collaborator category',
				'Collaborator entry'
			)
			await renameAndArchive(
				recipientPage,
				ownerIdentity.workspaceId,
				'categories',
				'Collaborator category',
				'Renamed shared category'
			)
			await renameAndArchive(
				recipientPage,
				ownerIdentity.workspaceId,
				'tags',
				'Collaborator tag',
				'Renamed shared tag'
			)
			await recipientPage.goto(`/expenses?workspace=${ownerIdentity.workspaceId}`)
			await recipientPage
				.getByRole('link', { name: /Transaction details:.*Collaborator entry/ })
				.click()
			await expect(
				recipientPage
					.getByRole('combobox', { name: 'Category', exact: true })
					.locator('option:checked')
			).toHaveText('Renamed shared category')
			console.log('Sharing browser: removing access')
			const management = await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			const member = management.getByRole('listitem').filter({ hasText: 'Sharing recipient' })
			await expect(member).toBeVisible()
			await member.getByRole('button', { name: 'Remove Permission', exact: true }).click()
			await expect(management.getByRole('status')).toHaveText('Saved')
			await recipientPage.reload()
			await expect(
				recipientPage.getByRole('cell', { name: 'Shared checking', exact: true })
			).toHaveCount(0)
			await management.getByRole('button', { name: 'Close', exact: true }).click()
			console.log('Sharing browser: accepting settings bundle')
			const settingsOffer = await manage(ownerPage, ownerIdentity.workspaceId, 'Shared checking')
			await settingsOffer
				.getByRole('checkbox', { name: 'Allow changes to Account settings', exact: true })
				.check()
			await settingsOffer
				.getByRole('button', { name: 'Share Shared checking', exact: true })
				.click()
			await ownerPage.evaluate(() => {
				navigator.clipboard.writeText = async () => {
					throw new DOMException('Clipboard unavailable in fixture', 'NotAllowedError')
				}
			})
			await settingsOffer.getByRole('button', { name: 'Copy Link', exact: true }).click()
			const manualLink = settingsOffer.getByRole('textbox', { name: 'Link', exact: true })
			await expect(manualLink).toHaveAttribute('readonly')
			await expect(manualLink).toBeFocused()
			const settingsLink = await manualLink.inputValue()
			expect(new URL(settingsLink).hash.length === 44).toBe(true)
			await settingsOffer.getByRole('button', { name: 'Close', exact: true }).click()
			await expect(manualLink).toHaveCount(0)
			await recipientPage.goto(settingsLink)
			await expect(review).toBeVisible()
			await expect(review.getByRole('checkbox')).toHaveCount(0)
			await review.getByRole('button', { name: 'Accept Shared checking', exact: true }).click()
			await expect(recipientPage).toHaveURL(
				(url) => url.searchParams.get('workspace') === ownerIdentity.workspaceId
			)
			await recipientPage.goto(`/accounts?workspace=${ownerIdentity.workspaceId}`)
			const permitted = await openAccountActions(recipientPage, 'Shared checking')
			await expect(permitted.getByRole('button', { name: 'Archive', exact: true })).toBeEnabled()
			await recipientPage.keyboard.press('Escape')
			console.log('Sharing browser: leaving workspace')
			await recipientPage.goto(`/settings/workspace?workspace=${ownerIdentity.workspaceId}`)
			await recipientPage
				.getByRole('button', { name: 'Leave Sharing owner workspace', exact: true })
				.click()
			await expect(
				recipientPage.getByRole('option', { name: 'Sharing owner workspace', exact: true })
			).toHaveCount(0)
			await recipientPage.goto(`/accounts?workspace=${recipientIdentity.workspaceId}`)
			await expect(recipientPage.getByText('Start with one place you keep money.')).toBeVisible()
			expect(errors).toEqual([])
		} finally {
			await recipient.close()
			await owner.close()
		}
	})
}
