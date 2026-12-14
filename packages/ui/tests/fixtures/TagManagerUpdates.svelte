<script lang="ts">
	import type { ComponentProps } from 'svelte'
	import TagManager from '../../src/lib/Components/TagManager.svelte'

	let rows = $state<ComponentProps<typeof TagManager>['rows']>([
		{
			id: 'work',
			name: 'Work',
			archived: false,
			actions: {
				edit: 'Edit Work',
				archive: 'Archive Work',
				restore: 'Restore Work',
				delete: 'Delete Work'
			}
		}
	])
	let readonly = $state(false)
	let mutations = $state(0)
</script>

<button
	type="button"
	onclick={() => (rows = rows.map((row) => ({ ...row, readonly: true })))}
	>Protect row</button
>
<button
	type="button"
	onclick={() => (rows = rows.map((row) => ({ ...row, deletable: false })))}
	>Prevent deletion</button
>
<button type="button" onclick={() => (rows = [])}>Remove row</button>
<button type="button" onclick={() => (readonly = true)}>Protect list</button>
<output aria-label="Mutation count">{mutations}</output>
<TagManager
	{rows}
	{readonly}
	labels={{
		name: 'Tags',
		search: 'Search tags',
		filter: 'Archive status',
		actions: 'Actions',
		active: 'Default (not archived)',
		archived: 'Archived only',
		all: 'All',
		save: 'Save',
		cancel: 'Cancel'
	}}
	onchange={() => mutations++}
/>
