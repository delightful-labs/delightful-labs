<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { getLocale, isLocale, setLocale } from '#lib/paraglide/runtime.js'
	import AppNavigationLink from './AppNavigationLink.svelte'
	import { NavigationGroup, Navigation, NavigationLink, Select } from 'delightful-ui'
	import type { ComponentProps } from 'svelte'
	import AppDrawerContentSection from './AppDrawerContentSection.svelte'
	import WorkspaceSelector from '../workspaces/WorkspaceSelector.svelte'
	import QueryContent from '../shared/QueryContent.svelte'
	import WorkspaceIcon from 'tdesign-icons-svg/src/building.svg?component'
	import BanksIcon from 'tdesign-icons-svg/src/money.svg?component'
	import AccountIcon from 'tdesign-icons-svg/src/user.svg?component'
	import LoginIcon from 'tdesign-icons-svg/src/login.svg?component'
	import LogoutIcon from 'tdesign-icons-svg/src/logout.svg?component'
	import SettingsIcon from 'tdesign-icons-svg/src/setting.svg?component'
	let {
		pathname,
		onNavigate,
		canSignOut,
		signOutBusy,
		onSignOut,
		organizations,
		organizationId,
		organizationQueries,
		onOrganizationChange
	}: {
		pathname: string
		onNavigate: () => void
		canSignOut: boolean
		signOutBusy: boolean
		onSignOut: () => void
		organizations: ComponentProps<typeof WorkspaceSelector>['organizations']
		organizationId: string | null
		organizationQueries: ComponentProps<typeof QueryContent>['queries']
		onOrganizationChange: (value: string) => void
	} = $props()
	function changeLanguage(event: Event) {
		if (!(event.currentTarget instanceof HTMLSelectElement)) return
		const locale = event.currentTarget.value
		if (isLocale(locale) && locale !== getLocale()) setLocale(locale)
	}
</script>

<li>
	<NavigationGroup label={m['navigation.settings']()} icon={SettingsIcon}>
		<AppDrawerContentSection>
			<QueryContent
				queries={organizationQueries}
				loadingMessage={m['status.loading_subject']({
					subject: m['nouns.workspace']({ count: 2 })
				})}
				errorMessage={m['errors.load_subject']({
					subject: m['nouns.workspace']({ count: 2 })
				})}
			>
				<WorkspaceSelector {organizations} {organizationId} onchange={onOrganizationChange} />
			</QueryContent>
		</AppDrawerContentSection>
		<AppDrawerContentSection>
			<Select label={m['labels.language']()} value={getLocale()} onchange={changeLanguage}>
				<option value="en" lang="en">English</option>
				<option value="sw" lang="sw">Kiswahili</option>
			</Select>
		</AppDrawerContentSection>
		<Navigation label={m['navigation.settings']()}>
			<li>
				<AppNavigationLink
					href="/settings/workspace"
					{pathname}
					icon={WorkspaceIcon}
					label={m['nouns.workspace']({ count: 2 })}
					onclick={onNavigate}
				/>
			</li>
			<li>
				<AppNavigationLink
					href="/settings/banks"
					{pathname}
					icon={BanksIcon}
					label={m['bank.title']()}
					onclick={onNavigate}
				/>
			</li>
			<li>
				<AppNavigationLink
					href="/account"
					{pathname}
					icon={AccountIcon}
					label={m['nouns.account']({ count: 1 })}
					onclick={onNavigate}
				/>
			</li>
			<li>
				{#if canSignOut || signOutBusy}
					<NavigationLink
						icon={LogoutIcon}
						button={{
							disabled: signOutBusy,
							'aria-busy': signOutBusy,
							onclick: () => {
								onSignOut()
								onNavigate()
							}
						}}>{m['actions.sign_out']()}</NavigationLink
					>
				{:else}
					<AppNavigationLink
						href="/login"
						{pathname}
						icon={LoginIcon}
						label={m['navigation.login']()}
						onclick={onNavigate}
					/>
				{/if}
			</li>
		</Navigation>
	</NavigationGroup>
</li>
