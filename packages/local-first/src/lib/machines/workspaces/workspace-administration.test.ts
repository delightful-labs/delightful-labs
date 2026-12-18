import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createWorkspaceAdministrationMachine } from './workspace-administration.js'
import type {
	InvitationAuthorityAdmission,
	WorkspaceAdministrationCapability
} from '../../contracts/workspace-invitation-authority.js'

type Request = { operationId: string; workspaceId: string; resourceId: string }
type Transaction = { native: object }
type Write = { native: object }
type Receipt = { resourceId: string }
type Capability = WorkspaceAdministrationCapability<
	string,
	Request,
	Transaction,
	{ allowed: boolean },
	Receipt,
	Write,
	Receipt,
	string
>
const actors = new Set<{ stop: () => void }>()
afterEach(() => {
	for (const actor of actors) actor.stop()
	actors.clear()
})

function fixture() {
	const transaction: Transaction = { native: {} }
	const write: Write = { native: {} }
	const transactions = {
		open: vi.fn(() => transaction),
		commit: vi.fn(() => ({ write })),
		confirm: vi.fn<Capability['confirm']>(() => undefined),
		rollback: vi.fn<Capability['rollback']>(() => true),
		retainDetached: vi.fn()
	}
	const admission: InvitationAuthorityAdmission<Transaction, Write> = {
		outcome: 'admitted',
		accountId: 'verified-user',
		transactions
	}
	const capability = {
		...transactions,
		admit: vi.fn<Capability['admit']>(() => admission),
		preparation: {
			required: vi.fn(() => false),
			generate: vi.fn<(request: Request, accountId: string) => string | Promise<string>>(
				() => 'transient-code-material'
			)
		},
		read: vi.fn<Capability['read']>(() => ({ allowed: true })),
		assess: vi.fn<Capability['assess']>((records, request) =>
			records.allowed
				? { outcome: 'eligible', plan: { resourceId: request.resourceId } }
				: { outcome: 'blocked', reason: 'ownerRequired' }
		),
		stage: vi.fn<Capability['stage']>((_, plan) => plan),
		isRejected: () => false
	} satisfies Capability
	const request: Request = {
		operationId: 'operation',
		workspaceId: 'workspace',
		resourceId: 'selected-resource'
	}
	const actor = createActor(createWorkspaceAdministrationMachine(capability), {
		input: { credentials: 'private-credential', request }
	})
	actors.add(actor)
	return { actor, capability, transactions, request, admission, transaction, write }
}

describe('shared workspace administration admission and transaction composition', () => {
	it('returns an observed result only after releasing the read transaction, without staging or committing', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({
			outcome: 'observed',
			receipt: { resourceId: 'observed' }
		})
		let release: ((value: boolean) => void) | undefined
		f.transactions.rollback.mockImplementation(
			() =>
				new Promise<boolean>((resolve) => {
					release = resolve
				})
		)
		f.actor.start()
		await vi.waitFor(() => expect(f.transactions.rollback).toHaveBeenCalledOnce())
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.transactions.commit).not.toHaveBeenCalled()
		release?.(true)
		expect(await toPromise(f.actor)).toEqual({
			operationId: 'operation',
			workspaceId: 'workspace',
			outcome: 'completed',
			settlement: 'notStarted',
			receipt: { resourceId: 'observed' }
		})
		expect(f.transactions.confirm).not.toHaveBeenCalled()
		expect(f.transactions.retainDetached).not.toHaveBeenCalled()
	})
	it('retains an unconfirmed read release without claiming an observed result', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({
			outcome: 'observed',
			receipt: { resourceId: 'observed' }
		})
		f.transactions.rollback.mockReturnValue(false)
		f.actor.start()
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'failed', settlement: 'unknown' })
		expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.transactions.commit).not.toHaveBeenCalled()
	})
	it('preserves shutdown priority while a no-write release is pending', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({
			outcome: 'observed',
			receipt: { resourceId: 'observed' }
		})
		let release: ((value: boolean) => void) | undefined
		f.transactions.rollback.mockImplementation(
			() =>
				new Promise<boolean>((resolve) => {
					release = resolve
				})
		)
		f.actor.start()
		await vi.waitFor(() => expect(f.transactions.rollback).toHaveBeenCalledOnce())
		f.actor.send({ type: 'SHUTDOWN' })
		f.actor.send({ type: 'CANCEL' })
		expect(f.actor.getSnapshot().status).toBe('active')
		release?.(true)
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'closed', settlement: 'notStarted' })
		expect(f.transactions.commit).not.toHaveBeenCalled()
	})
	it('uses the verified caller and existing authority transaction owner, then clears private context', async () => {
		const f = fixture()
		f.actor.start()
		expect(await toPromise(f.actor)).toEqual({
			operationId: 'operation',
			workspaceId: 'workspace',
			outcome: 'completed',
			settlement: 'confirmed',
			receipt: { resourceId: 'selected-resource' }
		})
		expect(f.capability.read).toHaveBeenCalledExactlyOnceWith(
			f.transaction,
			f.request,
			'verified-user'
		)
		expect(f.capability.stage).toHaveBeenCalledExactlyOnceWith(f.transaction, {
			resourceId: 'selected-resource'
		})
		expect(f.transactions.confirm).toHaveBeenCalledExactlyOnceWith(f.write)
		// Pure policy calculations may repeat; their selected plan is staged once.
		expect(f.capability.assess).toHaveBeenCalledWith(
			{ allowed: true },
			f.request,
			'verified-user',
			undefined
		)
		expect(f.actor.getSnapshot().context.resources).toEqual({
			credentials: undefined,
			request: undefined,
			admission: undefined,
			preparation: undefined
		})
		expect(JSON.stringify(f.actor.getSnapshot().output)).not.toContain('private-credential')
	})
	it('generates transient issuance material after verification and passes it only to policy selection', async () => {
		const f = fixture()
		f.capability.preparation.required.mockReturnValue(true)
		f.actor.start()
		expect(await toPromise(f.actor)).toMatchObject({
			outcome: 'completed',
			settlement: 'confirmed'
		})
		expect(f.capability.preparation.generate).toHaveBeenCalledExactlyOnceWith(
			f.request,
			'verified-user'
		)
		expect(f.capability.assess).toHaveBeenCalledWith(
			{ allowed: true },
			f.request,
			'verified-user',
			'transient-code-material'
		)
		expect(f.actor.getSnapshot().context.resources.preparation).toBeUndefined()
		expect(JSON.stringify(f.actor.getSnapshot().output)).not.toContain('transient-code-material')
	})
	it('drains cancelled generation, clears it and opens no transaction after a late result', async () => {
		const f = fixture()
		const pending = Promise.withResolvers<string>()
		f.capability.preparation.required.mockReturnValue(true)
		f.capability.preparation.generate.mockReturnValue(pending.promise)
		f.actor.start()
		await waitFor(f.actor, (snapshot) => snapshot.matches({ active: { work: 'preparing' } }))
		f.actor.send({ type: 'CANCEL' })
		f.actor.send({ type: 'SHUTDOWN' })
		f.actor.send({ type: 'CANCEL' })
		expect(f.actor.getSnapshot().status).toBe('active')
		pending.resolve('late-private-code')
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'closed', settlement: 'notStarted' })
		expect(f.transactions.open).not.toHaveBeenCalled()
		expect(f.actor.getSnapshot().context.resources.preparation).toBeUndefined()
	})
	it('refuses generation failure without opening a native transaction or exposing the failure', async () => {
		const f = fixture()
		f.capability.preparation.required.mockReturnValue(true)
		f.capability.preparation.generate.mockRejectedValue(new Error('private generation failure'))
		f.actor.start()
		const output = await toPromise(f.actor)
		expect(output).toMatchObject({ outcome: 'unavailable', settlement: 'notStarted' })
		expect(JSON.stringify(output)).not.toContain('private generation failure')
		expect(f.transactions.open).not.toHaveBeenCalled()
	})
	it('refuses unauthenticated administration without opening a transaction', async () => {
		const f = fixture()
		f.capability.admit.mockReturnValue({ outcome: 'unauthenticated' })
		f.actor.start()
		expect(await toPromise(f.actor)).toMatchObject({
			outcome: 'unauthenticated',
			settlement: 'notStarted'
		})
		expect(f.transactions.open).not.toHaveBeenCalled()
	})
	it('rolls back a policy refusal without issuing an administrative write', async () => {
		const f = fixture()
		f.capability.read.mockReturnValue({ allowed: false })
		f.actor.start()
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'denied', settlement: 'notStarted' })
		expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.transactions.commit).not.toHaveBeenCalled()
	})
	it('drains late admission after cancellation and preserves shutdown priority', async () => {
		const f = fixture()
		const pending = Promise.withResolvers<InvitationAuthorityAdmission<Transaction, Write>>()
		f.capability.admit.mockReturnValue(pending.promise)
		f.actor.start()
		await waitFor(f.actor, (s) => s.matches({ active: { work: 'admitting' } }))
		f.actor.send({ type: 'CANCEL' })
		f.actor.send({ type: 'SHUTDOWN' })
		f.actor.send({ type: 'CANCEL' })
		expect(f.actor.getSnapshot().status).toBe('active')
		pending.resolve(f.admission)
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'closed', settlement: 'notStarted' })
		expect(f.transactions.open).not.toHaveBeenCalled()
	})
	it('holds shutdown until the issued write is authority-confirmed', async () => {
		const f = fixture()
		const pending = Promise.withResolvers<void>()
		f.transactions.confirm.mockReturnValue(pending.promise)
		f.actor.start()
		await vi.waitFor(() => expect(f.transactions.confirm).toHaveBeenCalledOnce())
		f.actor.send({ type: 'SHUTDOWN' })
		expect(f.actor.getSnapshot().status).toBe('active')
		pending.resolve()
		expect(await toPromise(f.actor)).toMatchObject({ outcome: 'closed', settlement: 'confirmed' })
		expect(f.transactions.rollback).not.toHaveBeenCalled()
		expect(f.transactions.retainDetached).not.toHaveBeenCalled()
	})
	it('reports unknown confirmation without serializing native custody or a raw error', async () => {
		const f = fixture()
		f.transactions.confirm.mockRejectedValue(new Error('private native diagnostic'))
		f.actor.start()
		const result = await toPromise(f.actor)
		expect(result).toEqual({
			operationId: 'operation',
			workspaceId: 'workspace',
			outcome: 'failed',
			settlement: 'unknown'
		})
		expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
		expect(f.transactions.commit).toHaveBeenCalledOnce()
		expect(JSON.stringify(result)).not.toContain('private native diagnostic')
	})
})
