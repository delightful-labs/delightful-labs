import { m } from '../paraglide/messages.js'
import type {
	BankControlLabels,
	BankLogPresentation
} from '../contracts/bank-presentation-contract.js'

export function bankControlText(): BankControlLabels {
	return {
		setupOffline: m['bank.setup_offline'](),
		setupProgress: m['bank.setup_progress'](),
		stepCompleted: m['bank.step_completed'](),
		stepUpcoming: m['bank.step_upcoming'](),
		passkeyHelp: m['bank.passkey_help'](),
		cancel: m['actions.cancel'](),
		token: m['bank.token'](),
		createPasskey: m['actions.create_subject']({ subject: m['nouns.passkey']({ count: 1 }) }),
		manualOnly: m['bank.manual_only'](),
		logResultFailed: m['bank.log_result_failed'](),
		restricted: m['bank.restricted'](),
		discoverAccounts: m['actions.discover_subject']({
			subject: m['nouns.account']({ count: 2 })
		}),
		reconnectAccounts: m['bank.reconnect_existing_accounts'](),
		mappingFailed: m['bank.mapping_failure'](),
		linkAccount: m['actions.link_existing_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		selectAccount: m['actions.select_existing_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		sync: m['bank.sync'](),
		disconnect: m['actions.disconnect_subject']({ subject: m['bank.title']() }),
		syncOffline: m['bank.sync_offline'](),
		lostPasskey: m['bank.lost_passkey'](),
		recovery: m['bank.recovery']()
	}
}

export function bankHistoryText(): BankLogPresentation['labels'] {
	return {
		unspecified: m['labels.unspecified'](),
		unavailable: m['developer.unavailable'](),
		imported: m['actions.imported'](),
		existing: m['actions.existing'](),
		omitted: m['actions.omitted'](),
		description: m['labels.description'](),
		heading: m['bank.log_title'](),
		bank: m['bank.title'](),
		empty: m['labels.no_subjects_yet']({ subjects: m['bank.log_title']() }),
		start: m['labels.start_subject']({ subject: m['nouns.date']({ count: 1 }) }),
		end: m['labels.end_subject']({ subject: m['nouns.date']({ count: 1 }) }),
		createdBy: m['transactions.created_by'](),
		status: m['labels.status_subject']({ subject: m['bank.title']() }),
		more: m['labels.more_subjects']({ subjects: m['bank.log_title']() })
	}
}

export function bankSetupSteps() {
	return [
		{ id: 'token', label: m['bank.step_token']() },
		{
			id: 'create',
			label: m['actions.create_subject']({ subject: m['nouns.passkey']({ count: 1 }) })
		},
		{ id: 'encrypt', label: m['bank.step_encrypt']() },
		{ id: 'verify', label: m['bank.step_verify']() },
		{ id: 'connect', label: m['bank.step_connect']() }
	]
}
