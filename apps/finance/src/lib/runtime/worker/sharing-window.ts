import type { z } from 'zod'
import type { financeSharingClipboardRequest } from '../../contracts/worker-sharing.js'
import { createActor } from 'xstate'
import { createSharingClipboardReplyMachine } from 'delightful-local-first/workspace/sharing/clipboard'
import type { Readable } from 'svelte/store'

/** Window route observations never carry an invitation bearer into ordinary actors or stores. */
export function publicFinanceLocation(value: URL): URL {
	const result = new URL(value)
	if (result.pathname.startsWith('/invitations/')) {
		result.hash = ''
		result.search = ''
	}
	return result
}
export function publicFinanceHref(value: URL): string {
	const result = publicFinanceLocation(value)
	return `${result.pathname}${result.search}${result.hash}`
}
/** Keep the fragment while startup may replace a provisional device identity.
 * Only the current worker's completed review acknowledges its private input. */
export function clearReviewedInvitationFragment(reviewed: boolean) {
	if (!reviewed || !location.pathname.startsWith('/invitations/') || !location.hash) return
	history.replaceState(history.state, '', publicFinanceHref(new URL(location.href)))
}
/** Native clipboard handling and optional manual text delivery only; no account/permission policy. */
export function replyWithSharingClipboard(
	port: MessagePort,
	request: z.output<typeof financeSharingClipboardRequest>,
	current: Readable<boolean>,
	manual: (url: string) => void,
	failed: () => void
) {
	const href = () => {
		const url = new URL(`/invitations/${request.invitationId}`, location.origin)
		url.hash = request.code
		return url.href
	}
	// Actual Window boundary: each root owns its reply port and scope subscription
	// until native clipboard settlement and port cleanup. Never inspect bearer I/O.
	const actor = createActor(
		createSharingClipboardReplyMachine({
			subscribe: current.subscribe,
			write: () => navigator.clipboard.writeText(href()),
			manual: () => manual(href()),
			reply: (outcome) => port.postMessage({ outcome }),
			close: () => port.close()
		})
	)
	actor.subscribe({
		complete: () => {
			if (actor.getSnapshot().output?.hostFailed) failed()
		},
		error: () => {
			// A crashed root cannot receive a cleanup command; its Window host
			// still owns the native port and releases it before reporting failure.
			port.close()
			failed()
		}
	})
	actor.start()
}
