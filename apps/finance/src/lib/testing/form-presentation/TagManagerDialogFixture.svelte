<script lang="ts">
	import { TagManager } from 'delightful-ui'
	import type { ComponentProps } from 'svelte'
	let rows = $state<ComponentProps<typeof TagManager>['rows']>([
		{ id: 'work', name: 'Work', archived: false }
	])
	let scope = $state(0)
	let disabled = $state(false)
	let mutations = $state(0)
</script>

<div id="tag-dialog-fixture">
	<button type="button" onclick={() => scope++}>Replace editor scope</button>
	<button type="button" onclick={() => (rows = rows.map((row) => ({ ...row, readonly: true })))}
		>Protect edited row</button
	>
	<button type="button" onclick={() => (rows = [])}>Remove edited row</button>
	<button type="button" onclick={() => (disabled = !disabled)}>Toggle edit busy</button>
	<output aria-label="Edit mutations">{mutations}</output>
	<TagManager
		{rows}
		{scope}
		{disabled}
		editPresentation="dialog"
		labels={{
			name: 'Tags',
			search: 'Search tags',
			filter: 'Archive status',
			actions: 'Actions',
			active: 'Active',
			archived: 'Archived',
			all: 'All',
			edit: (name) => `Edit ${name}`,
			archive: (name) => `Archive ${name}`,
			restore: (name) => `Restore ${name}`,
			delete: (name) => `Delete ${name}`,
			save: 'Save',
			cancel: 'Cancel'
		}}
		onchange={() => mutations++}
	>
		{#snippet feedback()}<p role="status">Caller-owned edit feedback</p>{/snippet}
	</TagManager>
</div>
