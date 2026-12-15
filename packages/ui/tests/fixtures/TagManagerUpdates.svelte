<script lang="ts">
	import type { ComponentProps } from 'svelte'
	import TagManager from '../../src/lib/Components/TagManager.svelte'

	let rows = $state<ComponentProps<typeof TagManager>['rows']>([
		{
			id: 'work',
			name: 'Work',
			archived: false
		}
	])
	let readonly = $state(false)
	let allowDelete = $state(true)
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
<button type="button" onclick={() => (allowDelete = false)}
	>Hide deletion</button
>
<output aria-label="Mutation count">{mutations}</output>
<TagManager
	{rows}
	{readonly}
	{allowDelete}
	labels={{
		name: 'Tags',
		search: 'Search tags',
		filter: 'Archive status',
		actions: 'Actions',
		active: 'Default (not archived)',
		archived: 'Archived only',
		all: 'All',
		edit: (name) => `Edit ${name}`,
		archive: (name) => `Archive ${name}`,
		restore: (name) => `Restore ${name}`,
		delete: (name) => `Delete ${name}`,
		save: 'Save',
		cancel: 'Cancel'
	}}
	onchange={() => mutations++}
/>
