<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { Button, Heading } from 'delightful-ui'
	import type { Snippet } from 'svelte'
	import ContentsNavigation from './ContentsNavigation.svelte'
	import type { ReaderHeading } from '../../reader/structure.js'
	import ThemeSettings from './ThemeSettings.svelte'
	import FontSettings from './FontSettings.svelte'
	import ReadingProgress from './ReadingProgress.svelte'
	import type { ReaderPreferenceChange, ReaderPreferences } from '../../reader/schema.js'
	let {
		labels,
		oncontents,
		headings,
		preferences,
		progress,
		progressText,
		contents,
		sourceUrl,
		enabled,
		onchange,
		onfocus
	}: {
		labels: ReaderControlLabels
		oncontents: () => void
		headings: ReaderHeading[]
		preferences: ReaderPreferences
		progressText: string | undefined
		progress?: number | undefined
		contents?: Snippet<[() => void]> | undefined
		sourceUrl: string | undefined
		enabled: boolean
		onchange: (change: ReaderPreferenceChange) => void
		onfocus: () => void
	} = $props()
	let focusButton: ReturnType<typeof Button> | undefined = $state()

	export function focusControl() {
		focusButton?.focus({ preventScroll: true })
	}
</script>

<div class="reader-settings">
	<div class="settings-heading">
		<Heading level="h2" size="lg">{labels.controls}</Heading>
		<div class="control-spacer" aria-hidden="true"></div>
	</div>
	<Button bind:this={focusButton} onclick={onfocus}>{labels.focus}</Button>
	<a href="/">{labels.library}</a>
	{#if sourceUrl}<a href={sourceUrl} rel="noreferrer">{labels.original}</a>{/if}
	{#if progress !== undefined}<ReadingProgress text={progressText ?? ''} />{/if}
	{#if contents}{@render contents(oncontents)}{:else}<ContentsNavigation
			{labels}
			{headings}
			onnavigate={oncontents}
		/>{/if}
	<ThemeSettings
		{labels}
		value={preferences.theme}
		disabled={!enabled}
		onchange={(value) => onchange({ documentId: null, field: 'theme', value })}
	/>
	<FontSettings {labels} value={preferences} disabled={!enabled} {onchange} />
</div>

<style>
	.reader-settings {
		display: grid;
		gap: var(--dui-space-sm);
		min-inline-size: 0;
	}

	.settings-heading {
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--app-control-size, 44px);
		align-items: center;
		gap: var(--dui-spacing-xs);
	}

	.control-spacer {
		block-size: var(--app-control-size, 44px);
	}
</style>
