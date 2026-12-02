export function bookHref(id: string, chapter?: string, fragment?: string) {
	const query = new URLSearchParams()
	if (chapter) query.set('chapter', chapter)
	return `/books/${encodeURIComponent(id)}${query.size ? `?${query}` : ''}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`
}
