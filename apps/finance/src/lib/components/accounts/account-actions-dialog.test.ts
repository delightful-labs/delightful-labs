import { accountArchiveControl } from '../../machines/accounts/account-archive.js'
import { financeControlText as controlLabels } from '../../localization/application.js'
import { describe, expect, it } from 'vitest'
import { render } from 'svelte/server'
import type { ComponentProps } from 'svelte'
import AccountActionsDialog from './AccountActionsDialog.svelte'

const account = {
	id: 'account',
	organizationId: 'workspace',
	name: 'Cash',
	kind: 'cash',
	currency: 'USD',
	archivedAt: null,
	catalogScope: null
} satisfies NonNullable<ComponentProps<typeof AccountActionsDialog>['account']>
const props = {
	copy: controlLabels([account]),
	account,
	archiveControl: accountArchiveControl('available'),
	canShare: true,
	open: true,
	onArchive: () => {},
	onShare: () => {}
} satisfies ComponentProps<typeof AccountActionsDialog>

describe('account actions', () => {
	it('offers sharing and archive for an eligible account', () => {
		const { body } = render(AccountActionsDialog, { props })
		expect(body).toContain('Share Cash')
		expect(body).toContain('Archive')
	})
	it('keeps archive available when sharing administration is unavailable', () => {
		const { body } = render(AccountActionsDialog, { props: { ...props, canShare: false } })
		expect(body).not.toContain('Share Cash')
		expect(body).toContain('Archive')
		expect(body).not.toMatch(/<button[^>]*disabled/)
	})
	it('does not offer mutations for an unavailable account', () => {
		const { body } = render(AccountActionsDialog, { props: { ...props, account: undefined } })
		expect(body).not.toContain('Share Cash')
		expect(body).not.toContain('Archive')
	})
})
