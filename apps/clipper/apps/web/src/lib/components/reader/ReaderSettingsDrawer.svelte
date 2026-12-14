<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { Drawer } from 'delightful-ui'
	import type { Snippet } from 'svelte'
	import { MediaQuery } from 'svelte/reactivity'
	import type { ReaderPreferences, ReaderPreferenceChange } from '../../reader/schema.js'
	import type { ReaderHeading } from '../../reader/structure.js'
	import ReaderToolbar from './ReaderToolbar.svelte'

	let {
		labels,
		id,
		open = $bindable(false),
		sourceUrl,
		preferences,
		progress,
		progressText,
		contents,
		focused,
		enabled,
		headings,
		onchange,
		onfocus,
		onreflow,
		onclose
	}: {
		labels: ReaderControlLabels
		id: string
		open?: boolean
		sourceUrl: string | undefined
		preferences: ReaderPreferences
		progressText: string | undefined
		progress?: number | undefined
		contents?: Snippet<[() => void]> | undefined
		focused: boolean
		enabled: boolean
		headings: ReaderHeading[]
		onchange: (change: ReaderPreferenceChange) => void
		onfocus: () => void
		onreflow: () => void
		onclose: () => void
	} = $props()
	let toolbar: ReturnType<typeof ReaderToolbar> | undefined = $state()
	const viewport = new MediaQuery('(max-width: 48rem)', false)
	const mobile = $derived(viewport.current)
	const modal = $derived(mobile && open && !focused)

	export function isModal() {
		return modal
	}
	export function focusControl() {
		toolbar?.focusControl()
	}
</script>

<Drawer
	{id}
	bind:open
	hidden={focused}
	class="reader-drawer"
	style={`--dui-drawer-height: ${open ? '100dvh' : '0px'}`}
	side="right"
	heading={labels.controls}
	headingHidden
	showCloseButton={false}
	closeLabel={labels.close}
	onopenchange={(open) => {
		onreflow()
		if (!open) onclose()
	}}
>
	<ReaderToolbar
		{labels}
		bind:this={toolbar}
		oncontents={() => {
			if (mobile) open = false
		}}
		{sourceUrl}
		{preferences}
		{progress}
		{progressText}
		{contents}
		{enabled}
		{headings}
		onchange={(change) => {
			onreflow()
			onchange(change)
		}}
		{onfocus}
	/>
</Drawer>
{#if modal}
	<button
		class="settings-dismiss"
		type="button"
		aria-label={labels.close}
		onclick={() => (open = false)}
	></button>
{/if}

<style>
	:global(.reader-drawer) {
		--dui-drawer-width: clamp(18rem, 30vw, 24rem);
		--dui-drawer-padding: 0 0 0 var(--dui-spacing-md);
	}

	@media (max-width: 48rem) {
		:global(.reader-drawer) {
			--dui-drawer-width: calc(100% - 3.5rem);
			--dui-drawer-padding: 0 0 0 var(--dui-spacing-sm);
			grid-area: 1 / 1;
			justify-self: end;
			z-index: 2;
		}

		.settings-dismiss {
			grid-area: 1 / 1;
			align-self: start;
			justify-self: start;
			position: sticky;
			inset-block-start: 0;
			inline-size: 3.5rem;
			block-size: var(--dui-drawer-height);
			padding: 0;
			border: 0;
			background: transparent;
			z-index: 2;
		}
	}
</style>
