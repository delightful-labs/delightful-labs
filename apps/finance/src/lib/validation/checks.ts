import { z } from 'zod'
import { dateOnlyText } from './values.js'

export const checkNumberText = z.string().trim().min(1)
export const checkDateText = dateOnlyText

export const appCheckSchema = z.strictObject({
	organizationId: z.uuid(),
	// Authorization scope also applies while the check is detached.
	accountId: z.uuid(),
	checkNumber: checkNumberText,
	checkDate: checkDateText,
	payerName: z.string().optional(),
	bankName: z.string().optional(),
	memoOnCheck: z.string().optional()
})

export const checkValuesSchema = appCheckSchema.omit({ organizationId: true, accountId: true })
export const checkFormSchema = checkValuesSchema.strip()
