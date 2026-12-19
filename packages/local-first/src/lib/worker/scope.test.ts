import { expect, it } from 'vitest'
import { workerSelection, workerCommandScope, sameWorkerAttachmentScope } from './scope.js'
const route = { workspaceId: '20000000-0000-4000-8000-000000000001', revision: 1 }
it('preserves bounded activation identity through the serialized selection envelope', () => {
	const activation = { attachment: 2, epoch: 3 }
	expect(workerSelection.parse({ ...route, activation })).toEqual({ ...route, activation })
	expect(workerSelection.parse(route)).toEqual(route)
})
it.each([
	{ attachment: 0, epoch: 1 },
	{ attachment: 1, epoch: 0 },
	{ attachment: -1, epoch: 1 },
	{ attachment: 1, epoch: 0.5 },
	{ attachment: Infinity, epoch: 1 },
	{ attachment: 1, epoch: NaN },
	{ attachment: Number.MAX_SAFE_INTEGER + 1, epoch: 1 },
	{ attachment: 1, epoch: 1, extra: 'ignored origin' }
])('refuses malformed activation identity %j', (activation) => {
	expect(workerSelection.safeParse({ ...route, activation }).success).toBe(false)
})

it('admits serialized current scope and refuses replaced sessions, leases and attachments', () => {
	const scope = {
		sessionRevision: 2,
		selection: { ...route, activation: { attachment: 3, epoch: 4 } }
	}
	expect(
		sameWorkerAttachmentScope(scope, workerCommandScope.parse(JSON.parse(JSON.stringify(scope))))
	).toBe(true)
	for (const stale of [
		{ ...scope, sessionRevision: 1 },
		{ ...scope, selection: { ...scope.selection, revision: 0 } },
		{ ...scope, selection: { ...scope.selection, workspaceId: null } },
		{ ...scope, selection: { ...scope.selection, activation: { attachment: 2, epoch: 4 } } },
		{ ...scope, selection: { ...scope.selection, activation: { attachment: 3, epoch: 3 } } }
	])
		expect(sameWorkerAttachmentScope(scope, stale)).toBe(false)
})
