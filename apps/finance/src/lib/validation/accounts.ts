import { ACCOUNT_KIND } from '#lib/domain/account-kind.js'
import { ACCOUNT_CURRENCY } from '#lib/domain/account-currency.js'
import { z } from 'zod'
import { entityNameText } from './values.js'

export const accountCurrencySchema = z.enum(ACCOUNT_CURRENCY)
export const accountGrantAccessSchema = z.enum(['read', 'write'])
export const accountSharingBundleSchema = z.enum(['collaborator', 'collaboratorWithSettings'])
export type AccountSharingBundle = z.output<typeof accountSharingBundleSchema>
export type AccountCurrency = z.output<typeof accountCurrencySchema>

export const appAccountSchema = z.strictObject({
	organizationId: z.uuid(),
	name: entityNameText,
	kind: z.enum([ACCOUNT_KIND.CASH, ACCOUNT_KIND.BANK, ACCOUNT_KIND.CARD]),
	currency: accountCurrencySchema.default('USD'),
	archivedAt: z.date().nullable().default(null)
})
export const persistedAccountSchema = appAccountSchema.extend({ id: z.uuid() })

export const accountFormSchema = appAccountSchema
	.pick({ name: true, kind: true, currency: true })
	.strip()

export type AccountFormValues = z.output<typeof accountFormSchema>

export const accountRenameSchema = appAccountSchema
	.pick({ organizationId: true, name: true })
	.extend({ accountId: z.uuid() })

export const accountArchiveSchema = appAccountSchema
	.pick({ organizationId: true })
	.extend({ accountId: z.uuid() })
