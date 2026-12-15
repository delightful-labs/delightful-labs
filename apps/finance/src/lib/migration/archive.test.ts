import { describe, expect, it } from 'vitest'
import { readFile, writeFile, rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createActor, toPromise } from 'xstate'
import { prepareArchiveOpen } from 'delightful-local-first/backup/envelope'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { migrationBundleFixture } from '../../../tests/helpers/migration-bundle.js'
import { createMigrationCommand } from './cli.js'
import { migrationArchiveFitsRestore } from './archive.js'
import { financeBackupLimits } from '../backup/limits.js'
import { decodeFinanceBackup, financeBackupProfile } from '../backup/workspace.js'
import { migrationBundleSchema } from '../validation/migration-bundle.js'

describe('offline neutral migration delivery', () => {
	it('runs the standalone CLI with network disabled and exact password stdin', async () => {
		const fixture = await migrationBundleFixture(),
			password = 'synthetic password 😀 '
		const command = fileURLToPath(new URL('../../../scripts/migration.mjs', import.meta.url)),
			blockNetwork = fileURLToPath(
				new URL(
					'../../../../../packages/local-first/fixtures/backup-reader/no-network.mjs',
					import.meta.url
				)
			)
		try {
			const output = execFileSync(
				process.execPath,
				[
					'--import',
					blockNetwork,
					command,
					'pack',
					'--input',
					fixture.bundle,
					'--output',
					fixture.file,
					'--name',
					'CLI fixture',
					'--password-stdin'
				],
				{ input: password, encoding: 'utf8', timeout: 25_000 }
			)
			expect(JSON.parse(output)).toMatchObject({ outcome: 'written' })
			expect(output).not.toContain(password)
		} finally {
			await rm(fixture.root, { recursive: true, force: true })
		}
	}, 60_000)
	it('packages actual Python output with only ledger records and receipt attachments', async () => {
		const fixture = await migrationBundleFixture()
		try {
			const pack = createMigrationCommand({
				command: 'pack',
				input: fixture.bundle,
				output: fixture.file,
				name: 'Synthetic migration',
				passwordStdin: false
			})
			expect(await toPromise(createActor(pack.machine, { input: {} }).start())).toMatchObject({
				outcome: 'written',
				accounts: 1,
				transactions: 1,
				attachments: 2
			})
			expect((await stat(fixture.file)).mode & 0o077).toBe(0)
			const open = prepareArchiveOpen(
				new Uint8Array(await readFile(fixture.file)),
				undefined,
				financeBackupLimits
			)
			const result = await toPromise(
				createActor(createArchiveEnvelopeMachine(), { input: { request: open } }).start()
			)
			if (result.outcome !== 'integrityChecked') throw new Error('Missing checked delivery')
			try {
				const payload = result.archive.readPayload(),
					rows = decodeFinanceBackup(payload)
				expect(financeBackupProfile.validate(payload)).toBe(true)
				expect(payload.coverage.consistency).toBe('quiescent-single-user')
				expect(rows.transactions[0]).toMatchObject({
					amountMinor: 1234,
					source: 'migration',
					externalId: 'toshl:entry',
					bookedOn: '2026-01-02'
				})
				expect(rows.transactions[0]?.sourceCreatedAt).toBe(null)
				expect(payload.attachments).toHaveLength(2)
				expect(payload.references).toEqual([])
				expect(payload.attachments.every((file) => file.mediaType !== 'application/json')).toBe(
					true
				)
				expect(payload.records.some((record) => record.type.startsWith('migration'))).toBe(false)
				const ordered = [...rows.transactionAttachments].sort(
					(a, b) => (a.position ?? -1) - (b.position ?? -1)
				)
				expect(ordered.map((row) => row.position)).toEqual([0, 1])
				expect(
					ordered.map((row) => rows.files.find((file) => file.id === row.fileId)?.mimeType)
				).toEqual(['application/pdf', 'image/png'])
				expect(migrationArchiveFitsRestore(payload, financeBackupLimits.attachmentBytes)).toBe(
					false
				)
				expect(
					financeBackupProfile.validate({
						...payload,
						records: [
							...payload.records,
							{ type: 'migrationFiles', id: crypto.randomUUID(), fields: {} }
						]
					})
				).toBe(false)
			} finally {
				result.archive.release()
				open.release()
			}
			const originalDelivery = await readFile(fixture.file)
			const repeated = createMigrationCommand({
				command: 'pack',
				input: fixture.bundle,
				output: fixture.file,
				name: 'Synthetic migration',
				passwordStdin: false
			})
			expect(await toPromise(createActor(repeated.machine, { input: {} }).start())).toMatchObject({
				outcome: 'failed',
				code: 'outputNotWritten'
			})
			expect(await readFile(fixture.file)).toEqual(originalDelivery)
		} finally {
			await rm(fixture.root, { recursive: true, force: true })
		}
	}, 30_000)
	it.each(['member', 'pointer', 'mapping'])(
		'refuses a changed %s before publishing a file',
		async (change) => {
			const fixture = await migrationBundleFixture()
			try {
				const path = resolve(fixture.bundle, 'bundle.json'),
					manifest = migrationBundleSchema.parse(JSON.parse(await readFile(path, 'utf8')))
				const firstFile = manifest.files[0],
					firstTransaction = manifest.transactions[0],
					firstAccount = manifest.accounts[0]
				if (!firstFile || !firstTransaction || !firstAccount)
					throw new Error('Missing fixture records')
				if (change === 'member') await writeFile(resolve(fixture.bundle, firstFile.path), 'changed')
				if (change === 'pointer') firstTransaction.source.pointer = '/999'
				if (change === 'mapping') firstAccount.kind = null
				await writeFile(path, JSON.stringify(manifest))
				const job = createMigrationCommand({
					command: 'pack',
					input: fixture.bundle,
					output: fixture.file,
					name: 'Synthetic migration',
					passwordStdin: false
				})
				expect(await toPromise(createActor(job.machine, { input: {} }).start())).toMatchObject({
					outcome: 'failed'
				})
				await expect(stat(fixture.file)).rejects.toMatchObject({ code: 'ENOENT' })
			} finally {
				await rm(fixture.root, { recursive: true, force: true })
			}
		}
	)
})
