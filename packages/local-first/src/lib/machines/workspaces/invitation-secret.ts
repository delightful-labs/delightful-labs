import type { InvitationSecret } from '../../contracts/workspace-sharing.js'
const secrets = new WeakMap<InvitationSecret, string>()
/** Private integration-boundary custody. Raw codes never enter inspected actor data. */
export function captureInvitationSecret(code: string): InvitationSecret {
	if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error('Invalid invitation secret')
	const handle: InvitationSecret = {
		release: () => {
			secrets.delete(handle)
		},
		toJSON: () => ({ type: 'invitation-secret' })
	}
	secrets.set(handle, code)
	return Object.freeze(handle)
}
/** Selected transport/clipboard leaves only; never read from a guard or public view. */
export function readInvitationSecret(handle: InvitationSecret): string {
	const value = secrets.get(handle)
	if (value === undefined) throw new Error('Invitation secret unavailable')
	return value
}
