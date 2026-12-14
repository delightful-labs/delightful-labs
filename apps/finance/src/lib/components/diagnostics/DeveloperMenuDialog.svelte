<script lang="ts">
	import { Button, Dialog, SkipControl } from 'delightful-ui'
	import type { Snippet } from 'svelte'

	let {
		copy,
		children,
		appId,
		serverUrl,
		browserOrigin,
		accountId,
		onOpenStateInspector
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'close'
			| 'developerAccountId'
			| 'developerBrowserOrigin'
			| 'developerJazzAppId'
			| 'developerJazzServerUrl'
			| 'developerMenu'
			| 'developerUnavailable'
			| 'openJazzInspector'
			| 'openStateInspector'
		>
		children: Snippet
		appId: string
		serverUrl: string
		browserOrigin?: string | undefined
		accountId?: string | undefined
		onOpenStateInspector: () => void
	} = $props()
	let open = $state(false)
	const dialogId = $props.id()
</script>

<SkipControl
	component={Button}
	aria-haspopup="dialog"
	aria-controls={dialogId}
	onclick={() => (open = true)}
>
	{copy.developerMenu}
</SkipControl>

<Dialog id={dialogId} heading={copy.developerMenu} bind:open closedby="any">
	<dl>
		<dt>{copy.developerBrowserOrigin}</dt>
		<dd><code>{browserOrigin || copy.developerUnavailable}</code></dd>
		<dt>{copy.developerJazzAppId}</dt>
		<dd><code>{appId || copy.developerUnavailable}</code></dd>
		<dt>{copy.developerJazzServerUrl}</dt>
		<dd><code>{serverUrl || copy.developerUnavailable}</code></dd>
		<dt>{copy.developerAccountId}</dt>
		<dd><code>{accountId || copy.developerUnavailable}</code></dd>
	</dl>
	<Button type="button" onclick={onOpenStateInspector}>{copy.openStateInspector}</Button>
	<a href="https://v2.inspector.jazz.tools/" target="_blank" rel="noopener noreferrer"
		>{copy.openJazzInspector}</a
	>
	{@render children()}
	<Button type="button" onclick={() => (open = false)}>{copy.close}</Button>
</Dialog>
