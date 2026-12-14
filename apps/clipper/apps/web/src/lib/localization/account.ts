import { t, action } from './index.js'

export function accountLabels() {
	return {
		title: t('app.title'),
		reload: action('reload', 'page'),
		retry: t('actions.retry'),
		handle: t('account.atproto.handle_label'),
		signIn: t('account.atproto.sign_in'),
		create: action('create', 'account'),
		phrase: t('account.recovery.phrase_label'),
		restore: action('restore', 'account'),
		signOut: t('actions.sign_out')
	}
}
