<script lang="ts">
	import { untrack } from 'svelte'
	import { fromStore } from 'svelte/store'
	import { StatusMessage } from 'delightful-ui'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	const client = getFinanceWorker().client
	const live = fromStore(client.view)
	const navigation = getPageNavigation()
	let invalidLink = $state(false)
	const canReview = $derived(live.current.canReviewInvitation)
	const revision = $derived(live.current.selection.revision)
	const sessionRevision = $derived(live.current.sessionRevision)
	const labels = $derived(live.current.invitationPage)
	const entryMessage = $derived(live.current.invitationEntryMessage)
	$effect(() => {
		if (canReview) {
			const selection = untrack(() => live.current.selection)
			invalidLink = !client.reviewInvitationFromLocation({
				sessionRevision,
				selection: { ...selection, revision }
			})
		}
	})
</script>

<svelte:head><title>{labels?.documentTitle}</title></svelte:head>
{#if labels}
	<PageLayout {navigation}>
		{#snippet pageHeading()}<PageHeader title={labels.heading} />{/snippet}
		{#if !live.current.sharing?.open}
			{#if invalidLink}
				<StatusMessage text={labels.unavailable} />
			{:else if entryMessage?.action === 'signIn'}
				<a href="/login">{entryMessage.text}</a>
			{:else if entryMessage}
				<StatusMessage text={entryMessage.text} variant={entryMessage.variant} />
			{/if}
		{/if}
	</PageLayout>
{/if}
