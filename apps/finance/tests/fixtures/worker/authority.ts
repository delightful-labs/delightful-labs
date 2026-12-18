import { authorityFixtureReceipt, type AuthorityFixtureCommand } from './authority-contract.js'

async function precondition(command: AuthorityFixtureCommand) {
	const response = await fetch('/__finance_fixture/authority', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(command)
	})
	if (!response.ok) throw new Error('Native authority fixture precondition failed')
	return authorityFixtureReceipt.parse(await response.json())
}
export function fixtureMember(data: Extract<AuthorityFixtureCommand, { kind: 'member' }>['data']) {
	return precondition({ kind: 'member', data })
}
export function fixtureGrant(data: Extract<AuthorityFixtureCommand, { kind: 'grant' }>['data']) {
	return precondition({ kind: 'grant', data })
}
export function fixtureChangeMember(
	id: string,
	data: Extract<AuthorityFixtureCommand, { kind: 'changeMember' }>['data']
) {
	return precondition({ kind: 'changeMember', id, data })
}
export function fixtureDeleteMember(id: string) {
	return precondition({ kind: 'deleteMember', id })
}
