import { financeFixture } from '../helpers/worker-fixture.js'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { prepareArchiveOpen } from 'delightful-local-first/backup/envelope'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { parseArchivePayload } from 'delightful-local-first/backup/archive'
import {
	financeRestorePlanningMachine,
	prepareFinanceRestorePlan
} from '../../src/lib/machines/workspaces/workspace-restore-plan.js'
import { installWorkspaceSettingsTest, start as startWorkspace } from '../helpers/workspace.js'
import { createActor, toPromise } from 'xstate'

function business(row: Record<string, unknown>, translate: (value: unknown) => unknown) {
	return Object.fromEntries(
		Object.entries(row)
			.filter(
				([key]) =>
					!key.startsWith('sourceCreated') &&
					!key.startsWith('sourceUpdated') &&
					!key.startsWith('$') &&
					key !== '_restoreOperationId' &&
					key !== 'restoreOperationId' &&
					key !== 'initialMembershipId' &&
					key !== 'originalBytes'
			)
			.map(([key, value]) => [key, translate(value)])
	)
}

// Restored definitions have no creation-only availability nonce.
const sharingDefaults: Record<string, Record<string, unknown>> = {
	categories: { initialAvailabilityId: null, deleted: false, systemPurpose: null },
	tags: { initialAvailabilityId: null }
}

for (const version of [1, 2]) {
	const fixture = fileURLToPath(
		new URL(`../fixtures/backup-compatibility/finance-alpha59-v${version}.dlf`, import.meta.url)
	)
	const source = parseArchivePayload(
		new Uint8Array(
			await readFile(
				new URL(
					`../fixtures/backup-compatibility/finance-alpha59-v${version}.expected.json`,
					import.meta.url
				)
			)
		)
	)
	const sourceOwner = source.records.find((row) => row.type === 'organizations')?.fields.ownerId
	if (!sourceOwner || sourceOwner.kind !== 'text') throw new Error('Missing synthetic source owner')

	test(
		`restores an actual alpha.59 v${version} Finance archive with canonical names and unchanged financial graph and bytes`,
		{ tag: ['@workspaces', '@backup'] },
		async ({ page }) => {
			test.setTimeout(120_000)
			await startWorkspace(page)
			await expect(page.getByLabel('Current Workspace', { exact: true })).not.toHaveValue('')
			await installWorkspaceSettingsTest(page)
			await page.getByRole('button', { name: 'Restore Workspace', exact: true }).click()
			const restore = page.getByRole('dialog', { name: 'Restore Workspace', exact: true })
			await expect(restore.getByLabel('Password', { exact: true })).toHaveCount(0)
			await restore.getByLabel('Backup', { exact: true }).setInputFiles(fixture)
			await restore.getByRole('button', { name: 'Restore Workspace', exact: true }).click()
			await restore.getByRole('button', { name: 'Create Workspace', exact: true }).click()
			await expect(restore.getByRole('status')).toHaveText('Done', { timeout: 90_000 })

			const actual = await financeFixture(page, 'features/workspace-alpha59-restore.e2e:61')
			expect(actual.status).toBe('active')
			expect(actual.rows.organizations[0]).toMatchObject({
				restoreOperationId: actual.operationId,
				initialMembershipId: actual.members[0]?.id
			})
			expect(parseArchivePayload(new Uint8Array(actual.sourceBytes))).toEqual(source)
			const opening = prepareArchiveOpen(new Uint8Array(await readFile(fixture)))
			const checked = await toPromise(
				createActor(createArchiveEnvelopeMachine(), { input: { request: opening } }).start()
			)
			if (checked.outcome !== 'integrityChecked')
				throw new Error('Legacy fixture failed independent reopening')
			expect(actual.sourceBytes).toEqual([...checked.archive.copyPayloadBytes()])
			const planning = prepareFinanceRestorePlan(checked.archive, {
				applicationId: actual.applicationId,
				environment: actual.environment,
				identityId: actual.identityId,
				workspaceId: source.source.workspaceId,
				operationId: actual.operationId,
				generation: 0
			})
			try {
				const result = await toPromise(
					createActor(financeRestorePlanningMachine, { input: { request: planning } }).start()
				)
				if (result.outcome !== 'planned')
					throw new Error('Legacy fixture failed independent planning')
				const reverse = new Map(
					result.plan
						.read()
						.intent.plan.mappings.map((mapping) => [mapping.destinationId, mapping.sourceId])
				)
				const translate = (value: unknown): unknown =>
					value === actual.identityId
						? sourceOwner.value
						: typeof value === 'string'
							? (reverse.get(value) ?? value)
							: value instanceof Date
								? value.toISOString()
								: value
				const sorted = (rows: Record<string, unknown>[]) =>
					rows.sort((a, b) => String(a.id).localeCompare(String(b.id)))
				for (const [type, rows] of Object.entries(actual.rows)) {
					const expected = source.records
						.filter((row) => row.type === type)
						.map((row) =>
							business(
								{
									id: row.id,
									...Object.fromEntries(
										Object.entries(row.fields).map(([key, value]) => [
											key,
											value.kind === 'null'
												? null
												: value.kind === 'integer'
													? Number(value.value)
													: value.kind === 'reference' || value.kind === 'attachment'
														? value.id
														: value.value
										])
									)
								},
								(value) => value
							)
						)
					// Legacy workspaces start without deletion intent; tags normalize and default to selected.
					if (type === 'tags') expect(expected.map((row) => row.name)).toEqual(['  exact tag  '])
					const targetExpected =
						type === 'organizations'
							? expected.map((row) => ({ ...row, deletionRequestedBy: null }))
							: type === 'tags'
								? expected.map((row) => ({ ...row, name: 'exact tag' }))
								: type === 'transactionTags'
									? expected.map((row) => {
											const transaction = source.records.find(
												(transaction) =>
													transaction.type === 'transactions' &&
													transaction.id === row.transactionId
											)
											const account = transaction?.fields.accountId
											if (account?.kind !== 'reference')
												throw new Error('Missing historical account')
											return { ...row, assigned: true, accountId: account.id }
										})
									: expected
					expect(sorted(rows.map((row) => business(row, translate))), type).toEqual(
						sorted(targetExpected.map((row) => ({ ...sharingDefaults[type], ...row })))
					)
				}
				expect(actual.attachment).toEqual([...Buffer.from(source.attachments[0]!.data, 'base64')])
				expect(actual.members).toHaveLength(1)
				expect(actual.members[0]).toMatchObject({ userId: actual.identityId, role: 'owner' })
			} finally {
				planning.release()
				checked.archive.release()
				opening.release()
			}
			await restore.getByRole('button', { name: 'Open Workspace', exact: true }).click()
			await expect(page).toHaveURL(
				(url) => url.searchParams.get('workspace') === actual.workspaceId
			)
			await page.reload()
			await expect(page.getByLabel('Current Workspace', { exact: true })).toHaveValue(
				actual.workspaceId
			)
		}
	)
}
