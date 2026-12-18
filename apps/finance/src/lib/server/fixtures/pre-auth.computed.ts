import { transforms as current } from '../../jazz.computed.js'
import type { AppTransforms } from './pre-auth.generated.js'

// The frozen migration fixture binds only transforms declared by its historical schema.
export const transforms = {
	accountCurrency: current.accountCurrency,
	accountName: current.accountName,
	amountMinor: current.amountMinor,
	checkNumber: current.checkNumber,
	currency: current.currency,
	dateOnly: current.dateOnly,
	externalId: current.externalId,
	syncCount: current.syncCount
} satisfies AppTransforms
