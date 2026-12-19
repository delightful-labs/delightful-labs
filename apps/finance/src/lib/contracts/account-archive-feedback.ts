import { workflowMessage } from 'delightful-local-first/feedback'
import { z } from 'zod'

export const accountArchiveFeedback = workflowMessage.extend({
	outcome: z.enum([
		'succeeded',
		'invalid',
		'denied',
		'unavailable',
		'failed',
		'scopeChanged',
		'cancelled',
		'closed'
	]),
	settlement: z.enum(['notStarted', 'locallyPersisted', 'rejected', 'unknown']),
	name: z.string(),
	variant: workflowMessage.shape.variant.extract(['success', 'error'])
})
export type AccountArchiveFeedback = z.infer<typeof accountArchiveFeedback>
