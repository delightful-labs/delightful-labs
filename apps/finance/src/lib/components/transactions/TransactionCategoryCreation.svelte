<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { Category } from '#lib/queries.js'
	import type { FinanceWorkerView, WorkerCommandScope } from '#lib/contracts/worker-application.js'
	import type { ClassificationForm, WorkerFormCommand } from '#lib/contracts/worker-forms.js'
	import CategoryForm from '../classification/CategoryForm.svelte'

	let {
		kind,
		view,
		onsend,
		children
	}: {
		kind: Category['kind']
		view: FinanceWorkerView
		onsend: (
			form: ClassificationForm,
			command: WorkerFormCommand,
			scope: WorkerCommandScope
		) => void
		children: Snippet<[(accountId: string) => void, boolean, Category | undefined]>
	} = $props()
	const category = $derived(view.classification?.forms.createCategory)
	const createdCategory = $derived(
		category?.content.kind === 'success' ? category.content.value : undefined
	)
	const scope = $derived(
		`${view.sessionRevision}:${view.selection.revision}:${view.transactionId}:${kind}`
	)
	let categoryModal: CategoryForm | undefined = $state()
	let categoryAccountId = $state<string>()
	function openCategory(accountId: string) {
		categoryAccountId = accountId
		categoryModal?.open()
	}
	function send(command: WorkerFormCommand) {
		onsend('createCategory', command, view)
	}
</script>

{@render children(openCategory, category?.canOpen ?? false, createdCategory)}

{#if category}
	<CategoryForm
		bind:this={categoryModal}
		{scope}
		fixedKind={kind}
		accountId={categoryAccountId}
		view={category}
		onopen={() => send({ type: 'OPEN' })}
		onsubmit={(event) => {
			event.preventDefault()
			if (event.currentTarget instanceof HTMLFormElement)
				send({
					type: 'SUBMIT',
					values: { ...Object.fromEntries(new FormData(event.currentTarget)), kind }
				})
		}}
		onreset={(event) => {
			event.preventDefault()
			send({ type: 'RESET' })
		}}
		onRetryReadiness={() => send({ type: 'RETRY_READINESS' })}
	>
		{#snippet trigger()}{/snippet}
	</CategoryForm>
{/if}
