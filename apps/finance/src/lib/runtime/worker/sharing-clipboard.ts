import type { SharingLink } from 'delightful-local-first/workspace/sharing/contracts'
import { readInvitationSecret } from 'delightful-local-first/workspace/sharing/secrets'
import {
	financeSharingClipboardRequest,
	financeSharingClipboardReply
} from '../../contracts/worker-sharing.js'
/** One selected Window-only effect. The sharing chart retains this receipt through dismissal. */
export function requestSharingClipboard(link: SharingLink): Promise<void | 'manual'> {
	const request = financeSharingClipboardRequest.parse({
		type: 'COPY_SHARING_LINK',
		invitationId: link.invitationId,
		code: readInvitationSecret(link.secret)
	})
	const channel = new MessageChannel()
	return new Promise<void | 'manual'>((resolve, reject) => {
		channel.port1.onmessageerror = () => reject(new Error('Clipboard reply unavailable'))
		channel.port1.onmessage = (event) => {
			const reply = financeSharingClipboardReply.safeParse(event.data)
			if (reply.success && reply.data.outcome === 'completed') resolve()
			else if (reply.success && reply.data.outcome === 'manual') resolve('manual')
			else reject(new Error('Clipboard effect failed'))
		}
		try {
			globalThis.postMessage(request, { transfer: [channel.port2] })
		} catch (error) {
			channel.port2.close()
			reject(error)
		}
	}).finally(() => channel.port1.close())
}
