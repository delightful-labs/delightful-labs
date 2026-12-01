import { existingAccountInput } from '@delightful-clipper/web/jazz/account'
import { serveExtensionAccount } from './account-worker.js'
serveExtensionAccount({
	account: existingAccountInput,
	connected: (shutdown) => shutdown()
})
