import { isLocale, type Locale } from '../paraglide/runtime.js'
import { m } from '../paraglide/messages.js'
export type SharingLabels = Readonly<{
	share: string
	accept: string
	copy: string
	check: string
	leave: string
	allowChanges: string
	link: string
	linkInstructions: string
	close: string
}>
export function formatSharingAction(
	locale: Locale,
	action: 'share' | 'accept' | 'copy' | 'check' | 'leave' | 'allowChanges',
	subject: string
): string {
	if (!isLocale(locale)) throw new RangeError('Unsupported sharing message locale')
	const template = {
		share: m['actions.share_subject'],
		accept: m['actions.accept_subject'],
		copy: m['actions.copy_subject'],
		check: m['actions.check_subject'],
		leave: m['actions.leave_subject'],
		allowChanges: m['actions.allow_changes_subject']
	}[action]
	return template({ subject }, { locale })
}
/** Explicit locale and subjects; private catalogs never become consumer imports. */
export function createSharingLabels(
	locale: Locale,
	subjects: { resource: string; status: string; workspace: string; settings: string },
	overrides: Partial<SharingLabels> = {}
): SharingLabels {
	if (!isLocale(locale)) throw new RangeError('Unsupported sharing message locale')
	const options = { locale }
	return {
		share: m['actions.share_subject']({ subject: subjects.resource }, options),
		accept: m['actions.accept_subject']({ subject: subjects.resource }, options),
		copy: m['actions.copy_subject']({ subject: m['nouns.link']({ count: 1 }, options) }, options),
		check: m['actions.check_subject']({ subject: subjects.status }, options),
		leave: m['actions.leave_subject']({ subject: subjects.workspace }, options),
		allowChanges: m['actions.allow_changes_subject']({ subject: subjects.settings }, options),
		link: m['nouns.link']({ count: 1 }, options),
		linkInstructions: m['sharing.link_instructions']({}, options),
		close: m['actions.close']({}, options),
		...overrides
	}
}
