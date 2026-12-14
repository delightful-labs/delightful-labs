import { editorLabels } from './images.js'
import { cropperLabels } from './cropper.js'
import { m } from '../paraglide/messages.js'
import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
import type { FinanceControlLabels } from '../contracts/worker-control-labels.js'
import type { WorkerAuthLabels } from '../contracts/worker-auth.js'
import type { WorkerInvitationPage } from '../contracts/worker-sharing.js'
import type { AccountKind } from '../domain/account-kind.js'

/** Fixed UI copy and record-name interpolation; no workflow-state selection. */
export function financeControlText(
	accounts: readonly { id: string; name: string; kind: AccountKind }[] = [],
	workspaceName?: string
): FinanceControlLabels {
	return {
		updateLater: m['pwa_update.later'](),
		imageEditor: editorLabels(),
		cropper: cropperLabels(),
		leaveWorkspace: formatSharingAction(
			'en',
			'leave',
			workspaceName ?? m['nouns.workspace']({ count: 1 })
		),
		addExpenses: m['actions.add_subject']({ subject: m['nouns.expense']({ count: 2 }) }),
		addIncome: m['actions.add_subject']({ subject: m['nouns.income']({ count: 1 }) }),
		expenseDetails: m['labels.subject_details']({ subject: m['nouns.expense']({ count: 1 }) }),
		incomeDetails: m['labels.subject_details']({ subject: m['nouns.income']({ count: 1 }) }),
		developerMenu: m['developer.menu'](),
		developerBrowserOrigin: m['developer.browser_origin'](),
		developerUnavailable: m['developer.unavailable'](),
		developerJazzAppId: m['developer.jazz_app_id'](),
		developerJazzServerUrl: m['developer.jazz_server_url'](),
		developerAccountId: m['developer.account_id'](),
		openStateInspector: m['actions.open_subject']({
			subject: m['developer.stately_inspector']()
		}),
		openJazzInspector: m['actions.open_subject']({ subject: m['developer.jazz_inspector']() }),

		accountRows: Object.fromEntries(
			accounts.map((account) => [
				account.id,
				{
					kindLabel: accountKindLabel(account.kind),
					manage: m['actions.manage_subject']({ subject: account.name }),
					share: formatSharingAction('en', 'share', account.name),
					moveUp: m['actions.move_up_name']({ name: account.name }),
					moveDown: m['actions.move_down_name']({ name: account.name })
				}
			])
		),
		account: m['nouns.account']({ count: 1 }),
		accountName: m['labels.subject_name']({ subject: m['nouns.account']({ count: 1 }) }),
		accountType: m['labels.subject_type']({ subject: m['nouns.account']({ count: 1 }) }),
		accounts: m['nouns.account']({ count: 2 }),

		accountsEmptyTitle: m['accounts.empty.title'](),
		accountsTypeBank: m['accounts.type.bank'](),
		accountsTypeCard: m['accounts.type.card'](),
		actions: m['labels.actions'](),
		addAccount: m['actions.add_subject']({ subject: m['nouns.account']({ count: 1 }) }),
		addAnotherTransaction: m['actions.add_another_subject']({
			subject: m['nouns.transaction']({ count: 1 })
		}),
		addAnotherTransfer: m['actions.add_another_subject']({
			subject: m['nouns.transfer']({ count: 1 })
		}),
		addCategory: m['actions.add_subject']({ subject: m['nouns.category']({ count: 1 }) }),
		addImages: m['actions.add_subject']({ subject: m['nouns.image']({ count: 2 }) }),
		addTransfer: m['actions.add_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
		allAccounts: m['labels.all_subjects']({
			subjects: m['nouns.account']({ count: 2 })
		}),
		allCategories: m['labels.all_subjects']({ subjects: m['nouns.category']({ count: 2 }) }),
		amount: m['labels.amount'](),
		appName: m['app.name'](),

		archiveFilterActive: m['archive_filter.active'](),
		archiveFilterAll: m['archive_filter.all'](),
		archiveFilterArchived: m['archive_filter.archived'](),
		backToList: m['actions.back_to_subject']({ subject: m['nouns.list']({ count: 1 }) }),
		backup: m['nouns.backup']({ count: 1 }),
		bankSync: m['bank.sync'](),
		bankSyncOffline: m['bank.sync_offline'](),
		bankSystemAccountName: m['bank.system_account_name'](),
		bankTitle: m['bank.title'](),
		calculatedBalance: m['labels.calculated_balance'](),
		cancel: m['actions.cancel'](),
		cash: m['labels.cash'](),
		category: m['nouns.category']({ count: 1 }),
		categories: m['nouns.category']({ count: 2 }),
		check: m['nouns.check']({ count: 1 }),
		checkDate: m['labels.subject_date']({ subject: m['nouns.check']({ count: 1 }) }),
		checkNumber: m['labels.subject_number']({ subject: m['nouns.check']({ count: 1 }) }),
		close: m['actions.close'](),
		closeNavigationLabel: m['actions.close_subject']({ subject: m['navigation.label']() }),
		closeTransactions: m['actions.close_subject']({
			subject: m['nouns.transaction']({ count: 2 })
		}),
		createAnotherWorkspace: m['actions.create_another_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		createWorkspace: m['actions.create_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		currenciesTanzanianShilling: m['currencies.tanzanian_shilling'](),
		currenciesUsDollar: m['currencies.us_dollar'](),
		currency: m['labels.currency'](),
		currentWorkspace: m['labels.current_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		custom: m['labels.custom'](),
		databaseOffline: m['database.offline'](),
		databaseOnline: m['database.online'](),
		date: m['nouns.date']({ count: 1 }),
		description: m['labels.description'](),
		dismiss: m['actions.dismiss'](),
		downloadBackup: m['actions.download_subject']({ subject: m['nouns.backup']({ count: 1 }) }),
		editImage: m['actions.edit_subject']({ subject: m['nouns.image']({ count: 1 }) }),
		editOrder: m['actions.edit_subject']({
			subject: m['nouns.order']({ count: 1 })
		}),
		endDate: m['labels.end_subject']({ subject: m['nouns.date']({ count: 1 }) }),

		errorsDateRangeInvalid: m['errors.date_range_invalid'](),
		errorsLoadAccounts: m['errors.load_subject']({ subject: m['nouns.account']({ count: 2 }) }),
		errorsLoadBankLogTitle: m['errors.load_subject']({ subject: m['bank.log_title']() }),
		errorsLoadWorkspaces: m['errors.load_subject']({
			subject: m['nouns.workspace']({ count: 2 })
		}),

		expenses: m['nouns.expense']({ count: 2 }),
		expensesByCategory: m['labels.subjects_by_subject']({
			subjects: m['nouns.expense']({ count: 2 }),
			subject: m['nouns.category']({ count: 1 })
		}),
		expensesInPeriod: m['labels.subjects_in_period']({
			subjects: m['nouns.expense']({ count: 2 })
		}),
		filterAccounts: m['actions.filter_subject']({
			subject: m['nouns.account']({ count: 2 })
		}),
		filterCategory: m['actions.filter_subject']({ subject: m['nouns.category']({ count: 1 }) }),
		filterDates: m['actions.filter_subject']({ subject: m['nouns.date']({ count: 2 }) }),
		filterCurrency: m['actions.filter_subject']({ subject: m['labels.currency']() }),
		filterTransactions: m['actions.filter_subject']({
			subject: m['nouns.transaction']({ count: 2 })
		}),
		enterCheckNumber: m['forms.enter_subject']({
			subject: m['labels.subject_number']({ subject: m['nouns.check']({ count: 1 }) })
		}),
		enterCheckDate: m['forms.enter_subject']({
			subject: m['labels.subject_date']({ subject: m['nouns.check']({ count: 1 }) })
		}),
		formsEnterDate: m['forms.enter_subject']({ subject: m['nouns.date']({ count: 1 }) }),
		enterAmount: m['forms.enter_subject']({ subject: m['labels.amount']() }),

		enterPaymentMethod: m['forms.enter_subject']({
			subject: m['labels.subject_method']({ subject: m['nouns.payment']({ count: 1 }) })
		}),

		formsLoadFailed: m['forms.load_failed'](),
		formsSelectAccount: m['forms.select_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		formsSelectCategory: m['forms.select_subject']({
			subject: m['nouns.category']({ count: 1 })
		}),
		formsValidationError: m['forms.validation_error'](),
		imageDetails: m['labels.subject_details']({ subject: m['nouns.image']({ count: 1 }) }),
		imagesAvatarAlt: m['images.avatar_alt'](),
		imagesEditFailed: m['images.edit_failed'](),
		imagesFormats: m['images.formats'](),
		imagesMaxCount: m['images.max_count'](),
		imagesMaxFileSize: m['images.max_file_size'](),
		imagesRemoveFailed: m['images.remove_failed'](),
		income: m['nouns.income']({ count: 1 }),
		lastMonth: m['labels.last_month'](),
		lastWeek: m['labels.last_week'](),
		loginDescription: m['login.description'](),

		loginRecoveryPhrase: m['login.recovery_phrase'](),

		manageAccounts: m['actions.manage_subject']({
			subject: m['nouns.account']({ count: 2 })
		}),
		memo: m['labels.memo'](),
		morePages: m['labels.more_subjects']({ subjects: m['nouns.page']({ count: 2 }) }),
		navigationLabel: m['navigation.label'](),
		navigationLogin: m['navigation.login'](),
		navigationOverview: m['navigation.overview'](),
		navigationSettings: m['navigation.settings'](),
		nextPage: m['labels.next_subject']({ subject: m['nouns.page']({ count: 1 }) }),
		noAccountsYet: m['labels.no_subjects_yet']({ subjects: m['nouns.account']({ count: 2 }) }),
		noExpensesInPeriod: m['labels.no_subjects_in_period']({
			subjects: m['nouns.expense']({ count: 0 })
		}),
		openTransactions: m['actions.open_subject']({
			subject: m['nouns.transaction']({ count: 2 })
		}),
		openWorkspace: m['actions.open_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
		overviewExpensesChart: m['overview_expenses.chart'](),
		password: m['labels.password'](),
		paymentMethod: m['labels.subject_method']({ subject: m['nouns.payment']({ count: 1 }) }),
		previousPage: m['labels.previous_subject']({ subject: m['nouns.page']({ count: 1 }) }),
		removeImage: m['actions.remove_subject']({ subject: m['nouns.image']({ count: 1 }) }),
		restoreWorkspace: m['actions.restore_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		retry: m['actions.retry'](),
		save: m['actions.save'](),
		saveTransaction: m['actions.save_subject']({
			subject: m['nouns.transaction']({ count: 1 })
		}),
		saveTransfer: m['actions.save_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
		searchTransactions: m['actions.search_subject']({
			subject: m['nouns.transaction']({ count: 2 })
		}),
		selectAccount: m['actions.select_subject']({ subject: m['nouns.account']({ count: 1 }) }),
		selectAccountType: m['actions.select_subject']({
			subject: m['labels.subject_type']({ subject: m['nouns.account']({ count: 1 }) })
		}),
		selectCategory: m['actions.select_subject']({ subject: m['nouns.category']({ count: 1 }) }),
		selectImages: m['actions.select_subject']({ subject: m['nouns.image']({ count: 2 }) }),
		selectWorkspace: m['actions.select_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		}),
		signOut: m['actions.sign_out'](),
		startDate: m['labels.start_subject']({ subject: m['nouns.date']({ count: 1 }) }),
		statusArchive: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),

		statusDone: m['status.done'](),

		statusLoading: m['status.loading'](),
		statusLoadingAccounts: m['status.loading_subject']({
			subject: m['nouns.account']({ count: 2 })
		}),
		statusLoadingTransactions: m['status.loading_subject']({
			subject: m['nouns.transaction']({ count: 2 })
		}),
		statusLoadingWorkspaces: m['status.loading_subject']({
			subject: m['nouns.workspace']({ count: 2 })
		}),

		statusUnavailableAccount: m['status.unavailable_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		statusUnavailableCategory: m['status.unavailable_subject']({
			subject: m['nouns.category']({ count: 1 })
		}),
		statusUnavailableTransfer: m['status.unavailable_subject']({
			subject: m['nouns.transfer']({ count: 1 })
		}),
		syncMutationRejected: m['sync.mutation_rejected'](),
		tags: m['nouns.tag']({ count: 2 }),
		toggleNavigationLabel: m['actions.toggle_subject']({ subject: m['navigation.label']() }),
		transactionDetails: m['labels.subject_details']({
			subject: m['nouns.transaction']({ count: 1 })
		}),
		transactions: m['nouns.transaction']({ count: 2 }),
		transactionsCreatedAt: m['transactions.created_at'](),
		transactionsCreatedBy: m['transactions.created_by'](),
		transactionsEmptyTitle: m['transactions.empty.title'](),
		transactionsMetadata: m['transactions.metadata'](),
		transactionsNoAccounts: m['transactions.no_accounts'](),
		transactionsNoAccountsSelected: m['transactions.no_accounts_selected'](),
		transactionsPaginationLabel: m['transactions.pagination.label'](),
		transactionsPaymentElectronic: m['transactions.payment.electronic'](),
		transactionsPaymentTransfer: m['transactions.payment.transfer'](),

		transactionsUnavailable: m['transactions.unavailable'](),
		transactionsUpdatedAt: m['transactions.updated_at'](),
		transactionsUpdatedBy: m['transactions.updated_by'](),
		transfer: m['nouns.transfer']({ count: 1 }),
		transferDetails: m['labels.subject_details']({
			subject: m['nouns.transfer']({ count: 1 })
		}),
		transfers: m['nouns.transfer']({ count: 2 }),
		transfersConvertToTransfer: m['transfers.convert_to_transfer'](),
		transfersDestinationAccount: m['transfers.destination_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		transfersDestinationDate: m['transfers.destination_subject']({
			subject: m['nouns.date']({ count: 1 })
		}),
		destinationAmount: m['transfers.destination_subject']({ subject: m['labels.amount']() }),
		transfersSourceAccount: m['transfers.source_subject']({
			subject: m['nouns.account']({ count: 1 })
		}),
		transfersSourceDate: m['transfers.source_subject']({
			subject: m['nouns.date']({ count: 1 })
		}),
		sourceAmount: m['transfers.source_subject']({ subject: m['labels.amount']() }),
		unspecified: m['labels.unspecified'](),
		withPassword: m['labels.with_password'](),
		withoutPassword: m['labels.without_password'](),
		workspace: m['nouns.workspace']({ count: 1 }),

		workspaceEmpty: m['workspace.empty'](),

		workspaceName: m['labels.subject_name']({ subject: m['nouns.workspace']({ count: 1 }) }),
		workspaceSettings: m['labels.subject_settings']({
			subject: m['nouns.workspace']({ count: 1 })
		}),

		workspaces: m['nouns.workspace']({ count: 2 })
	}
}
export function financeAuthText(): WorkerAuthLabels {
	return {
		title: m['navigation.login'](),
		documentTitle: `${m['navigation.login']()} · ${m['app.name']()}`,
		handle: m['login.atproto_handle'](),
		signIn: m['login.atproto_sign_in'](),
		switchNotice: m['login.switch_notice'](),
		continueSignIn: m['login.continue_sign_in'](),
		cancel: m['actions.cancel'](),
		retry: m['actions.retry']()
	}
}
export function financeInvitationText(): WorkerInvitationPage {
	return {
		heading: m['nouns.account']({ count: 1 }),
		documentTitle: `${m['nouns.account']({ count: 1 })} · ${m['app.name']()}`,
		unavailable: m['status.unavailable_subject']({ subject: m['nouns.account']({ count: 1 }) })
	}
}
function accountKindLabel(kind: AccountKind): string {
	if (kind === 'cash') return m['labels.cash']()
	if (kind === 'bank') return m['accounts.type.bank']()
	return m['accounts.type.card']()
}
