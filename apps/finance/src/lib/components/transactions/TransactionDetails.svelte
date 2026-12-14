<script lang="ts">
	import type { Snippet } from 'svelte'
	import { Details } from 'delightful-ui'
	import type { z } from 'zod'
	import type { workerTransactionMetadata } from '#lib/contracts/worker-images.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import Avatar, { type AvatarImage } from '../identity/Avatar.svelte'

	type AttributionProfile = AvatarImage & { displayName?: string | null | undefined }

	let {
		copy,
		transaction,
		form,
		actions,
		attachments,
		creatorProfile,
		editorProfile
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'bankSystemAccountName'
			| 'imagesAvatarAlt'
			| 'transactionsCreatedAt'
			| 'transactionsCreatedBy'
			| 'transactionsMetadata'
			| 'transactionsUnavailable'
			| 'transactionsUpdatedAt'
			| 'transactionsUpdatedBy'
		>

		transaction: z.output<typeof workerTransactionMetadata> | undefined | null
		form: Snippet
		actions?: Snippet
		attachments?: Snippet
		creatorProfile: AttributionProfile | null | undefined
		editorProfile: AttributionProfile | null | undefined
	} = $props()
	function authorName(
		author: z.output<typeof workerTransactionMetadata>['$createdBy'],
		profile: AttributionProfile | null | undefined
	) {
		return author.system ? copy.bankSystemAccountName : profile?.displayName || author.account
	}
	const timestamps = $derived(
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })
	)
</script>

{#if transaction}
	{@render form()}
	{#if attachments}{@render attachments()}{/if}
	{#if actions}{@render actions()}{/if}
	<Details summary={copy.transactionsMetadata}>
		<dl>
			<dt>{copy.transactionsCreatedBy}</dt>
			<dd class="attribution">
				<Avatar
					{copy}
					avatarData={creatorProfile?.avatarData}
					avatarMimeType={creatorProfile?.avatarMimeType}
					alt=""
				/>
				<span>{authorName(transaction.$createdBy, creatorProfile)}</span>
			</dd>
			<dt>{copy.transactionsCreatedAt}</dt>
			<dd>
				<time datetime={transaction.$createdAt.toISOString()}
					>{timestamps.format(transaction.$createdAt)}</time
				>
			</dd>
			<dt>{copy.transactionsUpdatedBy}</dt>
			<dd class="attribution">
				<Avatar
					{copy}
					avatarData={editorProfile?.avatarData}
					avatarMimeType={editorProfile?.avatarMimeType}
					alt=""
				/>
				<span>{authorName(transaction.$updatedBy, editorProfile)}</span>
			</dd>
			<dt>{copy.transactionsUpdatedAt}</dt>
			<dd>
				<time datetime={transaction.$updatedAt.toISOString()}
					>{timestamps.format(transaction.$updatedAt)}</time
				>
			</dd>
		</dl>
	</Details>
{:else}
	<p>{copy.transactionsUnavailable}</p>
	{#if actions}{@render actions()}{/if}
{/if}

<style>
	.attribution {
		display: flex;
		align-items: center;
		gap: var(--dui-space-xs, 0.5rem);
	}
</style>
