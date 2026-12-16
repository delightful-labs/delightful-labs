<script lang="ts">
	import Button from '../../src/lib/Components/Button.svelte'
	import Dialog from '../../src/lib/Components/Dialog.svelte'
	import InputText from '../../src/lib/Components/Inputs/InputText.svelte'
	let open = $state(false)
	let clicks = $state(0),
		touches = $state(0),
		cancels = $state(0)
	let order = $state<string[]>([])
	let preventCancel = $state(false)
</script>

<section data-testid="dialog-events">
	<Button
		onclick={() => {
			clicks = 0
			touches = 0
			cancels = 0
			order = []
			open = true
		}}>Open dialog</Button
	>
	<output data-testid="clicks" aria-live="off">{clicks}</output>
	<output data-testid="touches" aria-live="off">{touches}</output>
	<output data-testid="cancels" aria-live="off">{cancels}</output>
	<output data-testid="order" aria-live="off">{order.join(',')}</output>
	<Dialog
		heading="Review dialog"
		bind:open
		closedby="any"
		onclick={(event) => {
			clicks += 1
			order = [...order, 'click']
			if (event.ctrlKey) event.preventDefault()
		}}
		ontouchend={(event) => {
			touches += 1
			order = [...order, 'touch']
			if (event.ctrlKey) event.preventDefault()
		}}
		oncancel={(event) => {
			cancels += 1
			order = [...order, 'cancel']
			if (preventCancel) event.preventDefault()
		}}
		onclose={() => {
			order = [...order, 'close']
		}}
	>
		<form method="dialog">
			<InputText label="Dialog note" name="dialog-note" value="Draft" />
			<Button type="submit" value="cancel" formnovalidate>Cancel dialog</Button>
		</form>
		<Button
			aria-pressed={preventCancel}
			onclick={() => {
				preventCancel = !preventCancel
			}}>Prevent Escape</Button
		>
	</Dialog>
</section>
