import { createFinanceWorkerMachine } from '../machines/runtime/worker-application.js'
/** Prepare real application text before mounting isolated presentation fixtures. */
export function controlLabels(
	accounts: readonly {
		id: string
		name: string
		kind: import('../domain/account-kind.js').AccountKind
	}[] = []
) {
	const logic = createFinanceWorkerMachine({
		observeForms: () => {
			throw new Error('Presentation fixture has no domain observation')
		}
	})
	const labels = logic.config.meta?.controlLabels?.(accounts, undefined)
	if (!labels) throw new Error('Application control text unavailable')
	return labels
}
