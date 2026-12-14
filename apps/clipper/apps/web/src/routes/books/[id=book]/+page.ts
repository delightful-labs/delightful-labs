// Account-scoped book content is read by the application Worker.
export const prerender = false

import { noun } from '../../../lib/localization/index.js'
export function load() {
	return { bookHeading: noun('book') }
}
