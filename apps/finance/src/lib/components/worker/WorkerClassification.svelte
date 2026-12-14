<script lang="ts">
	import CategoryForm from '../classification/CategoryForm.svelte'
	import QueryContent from '../shared/QueryContent.svelte'
	import { m } from '#lib/paraglide/messages.js'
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
	const labels = $derived.by(() => {
		const keys = data?.forms.labels
		if (!keys) return
		return {
			name: m[keys.subjects[kind]]({ count: 2 }),
			filter: m[keys.filter]({ subject: m[keys.filterSubject]({ count: 1 }) }),
			actions: m[keys.actions](),
			search: m[keys.search]({ subject: m[keys.subjects[kind]]({ count: 2 }) }),
			active: m[keys.active](),
			archived: m[keys.archived](),
			all: m[keys.all](),
			edit: (name: string) => m[keys.edit]({ subject: name }),
			save: m[keys.save](),
			archive: (name: string) => m[keys.archive]({ subject: name }),
			restore: (name: string) => m[keys.restore]({ subject: name }),
			delete: (name: string) => m[keys.delete]({ subject: name }),
			cancel: m[keys.cancel]()
		}
	})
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
			loadingMessage={m['status.loading_subject']({ subject: m['nouns.category']({ count: 2 }) })}
			errorMessage={m['errors.load_subject']({ subject: m['nouns.category']({ count: 2 }) })}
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
				categoryNames={new Map(data.categories.map((category) => [category.id, category.name]))}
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
