import { z } from 'zod'
import { decodeResumePosition } from './schema.js'
const resumeObservationSchema = z.string().transform((key, context) => {
	try {
		return { key, position: decodeResumePosition(JSON.parse(key)) }
	} catch {
		context.addIssue({ code: 'custom', message: 'Invalid stored resume position' })
		return z.NEVER
	}
})
export const resumeObservationsSchema = z.array(resumeObservationSchema).transform((candidates) => {
	candidates.sort(
		(a, b) =>
			a.position.interactedAt.getTime() - b.position.interactedAt.getTime() ||
			(a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
	)
	return candidates.at(-1)?.position ?? null
})
