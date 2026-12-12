<script lang="ts">
	import { untrack } from 'svelte'
	import { fromStore } from 'svelte/store'
	import { StatusMessage } from 'delightful-ui'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import { m } from '#lib/paraglide/messages.js'
	const client = getFinanceWorker().client
	const live = fromStore(client.view)
	const navigation = getPageNavigation()
	let invalidLink = $state(false)
	const canReview = $derived(live.current.canReviewInvitation)
	const revision = $derived(live.current.selection.revision)
	const sessionRevision = $derived(live.current.sessionRevision)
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

<svelte:head><title>{m['nouns.account']({ count: 1 })} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={m['nouns.account']({ count: 1 })} />{/snippet}
	{#if !live.current.sharing?.open}
		{#if invalidLink}
			<StatusMessage
				text={m['status.unavailable_subject']({ subject: m['nouns.account']({ count: 1 }) })}
			/>
		{:else if live.current.sharing && !live.current.sharing.online}
			<StatusMessage text={m['database.offline']()} />
		{:else if live.current.auth?.canBegin && !live.current.auth.canSignOut && !live.current.canReviewInvitation}
			<a href="/login">{m['login.atproto_sign_in']()}</a>
		{:else}
			<StatusMessage text={m['status.loading']()} variant="loading" />
		{/if}
	{/if}
</PageLayout>
