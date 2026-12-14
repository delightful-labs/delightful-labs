import { createRecoveryMessages } from '../../localization/recovery.js'
import type { RecoveryMessages } from '../../contracts/recovery-messages.js'
import type {
	RecoveryPhraseView,
	RecoveryPhraseWorkflowView
} from '../../contracts/recovery-phrase.js'

/** Compose fixed recovery text after the machine has selected its state-specific feedback. */
export function prepareRecoveryPhraseView(
	view: RecoveryPhraseWorkflowView,
	messages: RecoveryMessages = createRecoveryMessages('en')
): RecoveryPhraseView {
	const { presentation, ...state } = view
	if (!presentation) return state
	const { description, heading, warning, phraseLabel, close } = messages
	return {
		...state,
		presentation: { ...presentation, labels: { description, heading, warning, phraseLabel, close } }
	}
}
