<script lang="ts">
	import { WorkspaceSelector as SharedWorkspaceSelector } from 'delightful-local-first/workspace'
	import { createWorkspaceSelectorView } from 'delightful-local-first/workspace/presentation'
	import type { WorkspaceDirectory } from 'delightful-local-first/workspace/contracts'
	import { workspaceLabel } from '#lib/domain/workspace-routes.js'

	let {
		copy,
		organizations,
		organizationId,
		label = copy.currentWorkspace,
		onchange
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'currentWorkspace' | 'selectWorkspace' | 'workspaceEmpty'
		>

		organizations: Extract<WorkspaceDirectory, { status: 'available' }>['entries'] | undefined
		organizationId: string | null
		label?: string
		onchange: (organizationId: string) => void
	} = $props()
	const view = $derived(
		createWorkspaceSelectorView({
			directory:
				organizations === undefined
					? { status: 'unavailable' }
					: { status: 'available', entries: organizations },
			workspaceId: organizationId,
			duplicateName: (name, id) => workspaceLabel({ name, id }, organizations ?? [])
		})
	)
	const messages = $derived({
		label,
		placeholder: copy.selectWorkspace,
		empty: copy.workspaceEmpty
	})
</script>

<SharedWorkspaceSelector {view} {messages} onSelect={onchange} />
