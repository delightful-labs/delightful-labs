import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { z } from 'zod'
import { entityNameText } from './values.js'

export const appCategorySchema = z.strictObject({
	organizationId: z.uuid(),
	name: entityNameText,
	kind: z.enum([EXPENSE, INCOME]),
	isSystem: z.boolean().default(false),
	systemPurpose: z.literal('transfer').nullable().optional(),
	deleted: z.boolean().default(false),
	archivedAt: z.date().nullable().default(null)
})

export const categoryFormSchema = appCategorySchema
	.pick({ name: true, kind: true })
	.extend({
		accountId: z.union([z.literal('').transform(() => null), z.uuid().nullable()]).optional()
	})
	.strip()

export const categoryArchiveSchema = appCategorySchema
	.pick({ organizationId: true })
	.extend({
		categoryId: z.uuid(),
		action: z.enum(['archive', 'restore', 'rename']).optional(),
		name: entityNameText.optional()
	})
	.refine((values) => values.action !== 'rename' || values.name !== undefined)
