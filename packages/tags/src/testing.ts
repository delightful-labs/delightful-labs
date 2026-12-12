import type { Assignment, Tag, TagChange } from './index.js'
/** The same product contract runs against each application's real native binding. */
export async function runTagContract(
	driver: {
		change(change: TagChange): Promise<boolean>
		select(ids: string[]): Promise<boolean>
		tags(): Promise<readonly Tag[]>
		assignments(): Promise<readonly Assignment[]>
		itemExists(): Promise<boolean>
	},
	equal: (actual: unknown, expected: unknown) => void
) {
	const first = crypto.randomUUID(),
		replacement = crypto.randomUUID()
	equal(
		await driver.change({ action: 'create', id: first, name: 'Straße' }),
		true
	)
	equal(
		await driver.change({
			action: 'create',
			id: crypto.randomUUID(),
			name: 'STRASSE'
		}),
		false
	)
	equal(await driver.select([first]), true)
	const link = (await driver.assignments()).find((link) => link.tagId === first)
	if (!link) throw new Error('Missing native assignment')
	equal(
		await driver.change({ action: 'rename', id: first, name: 'Travel' }),
		true
	)
	equal(
		(await driver.assignments()).find((item) => item.id === link.id)?.tagId,
		first
	)
	equal(await driver.change({ action: 'archive', id: first }), true)
	equal(
		(await driver.assignments()).find((item) => item.id === link.id)?.assigned,
		true
	)
	equal(
		await driver.change({ action: 'create', id: replacement, name: 'Travel' }),
		true
	)
	equal(await driver.change({ action: 'restore', id: first }), false)
	equal(
		await driver.change({ action: 'rename', id: first, name: 'Past trips' }),
		true
	)
	equal(await driver.change({ action: 'restore', id: first }), true)
	equal(await driver.select([]), true)
	equal(
		(await driver.assignments()).find((item) => item.id === link.id)?.assigned,
		false
	)
	equal(await driver.select([first]), true)
	equal(
		(await driver.assignments()).find((item) => item.id === link.id)?.assigned,
		true
	)
	equal(await driver.change({ action: 'delete', id: first }), true)
	equal(
		(await driver.tags()).some((tag) => tag.id === first),
		false
	)
	equal(
		(await driver.assignments()).some((item) => item.tagId === first),
		false
	)
	equal(await driver.itemExists(), true)
}
