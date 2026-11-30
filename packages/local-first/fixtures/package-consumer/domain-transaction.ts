import { createActor, setup, toPromise, types, type ActorRefFrom } from 'xstate'
import { createDomainTransaction } from 'delightful-local-first/transactions/workflow'
import type { TransactionDomainInput } from 'delightful-local-first/transactions/contracts'

type Draft = { name: string }
type Resource = { writes: string[] }
type Receipt = { id: string }
type Input = TransactionDomainInput<Draft, Resource>
const resource: Resource = { writes: [] }
const receipt: Receipt = { id: 'receipt' }
const domain = setup({
	schemas: {
		context: types<Input>(),
		input: types<Input>(),
		output: types<Receipt>(),
		events: { STAGE: types() },
		internalEvents: { STAGED: types() }
	}
}).createMachine({
	context: ({ input }) => input,
	initial: 'ready',
	output: () => receipt,
	states: {
		ready: {
			entry: ({ context }, enq) =>
				enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } }),
			on: { STAGE: { target: 'staging' } }
		},
		staging: {
			entry: ({ context, self }, enq) => {
				enq(() => {
					context.resource.writes.push(context.attempt.draft.name)
				})
				enq.sendTo(self, { type: 'STAGED' })
			},
			on: { STAGED: { target: 'done' } }
		},
		done: { type: 'final' }
	}
})
const actor = createActor(
	createDomainTransaction<Draft, Resource, object, Receipt>(
		(spawn, input) => spawn(domain, { input }),
		{
			open: () => resource,
			commit: () => ({}),
			persistLocal: () => {},
			rollback: () => true,
			retainDetached: () => {
				throw new Error('Unexpected custody')
			}
		}
	),
	{
		input: {
			attempt: {
				operationId: 'operation',
				workspaceId: 'workspace',
				membershipId: 'membership',
				draft: { name: 'consumer' }
			}
		}
	}
)
function checkDomainProtocol(child: ActorRefFrom<typeof domain>) {
	// @ts-expect-error Staging acknowledgement is private to the child.
	child.send({ type: 'STAGED' })
}
void checkDomainProtocol
function checkPublicProtocol() {
	// @ts-expect-error Read/stage bridge requests are not public lifecycle commands.
	actor.send({ type: 'READ' })
	// @ts-expect-error Native mutation staging cannot bypass the domain controller.
	actor.send({ type: 'STAGE' })
}
void checkPublicProtocol
actor.start()
const result = await toPromise(actor)
if (
	result.outcome !== 'succeeded' ||
	result.settlement.kind !== 'locallyPersisted' ||
	result.settlement.workspace !== receipt ||
	resource.writes.join() !== 'consumer'
)
	throw new Error('Public domain transaction failed')

const metadataError = new Error('Packed observer metadata failure')
const observer = setup({
	schemas: {
		input: types<{ write: object }>(),
		output:
			types<import('delightful-local-first/transactions/contracts').TransactionWriteObservation>(),
		events: { CANCEL: types(), SHUTDOWN: types() }
	}
}).createMachine({
	initial: 'done',
	output: () => ({
		tracking: { kind: 'failed', error: metadataError },
		settlement: { kind: 'locallyPersisted' }
	}),
	states: { done: { type: 'final' } }
})
let fallbackCalls = 0
const observedResource: Resource = { writes: [] }
const observed = createActor(
	createDomainTransaction<Draft, Resource, object, Receipt>(
		(spawn, input) => spawn(domain, { input }),
		{
			open: () => observedResource,
			commit: () => ({}),
			persistLocal: () => {
				fallbackCalls += 1
			},
			rollback: () => true,
			retainDetached: () => {
				throw new Error('Unexpected observer custody')
			}
		},
		{ observeWrite: (spawn, input) => spawn(observer, { input }) }
	),
	{
		input: {
			attempt: {
				operationId: 'observer-operation',
				workspaceId: 'workspace',
				membershipId: 'membership',
				draft: { name: 'observed' }
			}
		}
	}
).start()
const observedResult = await toPromise(observed)
if (
	observedResult.outcome !== 'succeeded' ||
	observedResult.settlement.kind !== 'locallyPersisted' ||
	observedResult.observation?.error !== metadataError ||
	fallbackCalls !== 0 ||
	observedResource.writes.join() !== 'observed'
)
	throw new Error('Public owned write observation failed')
