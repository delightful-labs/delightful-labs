<script lang="ts">
	import InputCurrency from '../../src/lib/Components/Inputs/InputCurrency.svelte'
	let value = $state<string | undefined>()
	let observed = $state('')
	let submitted = $state('')
	let disabled = $state(false)
	const pattern = '(0|[1-9]\\d*|[1-9]\\d{0,2}(?:,\\d{3})+)(?:\\.\\d{1,2})?'
	function read(event: Event) {
		if (event.currentTarget instanceof HTMLFormElement)
			return JSON.stringify(Array.from(new FormData(event.currentTarget)))
		return ''
	}
</script>

<form
	id="currency-form"
	oninput={(event) => (observed = read(event))}
	onsubmit={(event) => {
		event.preventDefault()
		submitted = read(event)
	}}
>
	<InputCurrency
		label="Amount"
		currencyLabel="USD"
		name="amount"
		grouping
		{pattern}
		required
		{disabled}
		defaultValue="1234.50"
		bind:value
	/>
	<button type="submit">Submit</button>
	<button type="reset">Reset</button>
</form>
<InputCurrency
	label="External amount"
	currencyLabel="USD"
	name="external"
	grouping
	form="currency-form"
	defaultValue="9876.00"
	{disabled}
/>
<button onclick={() => (disabled = !disabled)}>Toggle disabled</button>
<button onclick={() => (value = '9876543.20')}>Set value</button>
<output aria-label="Bound value">{value}</output>
<output aria-label="Immediate data">{observed}</output>
<output aria-label="Submitted data">{submitted}</output>
