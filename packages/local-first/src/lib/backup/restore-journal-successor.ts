import {
	parseRestoreJournalRecord,
	type RestoreJournalCheckpoint,
	type RestoreJournalCompletion,
	type RestoreJournalAttempt,
	type RestoreJournalRecord,
	type RestoreJournalReceipt
} from './restore-journal.js'

type Progress = Exclude<RestoreJournalCheckpoint, { kind: 'conflict' }>
type Evidence = RestoreJournalReceipt
function progress(checkpoint: RestoreJournalCheckpoint): Progress {
	return checkpoint.kind === 'conflict' ? checkpoint.prior : checkpoint
}
function unchanged(left: unknown, right: unknown): boolean {
	return JSON.stringify(left) === JSON.stringify(right)
}
function unobserved(value: Evidence): boolean {
	return (
		value.settlement.local === 'unobserved' &&
		value.settlement.remote === 'unobserved' &&
		value.transactionId === null
	)
}
function freshCurrent(
	value: Extract<Progress, { kind: 'writing' | 'activating' }>['current']
): boolean {
	return value.status === 'notIssued'
		? value.issuance === 0
		: value.issuance === 1 && unobserved(value) && value.lastRejectedAttempt === undefined
}
function retains(before: Evidence, after: Evidence): boolean {
	return (
		before.writeId === after.writeId &&
		before.issuance === after.issuance &&
		unchanged(before.lastRejectedAttempt, after.lastRejectedAttempt) &&
		(before.transactionId === null || before.transactionId === after.transactionId) &&
		(before.settlement.local === 'unobserved' ||
			before.settlement.local === after.settlement.local) &&
		(before.settlement.remote === 'unobserved' ||
			before.settlement.remote === after.settlement.remote)
	)
}
function evidence(step: string, value: Progress): RestoreJournalCompletion | undefined {
	if (value.kind === 'writing' || value.kind === 'activating') {
		if (value.current.writeId === step && value.current.status === 'issued') return value.current
	}
	if (value.kind === 'complete' && value.activation.writeId === step) return value.activation
	return value.completed.find((entry) => entry.writeId === step)
}

/** Pure CAS invariant gate, not a lifecycle reducer, authority check or absence proof. */
export function isRestoreJournalSuccessor(previous: unknown, candidate: unknown): boolean {
	return isValidatedRestoreJournalSuccessor(
		parseRestoreJournalRecord(previous),
		parseRestoreJournalRecord(candidate)
	)
}
/** A rejected single batch may be split, preserving identity, settled preparation and rejection evidence. */
export function isRestoreJournalRepartition(
	before: RestoreJournalRecord,
	after: RestoreJournalRecord
): boolean {
	const old = before.checkpoint,
		next = after.checkpoint
	if (
		before.repartitioned ||
		after.revision !== before.revision + 1 ||
		old.kind !== 'writing' ||
		old.current.status !== 'issued' ||
		old.current.settlement.remote !== 'rejected' ||
		old.current.transactionId === null ||
		before.intent.plan.batches.length !== 1 ||
		after.intent.plan.batches.length < 2 ||
		old.completed.length !== 1 ||
		old.completed[0]?.writeId !== before.intent.plan.preparation.writeId ||
		next.kind !== 'writing' ||
		next.current.status !== 'notIssued' ||
		next.current.issuance !== 0 ||
		next.current.writeId !== after.intent.plan.batches[0]?.writeId ||
		!unchanged(next.completed, old.completed)
	)
		return false
	const batch = before.intent.plan.batches[0]
	if (!batch || batch.writeId !== old.current.writeId) return false
	const { batches: _a, sha256: _b, ...oldPlan } = before.intent.plan
	const { batches: _c, sha256: _d, ...newPlan } = after.intent.plan
	if (
		!unchanged(before.intent.archive, after.intent.archive) ||
		!unchanged(before.intent.operation, after.intent.operation) ||
		!unchanged(oldPlan, newPlan)
	)
		return false
	const prior = [...batch.mappingIndexes].sort((a, b) => a - b)
	const partitioned = after.intent.plan.batches
		.flatMap((row) => [...row.mappingIndexes])
		.sort((a, b) => a - b)
	const { status: _status, ...attempt } = old.current
	return (
		unchanged(prior, partitioned) &&
		unchanged(after.repartitioned, {
			planSha256: before.intent.plan.sha256,
			contentSha256: batch.expectedContentSha256,
			attempt
		})
	)
}
/** Internal boundary: both records have already been normalized and frozen by the codec. */
export function isValidatedRestoreJournalSuccessor(
	before: RestoreJournalRecord,
	after: RestoreJournalRecord
): boolean {
	if (isRestoreJournalRepartition(before, after)) return true
	if (!unchanged(before.repartitioned, after.repartitioned)) return false
	if (after.revision !== before.revision + 1 || !unchanged(after.intent, before.intent))
		return false
	if (before.checkpoint.kind === 'conflict') return unchanged(before.checkpoint, after.checkpoint)
	const old = progress(before.checkpoint),
		next = progress(after.checkpoint)
	if (
		next.completed.length < old.completed.length ||
		next.completed.length > old.completed.length + 1
	)
		return false
	if (!old.completed.every((receipt, index) => unchanged(receipt, next.completed[index])))
		return false
	if (old.kind === 'complete')
		return (
			next.kind === 'complete' &&
			unchanged(old.activation, next.activation) &&
			unchanged(old.comparison, next.comparison)
		)
	if (old.kind === 'comparing') {
		if (next.kind !== 'activating') return next.kind === 'comparing'
		return freshCurrent(next.current)
	}
	if (old.current.status === 'notIssued') {
		const matched = evidence(old.current.writeId, next)
		if (matched && 'basis' in matched && matched.attempt === null) {
			if (old.current.issuance !== 0 || before.intent.plan.requirements.local === 'required')
				return false
			return old.kind === 'activating'
				? next.kind === 'complete' && unchanged(old.comparison, next.comparison)
				: next.completed.length === old.completed.length + 1 &&
						(next.kind === 'comparing' || (next.kind === 'writing' && freshCurrent(next.current)))
		}
		if (next.kind !== 'writing' && next.kind !== 'activating')
			return old.kind === 'activating' && next.kind === 'comparing'
		if (next.current.writeId !== old.current.writeId) return false
		return next.current.status === 'notIssued'
			? next.current.issuance === old.current.issuance
			: next.current.issuance === old.current.issuance + 1 &&
					unobserved(next.current) &&
					next.current.lastRejectedAttempt === undefined
	}
	if (next.kind === 'complete' && old.kind !== 'activating') return false
	if (
		(next.kind === 'writing' || next.kind === 'activating') &&
		next.current.writeId !== old.current.writeId &&
		!freshCurrent(next.current)
	)
		return false
	const retained = evidence(old.current.writeId, next)
	if (!retained) return false
	if ('basis' in retained)
		// Content comparison completes the step without changing the attempt's transaction facts.
		return (
			retained.attempt !== null &&
			retains(old.current, retained.attempt) &&
			retains(retained.attempt, old.current)
		)
	if (retains(old.current, retained)) return true
	// A new attempt only follows an explicit authority rejection. Uncertain writes stay unresolved.
	const rejected: RestoreJournalAttempt = {
		issuance: old.current.issuance,
		settlement: old.current.settlement,
		transactionId: old.current.transactionId
	}
	return (
		(next.kind === 'writing' || next.kind === 'activating') &&
		next.current.status === 'issued' &&
		next.current.writeId === old.current.writeId &&
		next.current.issuance === old.current.issuance + 1 &&
		old.current.settlement.remote === 'rejected' &&
		old.current.transactionId !== null &&
		unchanged(next.current.lastRejectedAttempt, rejected) &&
		unobserved(next.current)
	)
}
