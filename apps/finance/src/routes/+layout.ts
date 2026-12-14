// Page shells contain no financial data; Jazz loads that only in the browser.
export const prerender = true

import { m } from '#lib/paraglide/messages.js'
/** Public static bootstrap text is available before the application worker starts. */
export function load() {
	return {
		bootstrap: {
			appName: m['app.name'](),
			skip: m['navigation.skip_to_main_content'](),
			failed: m['database.start_error'](),
			sessionFailed: m['login.session_error'](),
			login: m['navigation.login'](),
			starting: m['database.starting'](),
			retry: m['actions.retry'](),
			back: m['actions.back_to_subject']({ subject: m['navigation.overview']() }),
			errors: {
				notFound: {
					title: m['errors.not_found_title'](),
					description: m['errors.not_found_description']()
				},
				unexpected: {
					title: m['errors.unexpected_title'](),
					description: m['errors.unexpected_description']()
				}
			}
		}
	}
}
