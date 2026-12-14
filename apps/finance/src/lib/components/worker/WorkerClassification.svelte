<script lang="ts">
	import CategoryForm from '../classification/CategoryForm.svelte'
	import QueryContent from '../shared/QueryContent.svelte'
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
	const labels = $derived(data?.forms.labels[kind])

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

{#if data && labels}
	{#if kind === 'category'}
		<QueryContent
			keepContentWhileLoading
			queries={[{ isLoading: data.countsLoading, error: null }]}
			loadingMessage={labels.loading}
			errorMessage={labels.error}
		>
			<CategoryList
				{labels}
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
		</QueryContent>
		<CategoryForm
			labels={labels.form}
			{scope}
			catalogs={data.catalogs}
			view={data.forms.createCategory}
			onopen={() => send('createCategory', { type: 'OPEN' })}
			onsubmit={(event) => submit('createCategory', event)}
			onreset={(event) => reset('createCategory', event)}
			onRetryReadiness={() => send('createCategory', { type: 'RETRY_READINESS' })}
		/>
	{:else}
		{#key scope}
			<TagList
				{labels}
				tags={data.tags}
				deletableTagIds={data.deletableTagIds}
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
			labels={labels.form}
			{scope}
			catalogs={data.catalogs}
			view={data.forms.createTag}
			categories={data.categoryOptions}
			onopen={() => send('createTag', { type: 'OPEN' })}
			onsubmit={(event) => submit('createTag', event)}
			onreset={(event) => reset('createTag', event)}
			onRetryReadiness={() => send('createTag', { type: 'RETRY_READINESS' })}
		/>
	{/if}
{/if}
