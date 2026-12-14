<script lang="ts">
	import AppNavigationLink from './AppNavigationLink.svelte'
	import type { Snippet } from 'svelte'
	import { Navigation } from 'delightful-ui'
	import { INCOME_PATH, EXPENSES_PATH } from '#lib/domain/transaction-kind.js'
	import OverviewIcon from 'tdesign-icons-svg/src/dashboard.svg?component'
	import ExpensesIcon from 'tdesign-icons-svg/src/arrow-up.svg?component'
	import IncomeIcon from 'tdesign-icons-svg/src/arrow-down.svg?component'
	import TransfersIcon from 'tdesign-icons-svg/src/swap.svg?component'
	import CategoriesIcon from 'tdesign-icons-svg/src/root-list.svg?component'
	import TagsIcon from 'tdesign-icons-svg/src/tag.svg?component'
	import LoginIcon from 'tdesign-icons-svg/src/login.svg?component'

	let {
		copy,
		pathname,
		onNavigate,
		children
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'categories'
			| 'expenses'
			| 'income'
			| 'navigationLabel'
			| 'navigationLogin'
			| 'navigationOverview'
			| 'tags'
			| 'transfers'
		>

		pathname: string
		onNavigate: () => void
		children: Snippet
	} = $props()
</script>

<Navigation label={copy.navigationLabel}>
	<li>
		<AppNavigationLink
			href="/"
			{pathname}
			icon={OverviewIcon}
			label={copy.navigationOverview}
			onclick={onNavigate}
		/>
	</li>
	<li>
		<AppNavigationLink
			href={EXPENSES_PATH}
			{pathname}
			icon={ExpensesIcon}
			label={copy.expenses}
			onclick={onNavigate}
		/>
	</li>
	<li>
		<AppNavigationLink
			href={INCOME_PATH}
			{pathname}
			icon={IncomeIcon}
			label={copy.income}
			onclick={onNavigate}
		/>
	</li>

	<li>
		<AppNavigationLink
			href="/transfers"
			{pathname}
			icon={TransfersIcon}
			label={copy.transfers}
			onclick={onNavigate}
		/>
	</li>

	<li>
		<AppNavigationLink
			href="/settings/categories"
			{pathname}
			icon={CategoriesIcon}
			label={copy.categories}
			onclick={onNavigate}
		/>
	</li>
	<li>
		<AppNavigationLink
			href="/settings/tags"
			{pathname}
			icon={TagsIcon}
			label={copy.tags}
			onclick={onNavigate}
		/>
	</li>
	{@render children()}
	<li>
		<AppNavigationLink
			href="/login"
			{pathname}
			icon={LoginIcon}
			label={copy.navigationLogin}
			onclick={onNavigate}
		/>
	</li>
</Navigation>
