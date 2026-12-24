<script lang="ts">
	import type { selectArticleActionLabels } from '../../machines/capture/library.js'
	import { t, noun } from '../../localization/index.js'
	import { Button, Select } from 'delightful-ui'
	import type { LibraryArticle } from '../../contracts/articles.js'
	import {
		articleStatuses,
		isArticleStatus,
		type OrganizationRequest
	} from '../../capture/organization.js'
	let {
		labels,
		row,
		enabled,
		onorganize,
		ontrash,
		ontags
	}: {
		labels: ReturnType<typeof selectArticleActionLabels>
		row: LibraryArticle
		enabled: boolean
		onorganize: (request: OrganizationRequest) => void
		ontrash: (trigger: HTMLElement) => void
		ontags: (trigger: HTMLElement) => void
	} = $props()
</script>

<div class="organization-controls">
	<Select
		label={t('library.status_label')}
		value={row.status ?? 'inbox'}
		disabled={!enabled}
		onchange={(event) => {
			const value = event.currentTarget.value
			if (isArticleStatus(value)) onorganize({ id: row.id, field: 'status', value })
		}}
	>
		{#each articleStatuses as status}
			<option value={status}>{t(`library.views.${status}`)}</option>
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
		>{noun('tag', 2)}</Button
	>
</div>

<style>
	.organization-controls {
		display: grid;
		gap: var(--dui-spacing-sm);
	}
</style>
