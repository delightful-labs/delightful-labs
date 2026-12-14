<script lang="ts">
	import OfflineShell from '../lib/integrations/OfflineShell.svelte'
	import type { Snippet } from 'svelte'
	import {
		PUBLIC_JAZZ_APP_ID,
		PUBLIC_JAZZ_SERVER_URL,
		CAPTURE_GATEWAY_ENABLED
	} from '$app/env/public'
	import 'delightful-ui/theme.css'
	import AppShell from '../lib/integrations/AppShell.svelte'
	import Application from '../lib/integrations/Application.svelte'
	let { children, data }: { children: Snippet; data: import('./$types.js').LayoutData } = $props()
	let admitted = $state(false)
	const serverUrl = $derived(
		PUBLIC_JAZZ_SERVER_URL === 'same-origin'
			? new URL('/jazz', window.location.origin).href
			: PUBLIC_JAZZ_SERVER_URL
	)
</script>

<svelte:head><title>{data.shell.title}</title></svelte:head>
{#if !admitted}<div><h1>{data.shell.title}</h1></div>{/if}
{#if admitted}
	<Application
		reloadLabel={data.shell.reload}
		appId={PUBLIC_JAZZ_APP_ID}
		{serverUrl}
		gatewayEnabled={CAPTURE_GATEWAY_ENABLED}
	>
		{#snippet shell(account, content, connectionMessage, accountMessage, runtimeFeedback)}
			<AppShell labels={data.shell} {account} {connectionMessage} {accountMessage} {runtimeFeedback}
				>{@render content()}</AppShell
			>
		{/snippet}
		{@render children()}
	</Application>
{/if}
<div data-offline-shell>
	<OfflineShell
		onAdmission={() => {
			admitted = true
		}}
	/>
</div>

<style>
	/**
	* @todo: these should be moved to DUI
	*/
	:global(body) {
		--dui-border-width: 1px;
		--dui-heading-font-weight: 500;
	}
</style>
