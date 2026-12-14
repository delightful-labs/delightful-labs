<script lang="ts">
	import { Button, InputText, StatusMessage, Dialog } from 'delightful-ui'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import LoginForm from '#lib/components/identity/LoginForm.svelte'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const navigation = getPageNavigation()
	const labels = $derived(state.current.auth?.labels)
	const auth = $derived(state.current.auth)
	function signIn(event: SubmitEvent) {
		event.preventDefault()
		const form = event.currentTarget
		if (!(form instanceof HTMLFormElement)) return
		const handle = new FormData(form).get('handle')
		if (typeof handle === 'string') client.beginAuth(handle)
	}
	function restore(event: SubmitEvent) {
		event.preventDefault()
		const form = event.currentTarget
		if (!(form instanceof HTMLFormElement)) return
		const phrase = new FormData(form).get('recoveryPhrase')
		if (typeof phrase === 'string') client.restoreIdentity(phrase)
	}
</script>

<svelte:head><title>{labels?.documentTitle}</title></svelte:head>
{#if labels}
	<PageLayout {navigation}>
		{#snippet pageHeading()}<PageHeader title={labels.title} />{/snippet}
		<form onsubmit={signIn}>
			<InputText
				label={labels.handle}
				name="handle"
				id="atproto-handle"
				required
				maxlength={2048}
				pattern=".*\S.*"
				disabled={auth?.busy || (!auth?.canBegin && !auth?.confirmationRequired)}
				readonly={auth?.confirmationRequired}
			/>
			<Button
				type="submit"
				disabled={!auth?.canBegin && !auth?.confirmationRequired}
				aria-disabled={auth?.confirmationRequired}>{labels.signIn}</Button
			>
		</form>
		<Dialog
			heading={labels.signIn}
			open={auth?.confirmationRequired ?? false}
			closedby="closerequest"
			onclose={() => {
				if (auth?.confirmationRequired) client.cancelAuth()
			}}
		>
			<p>{labels.switchNotice}</p>
			<Button type="button" onclick={client.confirmAuth}>{labels.continueSignIn}</Button>
			<Button type="button" onclick={client.cancelAuth}>{labels.cancel}</Button>
		</Dialog>
		{#if auth?.message}
			<StatusMessage text={auth.message.text} variant={auth.message.variant} />
		{/if}
		{#if auth?.canRetryNavigation}
			<Button type="button" onclick={client.retryAuth}>{labels.retry}</Button>
		{/if}
		<LoginForm
			canSubmit={state.current.identityRestore.canSubmit}
			restoring={state.current.identityRestore.busy}
			navigationOnly={state.current.identityRestore.navigationOnly}
			restoreError={state.current.identityRestore.feedback === 'invalidPhrase'}
			sessionError={state.current.status === 'failed' ||
				state.current.identityRestore.feedback === 'sessionFailed'}
			navigationError={state.current.identityRestore.navigationError}
			canRetryNavigation={state.current.identityRestore.canRetryNavigation}
			draftRevision={state.current.identityRestore.draftRevision}
			onRetryNavigation={client.retryRecoveryNavigation}
			onsubmit={restore}
		/>
	</PageLayout>
{/if}
