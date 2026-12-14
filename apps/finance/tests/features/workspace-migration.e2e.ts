import { chromium, expect, test } from '@playwright/test'
import { readFile, chmod, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createActor, toPromise } from 'xstate'
import { migrationBundleFixture } from '../helpers/migration-bundle.js'
import { createMigrationCommand } from '../../src/lib/migration/cli.js'
import { installWorkspaceSettingsTest, start as startWorkspace } from '../helpers/workspace.js'
import { financeFixture } from '../helpers/worker-fixture.js'
import { persisted } from '../helpers/transactions.js'
import { migrationBundleSchema } from '../../src/lib/validation/migration-bundle.js'
import { prepareArchiveOpen } from 'delightful-local-first/backup/envelope'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { financeBackupLimits } from '../../src/lib/backup/limits.js'
import { decodeFinanceBackup, financeBackupProfile } from '../../src/lib/backup/workspace.js'

test(
	'imports a neutral API bundle, edits it offline after cold restarts, and recovers every original from a subsequent backup',
	{ tag: ['@workspaces', '@backup', '@transactions', '@transaction-edit', '@attachments'] },
	async ({ baseURL }, info) => {
		test.setTimeout(180_000)
		if (!baseURL) throw new Error('Missing isolated Finance URL')
		const fixture = await migrationBundleFixture(),
			profile = info.outputPath('migration-profile')
		const bundle = migrationBundleSchema.parse(
			JSON.parse(await readFile(resolve(fixture.bundle, 'bundle.json'), 'utf8'))
		)
		const pack = createMigrationCommand({
			command: 'pack',
			input: fixture.bundle,
			output: fixture.file,
			name: 'Exact household',
			passwordStdin: false
		})
		expect(await toPromise(createActor(pack.machine, { input: {} }).start())).toMatchObject({
			outcome: 'written'
		})
		let context = await chromium.launchPersistentContext(profile, { baseURL })
		try {
			let page = await context.newPage()
			await startWorkspace(page)
			const restore = page.getByRole('region', { name: 'Restore Workspace', exact: true })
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
				source: 'migration',
				amountMinor: 1234,
				bookedOn: '2026-01-02'
			})
			expect(actual.rows.transactionTags).toHaveLength(1)
			expect(actual.rows.transactionAttachments.map((row) => row.position).sort()).toEqual([0, 1])
			await restore.getByRole('button', { name: 'Open Workspace', exact: true }).click()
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
			const pdf = bundle.attachments.find((value) => value.originalFileName === 'document.pdf')
			if (!pdf) throw new Error('Missing source PDF')
			expect(
				await page.evaluate(
					async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())],
					url
				)
			).toEqual([...(await readFile(resolve(fixture.bundle, pdf.file)))])
			await page.keyboard.press('Escape')
			await page.getByLabel('Description', { exact: true }).fill('Edited offline receipt')
			await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(
				page.getByRole('status').filter({ hasText: /^Transaction saved\.$/ })
			).toBeVisible()
			await context.close()

			context = await chromium.launchPersistentContext(profile, { baseURL, offline: true })
			page = await context.newPage()
			await page.goto(route)
			await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
				'Edited offline receipt'
			)
			await context.setOffline(false)
			await installWorkspaceSettingsTest(page)
			await expect
				.poll(() => persisted(page, transaction.id))
				.toMatchObject({
					source: 'migration',
					description: 'Edited offline receipt',
					amountMinor: 1234
				})
			await startWorkspace(page)
			await page.getByLabel('Current Workspace', { exact: true }).selectOption(actual.workspaceId)
			await expect(page.getByLabel('Current Workspace', { exact: true })).toHaveValue(
				actual.workspaceId
			)
			await page.locator('#workspace-backup-protection').selectOption('none')
			const downloaded = page.waitForEvent('download')
			await page.getByRole('button', { name: 'Download Backup', exact: true }).click()
			const download = await downloaded,
				path = await download.path()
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
				expect(rows.migrationAccountOrigins).toHaveLength(1)
				expect(rows.migrationCategoryOrigins).toHaveLength(2)
				expect(rows.migrationTagOrigins).toHaveLength(1)
				expect(rows.migrationTransactionOrigins).toHaveLength(1)
				expect(rows.migrationFileOrigins).toHaveLength(2)
				expect(rows.transactions[0]).toMatchObject({
					source: 'migration',
					description: 'Edited offline receipt'
				})
			} finally {
				checked.archive.release()
				request.release()
			}
			await chmod(path, 0o600)
			const recovered = resolve(fixture.root, 'after-restore'),
				extract = createMigrationCommand({
					command: 'extract',
					input: path,
					output: recovered,
					passwordStdin: false
				})
			expect(await toPromise(createActor(extract.machine, { input: {} }).start())).toMatchObject({
				outcome: 'extracted'
			})
			for (const file of bundle.files.filter((value) => value.role !== 'prepared'))
				expect(await readFile(resolve(recovered, 'import-0001', file.path))).toEqual(
					await readFile(resolve(fixture.bundle, file.path))
				)
			expect(await readFile(resolve(recovered, 'import-0001/bundle.json'))).toEqual(
				await readFile(resolve(fixture.bundle, 'bundle.json'))
			)
		} finally {
			await context.close()
			await rm(fixture.root, { recursive: true, force: true })
		}
	}
)
