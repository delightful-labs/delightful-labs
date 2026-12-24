import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'

async function select(input: Locator, start: number, end = start) {
	await input.evaluate(
		(node, range) => {
			if (!(node instanceof HTMLInputElement)) throw new Error('Expected input')
			node.focus()
			node.setSelectionRange(range.start, range.end)
		},
		{ start, end }
	)
}

test.beforeEach(async ({ page }) => {
	await page.goto(
		'/iframe.html?id=tests-currencygrouping--default&viewMode=story'
	)
	await expect(
		page.getByRole('textbox', { name: 'Amount', exact: true })
	).toHaveValue('1,234.50')
})

test('typing preserves decimals and immediate canonical form data', async ({
	page
}) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await expect(input).toHaveAccessibleDescription('USD')
	await input.fill('')
	await input.pressSequentially('12345.60')
	await expect(input).toHaveValue('12,345.60')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'12345.60'
	)
	await expect(page.getByLabel('Immediate data')).toHaveText(
		'[["amount","12345.60"],["external","9876.00"]]'
	)
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(page.getByLabel('Submitted data')).toHaveText(
		'[["amount","12345.60"],["external","9876.00"]]'
	)
	await input.fill('1234.')
	await expect(input).toHaveValue('1,234.')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'1234.'
	)
})

test('middle edits and selection replacement preserve cursor', async ({
	page
}) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await input.fill('12345.60')
	await select(input, 1)
	await input.pressSequentially('9')
	await expect(input).toHaveValue('192,345.60')
	expect(
		await input.evaluate(
			(node) => node instanceof HTMLInputElement && node.selectionStart
		)
	).toBe(2)
	await select(input, 1, 4)
	await input.pressSequentially('7')
	await expect(input).toHaveValue('17,345.60')
	expect(
		await input.evaluate(
			(node) => node instanceof HTMLInputElement && node.selectionStart
		)
	).toBe(2)
})

test('backspace and forward delete cross separators', async ({ page }) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await input.fill('12345.60')
	await select(input, 3)
	await input.press('Backspace')
	await expect(input).toHaveValue('1,345.60')
	expect(
		await input.evaluate(
			(node) => node instanceof HTMLInputElement && node.selectionStart
		)
	).toBe(1)
	await input.fill('12345.60')
	await select(input, 2)
	await input.press('Delete')
	await expect(input).toHaveValue('1,245.60')
	await input.pressSequentially('8')
	await expect(input).toHaveValue('12,845.60')
})

test('paste accepts grouped values and rejects ambiguous grouping through native validation', async ({
	page
}) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	// Browser fill emits an input replacement, exercising the same normalization as a paste.
	await input.fill('1,234,567.89')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'1234567.89'
	)
	expect(
		await input.evaluate(
			(node) => node instanceof HTMLInputElement && node.checkValidity()
		)
	).toBe(true)
	for (const [invalid, raw] of [
		['12,50', '12,50'],
		['1,23,456', '1,23,456'],
		['1,234.567', '1234.567'],
		['', '']
	]) {
		await input.fill(invalid)
		expect(
			await input.evaluate(
				(node) => node instanceof HTMLInputElement && node.checkValidity()
			)
		).toBe(false)
		await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
			raw
		)
	}
})

test('native reset, bound updates and disabled submission stay coherent', async ({
	page
}) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await page.getByRole('button', { name: 'Set value' }).click()
	await expect(input).toHaveValue('9,876,543.20')
	await page.getByRole('button', { name: 'Reset', exact: true }).click()
	await expect(input).toHaveValue('1,234.50')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'1234.50'
	)
	await page.getByRole('button', { name: 'Toggle disabled' }).click()
	await expect(input).toBeDisabled()
	await page.getByRole('button', { name: 'Submit', exact: true }).click()
	await expect(page.getByLabel('Submitted data')).toHaveText('[]')
})

test('composition leaves intermediate text alone and formats at commit', async ({
	page
}) => {
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await input.fill('')
	await input.dispatchEvent('compositionstart', { data: '' })
	await input.evaluate((node) => {
		if (!(node instanceof HTMLInputElement)) throw new Error('Expected input')
		node.value = '12345'
		node.dispatchEvent(
			new InputEvent('input', {
				bubbles: true,
				data: '12345',
				inputType: 'insertCompositionText',
				isComposing: true
			})
		)
	})
	await expect(input).toHaveValue('12345')
	await input.dispatchEvent('compositionend', { data: '12345' })
	await expect(input).toHaveValue('12,345')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'12345'
	)
})

test('native clipboard paste supports grouped amounts and plain digits within a grouped draft', async ({
	page,
	context,
	browserName
}) => {
	test.skip(
		browserName !== 'chromium',
		'Clipboard permissions are available in Chromium.'
	)
	await context.grantPermissions(['clipboard-read', 'clipboard-write'])
	const input = page.getByRole('textbox', { name: 'Amount', exact: true })
	await page.evaluate(() => navigator.clipboard.writeText('1,234,567.80'))
	await input.selectText()
	await input.press('ControlOrMeta+V')
	await expect(input).toHaveValue('1,234,567.80')
	await expect(page.getByLabel('Bound value', { exact: true })).toHaveText(
		'1234567.80'
	)
	await page.evaluate(() => navigator.clipboard.writeText('9'))
	await select(input, 2)
	await input.press('ControlOrMeta+V')
	await expect(input).toHaveValue('19,234,567.80')
	await page.evaluate(() => navigator.clipboard.writeText('12,50'))
	await input.selectText()
	await input.press('ControlOrMeta+V')
	await expect(input).toHaveValue('12,50')
	expect(
		await input.evaluate(
			(node) =>
				node instanceof HTMLInputElement && node.validity.patternMismatch
		)
	).toBe(true)
})
