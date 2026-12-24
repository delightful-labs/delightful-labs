import { TRANSACTION_SOURCE } from '#lib/domain/transaction-source.js'
import { PAYMENT_METHOD } from '#lib/domain/payment-method.js'
import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { z } from 'zod'
import { isValidTagName, normalizeTagName } from 'delightful-tags'
import { appTagSchema } from './tags.js'
import { checkValuesSchema } from './checks.js'
import { dateOnlyText } from './values.js'
import { parseAmountMinor } from '../domain/money.js'
import type { Account, Category, TransactionRow } from '../queries.js'

export { checkNumberText } from './checks.js'
export { dateOnlyText } from './values.js'

export const amountMinorValue = z.number().int().nonnegative()
const supportedCurrencies = new Set(Intl.supportedValuesOf('currency'))
export const currencyText = z
	.string()
	.regex(/^[A-Z]{3}$/)
	.refine((currency) => supportedCurrencies.has(currency))
export const externalIdText = z.string().trim().min(1)

/** Direction-neutral persisted payment/check reference contract for independent checks. */
export const transactionPaymentSchema = z.union([
	z.strictObject({ paymentMethod: z.literal(PAYMENT_METHOD.CHECK), checkId: z.uuid() }),
	z.strictObject({
		paymentMethod: z
			.enum([PAYMENT_METHOD.CASH, PAYMENT_METHOD.TRANSFER, PAYMENT_METHOD.ELECTRONIC])
			.nullable()
			.optional()
			.default(null),
		checkId: z.null().optional().default(null)
	})
])

const tagIds = z
	.array(z.uuid())
	.transform((ids) => [...new Set(ids)])
	.optional()
const newTagValues = z
	.preprocess(
		(value) => {
			if (typeof value !== 'string') return value
			try {
				return JSON.parse(value)
			} catch {
				return value
			}
		},
		z
			.array(
				z.object({
					id: z.uuid(),
					name: z.string().refine(isValidTagName).transform(normalizeTagName)
				})
			)
			.optional()
	)
	.optional()

const transactionBaseShape = {
	tags: tagIds,
	newTags: newTagValues,
	accountId: z.string(),
	organizationId: z.string(),
	categoryId: z.string(),
	bookedOn: dateOnlyText,
	money: z.strictObject({ amountMinor: amountMinorValue, currency: currencyText }),
	description: z
		.string()
		.trim()
		.transform((value) => value || undefined)
		.optional(),
	memo: z
		.string()
		.trim()
		.transform((value) => value || undefined)
		.optional()
}

const transactionSourceSchema = z.discriminatedUnion('source', [
	z.strictObject({ source: z.literal(TRANSACTION_SOURCE.MANUAL) }),
	z.strictObject({ source: z.literal(TRANSACTION_SOURCE.SIMPLEFIN), externalId: externalIdText })
])

/** Canonical values for the staged save path; direction and source share payment rules. */
const independentTransactionShape = {
	...transactionBaseShape,
	organizationId: z.uuid(),
	accountId: z.uuid(),
	categoryId: z.uuid(),
	kind: z.enum([INCOME, EXPENSE]),
	source: transactionSourceSchema
}
const [checkPayment, otherPayment] = transactionPaymentSchema.options
export const independentTransactionSchema = z.union([
	checkPayment.extend(independentTransactionShape),
	otherPayment.extend(independentTransactionShape)
])

type TransactionFormOptions = {
	organizationId: string | null
	kind: TransactionRow['kind']
	accounts: readonly Account[]
	categories: readonly Category[]
	accountOptions: readonly { accountId: string; categories: readonly Category[] }[]
	transaction?: Pick<TransactionRow, 'source' | 'externalId'> | null
}

export function defaultTransactionCategory(
	options: Pick<TransactionFormOptions, 'organizationId' | 'kind' | 'categories'>
) {
	return options.categories.find(
		(category) =>
			category.isSystem &&
			category.systemPurpose !== 'transfer' &&
			category.organizationId === options.organizationId &&
			category.kind === options.kind &&
			category.archivedAt === null
	)
}

const amountText = z.string()

/** Form intent: a Check can be created inline or selected explicitly by identity. */
export const transactionSaveSchema = z.union([
	z.strictObject({
		...independentTransactionShape,
		paymentMethod: z.literal(PAYMENT_METHOD.CHECK),
		check: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('new'), values: checkValuesSchema }),
			z.strictObject({
				kind: z.literal('existing'),
				id: z.uuid(),
				// Omission preserves Check metadata; supplied values are an explicit metadata edit.
				values: checkValuesSchema.optional()
			})
		])
	}),
	otherPayment.extend(independentTransactionShape)
])
export type TransactionSaveValues = z.output<typeof transactionSaveSchema>

export function independentTransactionFormSchema(
	getOptions: () => TransactionFormOptions & {
		transaction?:
			| (Pick<TransactionRow, 'source' | 'externalId'> & Partial<Pick<TransactionRow, 'checkId'>>)
			| null
	}
) {
	const fields = z.object({
		accountId: z.string(),
		categoryId: z.string().optional().default(''),
		bookedOn: dateOnlyText,
		amount: amountText,
		description: transactionBaseShape.description,
		memo: transactionBaseShape.memo,
		tags: tagIds,
		newTags: newTagValues,
		paymentMethod: z
			.enum([
				'',
				PAYMENT_METHOD.CASH,
				PAYMENT_METHOD.CHECK,
				PAYMENT_METHOD.TRANSFER,
				PAYMENT_METHOD.ELECTRONIC
			])
			.optional()
			.default(''),
		checkId: z.string().optional(),
		checkNumber: z.string().optional(),
		checkDate: z.string().optional()
	})
	return fields
		.transform<unknown>((fields, context) => {
			const options = getOptions()
			const account = options.accounts.find((row) => row.id === fields.accountId)
			const availableIds = new Set(
				options.accountOptions
					.find((option) => option.accountId === fields.accountId)
					?.categories.map((category) => category.id) ?? []
			)
			const accountCategories = options.categories.filter((category) =>
				availableIds.has(category.id)
			)
			const category = accountCategories.find(
				(row) =>
					row.id ===
					(fields.categoryId ||
						defaultTransactionCategory({ ...options, categories: accountCategories })?.id)
			)
			if (
				!account ||
				!category ||
				account.organizationId !== options.organizationId ||
				category.organizationId !== options.organizationId ||
				account.archivedAt !== null ||
				category.archivedAt !== null ||
				category.kind !== options.kind
			) {
				context.addIssue({ code: 'custom', message: 'Select an available account and category.' })
				return z.NEVER
			}
			const parsedAmount = parseAmountMinor(fields.amount, account.currency)
			if (parsedAmount.kind !== 'valid') {
				context.addIssue({ code: 'custom', path: ['amount'], message: 'Enter a valid amount.' })
				return z.NEVER
			}
			const base = {
				organizationId: account.organizationId,
				accountId: account.id,
				categoryId: category.id,
				kind: options.kind,
				bookedOn: fields.bookedOn,
				money: { amountMinor: parsedAmount.amountMinor, currency: account.currency },
				description: fields.description,
				memo: fields.memo,
				tags: fields.tags,
				newTags: fields.newTags,
				source:
					options.transaction?.source === TRANSACTION_SOURCE.SIMPLEFIN
						? { source: TRANSACTION_SOURCE.SIMPLEFIN, externalId: options.transaction.externalId }
						: { source: TRANSACTION_SOURCE.MANUAL }
			}
			if (fields.paymentMethod !== PAYMENT_METHOD.CHECK)
				return { ...base, paymentMethod: fields.paymentMethod || null, checkId: null }
			const id =
				fields.checkId === undefined ? options.transaction?.checkId : fields.checkId || null
			const values =
				fields.checkNumber !== undefined || fields.checkDate !== undefined
					? { checkNumber: fields.checkNumber, checkDate: fields.checkDate }
					: undefined
			return {
				...base,
				paymentMethod: PAYMENT_METHOD.CHECK,
				check: id
					? { kind: 'existing', id, ...(values ? { values } : {}) }
					: { kind: 'new', values }
			}
		})
		.pipe(transactionSaveSchema)
}

// Shared public form contract; both directions and provider sources use the same schema.
export const appTransactionSchema = transactionSaveSchema
export const transactionFormSchema = independentTransactionFormSchema
export function transactionSchemaFor(_transaction: z.input<typeof transactionSaveSchema>) {
	return _transaction.paymentMethod === PAYMENT_METHOD.CHECK
		? transactionSaveSchema.options[0]
		: transactionSaveSchema.options[1]
}

/** Copied native ledger facts; write intent and SDK rows never cross the UI boundary. */
export const transactionLedgerRecordSchema = z.strictObject({
	id: z.uuid(),
	organizationId: z.uuid(),
	accountId: z.uuid(),
	categoryId: z.uuid(),
	amountMinor: amountMinorValue,
	currency: currencyText,
	bookedOn: dateOnlyText,
	kind: z.enum([INCOME, EXPENSE]),
	description: z.string().nullable(),
	memo: z.string().nullable(),
	internalTransferId: z.uuid().nullable().default(null),
	tagIds: z.array(z.uuid()),
	tagNames: z.array(appTagSchema.shape.name)
})
export const transactionDeleteSchema = z.strictObject({
	transactionId: transactionLedgerRecordSchema.shape.id
})
export const transactionListRowSchema = transactionLedgerRecordSchema.pick({
	id: true,
	kind: true,
	bookedOn: true,
	amountMinor: true,
	currency: true,
	categoryId: true,
	description: true
})
