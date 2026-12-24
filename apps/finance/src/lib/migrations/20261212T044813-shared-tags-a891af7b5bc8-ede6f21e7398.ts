import { schema as s, migration as m } from 'jazz-tools'
export default m.defineMigration({
	fromHash: 'a891af7b5bc8',
	toHash: 'ede6f21e7398',
	migrate: { transactionTags: { assigned: m.add.boolean({ default: true }) } },
	from: {
		transactionTags: s.table({
			organizationId: s.uuid().references('organizations'),
			transactionId: s.uuid().references('transactions'),
			tagId: s.uuid().references('tags')
		})
	},
	to: {
		transactionTags: s.table({
			organizationId: s.uuid().references('organizations'),
			transactionId: s.uuid().references('transactions'),
			tagId: s.uuid().references('tags'),
			assigned: s.boolean().default(true)
		})
	}
})
