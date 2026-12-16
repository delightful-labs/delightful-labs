import { accountInput } from '@delightful-clipper/web/jazz/account'
import { serveExtensionAccount } from './account-worker.js'
serveExtensionAccount({ account: accountInput, connected: () => {} })
