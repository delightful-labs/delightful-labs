<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { Button, StatusMessage } from 'delightful-ui'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import ProfileNameForm from 'delightful-local-first/profile/name-view'
	import ProfileAvatarForm from '#lib/components/identity/ProfileAvatarForm.svelte'
	import WorkerRecovery from '#lib/components/worker/WorkerRecovery.svelte'
	import type { WorkerFormCommand } from '#lib/contracts/worker-forms.js'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)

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

<svelte:head><title>{m['nouns.account']({ count: 1 })} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={m['nouns.account']({ count: 1 })} />{/snippet}
	{#if state.current.auth?.canSignOut || state.current.auth?.signOutBusy}
		<Button
			type="button"
			disabled={state.current.auth?.signOutBusy}
			aria-busy={state.current.auth?.signOutBusy}
			onclick={client.signOut}>{m['actions.sign_out']()}</Button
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
			labels={{
				profile: m['nouns.profile']({ count: 1 }),
				description: m['profile.name_description'](),
				displayName: m['labels.display_name'](),
				save: m['actions.save']()
			}}
			profileId={state.current.profile.row?.id ?? ''}
			displayName={state.current.profile.row?.displayName}
			view={state.current.profile.forms.name}
			onsubmit={(event) => fields('name', 'SUBMIT', event)}
			oninput={(event) => fields('name', 'CHANGE', event)}
			onreset={(event) => reset('name', event)}
			onRetryReadiness={() => send('name', { type: 'RETRY_READINESS' })}
		/>
		<ProfileAvatarForm
			labels={{
				formats: m['images.formats'](),
				maxSize: m['images.max_file_size'](),
				resize: m['images.avatar_resize'](),
				avatar: m['nouns.avatar']({ count: 1 }),
				select: m['actions.select_subject']({ subject: m['nouns.image']({ count: 1 }) }),
				details: m['labels.subject_details']({ subject: m['nouns.avatar']({ count: 1 }) }),
				close: m['actions.close'](),
				remove: m['actions.remove_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
				clear: m['actions.clear_selected_subject']({ subject: m['nouns.image']({ count: 1 }) }),
				edit: m['actions.edit_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
				invalid: m['forms.validation_error'](),
				save: m['actions.save_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
				cropTitle: m['images.crop_avatar_title']()
			}}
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
