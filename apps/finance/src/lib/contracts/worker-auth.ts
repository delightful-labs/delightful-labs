import { workflowMessage } from 'delightful-local-first/feedback'
import { z } from 'zod'

export const workerAuthMessage = workflowMessage
export type FinanceAuthMessage = z.infer<typeof workerAuthMessage>
export const workerAuthView = z.strictObject({
	canBegin: z.boolean(),
	busy: z.boolean(),
	confirmationRequired: z.boolean(),
	canRetryNavigation: z.boolean(),
	canSignOut: z.boolean(),
	signOutRequiresRecovery: z.boolean(),
	signOutBusy: z.boolean(),
	message: workerAuthMessage.optional(),
	signOutMessage: workerAuthMessage.optional()
})
