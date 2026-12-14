<script lang="ts">
	import AccountSelection from '../accounts/AccountSelection.svelte'
	import AppNavigationLink from './AppNavigationLink.svelte'
	import { Button, ButtonContent, NavigationGroup, Navigation } from 'delightful-ui'
	import { type ComponentProps, type Snippet } from 'svelte'
	import AppDrawerContentSection from './AppDrawerContentSection.svelte'
	import QueryContent from '../shared/QueryContent.svelte'
	import AccountsIcon from 'tdesign-icons-svg/src/wallet.svg?component'
	import EditIcon from 'tdesign-icons-svg/src/edit.svg?component'
	import AddIcon from 'tdesign-icons-svg/src/add.svg?component'
	let {
		copy,
		pathname,
		onNavigate,
		accountCreation,
		accounts,
		accountBalances = null,
		selectedAccountIds,
		accountQueries,
		onAccountChange,
		onAllAccountsChange,
		editingAccountOrder,
		canToggleAccountOrder,
		canMoveAccount,
		onEditAccountOrder,
		onDoneAccountOrder,
		onMoveAccount
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'accountRows'
			| 'accounts'
			| 'addAccount'
			| 'allAccounts'
			| 'calculatedBalance'
			| 'editOrder'
			| 'errorsLoadAccounts'
			| 'filterAccounts'
			| 'manageAccounts'
			| 'noAccountsYet'
			| 'statusDone'
			| 'statusLoadingAccounts'
		>

		pathname: string
		onNavigate: () => void
		accountCreation: Snippet<[Snippet<[() => void, boolean]>]>
		accountBalances?: ReadonlyMap<string, bigint> | null
		accounts: ComponentProps<typeof AccountSelection>['accounts']
		selectedAccountIds: readonly string[] | null
		accountQueries: ComponentProps<typeof QueryContent>['queries']
		onAccountChange: (accountId: string, checked: boolean) => void
		onAllAccountsChange: (checked: boolean) => void
		editingAccountOrder: boolean
		canToggleAccountOrder: boolean
		canMoveAccount: (id: string, direction: 'up' | 'down') => boolean
		onEditAccountOrder: () => void
		onDoneAccountOrder: () => void
		onMoveAccount: (id: string, direction: 'up' | 'down') => void
	} = $props()
</script>

{#snippet accountCreationTrigger(open: () => void, disabled: boolean)}
	<Button type="button" {disabled} onclick={open} style="--dui-button-content-icon-size: 1.25rem;">
		<ButtonContent icon={AddIcon} text={copy.addAccount} />
	</Button>
{/snippet}
<li>
	<NavigationGroup label={copy.accounts} icon={AccountsIcon}>
		<section aria-label={copy.accounts}>
			<AppDrawerContentSection>
				<QueryContent
					queries={accountQueries}
					loadingMessage={copy.statusLoadingAccounts}
					errorMessage={copy.errorsLoadAccounts}
				>
					{#if accounts.length > 0}
						<AccountSelection
							{copy}
							{accounts}
							{accountBalances}
							{selectedAccountIds}
							{onAccountChange}
							{onAllAccountsChange}
							ordering={{
								editing: editingAccountOrder,
								canToggle: canToggleAccountOrder,
								canMove: canMoveAccount,
								onMove: onMoveAccount,
								onEdit: onEditAccountOrder,
								onDone: onDoneAccountOrder
							}}
						/>
					{:else}
						<p>
							{copy.noAccountsYet}
						</p>
					{/if}
				</QueryContent>

				{@render accountCreation(accountCreationTrigger)}
			</AppDrawerContentSection>
		</section>
		<Navigation label={copy.accounts}>
			<li>
				<AppNavigationLink
					href="/accounts"
					{pathname}
					icon={EditIcon}
					label={copy.manageAccounts}
					onclick={onNavigate}
				/>
			</li>
		</Navigation>
	</NavigationGroup>
</li>

<style>
	p {
		margin: 0;
	}
</style>
