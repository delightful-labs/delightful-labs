import { t, noun, action } from './index.js'

export function annotationLabels() {
	return {
		leave: t('status.leave_warning'),
		highlights: noun('highlight', 2),
		highlight: noun('highlight'),
		addHighlight: action('add', 'highlight'),
		addNote: action('add', 'note'),
		preview: t('publication.preview_action'),
		unavailable: t('status.unavailable_subject', { subject: noun('highlight') }),
		removeHighlight: t('actions.remove_name', { name: noun('highlight') }),
		note: noun('note'),
		removeNote: t('actions.remove_name', { name: noun('note') }),
		conflict: t('errors.conflict', { subject: noun('note') }),
		keep: t('notes.keep_text')
	}
}
export type AnnotationLabels = ReturnType<typeof annotationLabels>
