import { z } from 'zod'

export const accountArchiveFeedback = z.strictObject({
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
	text: z.string(),
	variant: z.enum(['success', 'error'])
})
export type AccountArchiveFeedback = z.infer<typeof accountArchiveFeedback>
