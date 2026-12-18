<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { WorkspaceCreationDialog } from 'delightful-local-first/workspace'
	import type { WorkspaceCreationView } from '#lib/contracts/workspace-creation-view.js'
	let {
		scope,
		view,
		onSubmit,
		onRetry,
		onNew
	}: {
		scope: unknown
		view: WorkspaceCreationView
		onSubmit: (name: string) => void
		onRetry: () => void
		onNew: () => void
	} = $props()
	const messages = $derived({
		heading: m['actions.create_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		nameLabel: m['labels.subject_name']({ subject: m['nouns.workspace']({ count: 1 }) }),
		submit: m['actions.create_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		cancel: m['actions.cancel'](),
		close: m['actions.close'](),
		retry: m['actions.retry'](),
		createAnother: m['actions.create_another_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		})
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
						>{m['actions.open_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}: {view
							.workspace.name}</AppLink
					>
				</p>
			{/if}
		{/snippet}
	</WorkspaceCreationDialog>{/if}
