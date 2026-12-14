<script lang="ts">
	import { InputText } from 'delightful-ui'
	let {
		label,
		query,
		enabled,
		onquery
	}: {
		label: string
		query: string
		enabled: boolean
		onquery: (query: string) => void
	} = $props()
</script>

<InputText
	type="search"
	{label}
	maxlength={512}
	disabled={!enabled}
	bind:value={() => query, onquery}
/>
