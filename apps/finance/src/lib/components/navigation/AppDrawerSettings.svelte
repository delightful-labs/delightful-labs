<script lang="ts">
	import AppNavigationLink from './AppNavigationLink.svelte'
	import { NavigationGroup, Navigation } from 'delightful-ui'
	import type { ComponentProps } from 'svelte'
	import AppDrawerContentSection from './AppDrawerContentSection.svelte'
	import WorkspaceSelector from '../workspaces/WorkspaceSelector.svelte'
	import QueryContent from '../shared/QueryContent.svelte'
	import WorkspaceIcon from 'tdesign-icons-svg/src/building.svg?component'
	import BanksIcon from 'tdesign-icons-svg/src/money.svg?component'
	import AccountIcon from 'tdesign-icons-svg/src/user.svg?component'
	import SettingsIcon from 'tdesign-icons-svg/src/setting.svg?component'
	let {
		copy,
		pathname,
		onNavigate,
		organizations,
		organizationId,
		organizationQueries,
		onOrganizationChange
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'account'
			| 'bankTitle'
			| 'currentWorkspace'
			| 'errorsLoadWorkspaces'
			| 'navigationSettings'
			| 'selectWorkspace'
			| 'statusLoadingWorkspaces'
			| 'workspaceEmpty'
			| 'workspaces'
		>

		pathname: string
		onNavigate: () => void
		organizations: ComponentProps<typeof WorkspaceSelector>['organizations']
		organizationId: string | null
		organizationQueries: ComponentProps<typeof QueryContent>['queries']
		onOrganizationChange: (value: string) => void
	} = $props()
</script>

<li>
	<NavigationGroup label={copy.navigationSettings} icon={SettingsIcon}>
		<AppDrawerContentSection>
			<QueryContent
				queries={organizationQueries}
				loadingMessage={copy.statusLoadingWorkspaces}
				errorMessage={copy.errorsLoadWorkspaces}
			>
				<WorkspaceSelector
					{copy}
					{organizations}
					{organizationId}
					onchange={onOrganizationChange}
				/>
			</QueryContent>
		</AppDrawerContentSection>
		<Navigation label={copy.navigationSettings}>
			<li>
				<AppNavigationLink
					href="/settings/workspace"
					{pathname}
					icon={WorkspaceIcon}
					label={copy.workspaces}
					onclick={onNavigate}
				/>
			</li>
			<li>
				<AppNavigationLink
					href="/settings/banks"
					{pathname}
					icon={BanksIcon}
					label={copy.bankTitle}
					onclick={onNavigate}
				/>
			</li>
			<li>
				<AppNavigationLink
					href="/account"
					{pathname}
					icon={AccountIcon}
					label={copy.account}
					onclick={onNavigate}
				/>
			</li>
		</Navigation>
	</NavigationGroup>
</li>
