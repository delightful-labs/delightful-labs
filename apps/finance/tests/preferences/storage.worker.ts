import { accountFilterPreference } from '../../src/lib/contracts/preferences.js'
import { createFinancePreferencesStorage } from '../../src/lib/runtime/worker/preferences-store.js'

self.addEventListener(
	'message',
	(
		event: MessageEvent<{
			namespace: string
			identityId: string
			workspaceId: string
			selected: readonly string[] | null
		}>
	) => {
		void (async () => {
			try {
				const { namespace, identityId, workspaceId, selected } = event.data
				await createFinancePreferencesStorage(namespace)
					.bind(accountFilterPreference(identityId, workspaceId))
					.write(selected)
				self.postMessage({ ok: true })
			} catch {
				self.postMessage({ ok: false })
			}
		})()
	}
)
