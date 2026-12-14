// Owner-scoped data is loaded by the client runtime, never by a server load function.
export const prerender = false

import { t } from '../../../lib/localization/index.js'
export function load() {
	return { readerHeading: t('reader.heading') }
}
