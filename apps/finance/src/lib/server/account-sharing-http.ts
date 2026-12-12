import type { Jazz } from 'jazz-tools/backend'
import type { OutputFrom } from 'xstate'
import {
	createAuthorityRequestHandler,
	authorityJson
} from 'delightful-local-first/workspace/invitations/http'
import { invitationAuthorityReply } from 'delightful-local-first/backend/jazz/invitation-authority'
import { createFinanceAccountSharingAuthority } from './account-sharing.js'
import { createFinanceSharingAdministration } from './account-sharing-administration.js'
import {
	financeSharingHttpRequest,
	type FinanceSharingHttpRequest
} from '../validation/account-sharing.js'
import { retainFinanceTransaction } from '../machines/persistence/domain-transaction.js'

/** Ready backend binding only. Admission, HTTP lifetime and transactions have shared owners. */
export function createFinanceSharingHttpHandler(jazz: Jazz) {
	const retain: Parameters<typeof createFinanceAccountSharingAuthority>[1] = (
		_accountId,
		custody
	) => retainFinanceTransaction(jazz.db, custody)
	const invitation = createFinanceAccountSharingAuthority(jazz, retain)
	const administration = createFinanceSharingAdministration(jazz, retain)
	type Output = OutputFrom<typeof invitation.machine> | OutputFrom<typeof administration.machine>
	return createAuthorityRequestHandler<FinanceSharingHttpRequest, Output>({
		parse: (body) => {
			const parsed = financeSharingHttpRequest.safeParse(body)
			return parsed.success ? parsed.data : undefined
		},
		spawn: (spawn, { credentials, request }) => {
			if (request.kind === 'review')
				return spawn(invitation.machine, { input: { credentials, request } })
			if (request.kind === 'accept')
				return spawn(invitation.machine, {
					input: {
						credentials,
						request: {
							operationId: request.operationId,
							invitationId: request.invitationId,
							code: request.code
						}
					}
				})
			if (request.kind === 'acceptanceStatus')
				return spawn(invitation.machine, {
					input: {
						credentials,
						request: {
							kind: 'status',
							operationId: request.operationId,
							invitationId: request.invitationId
						}
					}
				})
			return spawn(administration.machine, { input: { credentials, request } })
		},
		respond: (output) => {
			if ('invitationId' in output)
				return authorityJson(
					invitationAuthorityReply(output, retain),
					output.outcome === 'unauthenticated' ? 401 : 200
				)
			// Administration has already transferred uncertain receipt custody through its domain owner.
			const identity = { operationId: output.operationId, workspaceId: output.workspaceId }
			if (output.outcome === 'completed')
				return authorityJson({
					...identity,
					outcome: output.outcome,
					settlement: output.settlement,
					receipt: output.receipt
				})
			return authorityJson(
				{ ...identity, outcome: output.outcome, settlement: output.settlement },
				output.outcome === 'unauthenticated' ? 401 : 200
			)
		}
	})
}
