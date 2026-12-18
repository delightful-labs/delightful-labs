import { z } from 'zod'

/** The native host envelope is shared; app/domain command payloads stay local. */
export const workerOpenConfiguration = z.strictObject({
	type: z.literal('OPEN'),
	hostId: z.uuid(),
	serverUrl: z.url().max(8192),
	scope: z.string().trim().min(1).max(8192),
	legacyAccountScope: z.string().trim().min(1).max(8192).optional(),
	environment: z.string().min(1).max(8192),
	online: z.boolean().optional(),
	callbackAttempt: z.string().max(256).nullable().optional()
})
export const workerCloseCommand = z.strictObject({ type: z.literal('CLOSE') })
export const workerClosedReply = z.strictObject({ type: z.literal('CLOSED') })
export const workerReloadReply = z.strictObject({
	type: z.literal('RELOAD_PAGE'),
	build: z.string().max(8192).optional()
})
export type WorkerOpenConfiguration = z.infer<typeof workerOpenConfiguration>
