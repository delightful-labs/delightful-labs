import { createTagInputFeedbackMachine } from 'delightful-ui'
import { action, noun, t } from '../../localization/index.js'
export function createArticleTagFeedback() {
	return createTagInputFeedbackMachine({
		label: () => noun('tag', 2),
		add: () => action('add', 'tag'),
		selected: () => noun('tag', 2),
		invalid: () => t('forms.enter_subject', { subject: noun('tag') }),
		remove: (name) => t('actions.remove_name', { name }),
		added: (name) => t('status.selected_subject_name', { subject: noun('tag'), name }),
		removed: (name) => t('status.removed_subject_name', { subject: noun('tag'), name }),
		duplicate: (name) => t('errors.already_selected_subject_name', { subject: noun('tag'), name })
	})
}
