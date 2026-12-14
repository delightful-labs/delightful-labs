import { m } from '../paraglide/messages.js'
import type {
	WorkerTransferControlLabels,
	WorkerSingleDeleteView
} from '../contracts/worker-transfers.js'

export function transferControlText(): WorkerTransferControlLabels {
	return {
		heading: m['transfers.suggestions_heading'](),
		linked: m['labels.linked_name']({ name: m['nouns.transfer']({ count: 1 }) }),
		openTransaction: m['actions.open_subject']({
			subject: m['nouns.transaction']({ count: 1 })
		}),
		unlink: m['actions.unlink_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
		readOnly: m['forms.read_only'](),
		saveFailed: m['errors.save_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
		conflict: m['transfers.conflict_notice'](),
		empty: m['labels.no_subjects_yet']({ subjects: m['nouns.transaction']({ count: 2 }) }),
		select: m['actions.select_subject']({ subject: m['nouns.transaction']({ count: 1 }) }),
		unavailableAccount: m['status.unavailable_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		link: m['actions.link_existing_subject']({ subject: m['nouns.transaction']({ count: 1 }) }),
		deleteBoth: m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 2 }) }),
		deleteSelected: m['actions.delete_subject']({
			subject: m['nouns.transaction']({ count: 1 })
		}),
		deleteBothEffect: m['transfers.delete_effect_both'](),
		deleteSelectedEffect: m['transfers.delete_effect_selected'](),
		cancel: m['actions.cancel']()
	}
}
export function transactionDeleteText(): NonNullable<WorkerSingleDeleteView['labels']> {
	return {
		delete: m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) }),
		cancel: m['actions.cancel']()
	}
}
