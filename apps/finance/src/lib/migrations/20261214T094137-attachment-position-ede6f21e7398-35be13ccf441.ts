import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	fromHash: 'ede6f21e7398',
	toHash: '35be13ccf441',
	migrate: { transactionAttachments: { position: m.add.int({ default: null }) } },
	from: {
		transactionAttachments: s.table(
			{ transactionId: s.uuid(), fileId: s.uuid() },
			{ transaction: s.rel('transactions', 'transactionId'), file: s.rel('files', 'fileId') }
		)
	},
	to: {
		transactionAttachments: s.table(
			{ transactionId: s.uuid(), fileId: s.uuid(), position: s.int().optional() },
			{ transaction: s.rel('transactions', 'transactionId'), file: s.rel('files', 'fileId') }
		)
	}
})
