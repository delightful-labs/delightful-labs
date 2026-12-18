import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	createTables: {
		accountCategories: true,
		accountShareActions: true,
		accountShareOffers: true,
		accountShareRedemptions: true,
		accountTags: true
	},
	migrate: {
		accountMemberships: {
			membershipId: m.add.ref('organizationMembers', { default: null }),
			sharingBundle: m.add.enum('collaborator', 'collaboratorWithSettings', { default: null })
		},

		categories: {
			initialAvailabilityId: m.add.ref('accountCategories', { default: null }),
			deleted: m.add.boolean({ default: false })
		},

		organizations: {
			initialMembershipId: m.add.uuid({ default: null })
		},

		tags: {
			initialAvailabilityId: m.add.ref('accountTags', { default: null })
		},

		transactionTags: {
			accountId: m.add.ref('accounts', { default: null })
		}
	},
	fromHash: 'fe2864dcf18d',
	toHash: 'ca2855963c66',
	from: {
		accountMemberships: s.table(
			{
				organizationId: s.uuid(),
				userId: s.uuid(),
				accountId: s.uuid(),
				access: s.enum('read', 'write'),
				canDelete: s.boolean()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId')
			}
		),
		accounts: s.table(
			{
				organizationId: s.uuid(),
				name: s.string(),
				kind: s.enum('cash', 'bank', 'card'),
				currency: s.string(),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				transactions: s.reverse('transactions', 'account'),
				memberships: s.reverse('accountMemberships', 'account')
			}
		),
		batchTemplates: s.table(
			{
				organizationId: s.uuid(),
				name: s.string()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
		categories: s.table(
			{
				organizationId: s.uuid(),
				name: s.string(),
				kind: s.enum('expense', 'income'),
				isSystem: s.boolean(),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				transactions: s.reverse('transactions', 'category'),
				tags: s.reverse('tags', 'category')
			}
		),
		checkDetails: s.table(
			{
				transactionId: s.uuid(),
				organizationId: s.uuid(),
				accountId: s.uuid(),
				checkNumber: s.string(),
				checkDate: s.string(),
				payerName: s.string().optional(),
				bankName: s.string().optional(),
				memoOnCheck: s.string().optional()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId')
			}
		),
		checks: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				checkNumber: s.string(),
				checkDate: s.string(),
				payerName: s.string().optional(),
				bankName: s.string().optional(),
				memoOnCheck: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				transactions: s.reverse('transactions', 'check')
			}
		),
		files: s.table(
			{
				transactionId: s.uuid().optional(),
				accountId: s.uuid().optional(),
				organizationId: s.uuid().optional(),
				fileName: s.string(),
				mimeType: s.string(),
				sizeBytes: s.int(),
				data: s.bytes().optional()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId')
			}
		),
		internalTransfers: s.table(
			{
				organizationId: s.uuid(),
				expenseTransactionId: s.uuid(),
				incomeTransactionId: s.uuid(),
				expenseAccountId: s.uuid().optional(),
				incomeAccountId: s.uuid().optional(),
				expenseAmountMinor: s.bigint().optional(),
				expenseCurrency: s.string().optional(),
				incomeAmountMinor: s.bigint().optional(),
				incomeCurrency: s.string().optional(),
				amountMinor: s.bigint().optional(),
				currency: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				expenseTransaction: s.rel('transactions', 'expenseTransactionId'),
				incomeTransaction: s.rel('transactions', 'incomeTransactionId'),
				expenseAccount: s.rel('accounts', 'expenseAccountId'),
				incomeAccount: s.rel('accounts', 'incomeAccountId')
			}
		),
		organizationMembers: s.table(
			{
				organizationId: s.uuid(),
				userId: s.uuid(),
				profileId: s.uuid().optional(),
				role: s.enum('owner', 'admin', 'member', 'viewer'),
				accountAccessMode: s.enum('all', 'selected')
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				profile: s.rel('profiles', 'profileId')
			}
		),
		organizations: s.table(
			{
				name: s.string(),
				kind: s.enum('personal', 'business'),
				defaultCurrency: s.string(),
				ownerId: s.uuid(),
				deletionRequestedBy: s.uuid().optional(),
				restoreOperationId: s.uuid().optional()
			},
			{
				members: s.reverse('organizationMembers', 'organization'),
				accounts: s.reverse('accounts', 'organization'),
				categories: s.reverse('categories', 'organization'),
				tags: s.reverse('tags', 'organization'),
				transactions: s.reverse('transactions', 'organization'),
				internalTransfers: s.reverse('internalTransfers', 'organization'),
				simplefinConnections: s.reverse('simplefinConnections', 'organization'),
				batches: s.reverse('transactionBatches', 'organization'),
				batchTemplates: s.reverse('batchTemplates', 'organization'),
				restoreOperation: s.rel('restoreOperations', 'restoreOperationId')
			}
		),
		profiles: s.table(
			{
				userId: s.uuid(),
				initialWorkspaceId: s.uuid().optional(),
				displayName: s.string().optional(),
				avatarData: s.bytes().optional(),
				avatarMimeType: s.enum('image/png', 'image/jpeg', 'image/webp').optional()
			},
			{
				memberships: s.reverse('organizationMembers', 'profile')
			}
		),
		restoreOperations: s.table(
			{
				workspaceId: s.uuid(),
				sourceFileId: s.uuid(),
				ownerId: s.uuid(),
				status: s.enum('incomplete', 'active'),
				payloadSha256: s.string(),
				graphSha256: s.string(),
				workspaceName: s.string(),
				workspaceKind: s.enum('personal', 'business'),
				workspaceCurrency: s.string()
			},
			{
				workspace: s.rel('organizations', 'workspaceId'),
				sourceFile: s.rel('files', 'sourceFileId')
			}
		),
		simplefinConnections: s.table(
			{
				organizationId: s.uuid(),
				accessUrl: s.string(),
				ownerId: s.uuid().optional(),
				credentialVersion: s.int().optional(),
				credentialId: s.string().optional(),
				prfSalt: s.string().optional(),
				iv: s.string().optional(),
				ciphertext: s.string().optional(),
				lastOutcome: s.enum('succeeded', 'partial', 'failed').optional(),
				importedCount: s.int().optional(),
				existingCount: s.int().optional(),
				omittedCount: s.int().optional(),
				status: s.enum('active', 'error', 'revoked'),
				lastSyncAt: s.timestamp().optional(),
				lastError: s.string().optional(),
				claimedAt: s.timestamp()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
		tags: s.table(
			{
				organizationId: s.uuid(),
				name: s.string(),
				kind: s.enum('expense', 'income'),
				categoryId: s.uuid().optional(),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				category: s.rel('categories', 'categoryId'),
				transactionTags: s.reverse('transactionTags', 'tag')
			}
		),
		transactionAttachments: s.table(
			{
				transactionId: s.uuid(),
				fileId: s.uuid()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				file: s.rel('files', 'fileId')
			}
		),
		transactionBatches: s.table(
			{
				organizationId: s.uuid(),
				name: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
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
		),
		transactionTags: s.table(
			{
				organizationId: s.uuid(),
				transactionId: s.uuid(),
				tagId: s.uuid(),
				assigned: s.boolean().default(true)
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				transaction: s.rel('transactions', 'transactionId'),
				tag: s.rel('tags', 'tagId')
			}
		)
	},
	to: {
		accountCategories: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				categoryId: s.uuid()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				category: s.rel('categories', 'categoryId')
			}
		),
		accountMemberships: s.table(
			{
				organizationId: s.uuid(),
				userId: s.uuid(),
				accountId: s.uuid(),
				access: s.enum('read', 'write'),
				canDelete: s.boolean(),
				membershipId: s.uuid().optional(),
				sharingBundle: s.enum('collaborator', 'collaboratorWithSettings').optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				membership: s.rel('organizationMembers', 'membershipId')
			}
		),
		accounts: s.table(
			{
				organizationId: s.uuid(),
				name: s.string(),
				kind: s.enum('cash', 'bank', 'card'),
				currency: s.string(),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				transactions: s.reverse('transactions', 'account'),
				memberships: s.reverse('accountMemberships', 'account'),
				categoryLinks: s.reverse('accountCategories', 'account'),
				tagLinks: s.reverse('accountTags', 'account')
			}
		),
		accountShareActions: s.table(
			{
				organizationId: s.uuid(),
				userId: s.uuid(),
				operationId: s.string(),
				kind: s.enum(
					'revokeAccount',
					'leaveWorkspace',
					'removeMember',
					'revokeOffer',
					'issueOffer'
				),
				bundle: s.enum('collaborator', 'collaboratorWithSettings').optional(),
				accountId: s.uuid().optional(),
				subjectId: s.uuid().optional(),
				invitationId: s.uuid().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
		accountShareOffers: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				inviterId: s.uuid(),
				inviterMembershipId: s.uuid(),
				bundle: s.enum('collaborator', 'collaboratorWithSettings'),
				codeDigest: s.string(),
				expiresAt: s.timestamp(),
				revoked: s.boolean(),
				consumedUserId: s.uuid().optional(),
				consumedOperationId: s.string().optional(),
				consumedMembershipId: s.uuid().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				inviterMembership: s.rel('organizationMembers', 'inviterMembershipId')
			}
		),
		accountShareRedemptions: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				invitationId: s.uuid(),
				userId: s.uuid(),
				operationId: s.string(),
				membershipId: s.uuid(),
				grantId: s.uuid(),
				acceptedAt: s.timestamp()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				offer: s.rel('accountShareOffers', 'invitationId'),
				membership: s.rel('organizationMembers', 'membershipId'),
				grant: s.rel('accountMemberships', 'grantId')
			}
		),
		accountTags: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				tagId: s.uuid()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				tag: s.rel('tags', 'tagId')
			}
		),
		batchTemplates: s.table(
			{
				organizationId: s.uuid(),
				name: s.string()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
		categories: s.table(
			{
				organizationId: s.uuid(),
				initialAvailabilityId: s.uuid().optional(),
				name: s.string(),
				kind: s.enum('expense', 'income'),
				isSystem: s.boolean(),
				deleted: s.boolean().default(false),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				initialAvailability: s.rel('accountCategories', 'initialAvailabilityId'),
				availability: s.reverse('accountCategories', 'category'),
				transactions: s.reverse('transactions', 'category'),
				tags: s.reverse('tags', 'category')
			}
		),
		checkDetails: s.table(
			{
				transactionId: s.uuid(),
				organizationId: s.uuid(),
				accountId: s.uuid(),
				checkNumber: s.string(),
				checkDate: s.string(),
				payerName: s.string().optional(),
				bankName: s.string().optional(),
				memoOnCheck: s.string().optional()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId')
			}
		),
		checks: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid(),
				checkNumber: s.string(),
				checkDate: s.string(),
				payerName: s.string().optional(),
				bankName: s.string().optional(),
				memoOnCheck: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId'),
				transactions: s.reverse('transactions', 'check')
			}
		),
		files: s.table(
			{
				transactionId: s.uuid().optional(),
				accountId: s.uuid().optional(),
				organizationId: s.uuid().optional(),
				fileName: s.string(),
				mimeType: s.string(),
				sizeBytes: s.int(),
				data: s.bytes().optional()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				organization: s.rel('organizations', 'organizationId'),
				account: s.rel('accounts', 'accountId')
			}
		),
		internalTransfers: s.table(
			{
				organizationId: s.uuid(),
				expenseTransactionId: s.uuid(),
				incomeTransactionId: s.uuid(),
				expenseAccountId: s.uuid().optional(),
				incomeAccountId: s.uuid().optional(),
				expenseAmountMinor: s.bigint().optional(),
				expenseCurrency: s.string().optional(),
				incomeAmountMinor: s.bigint().optional(),
				incomeCurrency: s.string().optional(),
				amountMinor: s.bigint().optional(),
				currency: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				expenseTransaction: s.rel('transactions', 'expenseTransactionId'),
				incomeTransaction: s.rel('transactions', 'incomeTransactionId'),
				expenseAccount: s.rel('accounts', 'expenseAccountId'),
				incomeAccount: s.rel('accounts', 'incomeAccountId')
			}
		),
		organizationMembers: s.table(
			{
				organizationId: s.uuid(),
				userId: s.uuid(),
				profileId: s.uuid().optional(),
				role: s.enum('owner', 'admin', 'member', 'viewer'),
				accountAccessMode: s.enum('all', 'selected')
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				profile: s.rel('profiles', 'profileId')
			}
		),
		organizations: s.table(
			{
				name: s.string(),
				kind: s.enum('personal', 'business'),
				defaultCurrency: s.string(),
				ownerId: s.uuid(),
				initialMembershipId: s.uuid().optional(),
				deletionRequestedBy: s.uuid().optional(),
				restoreOperationId: s.uuid().optional()
			},
			{
				members: s.reverse('organizationMembers', 'organization'),
				accounts: s.reverse('accounts', 'organization'),
				categories: s.reverse('categories', 'organization'),
				tags: s.reverse('tags', 'organization'),
				transactions: s.reverse('transactions', 'organization'),
				internalTransfers: s.reverse('internalTransfers', 'organization'),
				simplefinConnections: s.reverse('simplefinConnections', 'organization'),
				batches: s.reverse('transactionBatches', 'organization'),
				batchTemplates: s.reverse('batchTemplates', 'organization'),
				restoreOperation: s.rel('restoreOperations', 'restoreOperationId')
			}
		),
		profiles: s.table(
			{
				userId: s.uuid(),
				initialWorkspaceId: s.uuid().optional(),
				displayName: s.string().optional(),
				avatarData: s.bytes().optional(),
				avatarMimeType: s.enum('image/png', 'image/jpeg', 'image/webp').optional()
			},
			{
				memberships: s.reverse('organizationMembers', 'profile')
			}
		),
		restoreOperations: s.table(
			{
				workspaceId: s.uuid(),
				sourceFileId: s.uuid(),
				ownerId: s.uuid(),
				status: s.enum('incomplete', 'active'),
				payloadSha256: s.string(),
				graphSha256: s.string(),
				workspaceName: s.string(),
				workspaceKind: s.enum('personal', 'business'),
				workspaceCurrency: s.string()
			},
			{
				workspace: s.rel('organizations', 'workspaceId'),
				sourceFile: s.rel('files', 'sourceFileId')
			}
		),
		simplefinConnections: s.table(
			{
				organizationId: s.uuid(),
				accessUrl: s.string(),
				ownerId: s.uuid().optional(),
				credentialVersion: s.int().optional(),
				credentialId: s.string().optional(),
				prfSalt: s.string().optional(),
				iv: s.string().optional(),
				ciphertext: s.string().optional(),
				lastOutcome: s.enum('succeeded', 'partial', 'failed').optional(),
				importedCount: s.int().optional(),
				existingCount: s.int().optional(),
				omittedCount: s.int().optional(),
				status: s.enum('active', 'error', 'revoked'),
				lastSyncAt: s.timestamp().optional(),
				lastError: s.string().optional(),
				claimedAt: s.timestamp()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
		tags: s.table(
			{
				organizationId: s.uuid(),
				initialAvailabilityId: s.uuid().optional(),
				name: s.string(),
				kind: s.enum('expense', 'income'),
				categoryId: s.uuid().optional(),
				archivedAt: s.timestamp().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				initialAvailability: s.rel('accountTags', 'initialAvailabilityId'),
				availability: s.reverse('accountTags', 'tag'),
				category: s.rel('categories', 'categoryId'),
				transactionTags: s.reverse('transactionTags', 'tag')
			}
		),
		transactionAttachments: s.table(
			{
				transactionId: s.uuid(),
				fileId: s.uuid()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				file: s.rel('files', 'fileId')
			}
		),
		transactionBatches: s.table(
			{
				organizationId: s.uuid(),
				name: s.string().optional()
			},
			{
				organization: s.rel('organizations', 'organizationId')
			}
		),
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
		),
		transactionTags: s.table(
			{
				organizationId: s.uuid(),
				accountId: s.uuid().optional(),
				transactionId: s.uuid(),
				tagId: s.uuid(),
				assigned: s.boolean().default(true)
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				transaction: s.rel('transactions', 'transactionId'),
				account: s.rel('accounts', 'accountId'),
				tag: s.rel('tags', 'tagId')
			}
		)
	}
})
