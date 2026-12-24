import { expectUnansweredAuthority } from '../../../packages/local-first/fixtures/foundation/native-proof.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import type { LocalJazzServerHandle } from 'jazz-tools/testing'
import { startLocalJazzServer, allowTestBrowserOrigin } from './helpers/jazz-test-server.js'
import type { Db } from 'jazz-tools/backend'
import { nativeTestAuthority } from './helpers/jazz-test-server.js'
import { app } from '../src/lib/queries.js'
import permissions from '../src/lib/jazz.permissions.json' with { type: 'json' }
import { createSilentJazzProxy } from './helpers/silent-jazz-proxy.js'
import {
	closeCreationModal,
	creationDialog,
	openCreationModal,
	navigateSidebar,
	openAccountActions
} from './helpers/ui.js'

const test = base.extend<{
	remote: ReturnType<typeof createSilentJazzProxy> & { backend: LocalJazzServerHandle }
	authority: Db
	profile: string
}>({
	remote: async ({}, use) => {
		allowTestBrowserOrigin('http://127.0.0.1:4185')
		const backend = await startLocalJazzServer({
			inMemory: true,
			appId: '77777777-7777-4777-8777-777777777777',
			schema: app,
			permissions
		})
		try {
			const proxy = createSilentJazzProxy(backend.url)
			try {
				await proxy.listen()
				await use({ ...proxy, backend })
			} finally {
				await proxy.close()
			}
		} finally {
			await backend.stop()
		}
	},
	authority: async ({ remote }, use) => {
		await use(await nativeTestAuthority(remote.backend.url, { app, permissions }))
	},
	profile: async ({}, use) => {
		const profile = await mkdtemp(join(tmpdir(), 'delightful-stalled-startup-'))
		try {
			await use(profile)
		} finally {
			await rm(profile, { recursive: true, force: true })
		}
	}
})

test('local-first accounts can open sharing and closing returns to ordinary account actions', async ({
	playwright,
	baseURL,
	remote,
	profile
}) => {
	if (!baseURL) throw new Error('Expected isolated production preview URL')
	const context = await playwright.chromium.launchPersistentContext(profile, { baseURL })
	try {
		const page = context.pages()[0] ?? (await context.newPage())
		await prepareSavedExpense(page)
		remote.silence()
		await navigateSidebar(page, 'Accounts')
		const actions = await openAccountActions(page, 'Silent remote ledger')
		await actions.getByRole('button', { name: 'Share Silent remote ledger', exact: true }).click()
		const sharing = page.getByRole('dialog', { name: 'Silent remote ledger', exact: true })
		await expect(sharing.getByRole('link', { name: 'Login', exact: true })).toHaveCount(0)
		await expect(sharing.getByRole('checkbox')).not.toBeChecked()
		const issue = sharing.getByRole('button', { name: 'Share Silent remote ledger', exact: true })
		await expect(issue).toBeEnabled()
		await expect(sharing.getByRole('button', { name: 'Copy Link', exact: true })).toHaveCount(0)
		await context.setOffline(true)
		await expect(issue).toHaveCount(0)
		await expect(sharing.getByRole('checkbox')).toHaveCount(0)
		await expect(sharing.getByRole('status')).toHaveText('Offline')
		await page.keyboard.press('Escape')
		await expect(sharing).not.toBeVisible()
		const reopened = await openAccountActions(page, 'Silent remote ledger')
		await expect(reopened.getByRole('button', { name: 'Archive', exact: true })).toBeEnabled()
	} finally {
		await context.close()
	}
})

test(
	'account archive stays usable when unopened permission data has an unanswered remote',
	{ tag: ['@account-archive'] },
	async ({ playwright, baseURL, authority, remote, profile }) => {
		if (!baseURL) throw new Error('Expected isolated production preview URL')
		const context = await playwright.chromium.launchPersistentContext(profile, { baseURL })
		try {
			const page = context.pages()[0] ?? (await context.newPage())
			const { workspace } = await prepareSavedExpense(page)
			const account = await authority.one(
				app.accounts.where({ organizationId: workspace, name: 'Silent remote ledger' }),
				{ tier: 'remote' }
			)
			if (!account) throw new Error('Expected fixture account')
			await navigateSidebar(page, 'Accounts')
			remote.silence()
			const dialog = await openAccountActions(page, account.name)
			const archive = dialog.getByRole('button', { name: 'Archive', exact: true })
			await expect(archive).toBeEnabled()
			await archive.click()
			await expect(
				page.getByRole('status').filter({ hasText: `Account ${account.name} archived.` })
			).toBeVisible()
			expect(
				(await authority.one(app.accounts.where({ id: account.id }), { tier: 'remote' }))
					?.archivedAt
			).toBeNull()
			await page.reload()
			await expect(
				page.getByRole('main').getByRole('cell', { name: account.name, exact: true })
			).toHaveCount(0)
			remote.resume()
			await expect
				.poll(async () =>
					Boolean(
						(await authority.one(app.accounts.where({ id: account.id }), { tier: 'remote' }))
							?.archivedAt
					)
				)
				.toBe(true)
		} finally {
			await context.close()
		}
	}
)

async function prepareSavedExpense(page: Page) {
	await page.goto('/accounts')
	await expect(page).toHaveURL(/\/accounts\?workspace=[a-f0-9-]+$/)
	await expect(
		page.getByRole('main').getByRole('button', { name: 'Add Account', exact: true })
	).toBeEnabled()
	const accountsUrl = page.url()
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready
	})
	await page.reload()
	await expect(page).toHaveURL(accountsUrl)
	await openCreationModal(page, 'Add Account')
	const dialog = creationDialog(page, 'Add Account')
	await dialog.getByLabel('Account name').fill('Silent remote ledger')
	await dialog.getByLabel('Account type').selectOption('cash')
	await dialog.getByRole('button', { name: 'Add Account', exact: true }).click()
	await expect(dialog.getByRole('status')).toContainText('Silent remote ledger')
	await closeCreationModal(page)
	const workspace = new URL(page.url()).searchParams.get('workspace')
	if (!workspace) throw new Error('Expected scoped workspace')
	await page.goto(`/expenses/new?workspace=${workspace}`)
	await page
		.getByRole('combobox', { name: 'Account', exact: true })
		.selectOption({ label: 'Silent remote ledger · USD' })
	await page.getByLabel('Amount', { exact: true }).fill('12.34')
	await page.getByLabel('Date', { exact: true }).fill('2026-03-10')
	await page.getByLabel('Description', { exact: true }).fill('Silent remote saved record')
	await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
	await expect(page).toHaveURL(`/expenses?workspace=${workspace}`)
	const link = page
		.getByRole('main')
		.getByRole('link', { name: /Transaction details:.*Silent remote saved record/ })
	await expect(link).toBeVisible()
	const target = await link.getAttribute('href')
	if (!target) throw new Error('Expected saved detail URL')
	await page.goto(target)
	await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('12.34')
	// The populated draft can render before session restoration has enabled editing.
	await expect(page.getByLabel('Amount', { exact: true })).toBeEnabled()
	const transactionId = new URL(target, page.url()).pathname.split('/').at(-1)
	if (!transactionId) throw new Error('Expected transaction ID')
	return { target, workspace, transactionId }
}

async function openColdCatalog(page: Page, workspace: string) {
	await page.goto(`/accounts?workspace=${workspace}`)
	const actions = await openAccountActions(page, 'Silent remote ledger')
	await actions.getByRole('button', { name: 'Share Silent remote ledger', exact: true }).click()
	const dialog = page.getByRole('dialog', { name: 'Silent remote ledger', exact: true })
	await expect(dialog).toBeVisible()
	await dialog.locator('summary').filter({ hasText: 'Categories' }).click({ timeout: 15_000 })
	return dialog
}

for (const offline of [false, true]) {
	test(
		`cold local reads and saves work ${offline ? 'offline' : 'while an open remote connection never answers'}`,
		{ tag: [] },
		async ({ playwright, browserName, baseURL, remote, authority, profile }) => {
			test.skip(browserName !== 'chromium', 'HTTP-cache isolation uses Chromium CDP')
			if (!baseURL) throw new Error('Expected isolated production preview URL')
			let current: BrowserContext | undefined
			try {
				current = await playwright.chromium.launchPersistentContext(profile, {
					baseURL,
					serviceWorkers: 'allow'
				})
				const warm = current.pages()[0] ?? (await current.newPage())
				const { target, workspace } = await prepareSavedExpense(warm)
				await warm.goto(`/settings/categories?workspace=${workspace}`)
				const categoryForm = await openCreationModal(warm, 'Add Category')
				await categoryForm
					.getByLabel('Category name', { exact: true })
					.fill('Cold selected category')
				await categoryForm.getByRole('button', { name: 'Add Category', exact: true }).click()
				await expect(categoryForm.getByRole('status')).toHaveText(
					'Category Cold selected category saved.'
				)
				await closeCreationModal(warm)
				await expect
					.poll(() =>
						authority.one(
							app.categories.where({ organizationId: workspace, name: 'Cold selected category' }),
							{ tier: 'remote' }
						)
					)
					.not.toBeNull()
				const selectedCategory = await authority.one(
					app.categories.where({ organizationId: workspace, name: 'Cold selected category' }),
					{ tier: 'remote' }
				)
				const selectedAccount = await authority.one(
					app.accounts.where({ organizationId: workspace, name: 'Silent remote ledger' }),
					{ tier: 'remote' }
				)
				if (!selectedCategory || !selectedAccount)
					throw new Error('Missing cold catalog identities')
				const cdp = await current.newCDPSession(warm)
				await cdp.send('Network.enable')
				await cdp.send('Network.clearBrowserCache')
				// Exit the browser and SharedWorker; preserve only the application profile data.
				await current.close()
				current = undefined
				remote.silence()
				current = await playwright.chromium.launchPersistentContext(profile, {
					baseURL,
					offline,
					serviceWorkers: 'allow'
				})
				const cold = current.pages()[0] ?? (await current.newPage())
				const errors: string[] = []
				cold.on('pageerror', (error) => errors.push(error.message))
				const response = await cold.goto(target)
				expect(response?.fromServiceWorker()).toBe(true)
				if (!offline) {
					await expectUnansweredAuthority(remote)
				}
				expect(await cold.evaluate(() => navigator.onLine)).toBe(!offline)
				await expect(cold.getByLabel('Amount', { exact: true })).toHaveValue('12.34')
				await expect(cold.getByLabel('Description', { exact: true })).toHaveValue(
					'Silent remote saved record'
				)
				await cold.getByLabel('Amount', { exact: true }).fill('42.13')
				await cold.getByRole('button', { name: 'Save Transaction', exact: true }).click()
				await expect(
					cold.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
				).toBeVisible()
				const reload = await cold.reload()
				expect(reload?.fromServiceWorker()).toBe(true)
				await expect(cold.getByLabel('Amount', { exact: true })).toHaveValue('42.13')
				await expect(cold).toHaveURL(new URL(target, baseURL).href)
				console.log(`Cold catalog (${offline ? 'offline' : 'unanswered remote'}): saving selection`)
				const catalog = await openColdCatalog(cold, workspace)
				await catalog.getByRole('checkbox', { name: 'Cold selected category', exact: true }).check()
				await catalog.getByRole('button', { name: 'Save', exact: true }).click()
				await expect(catalog.getByText('Account saved.', { exact: true })).toBeVisible()
				await expect(
					catalog.getByRole('checkbox', { name: 'Cold selected category', exact: true })
				).toBeDisabled()
				await catalog.getByRole('button', { name: 'Close', exact: true }).click()
				await expect(catalog).not.toBeVisible()
				expect(
					await authority.all(
						app.accountCategories.where({
							accountId: selectedAccount.id,
							categoryId: selectedCategory.id
						}),
						{ tier: 'remote' }
					)
				).toEqual([])
				await navigateSidebar(cold, 'Accounts')
				const accountDialog = await openCreationModal(cold, 'Add Account')
				await accountDialog.getByLabel('Account name').fill('Cold local cash')
				await accountDialog.getByLabel('Account type').selectOption('cash')
				await accountDialog.getByRole('button', { name: 'Add Account', exact: true }).click()
				await expect(accountDialog.getByRole('status')).toContainText('Cold local cash')
				await closeCreationModal(cold)
				await cold.reload()
				await expect(
					cold.getByRole('main').getByRole('cell', { name: 'Cold local cash', exact: true })
				).toBeVisible()
				// Explicit private creation must also settle from the cold local replica,
				// without a network answer or changing the active workspace implicitly.
				await navigateSidebar(cold, 'Workspaces')
				const workspaceDialog = await openCreationModal(cold, 'Create Workspace')
				await workspaceDialog
					.getByLabel('Workspace name', { exact: true })
					.fill('Cold local workspace')
				await workspaceDialog.getByRole('button', { name: 'Create Workspace', exact: true }).click()
				const created = cold.getByRole('link', {
					name: 'Open Workspace: Cold local workspace',
					exact: true
				})
				await expect(created).toBeVisible()
				const href = await created.getAttribute('href')
				if (!href) throw new Error('Expected locally saved workspace link')
				const createdId = new URL(href, baseURL).searchParams.get('workspace')
				if (!createdId) throw new Error('Expected stable created workspace identity')
				await expect(cold.getByLabel('Current Workspace', { exact: true })).toHaveValue(workspace)
				await closeCreationModal(cold)
				await cold.reload()
				await expect(
					cold
						.getByLabel('Select Workspace', { exact: true })
						.locator(`option[value="${createdId}"]`)
				).toHaveText('Cold local workspace')
				await expect(cold.getByLabel('Current Workspace', { exact: true })).toHaveValue(workspace)
				// Switching must use the retained local directory and membership facts too.
				await cold.getByLabel('Select Workspace', { exact: true }).selectOption(createdId)
				await expect(cold).toHaveURL(`/settings/workspace?workspace=${createdId}`)
				await expect(cold.getByLabel('Current Workspace', { exact: true })).toHaveValue(createdId)
				await cold.reload()
				await expect(cold.getByLabel('Select Workspace', { exact: true })).toHaveValue(createdId)
				// The same cold local replica must support an atomic name/currency settings save.
				await cold
					.getByRole('textbox', { name: 'Workspace name', exact: true })
					.fill('Cold renamed workspace')
				const settingsForm = cold.locator('form').filter({
					has: cold.getByRole('textbox', { name: 'Workspace name', exact: true })
				})
				await settingsForm.getByLabel('Default Currency', { exact: true }).selectOption('TZS')
				await cold.getByRole('button', { name: 'Save', exact: true }).click()
				await expect(
					cold
						.getByRole('main')
						.getByRole('status')
						.filter({ hasText: 'Workspace settings saved.' })
				).toHaveText('Workspace settings saved.')
				// Exit every client again: the acknowledged settings must survive a second cold start.
				await current.close()
				current = undefined
				current = await playwright.chromium.launchPersistentContext(profile, {
					baseURL,
					offline,
					serviceWorkers: 'allow'
				})
				const retained = current.pages()[0] ?? (await current.newPage())
				retained.on('pageerror', (error) => errors.push(error.message))
				const settingsResponse = await retained.goto(`/settings/workspace?workspace=${createdId}`)
				expect(settingsResponse?.fromServiceWorker()).toBe(true)
				await expect(
					retained.getByRole('main').getByRole('textbox', { name: 'Workspace name', exact: true })
				).toHaveValue('Cold renamed workspace')
				await expect(
					retained
						.locator('form')
						.filter({ has: retained.getByRole('textbox', { name: 'Workspace name', exact: true }) })
						.getByLabel('Default Currency', { exact: true })
				).toHaveValue('TZS')
				await expect(retained.getByLabel('Select Workspace', { exact: true })).toHaveValue(
					createdId
				)
				console.log('Cold catalog: verifying retained selection after second browser restart')
				const retainedCatalog = await openColdCatalog(retained, workspace)
				await expect(
					retainedCatalog.getByRole('checkbox', { name: 'Cold selected category', exact: true })
				).toBeChecked()
				await expect(
					retainedCatalog.getByRole('checkbox', { name: 'Cold selected category', exact: true })
				).toBeDisabled()
				await retainedCatalog.getByRole('button', { name: 'Close', exact: true }).click()
				console.log('Cold catalog: reconciling with authority')
				remote.resume()
				await current.setOffline(false)
				await expect
					.poll(
						async () =>
							(
								await authority.all(
									app.accountCategories.where({
										accountId: selectedAccount.id,
										categoryId: selectedCategory.id
									}),
									{ tier: 'remote' }
								)
							).length
					)
					.toBe(1)
				expect(errors).toEqual([])
			} finally {
				await current?.close()
			}
		}
	)
}

test('local saves continue when a fully negotiated connection stops answering', async ({
	playwright,
	baseURL,
	remote,
	authority,
	profile
}) => {
	if (!baseURL) throw new Error('Expected production preview URL')
	const context = await playwright.chromium.launchPersistentContext(profile, { baseURL })
	try {
		const page = context.pages()[0] ?? (await context.newPage())
		const { transactionId } = await prepareSavedExpense(page)
		const query = app.transactions.where({ id: transactionId })
		await expect
			.poll(async () => (await authority.one(query, { tier: 'remote' }))?.amountMinor)
			.toBe(1234)
		remote.pauseEstablished()
		await page.getByLabel('Amount', { exact: true }).fill('42.13')
		await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect(
			page.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
		).toBeVisible()
		expect((await authority.one(query, { tier: 'remote' }))?.amountMinor).toBe(1234)
		expect(await page.evaluate(() => navigator.onLine)).toBe(true)
		remote.resume()
		await expect
			.poll(async () => (await authority.one(query, { tier: 'remote' }))?.amountMinor)
			.toBe(4213)
	} finally {
		await context.close()
	}
})

test('reports a real server rejection after a locally successful save with stale write access', async ({
	playwright,
	baseURL,
	remote,
	authority,
	profile
}) => {
	if (!baseURL) throw new Error('Expected isolated production preview URL')
	const context = await playwright.chromium.launchPersistentContext(profile, {
		baseURL,
		serviceWorkers: 'allow'
	})
	try {
		const page = context.pages()[0] ?? (await context.newPage())
		const { workspace, transactionId, target } = await prepareSavedExpense(page)
		const transaction = app.transactions.where({ id: transactionId })
		// Establish the server's accepted baseline before changing authority.
		await expect
			.poll(async () => (await authority.one(transaction, { tier: 'remote' }))?.amountMinor)
			.toBe(1234)
		const members = await authority.all(
			app.organizationMembers.where({ organizationId: workspace }),
			{ tier: 'remote' }
		)
		expect(members).toHaveLength(1)
		const owner = members[0]
		if (!owner) throw new Error('Expected initial owner membership')
		expect(owner.role).toBe('owner')
		remote.silence()
		await authority
			.update(app.organizationMembers, owner.id, { role: 'viewer', accountAccessMode: 'all' })
			.wait({ tier: 'global' })
		await expect(page.getByLabel('Amount', { exact: true })).toBeEnabled()
		await page.getByLabel('Amount', { exact: true }).fill('42.13')
		await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect(
			page.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
		).toBeVisible()
		// Local success has not modified the serving authority's accepted record.
		expect((await authority.one(transaction, { tier: 'remote' }))?.amountMinor).toBe(1234)
		remote.resume()
		const notice = page
			.getByRole('status')
			.filter({ hasText: 'A change was rejected while syncing.' })
		await expect(notice).toBeVisible({ timeout: 30_000 })
		await expect(page.getByLabel('Amount', { exact: true })).toBeDisabled()
		await expect(page.getByRole('button', { name: 'Save Transaction', exact: true })).toHaveCount(0)
		expect((await authority.one(transaction, { tier: 'remote' }))?.amountMinor).toBe(1234)
		expect(
			(await authority.one(app.organizationMembers.where({ id: owner.id }), { tier: 'remote' }))
				?.role
		).toBe('viewer')
		await notice.getByRole('button', { name: 'Dismiss', exact: true }).click()
		await expect(notice).toHaveCount(0)
		await page.reload()
		await expect(page).toHaveURL(new URL(target, baseURL).href)
		await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('12.34')
		await expect(page.getByLabel('Amount', { exact: true })).toBeDisabled()
	} finally {
		await context.close()
	}
})

test(
	'bank sync history survives a cold restart with an unanswered authority and then offline',
	{ tag: ['@bank-sync'] },
	async ({ playwright, baseURL, authority, remote, profile }) => {
		if (!baseURL) throw new Error('Expected isolated production preview URL')
		let current: BrowserContext | undefined
		let providerRequests = 0
		const monitor = async (context: BrowserContext) => {
			await context.route('**/api/simplefin', async (route) => {
				providerRequests += 1
				await route.abort()
			})
		}
		try {
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow'
			})
			await monitor(current)
			const warm = current.pages()[0] ?? (await current.newPage())
			const { workspace } = await prepareSavedExpense(warm)
			const organization = await authority.one(app.organizations.where({ id: workspace }), {
				tier: 'remote'
			})
			const account = await authority.one(app.accounts.where({ organizationId: workspace }), {
				tier: 'remote'
			})
			if (!organization || !account) throw new Error('Missing workspace fixture')
			const connectionId = crypto.randomUUID(),
				attemptId = crypto.randomUUID()
			await authority
				.insert(
					app.simplefinConnections,
					{
						organizationId: workspace,
						ownerId: organization.ownerId,
						accessUrl: '',
						status: 'revoked',
						claimedAt: new Date('2026-10-30T12:00:00Z')
					},
					{ id: connectionId }
				)
				.wait({ tier: 'global' })
			await authority
				.insert(
					app.simplefinSyncAttempts,
					{
						organizationId: workspace,
						connectionId,
						initiatedBy: organization.ownerId,
						startedAt: new Date('2026-10-30T12:01:00Z'),
						finishedAt: new Date('2026-10-30T12:02:00Z'),
						outcome: 'succeeded',
						importSettlement: 'notStarted',
						importedCount: 0,
						existingCount: 3,
						omittedCount: 0
					},
					{ id: attemptId }
				)
				.wait({ tier: 'global' })
			await authority
				.insert(app.simplefinSyncAccountResults, {
					organizationId: workspace,
					attemptId,
					accountId: account.id,
					accountName: 'Historical bank ledger',
					outcome: 'succeeded',
					importedCount: 0,
					existingCount: 3,
					omittedCount: 0
				})
				.wait({ tier: 'global' })
			const target = `/settings/banks?workspace=${workspace}`
			await warm.goto(target)
			const expand = async (page: Page) => {
				const history = page.getByRole('region', { name: 'Sync history', exact: true })
				await expect(history.locator(':scope > details')).toHaveCount(1)
				await history.locator(':scope > details > summary').click()
				await expect(history.getByText('Unavailable', { exact: true })).toBeVisible()
				await history
					.locator('summary')
					.filter({ hasText: 'Historical bank ledger — Succeeded' })
					.click()
				await expect(history.locator('details details dd')).toHaveText(['0', '3', '0'])
			}
			await expand(warm)
			await current.close()
			current = undefined
			remote.silence()
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow'
			})
			await monitor(current)
			const stalled = current.pages()[0] ?? (await current.newPage())
			await stalled.goto(target)
			await expand(stalled)
			await expectUnansweredAuthority(remote)
			await current.close()
			current = undefined
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow',
				offline: true
			})
			await monitor(current)
			const offline = current.pages()[0] ?? (await current.newPage())
			await offline.goto(target)
			await expand(offline)
			expect(providerRequests).toBe(0)
		} finally {
			await current?.close()
		}
	}
)
