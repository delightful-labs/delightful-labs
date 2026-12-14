<script module lang="ts">
	export type ArchiveFilterValue = 'active' | 'archived' | 'all'
</script>

<script lang="ts">
	let {
		copy,
		value = $bindable('active')
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'archiveFilterActive' | 'archiveFilterAll' | 'archiveFilterArchived' | 'statusArchive'
		>
		value: ArchiveFilterValue
	} = $props()
	const groupName = $props.id()
</script>

<fieldset>
	<legend>{copy.statusArchive}</legend>
	<label>
		<input type="radio" name={groupName} bind:group={value} value="active" />
		{copy.archiveFilterActive}
	</label>
	<label>
		<input type="radio" name={groupName} bind:group={value} value="archived" />
		{copy.archiveFilterArchived}
	</label>
	<label>
		<input type="radio" name={groupName} bind:group={value} value="all" />
		{copy.archiveFilterAll}
	</label>
</fieldset>
