export const ssr = false

import { action, noun, t } from '../lib/localization/index.js'
export function load() {
	return {
		shell: {
			reload: action('reload', 'page'),
			title: t('app.title'),
			skip: t('navigation.skip_to_main_content'),
			account: noun('account'),
			closeAccount: action('close', 'account'),
			showAccount: action('show', 'account'),
			library: t('library.heading'),
			articles: t('library.all_articles')
		}
	}
}
