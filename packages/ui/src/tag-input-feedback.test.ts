import { expect, it } from 'vitest'
import {
	createActor,
	waitFor,
	setup,
	types,
	type SnapshotFrom,
	type EventFrom
} from 'xstate'
import * as fc from 'fast-check'
import { propertyTest, assertTestCoverage, type TestSut } from '@xstate/test'
import {
	createTagInputFeedbackMachine,
	selectTagInputFeedback
} from './lib/Components/Inputs/tag-input-feedback.js'

function feedback() {
	let locale = 'first'
	const actor = createActor(
		createTagInputFeedbackMachine({
			label: () => `${locale}: tags`,
			add: () => `${locale}: add`,
			selected: () => `${locale}: selected`,
			invalid: () => `${locale}: invalid`,
			remove: (name) => `${locale}: remove ${name}`,
			added: (name) => `${locale}: added ${name}`,
			removed: (name) => `${locale}: removed ${name}`,
			duplicate: (name) => `${locale}: duplicate ${name}`
		})
	).start()
	return {
		actor,
		locale: (next: string) => {
			locale = next
		},
		view: () => selectTagInputFeedback(actor.getSnapshot(), ['<Travel>'])
	}
}

it('clears repeated announcements and publishes only the latest selected interaction', async () => {
	const f = feedback()
	try {
		f.actor.send({ type: 'ANNOUNCE', notice: { kind: 'added', name: 'Old' } })
		f.actor.send({
			type: 'ANNOUNCE',
			notice: { kind: 'removed', name: '<Travel>' }
		})
		expect(f.view().status).toBe('')
		await waitFor(f.actor, (snapshot) => snapshot.matches('announced'))
		expect(f.view()).toMatchObject({
			status: 'first: removed <Travel>',
			duplicate: false,
			remove: { '<Travel>': 'first: remove <Travel>' }
		})
		f.actor.send({
			type: 'ANNOUNCE',
			notice: { kind: 'duplicate', name: '<Travel>' }
		})
		expect(f.view().status).toBe('')
		await waitFor(f.actor, (snapshot) => snapshot.matches('announced'))
		expect(f.view().duplicate).toBe(true)
		f.actor.send({ type: 'CLEAR' })
		expect(f.view()).toMatchObject({
			status: '',
			duplicate: false,
			invalid: false
		})
	} finally {
		f.actor.stop()
	}
})

it('refreshes visible labels and feedback without repeating the selected interaction', async () => {
	const f = feedback()
	try {
		f.actor.send({ type: 'ANNOUNCE', notice: { kind: 'invalid', name: '' } })
		await waitFor(f.actor, (snapshot) => snapshot.matches('announced'))
		const snapshot = f.actor.getSnapshot()
		f.locale('second')
		expect(f.view()).toMatchObject({
			label: 'second: tags',
			status: 'second: invalid',
			invalid: true
		})
		expect(f.actor.getSnapshot()).toBe(snapshot)
	} finally {
		f.actor.stop()
	}
})

// The contract concerns completed announcements, independently of the owner's
// clearing/invocation states. The targeted race test above covers interruption.
const announcementContract = setup({
	schemas: {
		context: types<{ text: string; invalid: boolean; duplicate: boolean }>(),
		events: {
			ADDED: types<{ name: string }>(),
			REMOVED: types<{ name: string }>(),
			DUPLICATE: types<{ name: string }>(),
			INVALID: types(),
			CLEAR: types()
		}
	}
}).createMachine({
	id: 'announcement-contract',
	context: { text: '', invalid: false, duplicate: false },
	on: {
		ADDED: {
			context: ({ event }) => ({
				text: `first: added ${event.name}`,
				invalid: false,
				duplicate: false
			})
		},
		REMOVED: {
			context: ({ event }) => ({
				text: `first: removed ${event.name}`,
				invalid: false,
				duplicate: false
			})
		},
		DUPLICATE: {
			context: ({ event }) => ({
				text: `first: duplicate ${event.name}`,
				invalid: false,
				duplicate: true
			})
		},
		INVALID: {
			context: { text: 'first: invalid', invalid: true, duplicate: true }
		},
		CLEAR: { context: { text: '', invalid: false, duplicate: false } }
	}
})

it('matches completed feedback across generated interaction sequences', async () => {
	const sut: TestSut<
		SnapshotFrom<typeof announcementContract>,
		EventFrom<typeof announcementContract>
	> = {
		create: () => {
			const f = feedback()
			return {
				async send(event) {
					if (event.type === 'CLEAR') {
						f.actor.send({ type: 'CLEAR' })
						return
					}
					const kinds = {
						ADDED: 'added',
						REMOVED: 'removed',
						DUPLICATE: 'duplicate',
						INVALID: 'invalid'
					} satisfies Record<
						Exclude<typeof event.type, 'CLEAR'>,
						'added' | 'removed' | 'duplicate' | 'invalid'
					>
					f.actor.send({
						type: 'ANNOUNCE',
						notice: {
							kind: kinds[event.type],
							name: 'name' in event ? event.name : ''
						}
					})
					await waitFor(f.actor, (snapshot) => snapshot.matches('announced'))
				},
				read: () => {
					const view = f.view()
					return {
						text: view.status,
						invalid: view.invalid,
						duplicate: view.duplicate
					}
				},
				dispose: () => {
					f.actor.stop()
				}
			}
		},
		projectModel: (snapshot) => snapshot.context
	}
	const { coverage } = await propertyTest(announcementContract, {
		sut,
		events: {
			ADDED: fc.record({ name: fc.string() }),
			REMOVED: fc.record({ name: fc.string() }),
			DUPLICATE: fc.record({ name: fc.string() }),
			INVALID: fc.constant({}),
			CLEAR: fc.constant({})
		},
		seed: 20261214,
		numRuns: 100,
		maxCommands: 30,
		failures: { key: 'tag-input-feedback' }
	})
	assertTestCoverage(coverage, { eventTypes: 1 })
})
