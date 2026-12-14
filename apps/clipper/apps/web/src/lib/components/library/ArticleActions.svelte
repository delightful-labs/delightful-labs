<script lang="ts">
	import type { ArticleControlLabels } from '../../machines/capture/library.js'
	import { Button, Select } from 'delightful-ui'
	import type { LibraryArticle } from '../../contracts/articles.js'
	import { isArticleStatus, type OrganizationRequest } from '../../capture/organization.js'
	let {
		labels,
		row,
		enabled,
		onorganize,
		ontrash,
		ontags
	}: {
		labels: ArticleControlLabels
		row: LibraryArticle
		enabled: boolean
		onorganize: (request: OrganizationRequest) => void
		ontrash: (trigger: HTMLElement) => void
		ontags: (trigger: HTMLElement) => void
	} = $props()
</script>

<div class="organization-controls">
	<Select
		label={labels.status}
		value={row.status ?? 'inbox'}
		disabled={!enabled}
		onchange={(event) => {
			const value = event.currentTarget.value
			if (isArticleStatus(value)) onorganize({ id: row.id, field: 'status', value })
		}}
	>
		{#each labels.statuses as status}
			<option value={status.value}>{status.label}</option>
		{/each}
	</Select>
	<Button
		type="button"
		appearance="flat"
		aria-pressed={row.favorite === true}
		disabled={!enabled}
		onclick={() => onorganize({ id: row.id, field: 'favorite', value: !row.favorite })}
		>{labels.favorite}</Button
	>
	<Button
		type="button"
		appearance="flat"
		disabled={!enabled}
		onclick={(event) => ontrash(event.currentTarget)}>{labels.trash}</Button
	>
	<Button appearance="flat" disabled={!enabled} onclick={(event) => ontags(event.currentTarget)}
		>{labels.tags}</Button
	>
</div>

<style>
	.organization-controls {
		display: grid;
		gap: var(--dui-spacing-sm);
	}
</style>
