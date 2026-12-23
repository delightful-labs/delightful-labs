import type { ArchivePayload, ArchiveRecord } from 'delightful-local-first/backup/archive'

/** Synthetic ledger with the same transaction/receipt cardinality as a substantial import. */
export function largeBackup(base: ArchivePayload): ArchivePayload {
	const tag = base.records.find((row) => row.type === 'transactionTags')
	const file = base.records.find((row) => row.type === 'files')
	const link = base.records.find((row) => row.type === 'transactionAttachments')
	if (!tag || !file || !link || tag.fields.transactionId?.kind !== 'reference')
		throw new Error('Missing synthetic receipt/tag seed')
	const seedId = tag.fields.transactionId.id
	const transaction = base.records.find((row) => row.type === 'transactions' && row.id === seedId)
	const receipt = base.attachments.find((row) => row.id === file.id)
	if (!transaction || !receipt) throw new Error('Missing synthetic transaction')
	const records: ArchiveRecord[] = [...base.records]
	const attachments = [...base.attachments]
	const count = 545 - base.records.filter((row) => row.type === 'transactions').length
	for (let index = 0; index < count; index++) {
		const id = crypto.randomUUID()
		records.push({
			...transaction,
			id,
			fields: {
				...transaction.fields,
				internalTransferId: { kind: 'null' },
				checkId: { kind: 'null' },
				checkDetailsId: { kind: 'null' },
				paymentMethod: { kind: 'null' },
				batchId: { kind: 'null' },
				source: { kind: 'text', value: 'manual' },
				externalId: { kind: 'null' }
			}
		})
		records.push({
			...tag,
			id: crypto.randomUUID(),
			fields: { ...tag.fields, transactionId: { kind: 'reference', type: 'transactions', id } }
		})
		if (attachments.length < 162) {
			const fileId = crypto.randomUUID()
			records.push({
				...file,
				id: fileId,
				fields: {
					...file.fields,
					transactionId: { kind: 'reference', type: 'transactions', id },
					originalBytes: { kind: 'attachment', id: fileId }
				}
			})
			records.push({
				...link,
				id: crypto.randomUUID(),
				fields: {
					...link.fields,
					transactionId: { kind: 'reference', type: 'transactions', id },
					fileId: { kind: 'reference', type: 'files', id: fileId }
				}
			})
			attachments.push({ ...receipt, id: fileId })
		}
	}
	const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)
	return {
		...base,
		records: records.sort((a, b) => compare(a.type, b.type) || compare(a.id, b.id)),
		attachments: attachments.sort((a, b) => compare(a.id, b.id))
	}
}
