<script lang="ts">
	import type { WorkflowMessage } from '../contracts/feedback.js'
	import type { Snippet } from 'svelte'
	import { SkipControl } from 'delightful-ui'
	import { setAccountSettings } from '../runtime/account-settings.js'
	import { useWorkerLibrary } from '../runtime/worker/context.js'
	let {
		labels,
		account,
		children,
		connectionMessage,
		accountMessage,
		runtimeFeedback
	}: {
		labels: import('../../routes/$types.js').LayoutData['shell']
		account: Snippet
		children: Snippet
		connectionMessage: WorkflowMessage | undefined
		accountMessage: WorkflowMessage | undefined
		runtimeFeedback: Snippet
	} = $props()
	setAccountSettings({
		get labels() {
			return labels
		},
		get controls() {
			return account
		},
		get connectionMessage() {
			return connectionMessage
		},
		get accountMessage() {
			return accountMessage
		}
	})
	const library = useWorkerLibrary()
	const client = $derived(library.actor)
	const theme = $derived($client?.view.readerExperience.preferences.theme ?? 'system')
	$effect(() => {
		if (theme === 'system') document.documentElement.removeAttribute('data-dui-theme')
		else document.documentElement.setAttribute('data-dui-theme', theme)
		return () => document.documentElement.removeAttribute('data-dui-theme')
	})
</script>

<SkipControl href="#main-content">{labels.skip}</SkipControl>

<div class="app-shell">
	<main id="main-content" class="content">
		{@render runtimeFeedback()}
		{@render children()}
	</main>
</div>

<style>
	.app-shell {
		--dui-drawer-height: 100%;
		height: 100dvh;
		overflow: hidden;
	}
	.content {
		position: relative;
		box-sizing: border-box;
		scrollbar-gutter: stable;
		min-inline-size: 0;
		height: 100%;
		overflow: auto;
	}
	.content:has(:global(.reader-workspace)) {
		overflow-anchor: none;
	}
</style>
