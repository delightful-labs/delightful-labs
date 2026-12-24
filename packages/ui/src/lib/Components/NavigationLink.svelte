<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte'
	import type {
		HTMLAnchorAttributes,
		HTMLButtonAttributes
	} from 'svelte/elements'
	import Icon from './Icon.svelte'

	let {
		button,
		icon,
		children,
		trailing,
		class: className,
		...attributes
	}: Omit<HTMLAnchorAttributes, 'children'> & {
		/** Render a native action button with the same navigation-item presentation. */
		button?: Omit<HTMLButtonAttributes, 'children' | 'class'>
		icon?: ComponentProps<typeof Icon>['icon']
		children: Snippet
		/** Non-interactive supplementary content, such as a count. */
		trailing?: Snippet
	} = $props()
</script>

{#snippet content()}
	{#if icon}<Icon {icon} width="1.25em" height="1.25em" />{/if}
	<span class="label">{@render children()}</span>
	{#if trailing}<span class="trailing">{@render trailing()}</span>{/if}
{/snippet}

{#if button}
	<button type="button" {...button} class={['navigation-link', className]}>
		{@render content()}
	</button>
{:else}
	<a {...attributes} class={['navigation-link', className]}
		>{@render content()}</a
	>
{/if}

<style>
	.navigation-link {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--dui-navigation-item-gap, 0.5rem);
		min-block-size: var(--dui-navigation-link-min-height, 44px);
		padding: var(--dui-navigation-item-padding, 0.5rem 1rem);
		font-family: var(
			--dui-font-family-interactive,
			'Cascadia Code',
			ui-monospace,
			monospace
		);
		overflow-wrap: anywhere;
	}
	button.navigation-link {
		inline-size: 100%;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: inherit;
		font-size: inherit;
		line-height: inherit;
		text-align: start;
		text-decoration-line: underline;
		text-decoration-color: var(--dui-color-accent);
		text-decoration-thickness: 2px;
		text-underline-offset: 0.2em;
		text-decoration-skip-ink: auto;
		cursor: pointer;
	}
	button.navigation-link:hover:not(:disabled) {
		text-decoration-style: dashed;
	}
	button.navigation-link:disabled {
		opacity: var(--dui-button-disabled-opacity, 0.5);
		cursor: not-allowed;
	}
	.label {
		min-inline-size: 0;
	}
	.trailing {
		margin-inline-start: auto;
	}
	.navigation-link[aria-current='page'] {
		background: var(
			--dui-navigation-current-background,
			var(--dui-color-accent, #94ff47)
		);
		color: var(
			--dui-navigation-current-color,
			var(--dui-color-on-accent, #262626)
		);
		font-weight: var(--dui-navigation-current-font-weight, 600);
		text-decoration: none;
	}
	.navigation-link:focus-visible {
		outline: 2px dashed var(--dui-color-foreground, currentColor);
		outline-offset: -2px;
	}
</style>
