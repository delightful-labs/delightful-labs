import { tick } from 'svelte'
import { setup, types, createAsyncLogic, type SnapshotFrom } from 'xstate'

type Notice = {
	kind: 'added' | 'removed' | 'duplicate' | 'invalid'
	name: string
}
type TagFeedbackMessages = {
	invalid: () => string
	added: (name: string) => string
	removed: (name: string) => string
	duplicate: (name: string) => string
}
/** Owns live-region clearing and selection of localized interaction feedback. */
export function createTagInputFeedbackMachine(messages: TagFeedbackMessages) {
	return setup({
		schemas: {
			context: types<{ notice: Notice | undefined }>(),
			events: { ANNOUNCE: types<{ notice: Notice }>(), CLEAR: types() },
			meta: types<{ messages?: TagFeedbackMessages }>()
		},
		actors: { clearRegion: createAsyncLogic({ run: () => tick() }) }
	}).createMachine({
		id: 'tag-input-feedback',
		meta: { messages },
		context: { notice: undefined },
		initial: 'idle',
		on: {
			CLEAR: { target: '.idle', context: { notice: undefined } },
			ANNOUNCE: {
				target: '.clearing',
				reenter: true,
				context: ({ event }) => ({ notice: event.notice })
			}
		},
		states: {
			idle: {},
			clearing: {
				invoke: {
					src: 'clearRegion',
					onDone: { target: 'announced' },
					onError: { target: 'idle' }
				}
			},
			announced: {}
		}
	})
}
export function selectTagInputFeedback(
	snapshot: SnapshotFrom<ReturnType<typeof createTagInputFeedbackMachine>>
) {
	const messages = Object.values(snapshot.getMeta()).find(
		(meta) => meta?.messages
	)?.messages
	if (!messages) throw new Error('Tag input feedback binding unavailable')
	const notice = snapshot.context.notice
	let status = ''
	if (notice && snapshot.matches('announced'))
		status =
			notice.kind === 'invalid'
				? messages.invalid()
				: messages[notice.kind](notice.name)
	return {
		status,
		duplicate: notice?.kind === 'duplicate' || notice?.kind === 'invalid',
		invalid: notice?.kind === 'invalid'
	}
}
