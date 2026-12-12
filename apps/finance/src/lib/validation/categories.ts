import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { z } from 'zod'
import { entityNameText } from './values.js'

export const appCategorySchema = z.strictObject({
	organizationId: z.uuid(),
	catalogAccountId: z.uuid().nullable().default(null),
	name: entityNameText,
	kind: z.enum([EXPENSE, INCOME]),
	isSystem: z.boolean().default(false),
	deleted: z.boolean().default(false),
	archivedAt: z.date().nullable().default(null)
})

export const categoryFormSchema = appCategorySchema
	.pick({ name: true, kind: true })
	.extend({
		catalogAccountId: z.union([z.literal('').transform(() => null), z.uuid().nullable()]).optional()
	})
	.strip()

export const categoryArchiveSchema = appCategorySchema
	.pick({ organizationId: true })
	.extend({
		categoryId: z.uuid(),
		action: z.enum(['archive', 'restore', 'rename', 'delete']).optional(),
		name: entityNameText.optional()
	})
	.refine((values) => values.action !== 'rename' || values.name !== undefined)
