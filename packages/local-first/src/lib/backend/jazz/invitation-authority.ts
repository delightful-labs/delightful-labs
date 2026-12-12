import { createHash, timingSafeEqual } from 'node:crypto'
import { isRequestAuthenticationError, isNoJazzAccountError, type Jazz } from 'jazz-tools/backend'
import type { SerializableWriteHandle, Transaction } from 'jazz-tools'
import type {
	InvitationAuthorityAdmission,
	InvitationAuthorityTransactions
} from '../../contracts/workspace-invitation-authority.js'

/** Server-only bearer-code helpers shared by native consumer bindings. */
export const hashInvitationCode = (code: string): string =>
	createHash('sha256').update(code).digest('hex')

export function verifyInvitationCode(code: string, digest: string): boolean {
	const expected = Buffer.from(digest, 'hex')
	const actual = Buffer.from(hashInvitationCode(code), 'hex')
	return expected.length === actual.length && timingSafeEqual(expected, actual)
}

type Client = Pick<Jazz, 'withAttribution'>
type Admission = InvitationAuthorityAdmission<Transaction<'serializable'>, SerializableWriteHandle>

/** Server-only request attribution. The host retains its backend session.
 * Backend permissions bypass client policies: the authority owner must explicitly
 * authorize the offer and selected grant in its transaction before staging writes.
 * Device accounts are not opted in; admission requires the app's signed-in user.
 */
export function createJazzInvitationAuthority(
	client: Client,
	retainDetached: (
		accountId: string,
		custody: import('../../contracts/transaction-custody.js').DetachedTransaction<
			Transaction<'serializable'>,
			Readonly<{ write: SerializableWriteHandle }>
		>
	) => void
) {
	const transactions = {
		commit: (transaction) => ({ write: transaction.commit() }),
		confirm: (write) => write.wait(),
		rollback: (transaction) => transaction.rollback()
	} satisfies Pick<
		InvitationAuthorityTransactions<Transaction<'serializable'>, SerializableWriteHandle>,
		'commit' | 'confirm' | 'rollback'
	>
	return {
		...transactions,
		async admit(request: Pick<Request, 'url' | 'method' | 'headers'>): Promise<Admission> {
			try {
				// Capture before awaiting verification; later host Headers changes cannot replace the caller.
				const captured = new Request(request.url, {
					method: request.method,
					headers: new Headers(request.headers)
				})
				const db = await client.withAttribution(captured)
				const accountId = db.getAuthState().session?.user
				if (!accountId) return { outcome: 'unauthenticated' }
				return {
					outcome: 'admitted',
					accountId,
					transactions: {
						open: () => db.beginSerializableTransaction(),
						retainDetached: (custody) => retainDetached(accountId, custody),
						...transactions
					}
				}
			} catch (error) {
				return {
					outcome:
						isRequestAuthenticationError(error) || isNoJazzAccountError(error)
							? 'unauthenticated'
							: 'unavailable'
				}
			}
		}
	}
}
