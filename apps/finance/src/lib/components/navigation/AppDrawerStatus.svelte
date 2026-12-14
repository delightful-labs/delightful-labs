<script lang="ts">
	import { Button, ButtonContent, StatusMessage } from 'delightful-ui'
	import SyncIcon from 'tdesign-icons-svg/src/refresh.svg?component'
	import AppDrawerContentSection from './AppDrawerContentSection.svelte'
	import PwaUpdateIntegration from '../pwa/PwaUpdateIntegration.svelte'
	let {
		copy,
		bankSync,
		browserOffline,
		syncConfigured
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'bankSync' | 'bankSyncOffline' | 'databaseOffline' | 'databaseOnline' | 'updateLater'
		>

		bankSync: { visible: boolean; disabled: boolean; loading: boolean; sync: () => void }
		syncConfigured: boolean
		browserOffline: boolean
	} = $props()
</script>

<AppDrawerContentSection>
	{#if bankSync.visible}
		<Button
			disabled={browserOffline || bankSync.disabled}
			aria-busy={bankSync.loading}
			aria-describedby={browserOffline ? 'sidebar-bank-sync-offline' : undefined}
			onclick={() => bankSync.sync()}
		>
			<ButtonContent icon={SyncIcon} text={copy.bankSync} loading={bankSync.loading} />
		</Button>
		{#if browserOffline}
			<p id="sidebar-bank-sync-offline">{copy.bankSyncOffline}</p>
		{/if}
	{/if}

	<div class="sidebar-status">
		<PwaUpdateIntegration laterLabel={copy.updateLater} />
		<StatusMessage
			compact
			text={!syncConfigured
				? copy.databaseOnline
				: browserOffline
					? copy.databaseOffline
					: copy.databaseOnline}
		/>
	</div>
</AppDrawerContentSection>

<style>
	.sidebar-status {
		margin-block-start: auto;
	}
	p {
		margin: 0;
	}
</style>
