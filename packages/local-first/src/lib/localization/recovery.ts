import { isLocale, type Locale } from '../paraglide/runtime.js'
import { m } from '../paraglide/messages.js'
import type { RecoveryMessages } from '../contracts/recovery-messages.js'

export type { RecoveryMessages } from '../contracts/recovery-messages.js'

/** Locale resolution belongs to the host, never a library singleton. */
export function createRecoveryMessages(
	locale: Locale,
	overrides: Partial<RecoveryMessages> = {}
): RecoveryMessages {
	if (!isLocale(locale)) throw new RangeError('Unsupported recovery message locale')
	const options = { locale }
	return {
		description: m['recovery.description']({}, options),
		heading: m['labels.subject_recovery'](
			{ subject: m['nouns.account']({ count: 1 }, options) },
			options
		),
		show: m['actions.show_subject'](
			{ subject: m['nouns.recovery_phrase']({ count: 1 }, options) },
			options
		),
		warning: m['recovery.warning']({}, options),
		phraseLabel: m['recovery.phrase_label']({}, options),
		close: m['actions.close']({}, options),
		pending: m['recovery.pending']({}, options),
		failure: m['recovery.failure']({}, options),
		unavailable: m['recovery.unavailable']({}, options),
		retry: m['actions.retry']({}, options),
		...overrides
	}
}
