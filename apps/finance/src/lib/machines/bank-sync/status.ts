import { m } from '../../paraglide/messages.js'
import type { BankStatus } from '../../contracts/bank-presentation-contract.js'

export function bankFailureMessage(
	reason: 'passkey' | 'provider' | 'mapping' | 'interrupted'
): BankStatus {
	const messages = {
		passkey: m['bank.unlock_failure'],
		provider: m['bank.provider_failure'],
		mapping: m['bank.mapping_failure'],
		interrupted: m['bank.other_tab']
	}
	return { text: messages[reason]() }
}
