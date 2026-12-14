import { z } from 'zod'

export const workerAuthMessage = z.strictObject({
	text: z.string(),
	variant: z.enum(['info', 'loading', 'error'])
})
export type FinanceAuthMessage = z.infer<typeof workerAuthMessage>
export const workerAuthLabels = z.strictObject({
	title: z.string(),
	documentTitle: z.string(),
	handle: z.string(),
	signIn: z.string(),
	switchNotice: z.string(),
	continueSignIn: z.string(),
	cancel: z.string(),
	retry: z.string()
})
export type WorkerAuthLabels = z.output<typeof workerAuthLabels>
export const workerAuthView = z.strictObject({
	labels: workerAuthLabels.optional(),
	canBegin: z.boolean(),
	busy: z.boolean(),
	confirmationRequired: z.boolean(),
	canRetryNavigation: z.boolean(),
	canSignOut: z.boolean(),
	signOutBusy: z.boolean(),
	message: workerAuthMessage.optional(),
	signOutMessage: workerAuthMessage.optional()
})
