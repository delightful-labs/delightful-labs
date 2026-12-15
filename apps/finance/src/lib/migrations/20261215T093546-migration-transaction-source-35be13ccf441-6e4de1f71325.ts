import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	fromHash: '35be13ccf441',
	toHash: '6e4de1f71325',
	// Adding an enum variant does not rewrite existing transactions.
	migrate: { transactions: {} },
	from: {
		transactions: s.table(
			{
				amountMinor: s.bigint(),
				kind: s.enum('expense', 'income'),
				currency: s.string(),
				categoryId: s.uuid(),
				accountId: s.uuid(),
				organizationId: s.uuid(),
				bookedOn: s.string(),
				description: s.string().optional(),
				memo: s.string().optional(),
				paymentMethod: s.enum('cash', 'check', 'transfer', 'electronic').optional(),
				checkDetailsId: s.uuid().optional(),
				checkId: s.uuid().optional(),
				internalTransferId: s.uuid().optional(),
				source: s.enum('manual', 'simplefin'),
				externalId: s.string().optional(),
				batchId: s.uuid().optional()
			},
			{
				account: s.rel('accounts', 'accountId'),
				category: s.rel('categories', 'categoryId'),
				organization: s.rel('organizations', 'organizationId'),
				batch: s.rel('transactionBatches', 'batchId'),
				tags: s.reverse('transactionTags', 'transaction'),
				checkDetails: s.rel('checkDetails', 'checkDetailsId'),
				internalTransfer: s.rel('internalTransfers', 'internalTransferId'),
				check: s.rel('checks', 'checkId'),
				attachments: s.reverse('transactionAttachments', 'transaction')
			}
		)
	},
	to: {
		transactions: s.table(
			{
				amountMinor: s.bigint(),
				kind: s.enum('expense', 'income'),
				currency: s.string(),
				categoryId: s.uuid(),
				accountId: s.uuid(),
				organizationId: s.uuid(),
				bookedOn: s.string(),
				description: s.string().optional(),
				memo: s.string().optional(),
				paymentMethod: s.enum('cash', 'check', 'transfer', 'electronic').optional(),
				checkDetailsId: s.uuid().optional(),
				checkId: s.uuid().optional(),
				internalTransferId: s.uuid().optional(),
				source: s.enum('manual', 'simplefin', 'migration'),
				externalId: s.string().optional(),
				batchId: s.uuid().optional()
			},
			{
				account: s.rel('accounts', 'accountId'),
				category: s.rel('categories', 'categoryId'),
				organization: s.rel('organizations', 'organizationId'),
				batch: s.rel('transactionBatches', 'batchId'),
				tags: s.reverse('transactionTags', 'transaction'),
				checkDetails: s.rel('checkDetails', 'checkDetailsId'),
				internalTransfer: s.rel('internalTransfers', 'internalTransferId'),
				check: s.rel('checks', 'checkId'),
				attachments: s.reverse('transactionAttachments', 'transaction')
			}
		)
	}
})
