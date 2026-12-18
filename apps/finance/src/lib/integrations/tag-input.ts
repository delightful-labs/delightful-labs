import { createTagInputFeedbackMachine } from 'delightful-ui'
import { m } from '../paraglide/messages.js'
export function createTransactionTagFeedback() {
	return createTagInputFeedbackMachine({
		invalid: () => m['forms.enter_subject']({ subject: m['nouns.tag']({ count: 1 }) }),
		added: (name) =>
			m['status.selected_subject_name']({ subject: m['nouns.tag']({ count: 1 }), name }),
		removed: (name) =>
			m['status.removed_subject_name']({ subject: m['nouns.tag']({ count: 1 }), name }),
		duplicate: (name) =>
			m['errors.already_selected_subject_name']({ subject: m['nouns.tag']({ count: 1 }), name })
	})
}
