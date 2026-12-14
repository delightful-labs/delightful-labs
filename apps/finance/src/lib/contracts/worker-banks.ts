import { z } from 'zod'
import { workerCommandScope } from './worker-scope.js'
import { persistedAccountSchema } from '../validation/accounts.js'
import { syncAttemptSchema, syncAccountResultSchema } from '../validation/bank-sync-log.js'
export const bankMessage = z.strictObject({ text: z.string() })
const completion = z
	.strictObject({
		...syncAttemptSchema.shape,
		outcome: syncAttemptSchema.shape.outcome.exclude(['unfinished']),
		finishedAt: z.date()
	})
	.omit({ organizationId: true, connectionId: true, initiatedBy: true, startedAt: true })
const syncLogging = z.discriminatedUnion('kind', [
	z.strictObject({
		kind: z.literal('notStarted'),
		attemptId: z.uuid(),
		reason: z.enum(['invalidStart', 'startWriteFailed'])
	}),
	z.strictObject({ kind: z.literal('recorded'), attemptId: z.uuid(), result: completion }),
	z.strictObject({
		kind: z.literal('resultUnrecorded'),
		attemptId: z.uuid(),
		result: completion,
		reason: z.enum(['invalidResult', 'resultWriteFailed', 'accountWriteFailed'])
	})
])
export const workerBankLabels = z.record(
	z.enum([
		'setupOffline',
		'setupProgress',
		'stepCompleted',
		'stepUpcoming',
		'passkeyHelp',
		'cancel',
		'token',
		'createPasskey',
		'manualOnly',
		'logResultFailed',
		'restricted',
		'discoverAccounts',
		'reconnectAccounts',
		'mappingFailed',
		'linkAccount',
		'selectAccount',
		'sync',
		'disconnect',
		'syncOffline',
		'lostPasskey',
		'recovery'
	]),
	z.string()
)
export const workerBankSetupPanel = z.strictObject({
	title: z.string(),
	body: z.string(),
	busy: z.boolean(),
	action: z
		.strictObject({ kind: z.enum(['encrypt', 'verify', 'save']), label: z.string() })
		.optional()
})
export const workerBankPresentation = z
	.strictObject({
		labels: workerBankLabels.optional(),
		logging: syncLogging.optional(),
		mode: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('restricted') }),
			z.strictObject({
				kind: z.literal('setup'),
				step: z.number().int().nonnegative(),
				panel: workerBankSetupPanel.nullable(),
				stage: z
					.enum([
						'creating',
						'test-encryption',
						'encrypting',
						'test-decryption',
						'verifying',
						'save',
						'saving'
					])
					.nullable()
			}),
			z.strictObject({ kind: z.literal('connected'), recovery: z.literal('available') })
		]),
		activity: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('idle') }),
			z.strictObject({ kind: z.literal('working'), indicator: z.enum(['provider', 'general']) })
		]),
		status: bankMessage.optional(),
		steps: z
			.array(
				z.strictObject({
					id: z.string(),
					label: z.string(),
					status: z.enum(['completed', 'current', 'upcoming'])
				})
			)
			.default([]),
		history: z
			.strictObject({
				text: z.string(),
				time: z.date(),
				imported: z.number().int().nonnegative(),
				existing: z.number().int().nonnegative(),
				omitted: z.number().int().nonnegative()
			})
			.optional(),
		providerAccounts: z.array(
			z.object({
				id: z.string(),
				name: z.string(),
				currency: z.string(),
				mapping: z.discriminatedUnion('kind', [
					z.strictObject({ kind: z.literal('linked'), account: persistedAccountSchema }),
					z.strictObject({ kind: z.literal('broken') }),
					z.strictObject({ kind: z.literal('unmapped') })
				]),
				selectedAccountId: z.string(),
				availableAccounts: z.array(persistedAccountSchema),
				showExisting: z.boolean(),
				addAccountLabel: z.string(),
				linkedLabel: z.string().nullable()
			})
		)
	})
	.transform((view) => ({ ...view, status: view.status, history: view.history }))
export const workerBankCommand = z.discriminatedUnion('type', [
	z.strictObject({
		type: z.enum([
			'DISCOVER',
			'SYNC',
			'RECONNECT',
			'DISCONNECT',
			'TEST_ENCRYPTION',
			'VERIFY_DECRYPTION',
			'SAVE_CONNECTION',
			'CANCEL',
			'RESET'
		])
	}),
	z.strictObject({ type: z.literal('MAP'), providerId: z.string(), accountId: z.uuid() }),
	z.strictObject({ type: z.literal('CREATE_ACCOUNT'), providerId: z.string() })
])
export type WorkerBankCommand = z.output<typeof workerBankCommand>
/** Setup tokens go directly to the private bank actor, outside ordinary Root inspection. */
export const financeBankConnectRequest = workerCommandScope.extend({
	type: z.literal('BANK_CONNECT'),
	token: z.string()
})
export const workerBankLogLabels = z.record(
	z.enum([
		'unspecified',
		'unavailable',
		'imported',
		'existing',
		'omitted',
		'description',
		'heading',
		'bank',
		'empty',
		'start',
		'end',
		'createdBy',
		'status',
		'more'
	]),
	z.string()
)
export const workerBankHistory = z.strictObject({
	labels: workerBankLogLabels,
	connections: z.array(
		z.object({
			id: z.uuid(),
			ownerId: z.uuid().nullable(),
			claimedAt: z.date(),
			status: bankMessage
		})
	),
	connectionId: z.uuid().optional(),
	attempts: z.array(
		z
			.object({
				...syncAttemptSchema.shape,
				id: z.uuid(),
				outcome: bankMessage,
				importSettlement: bankMessage,
				failure: bankMessage.optional()
			})
			.omit({ failureCode: true })
			.transform((view) => ({ ...view, failure: view.failure }))
	),
	accounts: z.array(
		z
			.object({
				...syncAccountResultSchema.shape,
				id: z.uuid(),
				outcome: bankMessage,
				failure: bankMessage.optional()
			})
			.omit({ failureCode: true })
			.transform((view) => ({ ...view, failure: view.failure }))
	),
	profiles: z.array(z.strictObject({ userId: z.uuid(), displayName: z.string().nullable() })),
	hasEarlier: z.boolean(),
	loading: z.boolean(),
	failed: z.boolean()
})
export type WorkerBankHistory = z.output<typeof workerBankHistory>
export const workerBankView = z.strictObject({
	view: workerBankPresentation,
	canSync: z.boolean(),
	continueOnNavigation: z.boolean(),
	offline: z.boolean(),
	history: workerBankHistory.nullable()
})

export const workerBankHistoryCommand = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('SELECT'), connectionId: z.uuid() }),
	z.strictObject({ type: z.literal('EARLIER') })
])
export type WorkerBankHistoryCommand = z.output<typeof workerBankHistoryCommand>
