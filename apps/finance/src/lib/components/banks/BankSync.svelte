<script lang="ts">
	import Icon from '../navigation/AppIcon.svelte'
	import {
		Button,
		ButtonContent,
		Details,
		InputText,
		LoadingSpinner,
		Select,
		Stepper,
		StatusMessage
	} from 'delightful-ui'
	import SearchIcon from 'tdesign-icons-svg/src/search.svg?component'
	import RefreshIcon from 'tdesign-icons-svg/src/refresh.svg?component'
	import WifiNoIcon from 'tdesign-icons-svg/src/wifi-no.svg?component'
	import { type BankPresentation } from '#lib/contracts/bank-presentation-contract.js'
	let {
		browserOffline,
		view,
		syncDisabled = false,
		onTestEncryption,
		onVerifyDecryption,
		onSaveConnection,
		onConnect,
		onDiscover,
		onReconnect,
		onSync,
		onMap,
		onCreateAccount,
		onDisconnect,
		onCancel
	}: {
		browserOffline: boolean
		view: BankPresentation
		syncDisabled?: boolean
		onTestEncryption: () => void
		onVerifyDecryption: () => void
		onSaveConnection: () => void
		onConnect: (token: string) => void
		onDiscover: () => void
		onReconnect: () => void
		onSync: () => void
		onMap: (providerId: string, accountId: string) => void
		onCreateAccount: (providerId: string) => void
		onDisconnect: () => void
		onCancel: () => void
	} = $props()
	const status = $derived(view.status)
	const outcome = $derived(view.history)
	const providerAccounts = $derived(view.providerAccounts)
	const busy = $derived(view.activity.kind === 'working')
	const setupStep = $derived(view.mode.kind === 'setup' ? view.mode.step : 0)
	const setupPanel = $derived(view.mode.kind === 'setup' ? view.mode.panel : null)
	const labels = $derived(view.labels)
	const setupActions = $derived({
		encrypt: onTestEncryption,
		verify: onVerifyDecryption,
		save: onSaveConnection
	})

	let token = $state('')
	const statusText = $derived(status?.text ?? '')
	const outcomeText = $derived(outcome?.text ?? '')
	const setupSteps = $derived(view.steps)
</script>

{#snippet connectionSetup()}
	{#if labels}
		{#if browserOffline}
			<div class="offline-message" role="status">
				<Icon icon={WifiNoIcon} style="width: 6rem; height: 6rem;" />
				<p>{labels.setupOffline}</p>
			</div>
		{:else}
			<div class="setup-flow">
				<Stepper
					steps={[...setupSteps]}
					currentStep={setupSteps[setupStep]?.id ?? 'connect'}
					label={labels.setupProgress}
					completedLabel={labels.stepCompleted}
					upcomingLabel={labels.stepUpcoming}
				/>
				<p>{labels.passkeyHelp}</p>
				{#if setupPanel}
					<section aria-live="polite" aria-atomic="true">
						<h2>{setupPanel.title}</h2>
						<p>{setupPanel.body}</p>
						{#if setupPanel.busy}<LoadingSpinner role="presentation" aria-hidden="true" />{/if}
						{#if setupPanel.action}<Button
								type="button"
								onclick={setupActions[setupPanel.action.kind]}>{setupPanel.action.label}</Button
							>{/if}
					</section>
					<Button type="button" onclick={onCancel}>{labels.cancel}</Button>
				{:else}
					<form
						onsubmit={(event) => {
							event.preventDefault()
							const value = token
							token = ''
							onConnect(value)
						}}
					>
						<div class="token-field">
							<InputText
								label={labels.token}
								id="simplefin-token"
								autocomplete="off"
								bind:value={token}
								disabled={busy}
							/>
						</div>
						<Button type="submit" disabled={busy || !token.trim()}>{labels.createPasskey}</Button>
					</form>
				{/if}
			</div>
		{/if}
	{/if}
{/snippet}

{#if labels}
	<div class="bank-flow">
		<p>{labels.manualOnly}</p>
		{#if status}
			<p role="status" aria-live="polite">{statusText}</p>
		{/if}
		{#if outcomeText}<p>{outcomeText}</p>{/if}
		{#if view.logging?.kind === 'notStarted' || view.logging?.kind === 'resultUnrecorded'}
			<StatusMessage variant="error" text={labels.logResultFailed} />
		{/if}
		{#if view.activity.kind === 'working' && view.activity.indicator === 'provider'}<LoadingSpinner
				role="presentation"
				aria-hidden="true"
			/>{/if}
		{#if view.mode.kind === 'restricted'}
			<p>{labels.restricted}</p>
		{:else}
			{#if view.mode.kind === 'setup'}
				{@render connectionSetup()}
			{/if}
			{#if view.mode.kind === 'connected'}
				<Button type="button" onclick={onDiscover} disabled={busy} aria-busy={busy}>
					<ButtonContent icon={SearchIcon} text={labels.discoverAccounts} loading={busy} />
				</Button>

				{#if busy}<Button type="button" onclick={onCancel}>{labels.cancel}</Button>{/if}
				{#if providerAccounts.some((provider) => provider.mapping.kind === 'unmapped')}
					<Button type="button" onclick={onReconnect} disabled={busy}>
						{labels.reconnectAccounts}
					</Button>
				{/if}
				<ul>
					{#each providerAccounts as provider (provider.id)}
						<li>
							<p>{provider.name}</p>
							{#if provider.mapping.kind === 'linked'}
								<p>{provider.linkedLabel}</p>
							{:else if provider.mapping.kind === 'broken'}
								<p>{labels.mappingFailed}</p>
							{:else}
								<Button type="button" disabled={busy} onclick={() => onCreateAccount(provider.id)}
									>{provider.addAccountLabel}</Button
								>
							{/if}
							{#if provider.showExisting}
								<Select
									label={labels.linkAccount}
									value={provider.selectedAccountId}
									disabled={busy}
									onchange={(event) => {
										if (event.currentTarget.value) onMap(provider.id, event.currentTarget.value)
									}}
								>
									<option value="" disabled>{labels.selectAccount}</option>
									{#each provider.availableAccounts as account (account.id)}<option
											value={account.id}>{account.name}</option
										>{/each}
								</Select>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if view.mode.kind === 'connected'}
				<div class="connection-actions">
					<Button
						type="button"
						onclick={onSync}
						disabled={browserOffline || busy || syncDisabled}
						aria-busy={busy}
						aria-describedby={browserOffline ? 'bank-sync-offline' : undefined}
					>
						<ButtonContent icon={RefreshIcon} text={labels.sync} loading={busy} />
					</Button>
					<Button type="button" onclick={onDisconnect} disabled={busy}>{labels.disconnect}</Button>
				</div>
				{#if browserOffline}
					<p id="bank-sync-offline">{labels.syncOffline}</p>
				{/if}
				{#if view.mode.recovery === 'available'}
					<Details summary={labels.lostPasskey}>
						<div class="setup-flow">
							<p>{labels.recovery}</p>
							{@render connectionSetup()}
						</div>
					</Details>
				{/if}
			{/if}
		{/if}
	</div>
{/if}

<style>
	.offline-message {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--dui-space-sm, 1rem);
		text-align: center;
	}

	.bank-flow,
	.setup-flow,
	section {
		display: flex;
		flex-direction: column;
		gap: var(--dui-space-sm, 1rem);
	}

	section {
		align-items: flex-start;
	}

	.connection-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--dui-space-sm, 1rem);
	}

	form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--dui-space-sm, 1rem);
	}

	.token-field {
		flex: 1 1 16rem;
		min-inline-size: 0;
	}

	h2,
	p,
	ul {
		margin: 0;
	}
</style>
