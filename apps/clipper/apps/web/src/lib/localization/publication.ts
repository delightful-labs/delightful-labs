import { noun, t } from './index.js'

export function previewLabels() {
	return {
		heading: t('publication.preview_heading'),
		account: t('publication.account'),
		url: t('capture.url_label'),
		note: noun('note'),
		publish: t('publication.publish'),
		unpublish: t('publication.unpublish'),
		signIn: t('account.atproto.sign_in'),
		close: t('actions.close'),
		retry: t('actions.retry')
	}
}
