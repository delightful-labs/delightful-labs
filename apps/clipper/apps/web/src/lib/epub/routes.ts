import { isUuid } from '../validation/values.js'

export function isBookPath(path: string) {
	const parts = path.split('/')
	return parts.length === 3 && parts[1] === 'books' && isUuid(parts[2] ?? '')
}

export function bookHref(id: string, chapter?: string, fragment?: string) {
	const query = new URLSearchParams()
	if (chapter) query.set('chapter', chapter)
	return `/books/${encodeURIComponent(id)}${query.size ? `?${query}` : ''}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`
}
