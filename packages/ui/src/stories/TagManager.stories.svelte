<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import { tagComparisonKey } from 'delightful-tags'
	import TagManager from '#lib/Components/TagManager.svelte'
	import type { ComponentProps } from 'svelte'
	const labels: ComponentProps<typeof TagManager>['labels'] = {
		name: 'Tags',
		search: 'Search tags',
		filter: 'Archive status',
		actions: 'Actions',
		active: 'Default (not archived)',
		archived: 'Archived only',
		all: 'All',
		save: 'Save',
		cancel: 'Cancel'
	}
	const { Story } = defineMeta({
		title: 'Management/Tags',
		component: TagManager
	})
</script>

<script lang="ts">
	let rows = $state([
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
		},
		{
			id: 'past',
			name: 'Past',
			archived: true,
			actions: {
				edit: 'Edit Past',
				archive: 'Archive Past',
				restore: 'Restore Past',
				delete: 'Delete Past'
			}
		}
	])
</script>

<Story name="Management">
	{#snippet template()}
		<TagManager
			normalizeTag={tagComparisonKey}
			{rows}
			{labels}
			onchange={(change) => {
				rows =
					change.action === 'delete'
						? rows.filter((row) => row.id !== change.id)
						: rows.map((row) =>
								row.id === change.id
									? {
											...row,
											name: change.name ?? row.name,
											actions: {
												edit: `Edit ${change.name ?? row.name}`,
												archive: `Archive ${change.name ?? row.name}`,
												restore: `Restore ${change.name ?? row.name}`,
												delete: `Delete ${change.name ?? row.name}`
											},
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

<Story
	name="Protected"
	args={{
		rows: [
			{
				id: 'system',
				name: 'System category',
				archived: false,
				actions: {
					edit: 'Edit System category',
					archive: 'Archive System category',
					restore: 'Restore System category',
					delete: 'Delete System category'
				},
				readonly: true
			},
			{
				id: 'custom',
				name: 'Custom category',
				archived: false,
				actions: {
					edit: 'Edit Custom category',
					archive: 'Archive Custom category',
					restore: 'Restore Custom category',
					delete: 'Delete Custom category'
				}
			}
		],
		labels,
		onchange: () => {}
	}}
/>
