import {
	financeControlText,
	financeAuthText,
	financeInvitationText
} from '../../localization/application.js'
import type { FinanceWorkerView } from '../../contracts/worker-application.js'
import { selectFinanceWorkerView } from '../../machines/runtime/worker-application.js'

/** Compose fixed copy after the machine has selected workflow messages and authorized rows. */
export function projectFinanceWorkerView(
	snapshot: Parameters<typeof selectFinanceWorkerView>[0]
): FinanceWorkerView {
	const view = selectFinanceWorkerView(snapshot)
	return {
		...view,
		controlLabels: financeControlText(view.accounts, view.workspace?.row?.name),
		auth: view.auth ? { ...view.auth, labels: financeAuthText() } : undefined,
		invitationPage: financeInvitationText()
	}
}
