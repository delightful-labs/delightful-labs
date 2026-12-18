import { expect, test, type Page, type BrowserContext } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openCreationModal, closeCreationModal } from './helpers/ui.js'

async function settings(page: Page, language: 'en' | 'sw') {
	const toggle = page.getByRole('button', {
		name: language === 'en' ? 'Toggle Main navigation' : 'Badili uteuzi wa Urambazaji mkuu',
		exact: true
	})
	if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
	const section = page.locator('aside details').filter({
		has: page.locator('summary', { hasText: language === 'en' ? 'Settings' : 'Mipangilio' })
	})
	await expect(section).toBeVisible()
	if ((await section.getAttribute('open')) === null) await section.locator('summary').click()
	return section
}

for (const width of [390, 1280]) {
	test(`language selection persists and preserves records at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 })
		await page.emulateMedia({ reducedMotion: 'reduce' })
		const errors: string[] = []
		page.on('pageerror', (error) => errors.push(error.message))
		await page.goto('/accounts')
		await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible()
		const dialog = await openCreationModal(page, 'Add Account')
		await dialog.getByLabel('Account name', { exact: true }).fill('Kiswahili wallet')
		await dialog.getByLabel('Account type', { exact: true }).selectOption('cash')
		await dialog.getByRole('button', { name: 'Add Account', exact: true }).click()
		await expect(dialog.getByRole('status')).toContainText('Kiswahili wallet')
		await closeCreationModal(page)
		const originalURL = page.url()
		const section = await settings(page, 'en')
		const language = section.getByRole('combobox', { name: 'Language', exact: true })
		await expect(language).toHaveValue('en')
		await expect(language.locator('option[value="sw"]')).toHaveAttribute('lang', 'sw')
		await language.focus()
		await expect(language).toBeFocused()
		await language.selectOption('sw')
		await expect(page.locator('html')).toHaveAttribute('lang', 'sw')
		await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
		await expect(page).toHaveURL(originalURL)
		await expect(page.getByRole('heading', { name: 'Akaunti', exact: true })).toBeVisible()
		await expect(page.getByRole('cell', { name: 'Kiswahili wallet', exact: true })).toBeVisible()
		await page.reload()
		await expect(page.getByRole('heading', { name: 'Akaunti', exact: true })).toBeVisible()
		const swSettings = await settings(page, 'sw')
		await expect(swSettings.getByRole('combobox', { name: 'Lugha', exact: true })).toHaveValue('sw')
		const accountLink = swSettings.getByRole('link', { name: 'Akaunti', exact: true })
		await accountLink.click()
		await expect(
			page.getByRole('button', { name: 'Onyesha Kifungu cha urejeshaji', exact: true })
		).toBeVisible()
		await page.getByRole('button', { name: 'Onyesha Kifungu cha urejeshaji', exact: true }).click()
		const recovery = page.getByRole('dialog', { name: 'Urejeshaji: Akaunti', exact: true })
		await expect(recovery).toBeVisible()
		await expect(recovery.getByLabel('Kifungu chako cha urejeshaji', { exact: true })).toBeVisible()
		await recovery.getByRole('button', { name: 'Funga', exact: true }).click()
		const returnSettings = await settings(page, 'sw')
		await returnSettings.getByRole('combobox', { name: 'Lugha', exact: true }).selectOption('en')
		await expect(page.locator('html')).toHaveAttribute('lang', 'en')
		await expect(
			page.getByRole('button', { name: 'Show Recovery phrase', exact: true })
		).toBeVisible()
		await page.goto(originalURL)
		await expect(page.getByRole('cell', { name: 'Kiswahili wallet', exact: true })).toBeVisible()
		expect(errors).toEqual([])
	})
}

test('Kiswahili preference and account survive a cold offline browser restart', async ({
	playwright,
	baseURL
}) => {
	if (!baseURL) throw new Error('Expected production preview URL')
	const profile = await mkdtemp(join(tmpdir(), 'finance-kiswahili-'))
	let current: BrowserContext | undefined
	try {
		current = await playwright.chromium.launchPersistentContext(profile, {
			baseURL,
			serviceWorkers: 'allow'
		})
		const warm = current.pages()[0] ?? (await current.newPage())
		await warm.goto('/accounts')
		await expect(warm.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible()
		await warm.evaluate(async () => {
			await navigator.serviceWorker.ready
		})
		await warm.reload()
		await expect
			.poll(() => warm.evaluate(() => Boolean(navigator.serviceWorker.controller)))
			.toBe(true)
		const dialog = await openCreationModal(warm, 'Add Account')
		await dialog.getByLabel('Account name', { exact: true }).fill('Offline Kiswahili wallet')
		await dialog.getByLabel('Account type', { exact: true }).selectOption('cash')
		await dialog.getByRole('button', { name: 'Add Account', exact: true }).click()
		await expect(dialog.getByRole('status')).toContainText('Offline Kiswahili wallet')
		await closeCreationModal(warm)
		const originalURL = warm.url()
		const section = await settings(warm, 'en')
		await section.getByRole('combobox', { name: 'Language', exact: true }).selectOption('sw')
		await expect(warm.getByRole('heading', { name: 'Akaunti', exact: true })).toBeVisible()
		const cdp = await current.newCDPSession(warm)
		await cdp.send('Network.enable')
		await cdp.send('Network.clearBrowserCache')
		await current.close()
		current = undefined
		current = await playwright.chromium.launchPersistentContext(profile, {
			baseURL,
			serviceWorkers: 'allow',
			offline: true
		})
		const cold = current.pages()[0] ?? (await current.newPage())
		const response = await cold.goto(originalURL)
		expect(response?.fromServiceWorker()).toBe(true)
		await expect(cold.locator('html')).toHaveAttribute('lang', 'sw')
		await expect(cold.getByRole('heading', { name: 'Akaunti', exact: true })).toBeVisible()
		await expect(
			cold.getByRole('cell', { name: 'Offline Kiswahili wallet', exact: true })
		).toBeVisible()
		const coldSettings = await settings(cold, 'sw')
		await expect(coldSettings.getByRole('combobox', { name: 'Lugha', exact: true })).toHaveValue(
			'sw'
		)
	} finally {
		await current?.close()
		await rm(profile, { recursive: true, force: true })
	}
})
