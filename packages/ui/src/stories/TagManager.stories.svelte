<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import { tagComparisonKey } from 'delightful-tags'
	import TagManager from '#lib/Components/TagManager.svelte'
	const { Story } = defineMeta({
		title: 'Management/Tags',
		component: TagManager
	})
</script>

<script lang="ts">
	let rows = $state([
		{ id: 'work', name: 'Work', archived: false },
		{ id: 'past', name: 'Past', archived: true }
	])
</script>

<Story name="Management">
	{#snippet template()}
		<TagManager
			normalizeTag={tagComparisonKey}
			{rows}
			labels={{
				name: 'Tags',
				search: 'Search tags',
				filter: 'Archive status',
				actions: 'Actions',
				active: 'Default (not archived)',
				archived: 'Archived only',
				all: 'All',
				edit: (name) => `Edit ${name}`,
				save: 'Save',
				archive: (name) => `Archive ${name}`,
				restore: (name) => `Restore ${name}`,
				delete: (name) => `Delete ${name}`,
				cancel: 'Cancel'
			}}
			onchange={(change) => {
				rows =
					change.action === 'delete'
						? rows.filter((row) => row.id !== change.id)
						: rows.map((row) =>
								row.id === change.id
									? {
											...row,
											name: change.name ?? row.name,
											archived:
												change.action === 'archive'
													? true
													: change.action === 'restore'
														? false
														: row.archived
										}
									: row
							)
			}}
		/>
	{/snippet}
</Story>
