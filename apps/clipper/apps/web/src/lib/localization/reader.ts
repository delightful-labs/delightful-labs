import { t } from './index.js'
export function readingProgressText(value: number): string {
	const percent = new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(value * 100)
	return t('reader.progress', { percent })
}
