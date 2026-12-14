<script lang="ts">
	import { Button, Textarea } from 'delightful-ui'

	let {
		copy,
		view,
		onRetryNavigation,
		onsubmit
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'loginDescription' | 'loginRecoveryPhrase' | 'retry'
		>
		view: import('#lib/contracts/worker-application.js').FinanceWorkerView['identityRestore']
		onRetryNavigation: () => void
		onsubmit: (event: SubmitEvent) => void
	} = $props()
</script>

<p>{copy.loginDescription}</p>

<form {onsubmit}>
	{#key view.draftRevision}
		<Textarea
			label={copy.loginRecoveryPhrase}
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
			onclick={onRetryNavigation}>{copy.retry}</Button
		>{/if}

	<Button type="submit" disabled={view.busy || !view.canSubmit}>
		{view.submitLabel}
	</Button>
</form>
