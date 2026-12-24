import { financeFixture } from './helpers/worker-fixture.js'
import { expect, test, type Page } from '@playwright/test'
import { seedTransaction, persisted } from './helpers/transactions.js'

async function openInlineCategory(page: Page) {
	const category = page.getByRole('main').getByLabel('Category', { exact: true })
	const action = category.locator('option').last()
	await expect(action).toHaveText('Add Category')
	await expect(action).toBeEnabled()
	const value = await action.getAttribute('value')
	if (!value) throw new Error('Missing category creation option value')
	await category.selectOption(value)
}

test(
	'always-visible form supports reverted drafts, repeated offline saves and retained archived tags',
	{ tag: ['@transactions', '@transaction-edit', '@tags'] },
	async ({ page, context }) => {
		const seed = await seedTransaction(page)
		await page.goto(`/expenses/${seed.id}`)
		const amount = page.getByLabel('Amount', { exact: true })
		const save = page.getByRole('button', { name: 'Save Transaction', exact: true })
		await expect(amount).toHaveValue('12.34')
		await expect(amount).toBeEnabled()
		await expect(page.getByRole('button', { name: 'Edit transaction', exact: true })).toHaveCount(0)
		await expect(save).toBeDisabled()
		await amount.fill('20')
		await expect(save).toBeEnabled()
		await amount.fill('12.34')
		await expect(save).toBeDisabled()
		await context.setOffline(true)
		await amount.fill('5678.90')
		await expect(amount).toHaveValue('5,678.90')
		await save.click()
		await expect(page.getByText('Transaction saved.', { exact: true })).toBeVisible()
		await expect(amount).toBeEnabled()
		await expect(save).toBeDisabled()
		await page.getByLabel('Memo (additional notes)', { exact: true }).fill('Second save')
		await save.click()
		await expect(save).toBeDisabled()
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({
				amountMinor: 567890,
				memo: 'Second save',
				links: [{ id: seed.linkId, tagId: seed.tagId }]
			})
		await context.setOffline(false)
		await page.reload()
		await expect(amount).toHaveValue('5,678.90')
		await expect(page.getByLabel('Memo (additional notes)', { exact: true })).toHaveValue(
			'Second save'
		)
	}
)

for (const scenario of ['viewer', 'archived'] satisfies ('viewer' | 'archived')[]) {
	test(
		`${scenario} transaction remains visible as a non-editable form`,
		{ tag: ['@transactions', '@transaction-edit', '@permissions'] },
		async ({ page }) => {
			const seed = await seedTransaction(page, scenario)
			await page.goto(`/expenses/${seed.id}`)
			await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('12.34')
			await expect(page.getByLabel('Amount', { exact: true })).toBeDisabled()
			if (scenario === 'viewer')
				await expect(
					page
						.getByLabel('Category', { exact: true })
						.getByRole('option', { name: 'Add Category', exact: true })
				).toBeDisabled()
			await expect(page.getByLabel('Memo (additional notes)', { exact: true })).toHaveValue(
				'Original memo'
			)
			await expect(
				page.getByRole('combobox', { name: 'Account', exact: true }).locator('option:checked')
			).toHaveText('Editable ledger · USD')
			await expect(page.getByRole('button', { name: 'Save Transaction', exact: true })).toHaveCount(
				0
			)
		}
	)
}

test(
	'removing a tag alone enables Save and persists removal',
	{ tag: ['@transactions', '@transaction-edit', '@tags'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await page.goto(`/expenses/${seed.id}`)
		const save = page.getByRole('button', { name: 'Save Transaction', exact: true })
		await expect(save).toBeDisabled()
		await page.getByRole('button', { name: 'Remove Historical', exact: true }).click()
		await expect(save).toBeEnabled()
		await save.click()
		await expect.poll(async () => (await persisted(page, seed.id)).links).toEqual([])
	}
)

test(
	'inline Check details can be edited and its account moves with the transaction',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'check')
		const destinationAccountId = seed.destinationAccountId
		if (!destinationAccountId) throw new Error('Missing destination account fixture')
		await page.goto(`/income/${seed.id}`)
		const payment = page.getByLabel('Payment method', { exact: true })
		await expect(payment).toHaveValue('check')
		await expect(payment.locator('option[value="cash"]')).toBeEnabled()
		const check = page.locator('[name="checkNumber"]')
		await expect(check).toHaveValue('100')
		await check.fill('101')
		await page
			.getByRole('combobox', { name: 'Account', exact: true })
			.selectOption(destinationAccountId)
		await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({
				checkNumber: '101',
				accountId: destinationAccountId,
				checkAccountId: destinationAccountId
			})
	}
)

for (const viewport of [
	{ width: 1280, height: 900 },
	{ width: 390, height: 844 }
]) {
	test(
		`metadata starts closed and toggles independently of the form at ${viewport.width}px`,
		{ tag: ['@transactions', '@transaction-edit'] },
		async ({ page }) => {
			await page.setViewportSize(viewport)
			const seed = await seedTransaction(page)
			await page.goto(`/expenses/${seed.id}`)
			const main = page.getByRole('main')
			const metadata = main
				.locator('details')
				.filter({ has: page.locator('summary', { hasText: 'Metadata' }) })
			const summary = metadata.locator('summary')
			const amount = main.getByLabel('Amount', { exact: true })
			await expect(amount).toHaveValue('12.34')
			await expect(amount).toBeVisible()
			await expect(metadata).not.toHaveAttribute('open')
			await expect(metadata.locator('dl')).toBeHidden()
			await amount.fill('45.67')
			await summary.click()
			await expect(metadata).toHaveAttribute('open', '')
			await expect(metadata.locator('dl')).toBeVisible()
			await expect(metadata.locator('dt')).toHaveText([
				'Created by',
				'Created at',
				'Last edited by',
				'Last edited at'
			])
			await expect(metadata.locator('.attribution').first()).not.toHaveText('')
			await expect(metadata.locator('.attribution').last()).not.toHaveText('')
			const times = metadata.locator('time')
			await expect(times).toHaveCount(2)
			for (const time of await times.all()) {
				await expect(time).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
				await expect(time).not.toHaveText('')
			}
			await summary.focus()
			await page.keyboard.press('Enter')
			await expect(metadata).not.toHaveAttribute('open')
			await expect(metadata.locator('dl')).toBeHidden()
			await expect(amount).toBeVisible()
			await expect(amount).toHaveValue('45.67')
			await page.reload()
			await expect(amount).toHaveValue('12.34')
			await expect(metadata).not.toHaveAttribute('open')
		}
	)
}

test(
	'manual amount entry saves above the former ceiling with exact cents',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await page.goto(`/expenses/${seed.id}`)
		const amount = page.getByLabel('Amount', { exact: true })
		const save = page.getByRole('button', { name: 'Save Transaction', exact: true })
		for (const [text, display, amountMinor] of [
			['21474836.48', '21,474,836.48', 2_147_483_648],
			['90071992547409.91', '90,071,992,547,409.91', Number.MAX_SAFE_INTEGER]
		] satisfies [string, string, number][]) {
			await amount.fill(text)
			await expect(amount).toHaveValue(display)
			await save.click()
			await expect(save).toBeDisabled()
			await expect.poll(() => persisted(page, seed.id)).toMatchObject({ amountMinor })
			await page.reload()
			await expect(amount).toHaveValue(display)
		}
		await amount.fill('90071992547409.92')
		await save.click()
		await expect(amount).toHaveAttribute('aria-invalid', 'true')
		await expect(page.getByText('Transaction saved.', { exact: true })).toHaveCount(0)
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({ amountMinor: Number.MAX_SAFE_INTEGER })
	}
)

for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
	test(
		`imported ${kind} supports category, tag and note edits offline without changing provenance`,
		{ tag: ['@transactions', '@transaction-edit', '@description', '@categories', '@tags'] },
		async ({ page, context }, testInfo) => {
			// Browser offline mode prevents Vite from forwarding these diagnostics to CI.
			// Preserve the already-sanitized error details instead of the trace's object preview.
			const machineFailures: Promise<unknown>[] = []
			let unconfirmedSave: { transactionId: string; categoryId: string } | undefined
			page.on('console', (message) => {
				if (message.text().startsWith('[state-machine] Machine entered an error state')) {
					for (const argument of message.args().slice(1)) {
						machineFailures.push(argument.jsonValue().catch(() => ({ unavailable: true })))
					}
				}
			})
			try {
				const seed = await seedTransaction(
					page,
					kind === 'expense' ? 'imported' : 'imported-income'
				)
				await page.goto(`/${kind === 'expense' ? 'expenses' : 'income'}/${seed.id}`)
				const amount = page.getByLabel('Amount', { exact: true })
				const save = page.getByRole('button', { name: 'Save Transaction', exact: true })
				await expect(amount).toBeEnabled()
				await expect(save).toBeDisabled()
				if (kind === 'income') {
					const payment = page.getByLabel('Payment method', { exact: true })
					await expect(payment).toBeVisible()
					await expect(payment).toHaveValue('')
				}
				const memo = page.getByLabel('Memo (additional notes)', { exact: true })
				await memo.fill('Changed')
				await expect(save).toBeEnabled()
				await memo.fill('Original memo')
				await expect(save).toBeDisabled()
				const category = page.getByLabel('Category', { exact: true })
				const replacementId = await category
					.locator('option')
					.evaluateAll((options) =>
						options
							.find(
								(option) =>
									option instanceof HTMLOptionElement &&
									!option.disabled &&
									option.value &&
									option.label !== 'Editable category'
							)
							?.getAttribute('value')
					)
				if (!replacementId) throw new Error('Missing alternate category')
				await context.setOffline(true)
				await category.selectOption(replacementId)
				await amount.fill('56.78')
				await page.getByLabel('Description', { exact: true }).fill('User description')
				await memo.fill('User notes')
				const tags = page
					.getByRole('textbox', { name: 'Tags', exact: true })
					.or(page.getByRole('combobox', { name: 'Tags', exact: true }))
				await tags.fill('User tag')
				await tags.press('Enter')
				unconfirmedSave = { transactionId: seed.id, categoryId: replacementId }
				await save.click()
				await expect(page.getByText('Transaction saved.', { exact: true })).toBeVisible()
				unconfirmedSave = undefined
				await expect(save).toBeDisabled()
				await expect
					.poll(() => persisted(page, seed.id))
					.toMatchObject({
						amountMinor: 5678,
						description: 'User description',
						memo: 'User notes',
						categoryId: replacementId,
						source: 'simplefin',
						externalId: 'imported-edit-test',
						paymentMethod: null
					})
				await expect.poll(async () => (await persisted(page, seed.id)).links.length).toBe(2)
				await context.setOffline(false)
				await page.reload()
				await expect(memo).toHaveValue('User notes')
				await expect(amount).toHaveValue('56.78')
				await expect(
					page.getByRole('button', { name: 'Remove User tag', exact: true })
				).toBeVisible()
				await expect(save).toBeDisabled()
			} finally {
				if (machineFailures.length) {
					await testInfo.attach('offline-edit-machine-failures', {
						body: JSON.stringify(await Promise.all(machineFailures), null, 2),
						contentType: 'application/json'
					})
				}
				if (unconfirmedSave) {
					const { transactionId, categoryId } = unconfirmedSave
					try {
						const row = await test.step(
							'Read native rows after unconfirmed save',
							() => persisted(page, transactionId),
							{ timeout: 5000 }
						)
						await testInfo.attach('offline-edit-readback', {
							body: JSON.stringify({
								observation: 'live-client-local-read',
								requestedAmount: row.amountMinor === 5678,
								originalAmount: row.amountMinor === 1234,
								requestedMemo: row.memo === 'User notes',
								originalMemo: row.memo === 'Original memo',
								requestedCategory: row.categoryId === categoryId,
								requestedDescription: row.description === 'User description',
								provenancePreserved:
									row.source === 'simplefin' && row.externalId === 'imported-edit-test',
								linksCount: row.links.length
							}),
							contentType: 'application/json'
						})
					} catch {
						await testInfo.attach('offline-edit-readback', {
							body: JSON.stringify({ observation: 'live-client-local-read', available: false }),
							contentType: 'application/json'
						})
					}
				}
			}
		}
	)
}

test(
	'expense edits preserve an existing check without exposing inline payment controls',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'expense-check')
		const original = await persisted(page, seed.id)
		expect(original.checkId).toBeTruthy()
		await page.goto(`/expenses/${seed.id}`)
		await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('12.34')
		await expect(page.getByLabel('Payment method', { exact: true })).toHaveCount(0)
		await expect(page.locator('[name="checkNumber"]')).toHaveCount(0)
		await expect(page.locator('input[name="paymentMethod"]')).toHaveValue('check')
		await expect(page.locator('input[name="checkId"]')).toHaveValue(original.checkId ?? '')
		await page.getByLabel('Memo (additional notes)', { exact: true }).fill('Expense check retained')
		await page.getByRole('button', { name: 'Save Transaction', exact: true }).click()
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({
				memo: 'Expense check retained',
				paymentMethod: 'check',
				checkId: original.checkId,
				checkNumber: '100',
				checkAccountId: seed.accountId
			})
	}
)

test(
	'list and overview show archived tag names and react to renaming',
	{ tag: ['@transactions', '@transaction-edit', '@tags'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await financeFixture(page, 'transaction-edit.e2e:353', seed.id)
		for (const path of ['/expenses', '/']) {
			await page.goto(path)
			const row = page
				.getByRole('listitem')
				.filter({ has: page.getByText('Tagged cleanup row', { exact: true }) })
			await expect(row.getByText('Historical', { exact: true })).toBeVisible()
		}
		await financeFixture(page, 'transaction-edit.e2e:374', seed.tagId)
		const row = page
			.getByRole('listitem')
			.filter({ has: page.getByText('Tagged cleanup row', { exact: true }) })
		await expect(row.getByText('Renamed historical', { exact: true })).toBeVisible()
		await page.goto('/expenses')
		await expect(row.getByText('Renamed historical', { exact: true })).toBeVisible()
	}
)

for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
	test(
		`inline ${kind} category creation preserves drafts, binds kind and selects repeated additions offline`,
		{ tag: ['@transactions', '@transaction-edit', '@categories'] },
		async ({ page, context }) => {
			const seed = await seedTransaction(page, kind === 'income' ? 'imported-income' : 'manual')
			await page.goto(`/${kind === 'income' ? 'income' : 'expenses'}/${seed.id}`)
			const main = page.getByRole('main')
			const category = main.getByLabel('Category', { exact: true })
			const memo = main.getByLabel('Memo (additional notes)', { exact: true })
			const save = main.getByRole('button', { name: 'Save Transaction', exact: true })
			await expect(category).toHaveValue(seed.categoryId)
			await memo.fill('Unsaved category draft')
			const add = category.locator('option').last()
			await expect(add).toBeEnabled()
			await context.setOffline(true)
			await openInlineCategory(page)
			const dialog = page.getByRole('dialog', { name: 'Add Category', exact: true })
			await expect(dialog).toBeVisible()
			await expect(
				dialog.getByRole('combobox', { name: 'Transaction type', exact: true })
			).toHaveCount(0)
			await expect(dialog.getByRole('combobox', { name: 'Account', exact: true })).toHaveCount(0)
			await dialog.getByLabel('Category name', { exact: true }).fill('Cancelled category')
			await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
			await expect(category).toHaveValue(seed.categoryId)
			await expect(memo).toHaveValue('Unsaved category draft')
			for (const name of ['First inline category', 'Second inline category']) {
				await openInlineCategory(page)
				await dialog.getByLabel('Category name', { exact: true }).fill(name)
				// A forged hidden kind cannot override the transaction's observed kind.
				await dialog.locator('input[name="kind"]').evaluate((input) => {
					if (input instanceof HTMLInputElement)
						input.value = input.value === 'income' ? 'expense' : 'income'
				})
				await dialog.getByRole('button', { name: 'Add Category', exact: true }).click()
				await expect(dialog.getByRole('status')).toContainText(name)
				await dialog.getByRole('button', { name: 'Close', exact: true }).click()
				await expect(category.locator('option:checked')).toHaveText(name)
				await expect(memo).toHaveValue('Unsaved category draft')
				await expect(save).toBeEnabled()
				await expect
					.poll(() => persisted(page, seed.id))
					.toMatchObject({ categoryId: seed.categoryId, memo: 'Original memo' })
			}
			const selectedId = await category.inputValue()
			await category.selectOption(seed.categoryId)
			await memo.fill('Still my chosen category')
			await expect(category).toHaveValue(seed.categoryId)
			await category.selectOption(selectedId)
			await save.click()
			await expect(save).toBeDisabled()
			await expect
				.poll(() => persisted(page, seed.id))
				.toMatchObject({ categoryId: selectedId, memo: 'Still my chosen category' })
			await context.setOffline(false)
			await page.reload()
			await expect(category).toHaveValue(selectedId)
			await expect(memo).toHaveValue('Still my chosen category')
			await expect(save).toBeDisabled()
			await openInlineCategory(page)
			await dialog.getByLabel('Category name', { exact: true }).fill('Category only change')
			await dialog.getByRole('button', { name: 'Add Category', exact: true }).click()
			await expect(dialog.getByRole('status')).toContainText('Category only change')
			await dialog.getByRole('button', { name: 'Close', exact: true }).click()
			await expect(category.locator('option:checked')).toHaveText('Category only change')
			await expect(save).toBeEnabled()
			const categoryOnlyId = await category.inputValue()
			const createdRows = await financeFixture(page, 'transaction-edit.e2e:458')
			expect(createdRows).toHaveLength(3)
			expect(createdRows.every((row) => row.kind === kind)).toBe(true)
			await save.click()
			await expect
				.poll(() => persisted(page, seed.id))
				.toMatchObject({ categoryId: categoryOnlyId })
		}
	)
}

test(
	'inline category rejects duplicate names without changing the draft selection',
	{ tag: ['@transactions', '@transaction-edit', '@categories'] },
	async ({ page }) => {
		const seed = await seedTransaction(page)
		await page.goto(`/expenses/${seed.id}`)
		await openInlineCategory(page)
		const dialog = page.getByRole('dialog', { name: 'Add Category', exact: true })
		await dialog.getByLabel('Category name', { exact: true }).fill('Editable category')
		await dialog.getByRole('button', { name: 'Add Category', exact: true }).click()
		await expect(
			dialog.getByText('An active item with this name already exists. Choose another name.', {
				exact: true
			})
		).toBeVisible()
		await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
		await expect(page.getByLabel('Category', { exact: true })).toHaveValue(seed.categoryId)
		await expect(page.getByRole('button', { name: 'Save Transaction', exact: true })).toBeDisabled()
	}
)

for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
	test(
		`${kind} list abbreviates month names and preserves date semantics`,
		{ tag: ['@transactions', '@transaction-edit'] },
		async ({ page }) => {
			await seedTransaction(page, kind === 'income' ? 'imported-income' : 'manual')
			await page.goto(kind === 'income' ? '/income' : '/expenses')
			const date = page.getByRole('main').locator('time[datetime="2026-10-18"]')
			await expect(date).toHaveText('Sun, Oct 18, 2026')
		}
	)
}

for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
	test(
		`new ${kind} selects inline categories and preserves its draft offline`,
		{ tag: ['@transactions', '@transaction-edit', '@categories'] },
		async ({ page, context }) => {
			await seedTransaction(page, kind === 'income' ? 'imported-income' : 'manual')
			await page.goto(`/${kind === 'income' ? 'income' : 'expenses'}/new`)
			const main = page.getByRole('main')
			const category = main.getByLabel('Category', { exact: true })
			const amount = main.getByLabel('Amount', { exact: true })
			const memo = main.getByLabel('Memo (additional notes)', { exact: true })
			await amount.fill('42.50')
			await memo.fill('New transaction category draft')
			const originalCategory = await category.inputValue()
			const add = category.locator('option').last()
			await expect(add).toBeEnabled()
			await context.setOffline(true)
			await openInlineCategory(page)
			const dialog = page.getByRole('dialog', { name: 'Add Category', exact: true })
			await dialog.getByLabel('Category name', { exact: true }).fill('Cancelled new category')
			await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
			await expect(category).toHaveValue(originalCategory)
			for (const name of ['First new category', 'Second new category']) {
				await openInlineCategory(page)
				await expect(dialog.getByRole('combobox')).toHaveCount(0)
				await dialog.getByLabel('Category name', { exact: true }).fill(name)
				await dialog.locator('input[name="kind"]').evaluate((input) => {
					if (input instanceof HTMLInputElement)
						input.value = input.value === 'income' ? 'expense' : 'income'
				})
				await dialog.getByRole('button', { name: 'Add Category', exact: true }).click()
				await expect(dialog.getByRole('status')).toContainText(name)
				await dialog.getByRole('button', { name: 'Close', exact: true }).click()
				await expect(category.locator('option:checked')).toHaveText(name)
				await expect(amount).toHaveValue('42.50')
				await expect(memo).toHaveValue('New transaction category draft')
			}
			const categoryId = await category.inputValue()
			await main.getByRole('button', { name: 'Save Transaction', exact: true }).click()
			await expect(page).toHaveURL(
				(url) => url.pathname === `/${kind === 'income' ? 'income' : 'expenses'}`
			)
			await expect
				.poll(() => financeFixture(page, 'transaction-edit.new-entry'))
				.toMatchObject({
					transaction: { categoryId, amountMinor: 4250, kind },
					category: { id: categoryId, kind },
					cancelled: false
				})
		}
	)
}
