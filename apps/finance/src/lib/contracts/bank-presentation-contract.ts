import type { SyncLogOutput } from './bank-sync-log.js'
import type { Account, SyncAttempt, SyncAccountResult } from '../queries.js'
import type { Connection } from '../machines/bank-sync/types.js'
export type BankSetupView =
	| 'creating'
	| 'test-encryption'
	| 'encrypting'
	| 'test-decryption'
	| 'verifying'
	| 'save'
	| 'saving'
import type { z } from 'zod'
import type { bankMessage, workerBankSetupPanel } from './worker-banks.js'
export type BankSetupPanel = z.output<typeof workerBankSetupPanel>
export type BankMessage = z.output<typeof bankMessage>
export type BankStatus = BankMessage & { offlineHidden?: boolean }
export type LastSync = {
	time: Date
	outcomeKey: 'bank.succeeded' | 'bank.partial' | 'bank.failed'
	imported: number
	existing: number
	omitted: number
}

export type ProviderAccountView = {
	id: string
	name: string
	currency: string
	mapping: { kind: 'linked'; account: Account } | { kind: 'broken' } | { kind: 'unmapped' }
	selectedAccountId: string
	availableAccounts: readonly Account[]
	showExisting: boolean
	addAccountLabel: string
	linkedLabel: string | null
}
export type BankPresentation = {
	logging?: SyncLogOutput | undefined
	mode:
		| { kind: 'restricted' }
		| { kind: 'setup'; step: number; stage: BankSetupView | null; panel: BankSetupPanel | null }
		| { kind: 'connected'; recovery: 'available' }
	activity: { kind: 'idle' } | { kind: 'working'; indicator: 'provider' | 'general' }
	status: BankStatus | undefined
	history: (Omit<LastSync, 'outcomeKey'> & { text: string }) | undefined
	providerAccounts: readonly ProviderAccountView[]
}

export type BankLogPresentation = {
	connections: readonly (Pick<Connection, 'id' | 'ownerId' | 'claimedAt'> & {
		status: BankMessage
	})[]
	attempts: readonly (Omit<SyncAttempt, 'outcome' | 'importSettlement' | 'failureCode'> & {
		outcome: BankMessage
		importSettlement: BankMessage
		failure: BankMessage | undefined
	})[]
	accounts: readonly (Omit<SyncAccountResult, 'outcome' | 'failureCode'> & {
		outcome: BankMessage
		failure: BankMessage | undefined
	})[]
}
