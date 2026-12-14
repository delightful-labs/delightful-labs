<script lang="ts">
	import { readingProgressText } from '../../localization/reader.js'
	import type { selectArticleActionLabels } from '../../machines/capture/library.js'
	import { t, action } from '../../localization/index.js'
	import { Button, Heading } from 'delightful-ui'
	import type { LibraryArticle } from '../../contracts/articles.js'
	import type { OrganizationRequest } from '../../capture/organization.js'
	import { articleHref } from '../../reader/routes.js'
	import { bookHref } from '../../epub/routes.js'
	import ReadingProgress from '../reader/ReadingProgress.svelte'
	import ArticleActions from './ArticleActions.svelte'
	import ArticleActionsPopover from './ArticleActionsPopover.svelte'
	let {
		labels,
		row,
		id,
		readable,
		enabled,
		onorganize,
		ontrash,
		ontags,
		onretry
	}: {
		labels: ReturnType<typeof selectArticleActionLabels>
		row: LibraryArticle
		id: string
		readable: boolean
		enabled: boolean
		onorganize: (request: OrganizationRequest, trigger: HTMLElement) => void
		ontrash: (trigger: HTMLElement) => void
		ontags: (trigger: HTMLElement) => void
		onretry: () => void
	} = $props()
</script>

<li {id} data-article-id={row.id}>
	<div class="article-header">
		<Heading id={`${id}-title`} level="h3" size="xl">
			{#if readable}<a href={row.contentKind === 'epub' ? bookHref(row.id) : articleHref(row.id)}
					>{row.title}</a
				>{:else}{row.title}{/if}
		</Heading>
	</div>
	<div class="article-metadata">
		<ReadingProgress text={readingProgressText(row.readingProgress)} />
		<ArticleActionsPopover
			label={row.contentKind === 'epub' ? action('manage', 'book') : t('library.article_actions')}
			descriptionId={`${id}-title`}
		>
			{#snippet children(dismiss)}
				<ArticleActions
					{labels}
					{row}
					{enabled}
					onorganize={(request) => {
						const trigger = dismiss()
						if (trigger) onorganize(request, trigger)
					}}
					ontrash={() => {
						const trigger = dismiss()
						if (trigger) ontrash(trigger)
					}}
					ontags={() => {
						const trigger = dismiss()
						if (trigger) ontags(trigger)
					}}
				/>
				{#if !readable && row.failure}
					<Button
						type="button"
						onclick={() => {
							dismiss()
							onretry()
						}}>{t('actions.retry')}</Button
					>
				{/if}
			{/snippet}
		</ArticleActionsPopover>
	</div>
	{#if row.excerpt}<p class="article-excerpt">{row.excerpt}</p>{/if}
</li>

<style>
	li {
		margin: 0;
		border-block-end: 1px solid var(--dui-color-foreground);
	}

	li:last-child {
		border-block-end: 0;
	}

	.article-excerpt {
		margin-block: var(--dui-spacing-xs) 0;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
</style>
