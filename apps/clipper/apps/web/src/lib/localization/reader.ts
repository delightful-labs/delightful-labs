import { t, action, noun } from './index.js'

export function readerControlLabels() {
	return {
		imageGet: action('get', 'image'),
		retry: t('actions.retry'),
		heading: t('reader.heading'),
		controls: t('reader.controls'),
		showControls: t('reader.show_controls'),
		focus: t('reader.focus_mode'),
		library: action('open', 'library'),
		original: action('open', 'original'),
		contents: t('reader.contents'),
		close: t('actions.close'),
		theme: t('reader.theme'),
		light: t('reader.light'),
		dark: t('reader.dark'),
		system: t('reader.system'),
		fontFamily: t('reader.font_family'),
		serif: t('reader.serif'),
		sans: t('reader.sans_serif'),
		fontSize: t('reader.font_size'),
		spacing: t('reader.line_spacing'),
		width: t('reader.reading_width'),
		note: noun('note'),
		openNote: action('open', 'note'),
		restore: action('restore', 'article'),
		archive: t('library.views.archive'),
		book: noun('book'),
		chapters: noun('chapter', 2),
		previousChapter: action('previous', 'chapter'),
		nextChapter: action('next', 'chapter')
	}
}
export type ReaderControlLabels = ReturnType<typeof readerControlLabels>
export function readingProgressText(value: number): string {
	const percent = new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(value * 100)
	return t('reader.progress', { percent })
}
