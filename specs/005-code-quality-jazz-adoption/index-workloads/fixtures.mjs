import assert from 'node:assert/strict'
export function id(group, n = 0) {
	return `00000000-0000-4000-8000-${(group * 1000000 + n).toString(16).padStart(12, '0')}`
}
function scope(i, size) {
	const p = i / size
	return p < 0.5 ? 0 : p < 0.75 ? 1 : p < 0.9 ? 2 : 3
}
export async function seed(project, jazz, app, size) {
	const users = await Promise.all(
		Array.from({ length: 6 }, (_, i) => jazz.createAccountFor('index-fixture-user-' + i))
	)
	const tx = jazz.db.beginTransaction(),
		transactions = [],
		attempts = [],
		notes = [],
		highlights = [],
		tags = [],
		memberships = []
	const insert = (table, value, rowId) => tx.insert(table, value, { id: rowId })
	const scopes =
		project === 'finance' ? Array.from({ length: 4 }, (_, i) => id(1, i)) : users.slice(0, 4)
	for (let s = 0; s < 4; s++) {
		if (project === 'finance') {
			const organizationId = scopes[s],
				ownerId = users[s]
			insert(
				app.organizations,
				{ name: 'Synthetic workspace ' + s, kind: 'personal', defaultCurrency: 'USD', ownerId },
				organizationId
			)
			insert(
				app.organizationMembers,
				{ organizationId, userId: ownerId, role: 'owner', accountAccessMode: 'all' },
				id(2, s)
			)
			for (let a = 0; a < 2; a++)
				insert(
					app.accounts,
					{
						organizationId,
						name: 'Synthetic ledger ' + a,
						kind: 'bank',
						currency: 'USD',
						archivedAt: null
					},
					id(3, s * 2 + a)
				)
			insert(
				app.categories,
				{
					organizationId,
					name: 'Synthetic category',
					kind: 'expense',
					isSystem: false,
					archivedAt: null
				},
				id(4, s)
			)
			for (let c = 0; c < 2; c++)
				insert(
					app.simplefinConnections,
					{
						organizationId,
						accessUrl: '',
						ownerId,
						status: 'active',
						claimedAt: new Date('2026-01-01')
					},
					id(5, s * 2 + c)
				)
		} else {
			insert(app.libraries, { ownerId: users[s], bootstrapVersion: '1' }, scopes[s])
			for (let d = 0; d < 20; d++)
				insert(
					app.libraryDocuments,
					{
						libraryId: scopes[s],
						sourceUrl: 'https://example.invalid/' + d,
						readingProgress: 0,
						resumePosition: [],
						resumeLocation: null,
						status: 'inbox',
						favorite: false,
						previousStatus: null,
						readingStatus: 'inbox',
						isFavorite: false,
						trashed: false,
						attachmentId: null
					},
					id(6, s * 20 + d)
				)
		}
	}
	if (project === 'finance') {
		insert(
			app.organizationMembers,
			{
				organizationId: scopes[0],
				userId: users[4],
				role: 'viewer',
				accountAccessMode: 'selected'
			},
			id(2, 10)
		)
		insert(
			app.accountMemberships,
			{
				organizationId: scopes[0],
				userId: users[4],
				accountId: id(3, 0),
				access: 'read',
				canDelete: false
			},
			id(2, 11)
		)
	}
	for (let i = 0; i < size; i++) {
		const s = scope(i, size)
		if (project === 'finance') {
			const value = {
				organizationId: scopes[s],
				accountId: id(3, s * 2 + (i % 2)),
				categoryId: id(4, s),
				amountMinor: 100,
				kind: 'expense',
				currency: 'USD',
				bookedOn: `2026-01-${String(1 + (i % 28)).padStart(2, '0')}`,
				source: i % 3 ? 'simplefin' : 'manual',
				externalId: 'fixture-' + i
			}
			insert(app.transactions, value, id(10, i))
			transactions.push({ id: id(10, i), ...value })
			const attempt = {
				organizationId: scopes[s],
				connectionId: id(5, s * 2 + (i % 2)),
				initiatedBy: users[s],
				startedAt: new Date(1767225600000 + (i % 100) * 1000),
				finishedAt: i % 5 ? new Date(1767225605000 + (i % 100) * 1000) : null,
				outcome: i % 5 ? 'succeeded' : 'unfinished',
				importSettlement: i % 5 ? 'confirmed' : 'notStarted'
			}
			insert(app.simplefinSyncAttempts, attempt, id(11, i))
			attempts.push({ id: id(11, i), ...attempt })
		} else {
			const libraryId = scopes[s],
				documentId = id(6, s * 20 + (i % 20)),
				highlightId = id(12, i)
			insert(
				app.highlights,
				{ libraryId, documentId, source: 'https://example.invalid/' + i },
				highlightId
			)
			highlights.push({ id: highlightId, libraryId, documentId })
			const note = {
				libraryId,
				documentId,
				highlightId: i % 3 ? highlightId : null,
				source: null,
				text: 'Synthetic note ' + i
			}
			insert(app.notes, note, id(13, i))
			notes.push({ id: id(13, i), ...note })
			const tag = { libraryId, key: 'cf-1.1.2:tag' + i, name: 'Tag' + i }
			insert(app.tags, tag, id(14, i))
			tags.push({ id: id(14, i), ...tag })
			const membership = {
				id: id(15, i),
				libraryId,
				documentId,
				tagId: id(14, i),
				assigned: i % 3 !== 0
			}
			insert(
				app.documentTags,
				{ libraryId, documentId, tagId: membership.tagId, assigned: membership.assigned },
				membership.id
			)
			memberships.push(membership)
		}
	}
	await tx.commit().wait({ tier: 'global' })
	return { users, scopes, transactions, attempts, notes, highlights, tags, memberships }
}
const desc = (field) => (a, b) => {
	const av = a[field] instanceof Date ? a[field].getTime() : a[field],
		bv = b[field] instanceof Date ? b[field].getTime() : b[field]
	return av === bv ? b.id.localeCompare(a.id) : av > bv ? -1 : 1
}
export function workloads(project, app, data) {
	const scopeId = data.scopes[0]
	if (project === 'finance')
		return [
			{
				name: 'import-500',
				query: app.transactions
					.where({ organizationId: scopeId, accountId: id(3, 0), source: 'simplefin' })
					.orderBy('bookedOn', 'desc')
					.orderBy('id', 'desc')
					.select('id')
					.limit(500),
				expected: data.transactions
					.filter(
						(row) =>
							row.organizationId === scopeId &&
							row.accountId === id(3, 0) &&
							row.source === 'simplefin'
					)
					.sort(desc('bookedOn'))
					.slice(0, 500)
					.map((row) => row.id)
			},
			...[21, 41].map((limit) => ({
				name: 'history-' + limit,
				query: app.simplefinSyncAttempts
					.where({ organizationId: scopeId, connectionId: id(5, 0) })
					.orderBy('startedAt', 'desc')
					.orderBy('id', 'desc')
					.limit(limit),
				expected: data.attempts
					.filter((row) => row.organizationId === scopeId && row.connectionId === id(5, 0))
					.sort(desc('startedAt'))
					.slice(0, limit)
					.map((row) => row.id)
			})),
			{
				name: 'retention',
				query: app.simplefinSyncAttempts
					.where({
						organizationId: scopeId,
						connectionId: id(5, 0),
						outcome: { ne: 'unfinished' },
						finishedAt: { isNull: false }
					})
					.orderBy('finishedAt', 'desc')
					.orderBy('id', 'desc'),
				expected: data.attempts
					.filter(
						(row) =>
							row.organizationId === scopeId &&
							row.connectionId === id(5, 0) &&
							row.outcome !== 'unfinished' &&
							row.finishedAt !== null
					)
					.sort(desc('finishedAt'))
					.map((row) => row.id)
			}
		]
	const documentId = id(6, 0),
		children = new Map(),
		members = new Map()
	for (const note of data.notes) {
		if (!note.highlightId) continue
		const ids = children.get(note.highlightId) ?? []
		ids.push(note.id)
		children.set(note.highlightId, ids)
	}
	for (const membership of data.memberships) {
		const ids = members.get(membership.tagId) ?? []
		ids.push(membership.id)
		members.set(membership.tagId, ids)
	}
	for (const ids of [...children.values(), ...members.values()]) ids.sort()
	return [
		{
			name: 'direct-notes-20',
			query: app.notes.where({ libraryId: scopeId, documentId, highlightId: null }).limit(20),
			matching: data.notes
				.filter(
					(row) =>
						row.libraryId === scopeId && row.documentId === documentId && row.highlightId === null
				)
				.map((row) => row.id),
			limit: 20
		},
		{
			name: 'highlights-100-with-notes',
			query: app.highlights
				.where({ libraryId: scopeId, documentId })
				.limit(100)
				.include({ notes: true }),
			matching: data.highlights
				.filter((row) => row.libraryId === scopeId && row.documentId === documentId)
				.map((row) => row.id),
			limit: 100,
			relation: 'notes',
			children
		},
		{
			name: 'tags-with-memberships',
			query: app.tags.where({ libraryId: scopeId }).include({ memberships: true }),
			matching: data.tags.filter((row) => row.libraryId === scopeId).map((row) => row.id),
			limit: Infinity,
			relation: 'memberships',
			children: members
		}
	]
}
export function check(workload, rows) {
	const ids = rows.map((row) => row.id)
	if (workload.expected) assert.deepEqual(ids, workload.expected, workload.name)
	else {
		assert.equal(ids.length, Math.min(workload.matching.length, workload.limit), workload.name)
		const allowed = new Set(workload.matching)
		assert.ok(
			ids.every((id) => allowed.has(id)),
			workload.name + ' predicate/permission'
		)
		assert.equal(new Set(ids).size, ids.length)
		if (workload.relation)
			for (const row of rows) {
				const children = row[workload.relation]
				assert.ok(Array.isArray(children))
				assert.deepEqual(
					children.map((child) => child.id).sort(),
					workload.children.get(row.id) ?? [],
					'complete native join'
				)
				assert.ok(
					children.every((child) => child.libraryId === row.libraryId),
					'child privacy scope'
				)
				if (workload.relation === 'notes')
					assert.ok(
						children.every(
							(child) => child.highlightId === row.id && child.documentId === row.documentId
						),
						'note parent'
					)
				else
					assert.ok(
						children.every((child) => child.tagId === row.id),
						'membership parent'
					)
			}
	}
}
