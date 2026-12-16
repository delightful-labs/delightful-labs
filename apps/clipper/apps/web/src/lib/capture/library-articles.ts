import type { LibraryDocument, LibraryArticle } from '../contracts/articles.js'
import { makeExcerpt } from './excerpt.js'
export function projectLibraryArticles(documents: LibraryDocument[]): LibraryArticle[] {
	return documents
		.map((document) => {
			const excerpt = document.attachment
				? makeExcerpt(
						document.attachment.excerpt?.trim()
							? document.attachment.excerpt
							: document.attachment.text,
						document.attachment.title
					)
				: ''
			return {
				id: document.id,
				title:
					document.epub?.metadata.title ?? document.attachment?.title ?? document.sourceUrl ?? '',
				...(document.epub ? { contentKind: 'epub' } : {}),
				readingProgress: document.readingProgress,
				status: document.status,
				favorite: document.favorite,
				trashed: document.trashed,
				...(excerpt ? { excerpt } : {}),
				url: document.sourceUrl,
				readable: document.attachment !== null || document.epub !== null,
				createdAt: document.createdAt.toISOString(),
				failure: document.failure
			} satisfies LibraryArticle
		})
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
}
