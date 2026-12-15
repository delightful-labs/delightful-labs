import { m } from '../paraglide/messages.js'

export function classificationSubject(kind: 'category' | 'tag', count = 1): string {
	if (kind === 'category') return m['nouns.category']({ count })
	return m['nouns.tag']({ count })
}
