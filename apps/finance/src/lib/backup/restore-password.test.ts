import { getJazzBackendDb } from 'delightful-local-first/backend/jazz/hosted-client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { createJazz, memory, acceptDeviceAccounts } from 'jazz-tools/backend'
import { createActor, toPromise, waitFor } from 'xstate'
import { prepareArchiveSeal } from 'delightful-local-first/backup/envelope'
import { parseArchivePayload } from 'delightful-local-first/backup/archive'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { app } from '../queries.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }
import {
	bindWorkspaceRestoreResource,
	createWorkspaceRestoreController,
	prepareWorkspaceRestoreFile,
	selectWorkspaceRestoreReport
} from '../machines/workspaces/workspace-restore.js'

const authority = createJazz({
	app,
	permissions,
	store: memory(),
	authenticate: acceptDeviceAccounts
})
const db = await getJazzBackendDb(authority)
const identityId = crypto.randomUUID()
const payload = parseArchivePayload(
	new Uint8Array(
		await readFile(
			new URL(
				'../../../tests/fixtures/backup-compatibility/finance-alpha59-v2.expected.json',
				import.meta.url
			)
		)
	)
)
beforeAll(() => authority.ready())
afterEach(() => vi.restoreAllMocks())
afterAll(() => authority.close())

async function encryptedFile() {
	const sealing = prepareArchiveSeal(payload, {
		kind: 'password',
		password: 'private-restore-password'
	})
	const sealed = await toPromise(
		createActor(createArchiveEnvelopeMachine(), { input: { request: sealing } }).start()
	)
	if (sealed.outcome !== 'sealed') throw new Error('Could not prepare encrypted backup')
	const bytes = sealed.archive.copyBytes()
	sealed.archive.release()
	sealing.release()
	return new File([Uint8Array.from(bytes)], 'encrypted.dlf')
}

describe('restore password discovery', { timeout: 30_000 }, () => {
	it.each(['', 'wrong-password'])(
		'asks for a password after inspecting an encrypted backup submitted with %j',
		async (password) => {
			const file = await encryptedFile()
			const request = prepareWorkspaceRestoreFile(file, password)
			const unsubscribe = vi.fn()
			bindWorkspaceRestoreResource(
				request,
				{
					identityId,
					db,
					isCurrent: () => true,
					subscribe: () => unsubscribe
				},
				{ appId: 'finance-password-test', serverUrl: 'unused', environment: 'test' }
			)
			const begin = vi.spyOn(db, 'beginTransaction')
			const actor = createActor(createWorkspaceRestoreController()).start()
			try {
				expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view.needsPassword).toBe(false)
				actor.send({ type: 'SUBMIT', request })
				await waitFor(actor, (snapshot) => snapshot.matches('finished'))
				expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view).toMatchObject({
					needsPassword: true,
					editable: true,
					busy: false,
					canConfirm: false,
					message: password ? 'failed' : 'password',
					alert: Boolean(password)
				})
				expect(begin).not.toHaveBeenCalled()
				expect(() =>
					bindWorkspaceRestoreResource(
						request,
						{
							identityId,
							db,
							isCurrent: () => true,
							subscribe: () => () => {}
						},
						{ appId: 'finance-password-test', serverUrl: 'unused', environment: 'test' }
					)
				).toThrow()
				expect(unsubscribe).toHaveBeenCalledOnce()
				expect(JSON.stringify(actor.getSnapshot())).not.toContain('private-restore-password')
				if (password) expect(JSON.stringify(actor.getSnapshot())).not.toContain(password)
				actor.send({ type: 'DISMISS' })
				expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view).toMatchObject({
					needsPassword: false,
					message: undefined,
					visibleOutsideSettings: false
				})
				// A replacement file is inspected afresh, with no retained password request.
				const invalid = prepareWorkspaceRestoreFile(new File(['invalid'], 'invalid.dlf'), '')
				bindWorkspaceRestoreResource(
					invalid,
					{
						identityId,
						db,
						isCurrent: () => true,
						subscribe: () => () => {}
					},
					{ appId: 'finance-password-test', serverUrl: 'unused', environment: 'test' }
				)
				actor.send({ type: 'SUBMIT', request: invalid })
				await waitFor(actor, (snapshot) => snapshot.matches('finished'))
				expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view).toMatchObject({
					needsPassword: false,
					message: 'failed',
					canConfirm: false
				})
				expect(begin).not.toHaveBeenCalled()
			} finally {
				actor.stop()
				request.release()
			}
		}
	)
})

it.each(['CANCEL', 'SCOPE_CHANGED'] satisfies ('CANCEL' | 'SCOPE_CHANGED')[])(
	'does not show a late password request after %s while reading',
	async (interruption) => {
		const file = await encryptedFile()
		const bytes = await file.arrayBuffer()
		const reading = Promise.withResolvers<void>()
		const pending = Promise.withResolvers<ArrayBuffer>()
		vi.spyOn(file, 'arrayBuffer').mockImplementation(() => {
			reading.resolve()
			return pending.promise
		})
		const request = prepareWorkspaceRestoreFile(file, '')
		bindWorkspaceRestoreResource(
			request,
			{
				identityId,
				db,
				isCurrent: () => true,
				subscribe: () => () => {}
			},
			{ appId: 'finance-password-test', serverUrl: 'unused', environment: 'test' }
		)
		const begin = vi.spyOn(db, 'beginTransaction')
		const actor = createActor(createWorkspaceRestoreController()).start()
		try {
			actor.send({ type: 'SUBMIT', request })
			await reading.promise
			actor.send({ type: interruption })
			pending.resolve(bytes)
			await waitFor(actor, (snapshot) => snapshot.matches('finished'))
			expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view).toMatchObject({
				needsPassword: false,
				busy: false,
				canConfirm: false,
				message: interruption === 'CANCEL' ? 'cancelled' : undefined
			})
			expect(begin).not.toHaveBeenCalled()
		} finally {
			pending.resolve(bytes)
			actor.stop()
			request.release()
		}
	}
)
