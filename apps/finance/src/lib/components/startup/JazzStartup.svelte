<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import Icon from '../navigation/AppIcon.svelte'
	import { Button } from 'delightful-ui'
	import LoadingContent from '../shared/LoadingContent.svelte'
	import RefreshIcon from 'tdesign-icons-svg/src/refresh.svg?component'

	let {
		error = false,
		message,
		onRetry
	}: {
		error?: boolean
		message: string
		onRetry?: () => void
	} = $props()
</script>

<div class:recoverable={error && Boolean(onRetry)}>
	<LoadingContent
		style={error && onRetry ? '--dui-loading-screen-min-height: auto' : undefined}
		variant={error ? 'error' : 'loading'}
		text={message}
	/>
	{#if error && onRetry}
		<Button type="button" onclick={onRetry}>
			<Icon style="width: 1em; height: 1em;" icon={RefreshIcon} />
			{m['actions.retry']()}
		</Button>
	{/if}
</div>

<style>
	.recoverable {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: var(--dui-space-sm, 1rem);
	}
</style>
