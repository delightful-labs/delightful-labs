import { z } from 'zod'

export const workerAuthMessage = z.strictObject({
	text: z.string(),
	variant: z.enum(['info', 'loading', 'error'])
})
export type FinanceAuthMessage = z.infer<typeof workerAuthMessage>
export const workerAuthView = z.strictObject({
	canBegin: z.boolean(),
	busy: z.boolean(),
	confirmationRequired: z.boolean(),
	canRetryNavigation: z.boolean(),
	canSignOut: z.boolean(),
	signOutBusy: z.boolean(),
	message: workerAuthMessage.optional(),
	signOutMessage: workerAuthMessage.optional()
})
