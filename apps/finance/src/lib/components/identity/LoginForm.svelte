<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { Button, Textarea } from 'delightful-ui'

	let {
		view,
		onRetryNavigation,
		onsubmit
	}: {
		view: import('#lib/contracts/worker-application.js').FinanceWorkerView['identityRestore']
		onRetryNavigation: () => void
		onsubmit: (event: SubmitEvent) => void
	} = $props()
</script>

<p>{m['login.description']()}</p>

<form {onsubmit}>
	{#key view.draftRevision}
		<Textarea
			label={m['login.recovery_phrase']()}
			id="recovery-phrase"
			name="recoveryPhrase"
			rows={4}
			disabled={view.busy}
			required
		></Textarea>
	{/key}
	{#if view.message}<p role="alert">{view.message}</p>{/if}
	{#if view.navigationError && view.canRetryNavigation}<Button
			type="button"
			disabled={view.busy}
			onclick={onRetryNavigation}>{m['actions.retry']()}</Button
		>{/if}

	<Button type="submit" disabled={view.busy || !view.canSubmit}>
		{view.submitLabel}
	</Button>
</form>
