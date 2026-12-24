import { chromium, expect, test, type Page } from '@playwright/test'
import { readFile, rm } from 'node:fs/promises'
import { createActor, toPromise } from 'xstate'
import { toshlBackupFixture } from '../helpers/toshl-backup.js'
import { installWorkspaceSettingsTest, start as startWorkspace } from '../helpers/workspace.js'
import { financeFixture } from '../helpers/worker-fixture.js'
import { persisted } from '../helpers/transactions.js'
import { openCreationModal, closeCreationModal } from '../helpers/ui.js'
import { prepareArchiveOpen } from 'delightful-local-first/backup/envelope'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { financeBackupLimits } from '../../src/lib/backup/limits.js'
import { decodeFinanceBackup, financeBackupProfile } from '../../src/lib/backup/workspace.js'

test(
	'restores a standalone Toshl backup, retains cold offline edits, and backs up without source archives',
	{ tag: ['@workspaces', '@backup', '@transactions', '@transaction-edit', '@attachments'] },
	async ({ baseURL }, info) => {
		test.setTimeout(180_000)
		if (!baseURL) throw new Error('Missing isolated Finance URL')
		const fixture = await toshlBackupFixture(),
			profile = info.outputPath('migration-profile')
		const sourceRequest = prepareArchiveOpen(new Uint8Array(await readFile(fixture.file)))
		const sourceResult = await toPromise(
			createActor(createArchiveEnvelopeMachine(), { input: { request: sourceRequest } }).start()
		)
		if (sourceResult.outcome !== 'integrityChecked') throw new Error('Invalid standalone backup')
		let pdfBytes: number[]
		try {
			const source = sourceResult.archive.readPayload()
			expect(financeBackupProfile.validate(source)).toBe(true)
			expect(source.references).toEqual([])
			expect(source.attachments).toHaveLength(2)
			const pdf = source.attachments.find((file) => file.mediaType === 'application/pdf')
			if (!pdf) throw new Error('Missing source PDF')
			pdfBytes = [...Buffer.from(pdf.data, 'base64')]
		} finally {
			sourceResult.archive.release()
			sourceRequest.release()
		}
		const diagnostics: Promise<unknown>[] = []
		function observe(page: Page) {
			page.on('console', (message) => {
				if (/^\[(?:state-machine|backup-read-diagnostic)\]/.test(message.text()))
					diagnostics.push(Promise.allSettled(message.args().map((arg) => arg.jsonValue())))
			})
		}
		let context = await chromium.launchPersistentContext(profile, { baseURL })
		try {
			let page = await context.newPage()
			observe(page)
			await startWorkspace(page)
			const restore = await openCreationModal(page, 'Restore Workspace')
			await expect(restore.getByLabel('Password', { exact: true })).toHaveCount(0)
			await restore.getByLabel('Backup', { exact: true }).setInputFiles(fixture.file)
			await restore.getByRole('button', { name: 'Restore Workspace', exact: true }).click()
			await restore.getByRole('button', { name: 'Create Workspace', exact: true }).click()
			await expect(restore.getByRole('status')).toHaveText('Done', { timeout: 90_000 })
			const actual = await financeFixture(page, 'features/workspace-alpha59-restore.e2e:61'),
				transaction = actual.rows.transactions[0]
			if (!transaction) throw new Error('Missing imported transaction')
			expect(actual.status).toBe('active')
			expect(actual.rows.transactions).toHaveLength(1)
			expect(transaction).toMatchObject({
				source: 'manual',
				externalId: 'toshl:entry',
				amountMinor: 1234,
				bookedOn: '2026-01-02'
			})
			expect(actual.rows.transactionTags).toHaveLength(1)
			expect(actual.rows.transactionAttachments).toHaveLength(2)
			await restore.getByRole('button', { name: 'Open Workspace', exact: true }).click()
			await page.goto(`/accounts?workspace=${actual.workspaceId}`)
			const addAccount = await openCreationModal(page, 'Add Account')
			await addAccount.getByLabel('Account name', { exact: true }).fill('After Toshl import')
			await addAccount.getByLabel('Account type', { exact: true }).selectOption('bank')
			await addAccount.getByRole('button', { name: 'Add Account', exact: true }).click()
			await expect(addAccount.getByRole('status')).toHaveText('Account After Toshl import saved.')
			await closeCreationModal(page)
			await page.reload()
			await expect(
				page.getByRole('cell', { name: 'After Toshl import', exact: true })
			).toBeVisible()
			const route = `/expenses/${transaction.id}?workspace=${actual.workspaceId}`
			await page.goto(route)
			await installWorkspaceSettingsTest(page)
			await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
				transaction.description ?? ''
			)
			await page.getByLabel('Description', { exact: true }).fill('Edited imported receipt')
			await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(
				page.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
			).toBeVisible()
			await expect
				.poll(async () => (await persisted(page, transaction.id)).description)
				.toBe('Edited imported receipt')
			await page.evaluate(async () => {
				await navigator.serviceWorker.ready
			})
			await expect
				.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
				.toBe(true)
			await context.close()

			context = await chromium.launchPersistentContext(profile, { baseURL, offline: true })
			page = await context.newPage()
			observe(page)
			await page.goto(route)
			await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
				'Edited imported receipt'
			)
			await expect(page.getByRole('button', { name: /^Attachment details:/ })).toHaveCount(2)
			await page
				.getByRole('button', { name: 'Attachment details: document.pdf', exact: true })
				.click()
			const dialog = page.getByRole('dialog', { name: 'document.pdf', exact: true }),
				url = await dialog
					.getByRole('link', { name: 'Open Attachment', exact: true })
					.getAttribute('href')
			if (!url) throw new Error('Missing cold offline receipt')
			expect(
				await page.evaluate(
					async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())],
					url
				)
			).toEqual(pdfBytes)
			await page.keyboard.press('Escape')
			await page.getByLabel('Description', { exact: true }).fill('Edited offline receipt')
			await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(
				page.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
			).toBeVisible()
			await context.close()

			context = await chromium.launchPersistentContext(profile, { baseURL, offline: true })
			page = await context.newPage()
			observe(page)
			await page.goto(route)
			await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
				'Edited offline receipt'
			)
			await context.setOffline(false)
			await installWorkspaceSettingsTest(page)
			await expect
				.poll(() => persisted(page, transaction.id))
				.toMatchObject({
					source: 'manual',
					externalId: 'toshl:entry',
					description: 'Edited offline receipt',
					amountMinor: 1234
				})
			await startWorkspace(page)
			const origin = page.url()
			const backup = await openCreationModal(page, 'Backup Workspace')
			await backup.getByLabel('Select Workspace', { exact: true }).selectOption(actual.workspaceId)
			await expect(page).toHaveURL(origin)
			await backup.getByLabel('Backup', { exact: true }).selectOption('none')
			const [download] = await Promise.all([
				page.waitForEvent('download'),
				(async () => {
					await backup.getByRole('button', { name: 'Download Backup', exact: true }).click()
					await expect(backup.getByRole('status')).toHaveText('Download started.')
				})()
			])
			const path = await download.path()
			if (!path) throw new Error('Missing subsequent migration backup')
			expect(await download.failure()).toBeNull()
			const request = prepareArchiveOpen(
				new Uint8Array(await readFile(path)),
				undefined,
				financeBackupLimits
			)
			const checked = await toPromise(
				createActor(createArchiveEnvelopeMachine(), { input: { request } }).start()
			)
			if (checked.outcome !== 'integrityChecked')
				throw new Error('Subsequent backup failed reopening')
			try {
				const payload = checked.archive.readPayload(),
					rows = decodeFinanceBackup(payload)
				expect(financeBackupProfile.validate(payload)).toBe(true)
				expect(payload.source.workspaceId).toBe(actual.workspaceId)
				await expect(page).toHaveURL(origin)
				expect(payload.records.some((record) => record.type.startsWith('migration'))).toBe(false)
				for (const attachment of payload.attachments.filter(
					(file) => file.mediaType === 'application/json'
				)) {
					const retained = JSON.parse(Buffer.from(attachment.data, 'base64').toString('utf8'))
					expect(retained.profile?.id).toBe('delightful.finance.workspace')
				}
				expect(rows.transactions[0]).toMatchObject({
					source: 'manual',
					externalId: 'toshl:entry',
					description: 'Edited offline receipt'
				})
			} finally {
				checked.archive.release()
				request.release()
			}
		} finally {
			await info.attach('migration-machine-diagnostics', {
				body: JSON.stringify(await Promise.allSettled(diagnostics)),
				contentType: 'application/json'
			})
			await context.close()
			await rm(fixture.root, { recursive: true, force: true })
		}
	}
)
