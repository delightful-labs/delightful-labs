<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { fromStore } from 'svelte/store'
	import { m } from '#lib/paraglide/messages.js'
	import { createSharingLabels } from 'delightful-local-first/workspace/sharing/messages'
	import { untrack } from 'svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import { Button, Checkbox, Details } from 'delightful-ui'
	import SharingView from 'delightful-local-first/workspace/sharing/view'
	import type { FinanceWorkerClient } from '#lib/runtime/worker/context.js'
	let { client }: { client: FinanceWorkerClient } = $props()
	const live = $derived(fromStore(client.view))
	const manual = $derived(fromStore(client.manualSharingLink))
	const view = $derived(live.current.sharing)
	let allowSettings = $state(false)
	let selectedCategories = $state<string[]>([])
	let selectedTags = $state<string[]>([])
	const catalog = $derived(live.current.classification)
	const catalogScope = $derived(
		view?.open && view.target && live.current.canOpenSharing
			? `${live.current.sessionRevision}:${live.current.selection.revision}:${view.target.scopeId}`
			: null
	)
	const accountId = $derived(view?.target?.scopeId)
	const linkedCategories = $derived(
		catalog?.accountCategories
			.filter((link) => link.accountId === accountId)
			.map((link) => link.categoryId) ?? []
	)
	const linkedTags = $derived(
		catalog?.accountTags.filter((link) => link.accountId === accountId).map((link) => link.tagId) ??
			[]
	)
	const requiredCategories = $derived(
		catalog?.tags
			.filter((tag) => selectedTags.includes(tag.id))
			.flatMap((tag) => (tag.categoryId ? [tag.categoryId] : [])) ?? []
	)
	const selectableCategories = $derived(
		catalog?.categories.filter(
			(row) => linkedCategories.includes(row.id) || row.archivedAt === null
		) ?? []
	)
	const selectableTags = $derived(
		catalog?.tags.filter(
			(row) =>
				linkedTags.includes(row.id) ||
				(row.archivedAt === null &&
					(!row.categoryId ||
						selectableCategories.some(
							(category) =>
								category.id === row.categoryId &&
								category.archivedAt === null &&
								category.kind === row.kind
						)))
		) ?? []
	)
	const hasAdditions = $derived(
		selectedCategories.some((id) => !linkedCategories.includes(id)) ||
			selectedTags.some((id) => !linkedTags.includes(id))
	)
	$effect(() => {
		const active = catalogScope
		selectedCategories = []
		selectedTags = []
		untrack(() =>
			client.classificationCommand('catalog', { type: active ? 'OPEN' : 'CANCEL' }, live.current)
		)
	})
	function selectCategory(id: string, checked: boolean) {
		selectedCategories = checked
			? [...selectedCategories, id]
			: selectedCategories.filter((value) => value !== id)
	}
	function selectTag(id: string, checked: boolean) {
		selectedTags = checked ? [...selectedTags, id] : selectedTags.filter((value) => value !== id)
	}
	function saveCatalog(event: SubmitEvent) {
		event.preventDefault()
		if (!accountId) return
		client.classificationCommand(
			'catalog',
			{
				type: 'SUBMIT',
				values: {
					accountId,
					categoryIds: selectedCategories.filter((id) => !linkedCategories.includes(id)),
					tagIds: selectedTags.filter((id) => !linkedTags.includes(id))
				}
			},
			live.current
		)
	}

	$effect(() => {
		if (!view?.open) allowSettings = false
	})
	const heading = $derived(view?.target?.name ?? m['nouns.account']({ count: 1 }))
	const labels = $derived({
		heading,
		...createSharingLabels(getLocale(), {
			resource: heading,
			status: m['labels.status_subject']({ subject: m['nouns.permission']({ count: 1 }) }),
			workspace: m['nouns.workspace']({ count: 1 }),
			settings: m['labels.subject_settings']({ subject: m['nouns.account']({ count: 1 }) })
		}),
		removeAccess: m['actions.remove_subject']({ subject: m['nouns.permission']({ count: 1 }) })
	})
	const feedback = $derived(view?.message && !view.message.action ? view.message : undefined)
</script>

<!-- Native close must run while the dialog is mounted to restore opener focus. -->
{#if view}
	<SharingView
		{view}
		heading={labels.heading}
		{labels}
		{feedback}
		manualLink={manual.current}
		onIssue={() => client.sharingCommand({ type: 'ISSUE', allowSettings }, live.current)}
		onAccept={() => client.sharingCommand({ type: 'ACCEPT' }, live.current)}
		onCopy={() => client.sharingCommand({ type: 'COPY' }, live.current)}
		onCheckStatus={() => client.sharingCommand({ type: 'CHECK_STATUS' }, live.current)}
		onClose={() => client.sharingCommand({ type: 'CLOSE' }, live.current)}
	>
		{#snippet controls()}
			<Checkbox label={labels.allowChanges} bind:checked={allowSettings} />
			{#if live.current.sharingCollaborators.length}
				<ul>
					{#each live.current.sharingCollaborators as member (member.userId)}
						<li>
							<span id={`sharing-member-${member.userId}`}>{member.name ?? member.userId}</span>
							<Button
								type="button"
								aria-describedby={`sharing-member-${member.userId}`}
								onclick={() =>
									client.sharingCommand({ type: 'REMOVE', subjectId: member.userId }, live.current)}
								>{labels.removeAccess}</Button
							>
						</li>
					{/each}
				</ul>
			{/if}
		{/snippet}
		{#snippet additionalActions()}
			{#if catalogScope && catalog && accountId}
				<form onsubmit={saveCatalog}>
					<Details summary={m['nouns.category']({ count: 2 })}>
						{#each ['expense', 'income'] as kind (kind)}
							<fieldset disabled={!catalog.forms.catalog.fieldsEditable || view.busy}>
								<legend
									>{kind === 'expense'
										? m['nouns.expense']({ count: 2 })
										: m['nouns.income']({ count: 1 })}</legend
								>
								{#each selectableCategories.filter((row) => row.kind === kind) as row (row.id)}
									<Checkbox
										label={row.name}
										checked={linkedCategories.includes(row.id) ||
											requiredCategories.includes(row.id) ||
											selectedCategories.includes(row.id)}
										disabled={linkedCategories.includes(row.id) ||
											requiredCategories.includes(row.id)}
										onchange={(event) => selectCategory(row.id, event.currentTarget.checked)}
									/>
								{/each}
							</fieldset>
						{/each}
					</Details>
					<Details summary={m['nouns.tag']({ count: 2 })}>
						{#each ['expense', 'income'] as kind (kind)}
							<fieldset disabled={!catalog.forms.catalog.fieldsEditable || view.busy}>
								<legend
									>{kind === 'expense'
										? m['nouns.expense']({ count: 2 })
										: m['nouns.income']({ count: 1 })}</legend
								>
								{#each selectableTags.filter((row) => row.kind === kind) as row (row.id)}
									<Checkbox
										label={row.name}
										checked={linkedTags.includes(row.id) || selectedTags.includes(row.id)}
										disabled={linkedTags.includes(row.id)}
										onchange={(event) => selectTag(row.id, event.currentTarget.checked)}
									/>
								{/each}
							</fieldset>
						{/each}
					</Details>
					<FormFeedback
						view={catalog.forms.catalog}
						section="all"
						onRetryReadiness={() =>
							client.classificationCommand('catalog', { type: 'RETRY_READINESS' }, live.current)}
					/>
					<Button
						type="submit"
						disabled={!hasAdditions || !catalog.forms.catalog.canSubmit || view.busy}
						>{m['actions.save']()}</Button
					>
				</form>
			{/if}
			{#if view.message?.action === 'signIn'}
				<a href="/login">{view.message.text}</a>
			{/if}
		{/snippet}
	</SharingView>
{/if}
