<script lang="ts">
	import type { Snippet } from 'svelte'

	let { children, actions }: { children: Snippet; actions?: Snippet } = $props()
</script>

<div class="inline-controls">
	<div class="control">{@render children()}</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	.inline-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--dui-spacing-xs, 0.5rem);
		min-inline-size: 0;
	}

	.control {
		flex: 1 1 12rem;
		min-inline-size: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-spacing-xs, 0.5rem);
		min-inline-size: 0;
		max-inline-size: 100%;
	}
</style>
