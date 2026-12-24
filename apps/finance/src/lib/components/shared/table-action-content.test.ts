import { render } from 'svelte/server'
import { expect, it } from 'vitest'
import TableActionContent from './TableActionContent.svelte'
import type { ComponentProps } from 'svelte'

const actions: ComponentProps<typeof TableActionContent>['action'][] = [
	'manage',
	'edit',
	'save',
	'cancel',
	'archive',
	'restore',
	'delete'
]
for (const action of actions) {
	it(`retains the caller's translated ${action} label as text alongside a decorative library icon`, () => {
		const html = render(TableActionContent, {
			props: { action, label: 'Action <Wallet> & Co' }
		}).body
		expect(html).toContain('<svg')
		expect(html).toContain('aria-hidden="true"')
		expect(html).not.toContain('aria-label=')
		expect(html).toContain('Action &lt;Wallet> &amp; Co')
	})
}
