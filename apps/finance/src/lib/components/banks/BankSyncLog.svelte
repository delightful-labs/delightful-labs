<script lang="ts">
	import { Button, Details } from 'delightful-ui'
	import type {
		BankMessage,
		BankLogPresentation
	} from '#lib/contracts/bank-presentation-contract.js'
	import { getLocale } from '#lib/paraglide/runtime.js'

	let {
		labels,
		connections,
		connectionId,
		onConnection,
		attempts,
		accounts,
		profiles,
		hasEarlier,
		onEarlier
	}: {
		labels: BankLogPresentation['labels']
		connections: BankLogPresentation['connections']
		connectionId: string | undefined
		onConnection: (id: string) => void
		attempts: BankLogPresentation['attempts']
		accounts: BankLogPresentation['accounts']
		profiles: readonly { userId: string; displayName: string | null }[]
		hasEarlier: boolean
		onEarlier: () => void
	} = $props()

	const dates = $derived(
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' })
	)
	const numbers = $derived(new Intl.NumberFormat(getLocale()))
	function count(value: number | null) {
		return value === null ? labels.unspecified : numbers.format(value)
	}
	function initiator(id: string) {
		return profiles.find((profile) => profile.userId === id)?.displayName || labels.unavailable
	}
</script>

{#snippet counts(
	result: Pick<
		BankLogPresentation['attempts'][number],
		'importedCount' | 'existingCount' | 'omittedCount'
	>
)}
	<dt>{labels.imported}</dt>
	<dd>{count(result.importedCount)}</dd>
	<dt>{labels.existing}</dt>
	<dd>{count(result.existingCount)}</dd>
	<dt>{labels.omitted}</dt>
	<dd>{count(result.omittedCount)}</dd>
{/snippet}

{#snippet failure(message: BankMessage | undefined)}
	{#if message}<dt>{labels.description}</dt>
		<dd>{message.text}</dd>{/if}
{/snippet}

<section aria-label={labels.heading}>
	<h2>{labels.heading}</h2>
	{#if connections.length > 0}
		<label>
			{labels.bank}
			<select value={connectionId} onchange={(event) => onConnection(event.currentTarget.value)}>
				{#each connections as connection (connection.id)}
					<option value={connection.id}
						>{`${dates.format(connection.claimedAt)} — ${connection.ownerId ? initiator(connection.ownerId) : labels.unavailable} (${connection.status.text})`}</option
					>
				{/each}
			</select>
		</label>
	{/if}
	{#if attempts.length === 0}
		<p>{labels.empty}</p>
	{/if}
	{#each attempts as attempt (attempt.id)}
		<Details summary={`${dates.format(attempt.startedAt)} — ${attempt.outcome.text}`}>
			<dl>
				<dt>{labels.start}</dt>
				<dd>
					<time datetime={attempt.startedAt.toISOString()}>{dates.format(attempt.startedAt)}</time>
				</dd>
				<dt>{labels.end}</dt>
				<dd>
					{attempt.finishedAt === null ? labels.unspecified : dates.format(attempt.finishedAt)}
				</dd>
				<dt>{labels.createdBy}</dt>
				<dd>{initiator(attempt.initiatedBy)}</dd>
				{@render counts(attempt)}
				<dt>{labels.status}</dt>
				<dd>{attempt.importSettlement.text}</dd>
				{@render failure(attempt.failure)}
			</dl>
			{#each accounts.filter((row) => row.attemptId === attempt.id) as account (account.id)}
				<Details summary={`${account.accountName} — ${account.outcome.text}`}>
					<dl>
						{@render counts(account)}
						{@render failure(account.failure)}
					</dl>
				</Details>
			{/each}
		</Details>
	{/each}
	{#if hasEarlier}<Button onclick={onEarlier}>{labels.more}</Button>{/if}
</section>

<style>
	select {
		max-inline-size: 100%;
	}
</style>
