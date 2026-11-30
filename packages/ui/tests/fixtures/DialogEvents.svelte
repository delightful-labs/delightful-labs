<script lang="ts">
	import Button from '../../src/lib/Components/Button.svelte'
	import Dialog from '../../src/lib/Components/Dialog.svelte'
	let open = $state(false)
	let clicks = $state(0),
		touches = $state(0),
		cancels = $state(0)
	let order = $state<string[]>([])
	let blockClick = $state(false),
		blockTouch = $state(false),
		blockCancel = $state(false)
	let closedBy = $state<'any' | 'closerequest' | 'none'>('any')
</script>

<section aria-label="Dialog callback example">
	<Button
		onclick={() => {
			clicks = 0
			touches = 0
			cancels = 0
			order = []
			open = true
		}}>Open callback dialog</Button
	>
	<output aria-label="Caller clicks" aria-live="off">{clicks}</output>
	<output aria-label="Caller touches" aria-live="off">{touches}</output>
	<output aria-label="Cancel callbacks" aria-live="off">{cancels}</output>
	<output aria-label="Callback event order" aria-live="off"
		>{order.join(',')}</output
	>
	<Dialog
		heading="Callback dialog"
		bind:open
		closedby={closedBy}
		onclick={(event) => {
			clicks += 1
			order = [...order, 'click']
			if (blockClick && event.target === event.currentTarget)
				event.preventDefault()
		}}
		ontouchend={(event) => {
			touches += 1
			order = [...order, 'touch']
			if (blockTouch && event.target === event.currentTarget)
				event.preventDefault()
		}}
		oncancel={(event) => {
			cancels += 1
			order = [...order, 'cancel']
			if (blockCancel) event.preventDefault()
		}}
		onclose={() => {
			order = [...order, 'close']
		}}
	>
		<Button
			aria-pressed={blockClick}
			onclick={() => {
				blockClick = !blockClick
			}}>Block caller clicks</Button
		>
		<Button
			aria-pressed={blockTouch}
			onclick={() => {
				blockTouch = !blockTouch
			}}>Block caller touches</Button
		>
		<Button
			aria-pressed={blockCancel}
			onclick={() => {
				blockCancel = !blockCancel
			}}>Block cancel requests</Button
		>
		<Button
			onclick={() => {
				closedBy = 'none'
			}}>Disable light dismiss</Button
		>
		<Button
			onclick={() => {
				closedBy = 'closerequest'
			}}>Use close requests</Button
		>
		<Button
			onclick={() => {
				closedBy = 'any'
			}}>Enable light dismiss</Button
		>
	</Dialog>
</section>
