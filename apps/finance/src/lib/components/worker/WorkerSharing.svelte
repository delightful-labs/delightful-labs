<script lang="ts">
	import { fromStore } from 'svelte/store'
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
	const labels = $derived(view?.labels)
	const feedback = $derived(view?.message && !view.message.action ? view.message : undefined)
</script>

<!-- Native close must run while the dialog is mounted to restore opener focus. -->
{#if view && labels}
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
				<a href="/login">{labels.signIn}</a>
			{/if}
		{/snippet}
	</SharingView>
{/if}
