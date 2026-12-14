import { readingProgressText } from '../../localization/reader.js'
import { accountLabels } from '../../localization/account.js'
import { prepareLibraryView } from '../../localization/library.js'
import { readingProgressSchema, documentReadingProgress } from '../../reader/schema.js'
import { selectAtprotoView } from '../../machines/runtime/atproto.js'
import type { LibraryArticle } from '../../contracts/articles.js'
import type { SnapshotFrom } from 'xstate'
import { selectIdentityCommandScope, type workerHostMachine } from './host-machine.js'
import { selectApplicationView } from '../../machines/runtime/application-readiness.js'
import { selectLibraryView } from '../../machines/capture/library.js'
import { selectTagFormView } from '../../machines/capture/tag-form.js'
import { normalizedSource } from '../../capture/source.js'
import { selectBookReaderView } from '../../epub/reader-machine.js'
function rowView({ tagVocabulary: _vocabulary, ...row }: LibraryArticle) {
	return row
}
const readerRevisions = new WeakMap<object, string>()
function readerRevision(reader: object | undefined) {
	if (!reader) return ''
	const existing = readerRevisions.get(reader)
	if (existing) return existing
	const revision = crypto.randomUUID()
	readerRevisions.set(reader, revision)
	return revision
}
function projectBookProgress(
	book: ReturnType<typeof selectBookReaderView>,
	readings: Parameters<typeof documentReadingProgress>[1]
) {
	if (book.kind !== 'available') return book
	const progress = documentReadingProgress(book.content.book, readings)
	return { ...book, progress, progressText: readingProgressText(progress) }
}
/** Only explicit render projections cross the channel. SDK/actor contexts never do. */
function projectRuntimePayload(snapshot: SnapshotFrom<typeof workerHostMachine>) {
	const application = snapshot.children.application?.getSnapshot()
	const library = snapshot.context.library?.getSnapshot()
	const view = prepareLibraryView(selectLibraryView(library, true, snapshot.context.limit))
	const rows = view.rows.map(rowView)
	const context = library?.context
	const book = selectBookReaderView(library?.children.bookReader?.getSnapshot())
	const bookReader = projectBookProgress(book, view.readerExperience.progress)
	const tagArticle = context?.rows.find((row) => row.id === snapshot.context.tagArticleId)
	const content = context?.reader
	const currentDocument = content?.kind === 'available' ? content.document : undefined
	const currentProgress = currentDocument
		? documentReadingProgress(currentDocument, view.readerExperience.progress)
		: undefined
	const reader =
		content?.kind === 'available'
			? {
					kind: content.kind,
					progress: readingProgressSchema.parse(currentProgress),
					document: {
						id: content.document.id,
						title: content.attachment.title
					},
					text: content.text,
					asset: content.asset
				}
			: content
	const article = context?.rows.find((row) => row.id === context.readerId)
	let sourceUrl: string | undefined
	try {
		if (content?.kind === 'available' && content.source)
			sourceUrl = normalizedSource(content.source.resolvedUrl)
	} catch {
		/* rejected sources do not become links */
	}
	const { ids: _ids, ...search } = view.search
	const { positions: _positions, progress: _progress, ...experience } = view.readerExperience

	return {
		scope: snapshot.context.scope,
		accountScope: selectIdentityCommandScope(snapshot),
		account: { ...selectApplicationView(application, true), labels: accountLabels() },
		oauth: selectAtprotoView(snapshot.children.oauth?.getSnapshot()),
		library: snapshot.context.library
			? {
					scope: snapshot.context.scope,
					accountScope: selectIdentityCommandScope(snapshot),
					rows,
					total: view.total,
					hasMore: rows.length < view.total,
					listMessage: view.listMessage,
					view: {
						...view,
						rows,
						readable: Object.fromEntries(
							rows.map((row) => [row.id, view.readable[row.id] === true])
						),
						search,
						readerExperience: {
							...experience
						}
					},
					filters: {
						query: context?.query ?? '',
						view: context?.view ?? 'all',
						favorites: context?.favorites ?? false,
						selectedTags: context?.selectedTags ?? []
					},
					canAdd: library?.can({ type: 'ADD', url: '' }) === true,
					bookReader,
					bookRevision: readerRevision(
						bookReader.kind === 'available' ? bookReader.content : undefined
					),
					readerId: context?.readerId ?? '',
					reader,
					// Progress changes independently of the immutable reader payload revision.
					readerProgress: currentProgress,
					readerProgressText:
						currentProgress === undefined ? undefined : readingProgressText(currentProgress),
					readerRevision: readerRevision(content),
					tagArticle: tagArticle ? rowView(tagArticle) : undefined,
					article: article
						? { id: article.id, trashed: article.trashed, status: article.status }
						: undefined,
					sourceUrl,
					tagForm: selectTagFormView(snapshot.context.tagForm?.getSnapshot())
				}
			: undefined,
		worker: { windowPresent: typeof window !== 'undefined' }
	}
}
export type RuntimeView = ReturnType<typeof projectRuntimePayload> & { type: 'VIEW' }
export function projectRuntime(snapshot: SnapshotFrom<typeof workerHostMachine>): RuntimeView {
	return { type: 'VIEW', ...projectRuntimePayload(snapshot) }
}
export type LibraryRender = NonNullable<RuntimeView['library']>
