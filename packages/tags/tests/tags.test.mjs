import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	normalizeTagName,
	tagComparisonKey,
	newTag,
	isValidTagName,
	tagChangeRefusal,
	stageTagChange,
	prepareTagSelection,
	stageTagSelection,
	tagSelectionChange
} from '../dist/index.js'

test('preserves spelling and compares Unicode equivalents with the pinned folding rules', () => {
	for (const [a, b] of [
		[' Straße ', 'STRASSE'],
		['e\u0301', 'É'],
		['Σ', 'ς']
	])
		assert.equal(tagComparisonKey(a), tagComparisonKey(b))
	assert.equal(normalizeTagName(' Straße '), 'Straße')
	assert.notEqual(tagComparisonKey('café'), tagComparisonKey('cafe'))
	assert.equal(isValidTagName('a'.repeat(64)), true)
	for (const name of ['', '   ', 'a'.repeat(65), '\uD800'])
		assert.equal(isValidTagName(name), false)
})
test('new IDs are opaque and independent of names', () => {
	const a = newTag(' Work '),
		b = newTag('Work')
	assert.equal(a.name, b.name)
	assert.notEqual(a.id, b.id)
})
function fixture() {
	const tags = [],
		links = []
	const writer = {
		insertTag: (id, fields) => tags.push({ id, ...fields }),
		updateTag: (id, fields) =>
			Object.assign(
				tags.find((tag) => tag.id === id),
				fields
			),
		deleteTag: (id) =>
			tags.splice(
				tags.findIndex((tag) => tag.id === id),
				1
			),
		deleteAssignments: (tagId) => {
			for (let i = links.length - 1; i >= 0; i--) if (links[i].tagId === tagId) links.splice(i, 1)
		},
		insertAssignment: (id, tagId, assigned) => links.push({ id, tagId, assigned }),
		updateAssignment: (id, assigned) => {
			links.find((link) => link.id === id).assigned = assigned
		}
	}
	function change(command) {
		const reason = tagChangeRefusal(tags, command)
		if (reason) return reason
		stageTagChange(command, writer)
	}
	function select(ids, creations = []) {
		const plan = prepareTagSelection(tags, links, ids, creations)
		if (plan.outcome === 'blocked') return plan.reason
		stageTagSelection(plan, writer)
	}
	return { tags, links, change, select }
}
test('one contract handles create, rename, archive, restore, name reuse and deletion', () => {
	const f = fixture(),
		id = crypto.randomUUID()
	assert.equal(f.change({ action: 'create', id, name: 'Work' }), undefined)
	f.select([id])
	const assignmentId = f.links[0].id
	f.change({ action: 'rename', id, name: 'Travel' })
	assert.equal(f.links[0].tagId, id)
	assert.equal(f.tags[0].name, 'Travel')
	f.change({ action: 'archive', id })
	assert.equal(f.select([id]), undefined)
	assert.equal(prepareTagSelection(f.tags, [], [id]).outcome, 'blocked')
	const other = crypto.randomUUID()
	f.change({ action: 'create', id: other, name: 'Travel' })
	assert.equal(f.change({ action: 'restore', id }), 'duplicateName')
	f.change({ action: 'rename', id, name: 'Past trips' })
	f.change({ action: 'restore', id })
	assert.equal(f.change({ action: 'rename', id: other, name: 'Past trips' }), 'duplicateName')
	f.select([])
	assert.equal(f.links[0].assigned, false)
	f.select([id])
	assert.equal(f.links[0].id, assignmentId)
	assert.equal(f.links[0].assigned, true)
	f.change({ action: 'delete', id })
	assert.deepEqual(f.links, [])
	assert.equal(f.select([id]), 'unavailableReference')
	const replacement = newTag('Past trips')
	assert.equal(f.change({ action: 'create', ...replacement }), undefined)
	assert.notEqual(replacement.id, id)
})
test('name reuse after rename preserves both relationships', () => {
	const f = fixture(),
		first = crypto.randomUUID(),
		second = crypto.randomUUID()
	f.select([first], [{ id: first, name: 'Work' }])
	f.change({ action: 'rename', id: first, name: 'Travel' })
	f.select([first, second], [{ id: second, name: 'Work' }])
	assert.deepEqual(
		f.links.map((link) => link.tagId),
		[first, second]
	)
	f.select([second])
	assert.equal(f.links.find((link) => link.tagId === first).assigned, false)
	assert.equal(f.links.find((link) => link.tagId === second).assigned, true)
})
test('creation and assignment share validation without issuing effects on refusal', () => {
	const f = fixture(),
		id = crypto.randomUUID()
	assert.equal(f.select([id], [{ id, name: ' ' }]), 'invalidName')
	assert.deepEqual(f.tags, [])
	assert.deepEqual(f.links, [])
	f.change({ action: 'create', id, name: 'Straße' })
	assert.equal(
		f.change({ action: 'create', id: crypto.randomUUID(), name: 'STRASSE' }),
		'duplicateName'
	)
	assert.equal(tagSelectionChange([], [id, 'other']).kind, 'invalid')
	assert.equal(tagSelectionChange([id], [id]).kind, 'unchanged')
	assert.deepEqual(tagSelectionChange([id], []), {
		kind: 'changed',
		id,
		assigned: false
	})
})

test('selection preserves IDs for archived and equivalent names without staging unchanged links', () => {
	const tags = [
		{ id: 'archived', name: 'Straße', archivedAt: new Date() },
		{ id: 'active', name: 'STRASSE' }
	]
	const links = tags.map((tag) => ({
		id: 'link-' + tag.id,
		tagId: tag.id,
		assigned: true
	}))
	assert.deepEqual(prepareTagSelection(tags, links, ['archived', 'active']), {
		outcome: 'eligible',
		creations: [],
		assignments: []
	})
	assert.deepEqual(prepareTagSelection(tags, [], ['active']), {
		outcome: 'eligible',
		creations: [],
		assignments: [{ tagId: 'active', assigned: true }]
	})
	assert.equal(prepareTagSelection(tags, [], ['archived']).outcome, 'blocked')
})
