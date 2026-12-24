<script lang="ts">
	import CategoryForm from '../classification/CategoryForm.svelte'
	import { StatusMessage } from 'delightful-ui'
	import CategoryList from '../classification/CategoryList.svelte'
	import TagForm from '../classification/TagForm.svelte'
	import TagList from '../classification/TagList.svelte'
	import type { FinanceWorkerView, WorkerCommandScope } from '../../contracts/worker-application.js'
	import type { ClassificationForm, WorkerFormCommand } from '../../contracts/worker-forms.js'
	let {
		view,
		kind,
		onsend
	}: {
		view: FinanceWorkerView
		kind: 'category' | 'tag'
		onsend: (
			form: ClassificationForm,
			command: WorkerFormCommand,
			scope: WorkerCommandScope
		) => void
	} = $props()
	const data = $derived(view.classification)
	const scope = $derived(`${view.sessionRevision}:${view.selection.revision}`)

	function send(form: ClassificationForm, command: WorkerFormCommand) {
		onsend(form, command, view)
	}
	function submit(form: ClassificationForm, event: SubmitEvent) {
		event.preventDefault()
		if (event.currentTarget instanceof HTMLFormElement)
			send(form, { type: 'SUBMIT', values: Object.fromEntries(new FormData(event.currentTarget)) })
	}
	function reset(form: ClassificationForm, event: Event) {
		event.preventDefault()
		send(form, { type: 'RESET' })
	}
</script>

{#if data}
	{#if kind === 'category'}
		{#if data.countsMessage}<StatusMessage variant="loading" text={data.countsMessage} />{/if}
		<CategoryList
			{scope}
			onEditOpen={() => send('archiveCategory', { type: 'RESET' })}
			categories={data.categories}
			counts={new Map(data.counts)}
			manageableCategoryIds={data.manageableCategoryIds}
			archiveView={data.forms.archiveCategory}
			onManage={(change) =>
				send('archiveCategory', {
					type: 'SUBMIT',
					values: {
						categoryId: change.id,
						organizationId: view.selection.workspaceId,
						action: change.action,
						...(change.name !== undefined ? { name: change.name } : {})
					}
				})}
		/>
		<CategoryForm
			{scope}
			creationAccounts={data.creationAccounts}
			view={data.forms.createCategory}
			onopen={() => send('createCategory', { type: 'OPEN' })}
			onsubmit={(event) => submit('createCategory', event)}
			onreset={(event) => reset('createCategory', event)}
			onRetryReadiness={() => send('createCategory', { type: 'RETRY_READINESS' })}
		/>
	{:else}
		{#key scope}
			<TagList
				{scope}
				onEditOpen={() => send('archiveTag', { type: 'RESET' })}
				categoryNames={new Map(
					data.categories
						.filter((row) => !row.deleted)
						.map((category) => [category.id, category.name])
				)}
				tags={data.tags}
				manageableTagIds={data.manageableTagIds}
				archiveView={data.forms.archiveTag}
				onManage={(change) =>
					send('archiveTag', {
						type: 'SUBMIT',
						values: {
							tagId: change.id,
							organizationId: view.selection.workspaceId,
							action: change.action,
							...(change.name !== undefined ? { name: change.name } : {})
						}
					})}
			/>
		{/key}
		<TagForm
			{scope}
			creationAccounts={data.creationAccounts}
			view={data.forms.createTag}
			categories={data.categoryOptions}
			onopen={() => send('createTag', { type: 'OPEN' })}
			onsubmit={(event) => submit('createTag', event)}
			onreset={(event) => reset('createTag', event)}
			onRetryReadiness={() => send('createTag', { type: 'RETRY_READINESS' })}
		/>
	{/if}
{/if}
