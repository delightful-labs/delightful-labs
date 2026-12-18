<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { fromStore } from 'svelte/store'
	import { m } from '#lib/paraglide/messages.js'
	import { createSharingLabels } from 'delightful-local-first/workspace/sharing/messages'
	import { Button, Checkbox } from 'delightful-ui'
	import SharingView from 'delightful-local-first/workspace/sharing/view'
	import type { FinanceWorkerClient } from '#lib/runtime/worker/context.js'
	let { client }: { client: FinanceWorkerClient } = $props()
	const live = $derived(fromStore(client.view))
	const manual = $derived(fromStore(client.manualSharingLink))
	const view = $derived(live.current.sharing)
	let allowSettings = $state(false)
	$effect(() => {
		if (!view?.open) allowSettings = false
	})
	const heading = $derived(view?.target?.name ?? m['nouns.account']({ count: 1 }))
	const labels = $derived({
		heading,
		...createSharingLabels(getLocale(), {
			resource: heading,
			status: m['labels.status_subject']({ subject: m['nouns.permission']({ count: 1 }) }),
			workspace: m['nouns.workspace']({ count: 1 }),
			settings: m['labels.subject_settings']({ subject: m['nouns.account']({ count: 1 }) })
		}),
		removeAccess: m['actions.remove_subject']({ subject: m['nouns.permission']({ count: 1 }) })
	})
	const feedback = $derived(view?.message && !view.message.action ? view.message : undefined)
</script>

<!-- Native close must run while the dialog is mounted to restore opener focus. -->
{#if view}
	<SharingView
		{view}
		heading={labels.heading}
		{labels}
		{feedback}
		manualLink={manual.current}
		onIssue={() => client.sharingCommand({ type: 'ISSUE', allowSettings }, live.current)}
		onAccept={() => client.sharingCommand({ type: 'ACCEPT' }, live.current)}
		onCopy={() => client.sharingCommand({ type: 'COPY' }, live.current)}
		onCheckStatus={() => client.sharingCommand({ type: 'CHECK_STATUS' }, live.current)}
		onClose={() => client.sharingCommand({ type: 'CLOSE' }, live.current)}
	>
		{#snippet controls()}
			<Checkbox label={labels.allowChanges} bind:checked={allowSettings} />
			{#if live.current.sharingCollaborators.length}
				<ul>
					{#each live.current.sharingCollaborators as member (member.userId)}
						<li>
							<span id={`sharing-member-${member.userId}`}>{member.name ?? member.userId}</span>
							<Button
								type="button"
								aria-describedby={`sharing-member-${member.userId}`}
								onclick={() =>
									client.sharingCommand({ type: 'REMOVE', subjectId: member.userId }, live.current)}
								>{labels.removeAccess}</Button
							>
						</li>
					{/each}
				</ul>
			{/if}
		{/snippet}
		{#snippet reviewDetails()}
			<Checkbox
				label={labels.allowChanges}
				checked={view.review?.allowSettings ?? false}
				disabled
			/>
		{/snippet}
		{#snippet additionalActions()}
			{#if view.message?.action === 'signIn'}
				<a href="/login">{view.message.text}</a>
			{/if}
		{/snippet}
	</SharingView>
{/if}
