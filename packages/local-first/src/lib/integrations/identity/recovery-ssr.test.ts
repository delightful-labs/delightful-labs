import { render } from 'svelte/server'
import { describe, expect, it, vi } from 'vitest'
import RecoveryPhrase from './RecoveryPhrase.svelte'
import RecoveryPhraseView from '../../components/identity/RecoveryPhraseView.svelte'
import type { RecoveryMessages } from '../../contracts/recovery-messages.js'
import { createRecoveryMessages } from '../../localization/recovery.js'
import type { RecoveryScopeSource } from '../../contracts/recovery-phrase.js'

describe('owned recovery server rendering', () => {
	it('does not subscribe, export a phrase, or consult the live host', () => {
		const source: RecoveryScopeSource = { subscribe: vi.fn(() => () => {}) }
		const capability = {
			readPhrase: vi.fn(async () => 'synthetic SSR phrase'),
			isCurrentScope: vi.fn(() => true)
		}
		const messages = createRecoveryMessages('en')
		const { body } = render(RecoveryPhrase, {
			props: { source, capability, messages }
		})
		expect(source.subscribe).not.toHaveBeenCalled()
		expect(capability.readPhrase).not.toHaveBeenCalled()
		expect(capability.isCurrentScope).not.toHaveBeenCalled()
		expect(body).not.toContain('<button')
		expect(body).not.toContain(messages.description)
		expect(body).not.toContain(messages.unavailable)
		expect(body).not.toContain('<textarea')
		expect(body).not.toContain('synthetic SSR phrase')
	})

	it('keeps messages isolated between available server-rendered views', () => {
		function renderAvailable(messages: RecoveryMessages) {
			return render(RecoveryPhraseView, {
				props: {
					labels: messages,
					view: {
						kind: 'hidden',
						presentation: { revealLabel: messages.show, feedback: null }
					},
					onReveal: vi.fn(),
					onRetry: vi.fn(),
					onHide: vi.fn()
				}
			})
		}
		const first = renderAvailable(
			createRecoveryMessages('en', { description: 'First request text' })
		)
		const second = renderAvailable(
			createRecoveryMessages('en', { description: 'Second request text' })
		)
		expect(first.body).toContain('First request text')
		expect(first.body).not.toContain('Second request text')
		expect(second.body).toContain('Second request text')
		expect(second.body).not.toContain('First request text')
	})
})
