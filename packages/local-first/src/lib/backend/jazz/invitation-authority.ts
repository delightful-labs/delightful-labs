import type { JazzRequestAuthority } from './hosted-client.js'
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto'
import { isRequestAuthenticationError, isNoJazzAccountError, type Jazz } from 'jazz-tools/backend'
import {
	PersistedWriteRejectedError,
	type SerializableWriteHandle,
	type Transaction
} from 'jazz-tools'
import type {
	InvitationAuthorityAdmission,
	InvitationAuthorityCapability,
	InvitationAuthorityConsumption,
	InvitationAuthorityResult,
	InvitationAuthorityReply,
	DetachedTransaction,
	InvitationAuthorityTransactions
} from '../../contracts/workspace-invitation-authority.js'

/** The SDK-specific types are bound once; apps supply only their role and facts. */
export type JazzInvitationAuthorityCapability<
	Role,
	Policy = undefined
> = InvitationAuthorityCapability<
	Pick<Request, 'url' | 'method' | 'headers'>,
	Transaction<'serializable'>,
	SerializableWriteHandle,
	Role,
	Policy
>

/** Decode one native single-use marker. Partial markers are unavailable, never pending. */
export function invitationConsumption(fields: {
	[Key in keyof InvitationAuthorityConsumption]: InvitationAuthorityConsumption[Key] | null
}): InvitationAuthorityConsumption | null | undefined {
	const { accountId, operationId, membershipId } = fields
	if (accountId === null && operationId === null && membershipId === null) return null
	if (accountId === null || operationId === null || membershipId === null) return undefined
	return { accountId, operationId, membershipId }
}

/** Host transfer/projection only. Never serialize a native authority result directly. */
export function invitationAuthorityReply<Transaction, Write, Role>(
	result: InvitationAuthorityResult<Transaction, Write, Role>,
	retain: (accountId: string, custody: DetachedTransaction<Transaction, { write: Write }>) => void
): InvitationAuthorityReply<Role> {
	const identity = { operationId: result.operationId, invitationId: result.invitationId }
	if (result.outcome === 'reviewed')
		return {
			...identity,
			outcome: 'reviewed',
			review: result.review,
			settlement: { kind: 'notStarted' }
		}
	if (result.outcome === 'reconciled')
		return {
			...identity,
			outcome: 'reconciled',
			status: result.status,
			settlement: { kind: 'notStarted' }
		}
	const settlement = result.settlement
	if (settlement.kind === 'unknown') {
		const held = settlement.retained
		if (held)
			retain(held.accountId, {
				acquisition: Promise.resolve(held.transaction),
				pending: undefined,
				commit: held.write === undefined ? undefined : Promise.resolve({ write: held.write })
			})
	}
	return {
		...identity,
		outcome: result.outcome,
		settlement:
			settlement.kind === 'confirmed'
				? { kind: 'confirmed', decision: settlement.decision }
				: { kind: settlement.kind }
	}
}

/** Server-only bearer-code helpers shared by native consumer bindings. */
export const hashInvitationCode = (code: string): string =>
	createHash('sha256').update(code).digest('hex')

/** One server-only generation leaf. Persist the digest; return the code only after confirmation. */
export function createInvitationCode(): Readonly<{ code: string; digest: string }> {
	const code = randomBytes(32).toString('base64url')
	return { code, digest: hashInvitationCode(code) }
}

export function verifyInvitationCode(code: string, digest: string): boolean {
	const expected = Buffer.from(digest, 'hex')
	const actual = Buffer.from(hashInvitationCode(code), 'hex')
	return expected.length === actual.length && timingSafeEqual(expected, actual)
}

type Client = JazzRequestAuthority
type Admission = InvitationAuthorityAdmission<Transaction<'serializable'>, SerializableWriteHandle>

/** Server-only request attribution. The host retains its backend session.
 * Backend permissions bypass client policies: the authority owner must explicitly
 * authorize the offer and selected grant in its transaction before staging writes.
 * Hosts may explicitly admit native device-account proofs as well as signed-in
 * users. Both still require the authority owner's domain authorization.
 */
export function createJazzInvitationAuthority(
	client: Client,
	retainDetached: (
		accountId: string,
		custody: import('../../contracts/transaction-custody.js').DetachedTransaction<
			Transaction<'serializable'>,
			Readonly<{ write: SerializableWriteHandle }>
		>
	) => void,
	options?: Parameters<Jazz['sessionFor']>[1]
) {
	const admissionOptions = { deviceAccounts: options?.deviceAccounts === true }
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
		isRejected: (error: unknown) => error instanceof PersistedWriteRejectedError,
		async admit(request: Pick<Request, 'url' | 'method' | 'headers'>): Promise<Admission> {
			try {
				// Capture before awaiting verification; later host Headers changes cannot replace the caller.
				const captured = new Request(request.url, {
					method: request.method,
					headers: new Headers(request.headers)
				})
				const session = await client.sessionFor(captured, admissionOptions)
				const accountId = session?.user
				if (!session || !accountId) return { outcome: 'unauthenticated' }
				// A client scope claim can refuse a stale cookie binding; it never supplies authority.
				const expectedAccountId = captured.headers.get('x-delightful-account-id')
				if (expectedAccountId !== null && expectedAccountId !== accountId)
					return { outcome: 'unauthenticated' }
				const db = await client.withAttribution(session)
				if (db.getAuthState().session?.user !== accountId) return { outcome: 'unauthenticated' }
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
