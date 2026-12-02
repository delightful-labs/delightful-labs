import { expect } from 'vitest'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }

// Each suite owns a separate authority and its shutdown; never cache it across suites.
export function createClipperPolicyFixture() {
	return createPolicyTestApp(app, permissions, expect)
}

export async function createLibraryOwner(fixture: PolicyTestApp, name: string) {
	const session = {
		user_id: name,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		id = fixture.accountFor(session)
	await db
		.upsert(app.libraries, id, { ownerId: id, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	return { db, id }
}
