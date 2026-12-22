<script lang="ts">
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { Heading, Text } from 'delightful-ui'
	import type { Snippet } from 'svelte'
	import SplitRow from '../shared/SplitRow.svelte'

	let {
		title,
		action,
		actions
	}: {
		title: string
		action?: { href: string; label: string }
		actions?: Snippet
	} = $props()
</script>

{#snippet heading()}
	<Heading level="h1">{title}</Heading>
	{#if action}<Text><AppLink href={action.href}>{action.label}</AppLink></Text>{/if}
{/snippet}

{#if actions}
	<SplitRow trailing={actions}>
		<div>{@render heading()}</div>
	</SplitRow>
{:else}
	{@render heading()}
{/if}
