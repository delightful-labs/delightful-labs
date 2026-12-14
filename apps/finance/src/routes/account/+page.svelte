<script lang="ts">
	import { Button, StatusMessage } from 'delightful-ui'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import ProfileNameForm from 'delightful-local-first/profile/name-view'
	import ProfileAvatarForm from '#lib/components/identity/ProfileAvatarForm.svelte'
	import WorkerRecovery from '#lib/components/worker/WorkerRecovery.svelte'
	import type { WorkerFormCommand } from '#lib/contracts/worker-forms.js'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const copy = $derived(requireFinanceControls(state.current))
	const navigation = getPageNavigation()
	function send(form: 'name' | 'avatar', command: WorkerFormCommand) {
		client.profileCommand(form, command, state.current)
	}
	function fields(form: 'name' | 'avatar', type: 'CHANGE' | 'SUBMIT', event: Event) {
		event.preventDefault()
		if (event.currentTarget instanceof HTMLFormElement)
			send(form, { type, values: Object.fromEntries(new FormData(event.currentTarget)) })
	}
	function reset(form: 'name' | 'avatar', event: Event) {
		event.preventDefault()
		send(form, { type: 'RESET' })
	}
</script>

<svelte:head><title>{copy.account} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={copy.account} />{/snippet}
	{#if state.current.auth?.canSignOut || state.current.auth?.signOutBusy}
		<Button
			type="button"
			disabled={state.current.auth?.signOutBusy}
			aria-busy={state.current.auth?.signOutBusy}
			onclick={client.signOut}>{copy.signOut}</Button
		>
	{/if}
	{#if state.current.auth?.signOutMessage}
		<StatusMessage
			text={state.current.auth.signOutMessage.text}
			variant={state.current.auth.signOutMessage.variant}
		/>
	{/if}
	<WorkerRecovery binding={client.recovery} />
	{#if state.current.profile}
		<ProfileNameForm
			labels={state.current.profile.forms.labels.name}
			profileId={state.current.profile.row?.id ?? ''}
			displayName={state.current.profile.row?.displayName}
			view={state.current.profile.forms.name}
			onsubmit={(event) => fields('name', 'SUBMIT', event)}
			oninput={(event) => fields('name', 'CHANGE', event)}
			onreset={(event) => reset('name', event)}
			onRetryReadiness={() => send('name', { type: 'RETRY_READINESS' })}
		/>
		<ProfileAvatarForm
			cropperLabels={copy.cropper}
			labels={state.current.profile.forms.labels.avatar}
			profileId={state.current.profile.row?.id ?? ''}
			avatarData={state.current.profile.row?.avatarData}
			mimeType={state.current.profile.row?.avatarMimeType}
			view={state.current.profile.forms.avatar}
			onsubmit={(event) => fields('avatar', 'SUBMIT', event)}
			oninput={(event) => fields('avatar', 'CHANGE', event)}
			onreset={(event) => reset('avatar', event)}
			onRetryReadiness={() => send('avatar', { type: 'RETRY_READINESS' })}
			onRemove={() => send('avatar', { type: 'SUBMIT', values: { action: 'remove' } })}
			onSelectionChange={(file) =>
				send('avatar', { type: 'CHANGE', values: { action: 'upload', file } })}
		/>
	{/if}
</PageLayout>
