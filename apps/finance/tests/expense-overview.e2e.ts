import { financeFixture } from './helpers/worker-fixture.js'
import { expect, test, type Page, type Locator } from '@playwright/test'

async function seed(page: Page) {
	await page.goto('/accounts')
	await expect(page.getByRole('button', { name: 'Add Account', exact: true })).toBeEnabled()
	return financeFixture(page, 'expense-overview.e2e:8')
}
function rows(page: Page) {
	return page
		.getByRole('listitem')
		.filter({ has: page.getByRole('link', { name: /^Transaction details:/ }) })
}
async function iconAction(button: Locator, label: string) {
	await expect(button).toHaveAccessibleName(label)
	expect(await button.getAttribute('aria-label')).toBeNull()
	await expect(button.locator('svg')).toHaveAttribute('aria-hidden', 'true')
	const bounds = await button.locator(':scope > span').boundingBox()
	expect(bounds).not.toBeNull()
	expect(bounds?.width).toBeLessThanOrEqual(1)
	expect(bounds?.height).toBeLessThanOrEqual(1)
}
async function withinViewport(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
		true
	)
}

for (const desktop of [true, false]) {
	const viewport = desktop ? 'desktop' : 'mobile'
	test(
		`${viewport} accounts header, edit button and account activity links`,
		{ tag: ['@accounts', '@transactions'] },
		async ({ page }) => {
			await page.setViewportSize({ width: desktop ? 1440 : 390, height: 1000 })
			const data = await seed(page)
			const heading = page.getByRole('heading', { name: 'Accounts', exact: true })
			const add = page.getByRole('button', { name: 'Add Account', exact: true })
			await expect(
				page.locator('aside').getByRole('button', { name: 'Add Account', exact: true })
			).toHaveCount(0)
			const titleBox = await heading.boundingBox(),
				addBox = await add.boundingBox()
			if (!titleBox || !addBox) throw new Error('Missing account header')
			expect(addBox.y).toBeLessThan(titleBox.y + titleBox.height)
			expect(addBox.y + addBox.height).toBeGreaterThan(titleBox.y)
			await add.click()
			const dialog = page.getByRole('dialog', { name: 'Add Account', exact: true })
			await expect(dialog.getByLabel('Account name', { exact: true })).toBeVisible()
			await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
			await expect(add).toBeFocused()
			const manage = page.getByRole('button', { name: 'Edit Overview ledger', exact: true })
			await expect(manage).toHaveText('Edit Overview ledger')
			await expect(manage.locator('svg')).toHaveAttribute('aria-hidden', 'true')
			await manage.click()
			await expect(page.getByRole('dialog', { name: 'Overview ledger', exact: true })).toBeVisible()
			await page.keyboard.press('Escape')
			await expect(manage).toBeFocused()
			await page
				.getByRole('table', { name: 'Accounts', exact: true })
				.getByRole('link', { name: 'Overview ledger', exact: true })
				.click()
			await expect(page).toHaveURL(
				(url) =>
					url.pathname === '/' &&
					url.searchParams.get('account') === data.accountId &&
					url.searchParams.get('workspace') === data.workspaceId
			)
			await expect(
				page.getByRole('heading', { name: 'Overview ledger', exact: true })
			).toBeVisible()
			await expect(rows(page)).toHaveCount(5)
			await expect(page.getByText('Recent salary', { exact: true })).toBeVisible()
			await expect(page.getByText('Other salary', { exact: true })).toHaveCount(0)
			await expect(page.getByText('-USD 10.00', { exact: true })).toBeVisible()
			await expect(page.getByRole('region', { name: /by Category$/ })).toHaveCount(0)
			await rows(page).filter({ hasText: 'Recent salary' }).getByRole('link').click()
			await expect(page).toHaveURL(
				(url) =>
					url.pathname === `/income/${data.incomeId}` &&
					url.searchParams.get('account') === data.accountId
			)
			await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('500.00')
			const back = page.getByRole('link', { name: 'Back to List', exact: true })
			const save = page.getByRole('button', { name: 'Save Transaction', exact: true })
			await expect(back).toHaveCount(1)
			await save.scrollIntoViewIfNeeded()
			const backBox = await back.boundingBox(),
				saveBox = await save.boundingBox()
			if (!backBox || !saveBox) throw new Error('Missing floating controls')
			expect(backBox.y).toBeLessThan(saveBox.y + saveBox.height)
			expect(backBox.y + backBox.height).toBeGreaterThan(saveBox.y)
			await expect(back).toHaveAttribute(
				'href',
				new RegExp(`/income\\?[^#]*account=${data.accountId}`)
			)
			await expect(
				page.getByRole('region', { name: 'Income by Category', exact: true })
			).toHaveCount(0)
			await page.goBack()
			await expect(
				page.getByRole('heading', { name: 'Overview ledger', exact: true })
			).toBeVisible()
			await rows(page).filter({ hasText: 'Recent food' }).getByRole('link').click()
			await expect(page).toHaveURL((url) => url.pathname === `/expenses/${data.expenseId}`)
			await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('10.00')
			await page.goBack()
			await page.reload()
			await expect(rows(page)).toHaveCount(5)
			await withinViewport(page)
		}
	)

	test(
		`${viewport} category and tag names open the correct kind and retain selected empty filters`,
		{ tag: ['@categories', '@tags', '@transactions'] },
		async ({ page }) => {
			await page.setViewportSize({ width: desktop ? 1440 : 390, height: 1000 })
			const data = await seed(page)
			for (const choice of [
				{
					table: 'Categories',
					path: '/settings/categories',
					name: 'Overview food',
					key: 'category',
					id: data.foodId,
					kind: '/expenses',
					count: 4
				},
				{
					table: 'Categories',
					path: '/settings/categories',
					name: 'Overview salary',
					key: 'category',
					id: data.salaryId,
					kind: '/income',
					count: 2
				},
				{
					table: 'Tags',
					path: '/settings/tags',
					name: 'Tracked',
					key: 'tag',
					id: data.trackedId,
					kind: '/expenses',
					count: 1
				},
				{
					table: 'Tags',
					path: '/settings/tags',
					name: 'Payday',
					key: 'tag',
					id: data.paydayId,
					kind: '/income',
					count: 2
				},
				{
					table: 'Categories',
					path: '/settings/categories',
					name: 'Unused category',
					key: 'category',
					id: data.emptyCategoryId,
					kind: '/expenses',
					count: 0
				},
				{
					table: 'Tags',
					path: '/settings/tags',
					name: 'Unused tag',
					key: 'tag',
					id: data.emptyTagId,
					kind: '/expenses',
					count: 0
				}
			]) {
				await page.goto(`${choice.path}?workspace=${data.workspaceId}`)
				await page
					.getByRole('table', { name: choice.table, exact: true })
					.getByRole('link', { name: choice.name, exact: true })
					.click()
				await expect(page).toHaveURL(
					(url) =>
						url.pathname === choice.kind &&
						url.searchParams.get(choice.key) === choice.id &&
						url.searchParams.get('workspace') === data.workspaceId
				)
				await expect(rows(page)).toHaveCount(choice.count)
				await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
				await expect(
					page.getByRole('combobox', {
						name: choice.key === 'tag' ? 'Filter Tag' : 'Filter Category',
						exact: true
					})
				).toHaveValue(choice.id)
				await page.keyboard.press('Escape')
				await withinViewport(page)
			}
		}
	)

	for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
		test(
			`${viewport} ${kind} chart uses URL filters and gives way to selected transactions`,
			{ tag: ['@transactions', '@tags'] },
			async ({ page }) => {
				await page.setViewportSize({ width: desktop ? 1440 : 390, height: 1000 })
				const data = await seed(page)
				const path = kind === 'expense' ? '/expenses' : '/income'
				const title = kind === 'expense' ? 'Expenses by Category' : 'Income by Category'
				await page.goto(`${path}?workspace=${data.workspaceId}&currency=USD`)
				const chart = page.getByRole('region', { name: title, exact: true })
				await expect(chart).toBeVisible()
				await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
				await page.getByRole('radio', { name: 'Last month', exact: true }).check()
				await page.keyboard.press('Escape')
				await expect(chart).toContainText(
					kind === 'expense' ? 'Total Expenses: USD 120.00' : 'Total Income: USD 750.00'
				)
				await expect(page.getByText('Outside range', { exact: true })).toHaveCount(0)
				const image = chart.getByRole('img', { name: title, exact: true })
				const chartBox = await image.boundingBox(),
					listBox = await rows(page).first().boundingBox()
				if (!chartBox || !listBox) throw new Error('Missing chart and transaction list')
				if (desktop) expect(listBox.x).toBeGreaterThan(chartBox.x + chartBox.width - 1)
				else expect(listBox.y).toBeGreaterThan(chartBox.y + chartBox.height)
				await image.locator('path').first().click({ force: true })
				await expect(page).toHaveURL((url) => Boolean(url.searchParams.get('category')))
				await expect(chart.getByRole('button', { pressed: true })).toHaveCount(1)
				await chart.getByRole('button', { name: 'All Categories', exact: true }).click()
				await expect(page).toHaveURL((url) => !url.searchParams.has('category'))
				const arc = await image.locator('path').first().elementHandle()
				await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
				await page.getByRole('radio', { name: 'Last week', exact: true }).check()
				await expect(chart).toContainText(
					kind === 'expense' ? 'Total Expenses: USD 30.00' : 'Total Income: USD 750.00'
				)
				expect(await arc?.evaluate((node) => node.isConnected)).toBe(true)
				await page.getByRole('radio', { name: 'Last month', exact: true }).check()
				await page.keyboard.press('Escape')
				if (kind === 'expense') {
					await chart.getByRole('combobox', { name: 'Currency', exact: true }).selectOption('TZS')
					await expect(chart).toContainText('TZS 5.00')
					await expect(rows(page)).toHaveCount(1)
					await expect(rows(page)).toContainText('TZS expense')
					await chart.getByRole('combobox', { name: 'Currency', exact: true }).selectOption('USD')
				}
				await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
				const tag = kind === 'expense' ? data.trackedId : data.paydayId
				await page.getByRole('combobox', { name: 'Filter Tag', exact: true }).selectOption(tag)
				await expect(page).toHaveURL(
					(url) => url.searchParams.get('tag') === tag && !url.searchParams.has('page')
				)
				await expect(rows(page)).toHaveCount(kind === 'expense' ? 1 : 2)
				await page.keyboard.press('Escape')
				await expect(chart).toContainText(
					kind === 'expense' ? 'Total Expenses: USD 10.00' : 'Total Income: USD 750.00'
				)
				await page.reload()
				await expect(rows(page)).toHaveCount(kind === 'expense' ? 1 : 2)
				const categoryName = kind === 'expense' ? 'Overview food' : 'Overview salary'
				await chart.getByRole('button', { name: new RegExp(categoryName) }).click()
				await expect(page).toHaveURL(
					(url) =>
						url.searchParams.get('category') === (kind === 'expense' ? data.foodId : data.salaryId)
				)
				await expect(chart.getByRole('button', { name: new RegExp(categoryName) })).toHaveAttribute(
					'aria-pressed',
					'true'
				)
				await rows(page).first().getByRole('link').click()
				await expect(page.getByLabel('Amount', { exact: true })).toBeVisible()
				await expect(chart).toHaveCount(0)
				await page.goBack()
				await expect(chart).toBeVisible()
				await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
				await page.getByRole('radio', { name: 'Custom', exact: true }).check()
				await page.getByLabel('Start Date').fill('2000-01-01')
				await page.getByLabel('End Date').fill('2000-01-02')
				await expect(chart).toContainText(
					kind === 'expense' ? 'No Expenses in this time period.' : 'No Income in this time period.'
				)
				await page.getByLabel('Start Date').fill('2001-01-01')
				await expect(
					page.getByRole('status').filter({ hasText: 'Enter a start date' })
				).toHaveCount(1)
				await withinViewport(page)
			}
		)
	}
}

for (const entity of ['category', 'tag']) {
	for (const width of [1440, 390]) {
		test(
			`${entity} modal editing at ${width}px validates, saves, dismisses and preserves row actions`,
			{ tag: ['@categories', '@tags'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 1000 })
				const data = await seed(page)
				const category = entity === 'category',
					name = category ? 'Overview food' : 'Tracked'
				const path = category ? '/settings/categories' : '/settings/tags'
				await page.goto(`${path}?workspace=${data.workspaceId}`)
				const row = page
					.getByRole('row')
					.filter({ has: page.getByRole('link', { name, exact: true }) })
				const edit = row.getByRole('button', { name: `Edit ${name}`, exact: true })
				await expect(edit).toHaveText(`Edit ${name}`)
				await expect(edit.locator('svg')).toHaveAttribute('aria-hidden', 'true')
				await iconAction(
					row.getByRole('button', { name: `Archive ${name}`, exact: true }),
					`Archive ${name}`
				)
				await edit.click()
				const dialog = page.getByRole('dialog', { name: /^Edit / })
				const field = dialog.getByRole('textbox', {
					name: category ? 'Categories' : 'Tags',
					exact: true
				})
				await expect(dialog).toBeVisible()
				await expect(field).toHaveValue(name)
				await expect(field).toBeFocused()
				await field.fill('Discarded edit')
				await page.keyboard.press('Escape')
				await expect(dialog).not.toBeVisible()
				await expect(edit).toBeFocused()
				await expect(row.getByRole('textbox')).toHaveCount(0)
				await edit.click()
				await expect(field).toHaveValue(name)
				await field.fill('Backdrop draft')
				await page.mouse.click(2, 2)
				await expect(dialog).not.toBeVisible()
				await expect(edit).toBeFocused()
				await edit.click()
				await expect(field).toHaveValue(name)
				await field.fill(category ? 'Overview travel' : 'Unused tag')
				await dialog.getByRole('button', { name: 'Save', exact: true }).click()
				await expect(
					dialog.getByText('An active item with this name already exists. Choose another name.', {
						exact: true
					})
				).toBeVisible()
				await expect(field).toHaveValue(category ? 'Overview travel' : 'Unused tag')
				await field.fill(`${name} updated`)
				await dialog.getByRole('button', { name: 'Save', exact: true }).click()
				await expect(dialog.getByRole('status')).toContainText(`${name} updated`)
				await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
				const updated = page
					.getByRole('row')
					.filter({ has: page.getByRole('link', { name: `${name} updated`, exact: true }) })
				await expect(updated).toBeVisible()
				await expect(
					updated.getByRole('button', { name: `Edit ${name} updated`, exact: true })
				).toBeFocused()
				await updated.getByRole('button', { name: `Archive ${name} updated`, exact: true }).click()
				await expect(updated).toHaveCount(0)
				await page.getByRole('radio', { name: 'Archived only', exact: true }).check()
				await expect(updated).toBeVisible()
				await iconAction(
					updated.getByRole('button', { name: `Restore ${name} updated`, exact: true }),
					`Restore ${name} updated`
				)
				await updated.getByRole('link').click()
				await expect(rows(page)).toHaveCount(category ? 4 : 1)
				await page.goto(`${path}?workspace=${data.workspaceId}`)
				await page.getByRole('radio', { name: 'Archived only', exact: true }).check()
				await page.getByRole('button', { name: `Restore ${name} updated`, exact: true }).click()
				await page.getByRole('radio', { name: 'Default (not archived)', exact: true }).check()
				await expect(page.getByRole('link', { name: `${name} updated`, exact: true })).toBeVisible()
				await withinViewport(page)
			}
		)
	}
}

test(
	'combined Overview retains URL filters, separates currencies, and ignores obsolete stored date defaults',
	{ tag: ['@transactions'] },
	async ({ page }) => {
		const data = await seed(page)
		await page.evaluate(
			(workspace) =>
				sessionStorage.setItem(
					`finance-overview-filters:${workspace}`,
					JSON.stringify({
						start: '2000-01-01',
						end: '2000-01-02',
						currency: 'USD',
						categoryId: null
					})
				),
			data.workspaceId
		)
		await page.goto(`/?workspace=${data.workspaceId}`)
		await expect(rows(page)).toHaveCount(7)
		await expect(page.getByText('Outside range', { exact: true })).toBeVisible()
		await expect(page.getByText('USD 740.00', { exact: true })).toBeVisible()
		await expect(page.getByRole('region', { name: /by Category$/ })).toHaveCount(0)
		await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
		await page
			.getByRole('combobox', { name: 'Filter Tag', exact: true })
			.selectOption(data.paydayId)
		await expect(rows(page)).toHaveCount(2)
		await page.keyboard.press('Escape')
		await page.reload()
		await expect(rows(page)).toHaveCount(2)
		await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
		await expect(page.getByRole('combobox', { name: 'Filter Tag', exact: true })).toHaveValue(
			data.paydayId
		)
		await page.getByRole('radio', { name: 'Custom', exact: true }).check()
		await page.getByLabel('Start Date').fill('2000-01-01')
		await page.getByLabel('End Date').fill('2000-01-02')
		await expect(rows(page)).toHaveCount(0)
		await page.getByLabel('Start Date').fill('2001-01-01')
		await expect(page.getByRole('status').filter({ hasText: 'Enter a start date' })).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(
			page.getByRole('button', { name: 'Filter Transactions', exact: true })
		).toBeFocused()
	}
)

for (const path of ['/accounts', '/settings/categories', '/settings/tags']) {
	test(
		`wide table scrolls without moving the page heading on ${path}`,
		{ tag: ['@navigation'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 900 })
			const data = await seed(page)
			await page.goto(`${path}?workspace=${data.workspaceId}`)
			const main = page.getByRole('main')
			const table = main.getByRole('table')
			await expect(table).toBeVisible()
			// Exercise a table that must scroll, regardless of locale and font metrics.
			await table.evaluate((element) => {
				element.style.minWidth = '60rem'
			})
			const region = main.getByRole('region').filter({ has: page.getByRole('table') })
			const heading = main.getByRole('heading', { level: 1 })
			const before = await heading.boundingBox()
			const bounds = await region.boundingBox()
			expect(bounds).not.toBeNull()
			expect(bounds?.x).toBeGreaterThanOrEqual(0)
			expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(390)
			await region.evaluate((element) => element.focus({ preventScroll: true }))
			await region.press('ArrowRight')
			await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
			await withinViewport(page)
			expect(
				await region.evaluate((element) => {
					const overflowingAncestors: string[] = []
					for (let parent = element.parentElement; parent; parent = parent.parentElement) {
						const original = parent.scrollLeft
						parent.scrollLeft = 1
						if (parent.scrollLeft !== original) overflowingAncestors.push(parent.tagName)
						parent.scrollLeft = original
					}
					return overflowingAncestors
				})
			).toEqual([])
			expect((await heading.boundingBox())?.x).toBe(before?.x)
			await expect(heading).toBeInViewport()
		}
	)
}
