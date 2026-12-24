import { createActor, createCallbackLogic } from 'xstate'
import { expect, it, vi } from 'vitest'
import type { LibraryEvent } from '../../contracts/library.js'
import { tagFormMachine, selectTagFormView } from './tag-form.js'
it('delegates tag IDs and optional creation values without reconstructing names', () => {
	const submit = vi.fn(),
		id = crypto.randomUUID()
	const library = createActor(
		createCallbackLogic<LibraryEvent>(({ receive }) => receive(submit))
	).start()
	const actor = createActor(tagFormMachine, { input: { library } }).start()
	const select = (ids: string[], enabled = true) =>
		actor.send({ type: 'SELECT', id: 'article', ids, previous: [], enabled })
	select([id], false)
	expect(submit).not.toHaveBeenCalled()
	actor.send({
		type: 'SELECT',
		id: 'article',
		ids: [id],
		previous: [],
		enabled: true,
		newTag: { id, name: 'Straße' }
	})
	expect(submit).toHaveBeenLastCalledWith({
		type: 'ORGANIZE',
		request: { id: 'article', field: 'tag', value: id, name: 'Straße', assigned: true }
	})
	actor.send({
		type: 'SELECT',
		id: 'article',
		ids: [],
		previous: [{ id, name: 'Renamed' }],
		enabled: true
	})
	expect(submit).toHaveBeenLastCalledWith({
		type: 'ORGANIZE',
		request: { id: 'article', field: 'tag', value: id, assigned: false }
	})
	actor.stop()
	library.stop()
})
it('retains a refused selection until the next admitted selection', () => {
	const submit = vi.fn(),
		id = crypto.randomUUID()
	const library = createActor(
		createCallbackLogic<LibraryEvent>(({ receive }) => receive(submit))
	).start()
	const actor = createActor(tagFormMachine, { input: { library } }).start()
	actor.send({
		type: 'SELECT',
		id: 'article',
		ids: [id, crypto.randomUUID()],
		previous: [],
		enabled: true
	})
	const invalid = selectTagFormView(actor.getSnapshot())
	expect(invalid.message).toMatchObject({ variant: 'error' })
	actor.send({ type: 'SELECT', id: 'article', ids: [id], previous: [], enabled: false })
	expect(selectTagFormView(actor.getSnapshot())).toEqual(invalid)
	actor.send({ type: 'SELECT', id: 'article', ids: [id], previous: [], enabled: true })
	expect(selectTagFormView(actor.getSnapshot()).message).toBeUndefined()
	actor.stop()
	library.stop()
})
