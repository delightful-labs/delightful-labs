<script lang="ts">
	import { Button } from 'delightful-ui'
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { formatMoney } from '#lib/domain/money.js'
	import type { InternalTransferCandidate } from '#lib/domain/internal-transfer.js'
	import type { TransactionRow } from '#lib/queries.js'
	import type {
		TransactionEditTransferState,
		TransferStatusLabel
	} from '#lib/contracts/worker-transfers.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type { WorkerTransferControlLabels } from '#lib/contracts/worker-transfers.js'

	type Suggestion = InternalTransferCandidate & {
		accountName?: string | undefined
		description: TransactionRow['description'] | undefined
	}
	let {
		labels,
		suggestions,
		writableSuggestionIds,
		editorState,
		selectedId,
		onSelect,
		pending,
		statusLabel,
		onLink,
		unlinkAvailable,
		unlinkWritable,
		unlinkPending,
		linkedCounterpartHref,
		onUnlink
	}: {
		labels?: WorkerTransferControlLabels | undefined
		suggestions: readonly Suggestion[]
		writableSuggestionIds: ReadonlySet<string>
		editorState: TransactionEditTransferState
		selectedId: string | null
		onSelect: ((transactionId: string) => void) | undefined
		pending: boolean
		statusLabel: TransferStatusLabel | null
		onLink: (transactionId: string) => void
		unlinkAvailable: boolean
		unlinkWritable: boolean
		unlinkPending: boolean
		linkedCounterpartHref: string | null
		onUnlink: (() => void) | undefined
	} = $props()

	const selectedSuggestionIsWritable = $derived(
		selectedId !== null && writableSuggestionIds.has(selectedId)
	)
	const dates = $derived(
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' })
	)
	function formatDate(value: string) {
		return dates.format(new Date(`${value}T00:00:00.000Z`))
	}
	const statusMessage = $derived(statusLabel ?? '')
</script>

{#if labels}
	<section aria-labelledby="transfer-suggestions-heading">
		<h2 id="transfer-suggestions-heading">{labels.heading}</h2>
		{#if editorState === 'linked'}
			<p>{labels.linked}</p>
			{#if linkedCounterpartHref}
				<AppLink href={linkedCounterpartHref}>{labels.openTransaction}</AppLink>
			{/if}
			{#if unlinkAvailable && onUnlink}
				<Button type="button" disabled={!unlinkWritable || unlinkPending} onclick={onUnlink}>
					{labels.unlink}
				</Button>
			{/if}
			{#if unlinkAvailable && !unlinkWritable}<p>
					{labels.readOnly}
				</p>{/if}
			{#if !unlinkAvailable && !unlinkPending}<p>
					{labels.saveFailed}
				</p>{/if}
		{/if}
		{#if editorState === 'conflicted'}
			<p>{labels.conflict}</p>
		{/if}
		{#if editorState === 'empty'}
			<p>{labels.empty}</p>
		{/if}
		{#if editorState === 'matches'}
			<fieldset>
				<legend>{labels.select}</legend>
				<ul>
					{#each suggestions as suggestion (suggestion.id)}
						<li>
							<label>
								<input
									type="radio"
									name="transfer-counterpart"
									value={suggestion.id}
									checked={selectedId === suggestion.id}
									onchange={() => onSelect?.(suggestion.id)}
								/>
								<span>
									{formatDate(suggestion.bookedOn)} · {suggestion.accountName ??
										labels.unavailableAccount}
									{#if suggestion.description}
										· {suggestion.description}{/if}
								</span>
								<span>{formatMoney(suggestion.amountMinor, suggestion.currency, getLocale())}</span>
							</label>
						</li>
					{/each}
				</ul>
			</fieldset>
			<Button
				type="button"
				disabled={!selectedId || !selectedSuggestionIsWritable || pending}
				onclick={() => {
					if (selectedId) onLink(selectedId)
				}}
			>
				{labels.link}
			</Button>
			{#if !selectedSuggestionIsWritable}
				<p>{labels.readOnly}</p>
			{/if}
		{/if}
		<p>{statusMessage}</p>
	</section>
{/if}

<style>
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}

	ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: var(--dui-space-sm);
	}

	label {
		display: flex;
		align-items: start;
		gap: var(--dui-space-xs);
	}
</style>
