import { createTagInputFeedbackMachine } from 'delightful-ui'
import { noun, t } from '../localization/index.js'
export function createArticleTagFeedback() {
	return createTagInputFeedbackMachine({
		invalid: () => t('forms.enter_subject', { subject: noun('tag') }),
		added: (name) => t('status.selected_subject_name', { subject: noun('tag'), name }),
		removed: (name) => t('status.removed_subject_name', { subject: noun('tag'), name }),
		duplicate: (name) => t('errors.already_selected_subject_name', { subject: noun('tag'), name })
	})
}
