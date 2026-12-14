<script lang="ts">
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { WorkspaceCreationDialog } from 'delightful-local-first/workspace'
	import type { WorkspaceCreationView } from '#lib/contracts/workspace-creation-view.js'
	let {
		copy,
		scope,
		view,
		onSubmit,
		onRetry,
		onNew
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'cancel'
			| 'close'
			| 'createAnotherWorkspace'
			| 'createWorkspace'
			| 'openWorkspace'
			| 'retry'
			| 'workspaceName'
		>

		scope: unknown
		view: WorkspaceCreationView
		onSubmit: (name: string) => void
		onRetry: () => void
		onNew: () => void
	} = $props()
	const messages = $derived({
		heading: copy.createWorkspace,
		nameLabel: copy.workspaceName,
		submit: copy.createWorkspace,
		cancel: copy.cancel,
		close: copy.close,
		retry: copy.retry,
		createAnother: copy.createAnotherWorkspace
	})
</script>

{#if view.dialog}<WorkspaceCreationDialog
		{scope}
		view={view.dialog}
		{messages}
		{onSubmit}
		{onRetry}
		{onNew}
	>
		{#snippet completion()}
			{#if view.workspace}
				<p>
					<AppLink href="/" query={{ workspace: view.workspace.id }}
						>{copy.openWorkspace}: {view.workspace.name}</AppLink
					>
				</p>
			{/if}
		{/snippet}
	</WorkspaceCreationDialog>{/if}
