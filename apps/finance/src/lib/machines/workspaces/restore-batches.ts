import type { FinanceRestoreGraph } from './workspace-restore-plan.js'
import type { RestoreJournalIntent } from 'delightful-local-first/backup/restore/journal'

// Policy checks read a write's pending rows repeatedly. Keep transactions small,
// and publish file rows with their links so every intermediate graph is readable.
export const restoreBatchRows = 64
export const financialTables = [
	'accounts',
	'categories',
	'tags',
	'accountCategories',
	'accountTags',
	'checks',
	'batches',
	'templates',
	'transactions',
	'transactionTags',
	'transfers',
	'files',
	'links'
] satisfies readonly (keyof FinanceRestoreGraph)[]

export function selectRestoreRows(
	graph: FinanceRestoreGraph,
	ids: ReadonlySet<string>
): FinanceRestoreGraph {
	return {
		...graph,
		accounts: graph.accounts.filter((row) => ids.has(row.id)),
		categories: graph.categories.filter((row) => ids.has(row.id)),
		tags: graph.tags.filter((row) => ids.has(row.id)),
		accountCategories: graph.accountCategories.filter((row) => ids.has(row.id)),
		accountTags: graph.accountTags.filter((row) => ids.has(row.id)),
		checks: graph.checks.filter((row) => ids.has(row.id)),
		batches: graph.batches.filter((row) => ids.has(row.id)),
		templates: graph.templates.filter((row) => ids.has(row.id)),
		transactions: graph.transactions.filter((row) => ids.has(row.id)),
		transactionTags: graph.transactionTags.filter((row) => ids.has(row.id)),
		transfers: graph.transfers.filter((row) => ids.has(row.id)),
		files: graph.files.filter((row) => ids.has(row.id)),
		links: graph.links.filter((row) => ids.has(row.id))
	}
}

export function restoreBatchIds(intent: RestoreJournalIntent, writeId: string, cumulative = false) {
	const ids = new Set<string>()
	for (const batch of intent.plan.batches) {
		if (cumulative || batch.writeId === writeId)
			for (const index of batch.mappingIndexes) {
				const row = intent.plan.mappings[index]
				if (row?.kind === 'record') ids.add(row.destinationId)
			}
		if (batch.writeId === writeId) return ids
	}
	throw new Error('Unknown restore batch')
}

export function partitionRestoreRows(
	graph: FinanceRestoreGraph,
	mappings: RestoreJournalIntent['plan']['mappings'],
	legacy = false
) {
	const all = financialTables.flatMap((table) => graph[table].map((row) => row.id))
	const groups: string[][] = []
	if (legacy || all.length <= restoreBatchRows) {
		if (all.length || mappings.some((row) => row.kind !== 'record' || row.type !== 'organizations'))
			groups.push(all)
	} else {
		for (const table of financialTables) {
			if (table === 'links') continue
			let rows: string[] = []
			for (const row of graph[table]) {
				const unit =
					table === 'files'
						? [
								row.id,
								...graph.links.filter((link) => link.fileId === row.id).map((link) => link.id)
							]
						: [row.id]
				if (rows.length && rows.length + unit.length > restoreBatchRows) {
					groups.push(rows)
					rows = []
				}
				rows.push(...unit)
			}
			if (rows.length) groups.push(rows)
		}
	}
	const fileIds = new Map(
		mappings
			.filter((row) => row.kind === 'record' && row.type === 'files')
			.map((row) => [row.sourceId, row.destinationId])
	)
	if (
		!groups.length &&
		mappings.some((row) => row.kind !== 'record' || row.type !== 'organizations')
	)
		groups.push([])
	const result = groups.map((rows, number) => {
		const ids = new Set(rows)
		return {
			writeId: groups.length === 1 ? 'financial-graph' : `financial-${number + 1}`,
			ids,
			mappingIndexes: mappings.flatMap((row, index) =>
				(
					row.kind === 'record'
						? ids.has(row.destinationId)
						: ids.has(fileIds.get(row.sourceId) ?? '')
				)
					? [index]
					: []
			)
		}
	})
	const assigned = new Set(result.flatMap((batch) => batch.mappingIndexes))
	const first = result[0]
	if (first)
		mappings.forEach((row, index) => {
			if (!assigned.has(index) && !(row.kind === 'record' && row.type === 'organizations'))
				first.mappingIndexes.push(index)
		})
	if (result.length === 1 && first)
		first.mappingIndexes = mappings.flatMap((row, index) =>
			row.kind === 'record' && row.type === 'organizations' ? [] : [index]
		)
	return result
}
