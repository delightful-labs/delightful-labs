import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
	closeCreationModal,
	openAccountActions,
	openCreationModal,
	prepareSidebar
} from './helpers/ui.js'

async function readyShell(page: Page) {
	await page.goto('/accounts')
	await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible()
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready
	})
	await page.reload()
	await expect
		.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
		.toBe(true)
}

async function saveName(page: Page, name: string) {
	const dialog = page.getByRole('dialog')
	await dialog.getByRole('textbox', { name: 'Account name', exact: true }).fill(name)
	await dialog.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(dialog.getByRole('status')).toHaveText(`Account ${name.trim()} saved.`)
}

test(
	'account rename validates, resets drafts, and survives two cold offline restarts',
	{ tag: ['@accounts'] },
	async ({ playwright, baseURL }) => {
		test.setTimeout(120_000)
		if (!baseURL) throw new Error('Expected preview URL')
		const profile = await mkdtemp(join(tmpdir(), 'finance-account-rename-'))
		let current: BrowserContext | undefined
		try {
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow'
			})
			const page = current.pages()[0] ?? (await current.newPage())
			await readyShell(page)
			await prepareSidebar(page)
			const create = await openCreationModal(page, 'Add Account')
			await create.getByLabel('Account name').fill('Rename checking')
			await create.getByLabel('Account type').selectOption('bank')
			await create.getByRole('button', { name: 'Add Account', exact: true }).click()
			await expect(create.getByRole('status')).toContainText('Rename checking')
			await closeCreationModal(page)
			await openAccountActions(page, 'Rename checking')
			const dialog = page.getByRole('dialog')
			await expect(dialog.getByLabel('Account name')).toHaveValue('Rename checking')
			await dialog.getByLabel('Account name').fill('   ')
			await dialog.getByRole('button', { name: 'Save', exact: true }).click()
			await expect(dialog.getByRole('alert')).toContainText('Enter Account name')
			await saveName(page, '  Everyday & checking  ')
			await expect(
				page.getByRole('cell', { name: 'Everyday & checking', exact: true })
			).toBeVisible()
			await expect(
				page.getByRole('checkbox', { name: 'Everyday & checking', exact: true })
			).toBeVisible()
			await dialog.getByLabel('Account name').fill('Discard this draft')
			await page.keyboard.press('Escape')
			await expect(dialog).not.toBeVisible()
			await openAccountActions(page, 'Everyday & checking')
			await expect(dialog.getByLabel('Account name')).toHaveValue('Everyday & checking')
			await page.keyboard.press('Escape')
			const url = new URL(page.url()),
				route = `${url.pathname}${url.search}`
			const cdp = await current.newCDPSession(page)
			await cdp.send('Network.enable')
			await cdp.send('Network.clearBrowserCache')
			await current.close()
			current = undefined
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow',
				offline: true
			})
			const offline = current.pages()[0] ?? (await current.newPage())
			const response = await offline.goto(route)
			expect(response?.fromServiceWorker()).toBe(true)
			await expect(
				offline.getByRole('cell', { name: 'Everyday & checking', exact: true })
			).toBeVisible()
			await openAccountActions(offline, 'Everyday & checking')
			await saveName(offline, 'Offline checking')
			await current.close()
			current = undefined
			current = await playwright.chromium.launchPersistentContext(profile, {
				baseURL,
				serviceWorkers: 'allow',
				offline: true
			})
			const retained = current.pages()[0] ?? (await current.newPage())
			await retained.goto(route)
			await expect(
				retained.getByRole('cell', { name: 'Offline checking', exact: true })
			).toBeVisible()
			await current.setOffline(false)
			await retained.reload()
			await expect(
				retained.getByRole('cell', { name: 'Offline checking', exact: true })
			).toBeVisible()
			const row = retained
				.getByRole('row')
				.filter({ has: retained.getByRole('cell', { name: 'Offline checking', exact: true }) })
			await expect(row.getByRole('cell', { name: 'Bank', exact: true })).toBeVisible()
			await expect(row.getByRole('cell', { name: 'USD', exact: true })).toBeVisible()
		} finally {
			await current?.close()
			await rm(profile, { recursive: true, force: true })
		}
	}
)
