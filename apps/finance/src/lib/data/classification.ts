import { newTag } from 'delightful-tags'
import type { Db } from 'jazz-tools'
import { app, type Category } from '../queries.js'
import { appCategorySchema } from '../validation/categories.js'
import { appTagSchema } from '../validation/tags.js'

export function createCategory(
	db: Pick<Db, 'insert'>,
	organizationId: string,
	name: string,
	kind: Category['kind']
) {
	const category = appCategorySchema.parse({ organizationId, name, kind })
	return db.insert(app.categories, category).wait({ tier: 'local' })
}

export function archiveCategory(db: Pick<Db, 'update'>, categoryId: Category['id']) {
	return db.update(app.categories, categoryId, { archivedAt: new Date() }).wait({ tier: 'local' })
}

export function createTag(
	db: Pick<Db, 'insert'>,
	organizationId: string,
	name: string,
	kind: Category['kind'],
	categoryId: string | null
) {
	const created = newTag(name)
	if (!created) throw new Error('Invalid tag name')
	const tag = appTagSchema.parse({ organizationId, name: created.name, kind, categoryId })
	return db.insert(app.tags, tag, { id: created.id }).wait({ tier: 'local' })
}
