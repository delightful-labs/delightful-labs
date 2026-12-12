<script module lang="ts">
	import { newTag, type NewTag } from 'delightful-tags'
</script>

<script lang="ts">
	import { untrack } from 'svelte'
	import type { LibraryClient } from '../runtime/worker/client.js'
	import { Button, Dialog, TagInput } from 'delightful-ui'
	import type { LibraryArticle } from '../contracts/articles.js'
	import { tagComparisonKey, type Tag } from '../capture/tags.js'

	import { action, noun, t } from '../localization/index.js'
	let {
		actor,
		row,
		tags,
		enabled,
		onclose,
		open = $bindable(false)
	}: {
		actor: LibraryClient
		row: LibraryArticle | undefined
		tags: Tag[]
		enabled: boolean
		onclose?: () => void
		open?: boolean
	} = $props()
	// Library's keyed client lifetime owns this editor and its scoped commands.
	const client = untrack(() => actor)
	const send = (event: Parameters<LibraryClient['tags']>[0]) => client.tags(event)
	const form = $derived($client.tagForm)
	let creation: NewTag | undefined
	let inputHost = $state<HTMLDivElement>()
	let pendingFocus = $state<{ target: HTMLElement; keys: string[] }>()
	$effect(() => {
		if (!enabled || !pendingFocus) return
		const pending = pendingFocus
		const selected = (row?.tags ?? []).map((tag) => tag.id).sort()
		if (
			selected.length !== pending.keys.length ||
			selected.some((key, index) => key !== pending.keys[index])
		)
			return
		const target = pending.target
		pendingFocus = undefined
		if (document.activeElement !== document.body) return
		if (target.isConnected) target.focus()
		else inputHost?.querySelector<HTMLInputElement>('input[type="text"]')?.focus()
	})
</script>

<Dialog
	heading={noun('tag', 2)}
	bind:open
	closedby="any"
	onclose={() => {
		send({ type: 'RESET' })
		onclose?.()
	}}
>
	{#if open && row}
		{@const article = row}
		{#key article.id}
			<div bind:this={inputHost} oninput={() => send({ type: 'RESET' })}>
				<TagInput
					normalizeTag={tagComparisonKey}
					invalidMessage={t('forms.enter_subject', { subject: noun('tag') })}
					label={noun('tag', 2)}
					addLabel={action('add', 'tag')}
					removeLabel={(name) => t('actions.remove_name', { name })}
					selectedTagsLabel={noun('tag', 2)}
					addedMessage={(name) => t('status.selected_subject_name', { subject: noun('tag'), name })}
					removedMessage={(name) =>
						t('status.removed_subject_name', { subject: noun('tag'), name })}
					duplicateMessage={(name) =>
						t('errors.already_selected_subject_name', { subject: noun('tag'), name })}
					options={[...tags, ...(row?.tags ?? [])].map((tag) => ({
						value: tag.id,
						label: tag.name
					}))}
					oncreate={(name) => {
						creation = newTag(name)
						return creation ? { value: creation.id, label: creation.name } : undefined
					}}
					readonly={!enabled}
					{...form.message ? { errorMessage: form.message.text } : {}}
					bind:value={
						() => {
							void form.revision
							return article.tags?.map((tag) => tag.id) ?? []
						},
						(ids) => {
							pendingFocus =
								document.activeElement instanceof HTMLElement
									? { target: document.activeElement, keys: [...ids].sort() }
									: undefined
							send({
								type: 'SELECT',
								id: article.id,
								ids,
								...(creation ? { newTag: creation } : {})
							})
							creation = undefined
						}
					}
				/>
			</div>
			<div class="actions">
				<Button type="button" onclick={() => (open = false)}>{t('actions.close')}</Button>
			</div>
		{/key}
	{/if}
</Dialog>

<style>
	.actions {
		display: flex;
		justify-content: end;
		margin-block-start: var(--dui-spacing-sm);
	}
</style>
