import { defineParams } from '@sveltejs/kit/params'
import { isArticleId } from './lib/reader/routes.ts'
import { isUuid } from './lib/validation/values.ts'
export const params = defineParams({
	article: (value) => (isArticleId(value) ? value : undefined),
	book: (value) => (isUuid(value) ? value : undefined)
})
