import type { ActorLogic, ActorInstance, Snapshot } from 'xstate'
import type { DomainTransactionResult } from 'delightful-local-first/transactions/contracts'
import type { ReaderChange, ReaderDocumentState } from '../reader/schema.js'
import type { ReaderPreferences } from '../reader/preferences.js'
import type { SyncReceipt } from './storage.js'
export type ReaderStageResult<Draft = ReaderChange> = DomainTransactionResult<Draft, SyncReceipt>
export type ReaderStage<S extends Snapshot<ReaderStageResult> = Snapshot<ReaderStageResult>> =
	ActorLogic<
		S,
		{ type: 'SHUTDOWN' | 'CANCEL' },
		{
			attempt: {
				operationId: string
				draft: ReaderChange
			}
		}
	>
export type ReaderStageRef<Draft = ReaderChange> = ActorInstance<
	Snapshot<ReaderStageResult<Draft>>,
	{ type: 'SHUTDOWN' | 'CANCEL' }
>
export type ReaderStageSpawner = import('../machines/children.js').ChildSpawner
export type ReaderCapability = {
	isCurrent: () => boolean
	subscribe: (next: (preferences: ReaderPreferences) => void, error: () => void) => () => void
	subscribeDocuments: (next: (rows: ReaderDocumentState[]) => void, error: () => void) => () => void
	spawnWrite: (
		spawn: ReaderStageSpawner,
		change: ReaderChange,
		operationId: string
	) => ReaderStageRef
}
