import type { z } from 'zod'
import type { financeSharingClipboardRequest } from '../../contracts/worker-sharing.js'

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
/** Native clipboard handling and optional manual text delivery only; no account/permission policy. */
export async function replyWithSharingClipboard(
	port: MessagePort,
	request: z.output<typeof financeSharingClipboardRequest>,
	current: () => boolean,
	manual: (url: string) => void
) {
	try {
		if (!current()) {
			port.postMessage({ outcome: 'failed' })
			return
		}
		const url = new URL(`/invitations/${request.invitationId}`, location.origin)
		url.hash = request.code
		try {
			await navigator.clipboard.writeText(url.href)
			port.postMessage({ outcome: 'completed' })
		} catch {
			if (current()) {
				manual(url.href)
				port.postMessage({ outcome: 'manual' })
			} else port.postMessage({ outcome: 'failed' })
		}
	} finally {
		port.close()
	}
}
