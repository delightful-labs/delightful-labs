import { newTag } from 'delightful-tags'
import type { Db } from 'jazz-tools'
import { app, type Category } from '../queries.js'
import { appCategorySchema, categoryArchiveSchema } from '../validation/categories.js'
import type { z } from 'zod'
import { appTagSchema } from '../validation/tags.js'

export function createCategory(
	db: Pick<Db, 'transaction'>,
	organizationId: string,
	name: string,
	kind: Category['kind'],
	accountId: string | null = null
) {
	const category = appCategorySchema.parse({ organizationId, name, kind })
	const initialAvailabilityId = accountId === null ? null : crypto.randomUUID()
	return db
		.transaction((tx) => {
			const row = tx.insert(app.categories, {
				...category,
				systemPurpose: category.systemPurpose ?? null,
				initialAvailabilityId
			})
			if (accountId !== null && initialAvailabilityId !== null)
				tx.insert(
					app.accountCategories,
					{ organizationId, accountId, categoryId: row.id },
					{ id: initialAvailabilityId }
				)
			return row
		})
		.then((write) => write.wait({ tier: 'local' }))
}

export function archiveCategory(db: Pick<Db, 'update'>, categoryId: Category['id']) {
	return db.update(app.categories, categoryId, { archivedAt: new Date() }).wait({ tier: 'local' })
}

function categoryChanges(values: z.output<typeof categoryArchiveSchema>) {
	if (values.action === 'rename') return { name: appCategorySchema.shape.name.parse(values.name) }
	if (values.action === 'restore') return { archivedAt: null }
	return { archivedAt: new Date() }
}

/** One already-selected native update. Retiring a category preserves historical references. */
export function manageCategory(
	db: Pick<Db, 'update'>,
	id: string,
	values: z.output<typeof categoryArchiveSchema>
) {
	return db.update(app.categories, id, categoryChanges(values)).wait({ tier: 'local' })
}

export function createTag(
	db: Pick<Db, 'transaction'>,
	organizationId: string,
	name: string,
	kind: Category['kind'],
	categoryId: string | null,
	accountId: string | null = null
) {
	const created = newTag(name)
	if (!created) throw new Error('Invalid tag name')
	const tag = appTagSchema.parse({
		organizationId,
		name: created.name,
		kind,
		categoryId
	})
	const initialAvailabilityId = accountId === null ? null : crypto.randomUUID()
	return db
		.transaction((tx) => {
			const row = tx.insert(app.tags, { ...tag, initialAvailabilityId }, { id: created.id })
			if (accountId !== null && initialAvailabilityId !== null)
				tx.insert(
					app.accountTags,
					{ organizationId, accountId, tagId: row.id },
					{ id: initialAvailabilityId }
				)
			return row
		})
		.then((write) => write.wait({ tier: 'local' }))
}
