import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { z } from 'zod'
import { normalizeTagName, isValidTagName } from 'delightful-tags'
const tagNameText = z.string().transform(normalizeTagName).pipe(z.string().min(1))

export const appTagSchema = z.strictObject({
	organizationId: z.uuid(),
	catalogAccountId: z.uuid().nullable().default(null),
	name: tagNameText,
	kind: z.enum([EXPENSE, INCOME]),
	categoryId: z.uuid().nullable().default(null),
	archivedAt: z.date().nullable().default(null)
})

export const tagFormSchema = appTagSchema
	.pick({ name: true, kind: true, categoryId: true })
	.extend({ name: z.string().refine(isValidTagName).transform(normalizeTagName) })
	.extend({
		catalogAccountId: z
			.union([z.literal('').transform(() => null), z.uuid().nullable()])
			.optional(),
		categoryId: z.union([z.literal('').transform(() => null), appTagSchema.shape.categoryId])
	})
	.strip()

export const tagArchiveSchema = appTagSchema
	.pick({ organizationId: true })
	.extend({
		tagId: z.uuid(),
		action: z.enum(['archive', 'restore', 'rename', 'delete']).default('archive'),
		name: z.string().refine(isValidTagName).transform(normalizeTagName).optional()
	})
	.refine((value) => value.action !== 'rename' || value.name !== undefined)
