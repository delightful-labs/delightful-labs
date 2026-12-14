<script lang="ts">
	import { Button, Checkbox, RadioGroup, RadioItem } from 'delightful-ui'
	import { type LibraryView } from '../../capture/organization.js'
	import type { Tag } from '../../capture/tags.js'
	import type { LibraryControlLabels } from '../../contracts/library.js'
	let {
		labels,
		view,
		favorites,
		tags,
		selectedTags,
		onfilter,
		ontagfilter
	}: {
		labels: LibraryControlLabels['filters']
		view: LibraryView
		favorites: boolean
		tags: Tag[]
		selectedTags: string[]
		onfilter: (view: LibraryView, favorites: boolean) => void
		ontagfilter: (keys: string[]) => void
	} = $props()
</script>

<div class="filters">
	<RadioGroup label={labels.status} value={view}>
		{#each labels.options as status}
			<RadioItem value={status.value} onchange={() => onfilter(status.value, favorites)}
				>{status.label}</RadioItem
			>
		{/each}
	</RadioGroup>
	<Button type="button" aria-pressed={favorites} onclick={() => onfilter(view, !favorites)}
		>{labels.favorites}</Button
	>
</div>
{#if tags.length}
	<div role="group" aria-label={labels.tags} class="tag-filters">
		{#each tags as tag (tag.id)}
			<Checkbox
				label={tag.name}
				checked={selectedTags.includes(tag.id)}
				onchange={(event) =>
					ontagfilter(
						event.currentTarget.checked
							? [...selectedTags, tag.id]
							: selectedTags.filter((key) => key !== tag.id)
					)}
			/>
		{/each}
	</div>
{/if}

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: end;
	}

	.tag-filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-spacing-sm);
		margin-block: var(--dui-spacing-sm);
	}
</style>
