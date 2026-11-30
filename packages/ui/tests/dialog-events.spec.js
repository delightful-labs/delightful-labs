import { expect, test } from '@playwright/test'

/** @param {import('@playwright/test').Page} page */
async function open(page) {
	await page.goto('/')
	await page
		.getByRole('button', { name: 'Open callback dialog', exact: true })
		.click()
	const dialog = page.getByRole('dialog', {
		name: 'Callback dialog',
		exact: true
	})
	await expect(dialog).toBeVisible()
	return dialog
}
/** @param {import('@playwright/test').Page} page @param {boolean} requestClose */
async function fallback(page, requestClose = true) {
	await page.addInitScript((requestClose) => {
		// Untrusted dispatched events exercise only our fallback, even in a modern engine.
		Reflect.deleteProperty(HTMLDialogElement.prototype, 'closedBy')
		if (!requestClose)
			Reflect.deleteProperty(HTMLDialogElement.prototype, 'requestClose')
	}, requestClose)
	return open(page)
}
/** @param {import('@playwright/test').Locator} dialog @param {'click' | 'touch'} kind */
async function backdrop(dialog, kind = 'click') {
	await dialog.evaluate((element, kind) => {
		const bounds = element.getBoundingClientRect()
		const point = { clientX: bounds.left - 5, clientY: bounds.top - 5 }
		if (kind === 'click')
			element.dispatchEvent(
				new MouseEvent('click', { ...point, bubbles: true, cancelable: true })
			)
		else {
			const event = new Event('touchend', { bubbles: true, cancelable: true })
			Object.defineProperty(event, 'changedTouches', { value: [point] })
			element.dispatchEvent(event)
		}
	}, kind)
}
test('native content click callbacks execute once and native cancel can retain the dialog', async ({
	page
}) => {
	const dialog = await open(page)
	await dialog
		.getByRole('button', { name: 'Block cancel requests', exact: true })
		.click()
	await expect(page.getByLabel('Caller clicks', { exact: true })).toHaveText(
		'1'
	)
	await page.mouse.click(1, 1)
	await expect(dialog).toBeVisible()
	await expect(page.getByLabel('Cancel callbacks', { exact: true })).toHaveText(
		'1'
	)
	await dialog
		.getByRole('button', { name: 'Block cancel requests', exact: true })
		.click()
	await page.mouse.click(1, 1)
	await expect(dialog).not.toBeVisible()
	await expect(
		page.getByRole('button', { name: 'Open callback dialog', exact: true })
	).toBeFocused()
	await open(page)
	await expect(dialog).toBeVisible()
})
/** @type {Array<'click' | 'touch'>} */
const kinds = ['click', 'touch']
for (const kind of kinds) {
	test(`fallback ${kind} invokes the caller before one cancel request and close`, async ({
		page
	}) => {
		const dialog = await fallback(page)
		await backdrop(dialog, kind)
		await expect(dialog).not.toBeVisible()
		await expect(
			page.getByLabel(kind === 'click' ? 'Caller clicks' : 'Caller touches', {
				exact: true
			})
		).toHaveText('1')
		await expect(
			page.getByLabel('Callback event order', { exact: true })
		).toHaveText(`${kind},cancel,close`)
		await expect(
			page.getByRole('button', { name: 'Open callback dialog', exact: true })
		).toBeFocused()
	})
	test(`caller preventDefault cancels fallback ${kind} dismissal`, async ({
		page
	}) => {
		const dialog = await fallback(page)
		await dialog
			.getByRole('button', {
				name: kind === 'click' ? 'Block caller clicks' : 'Block caller touches',
				exact: true
			})
			.click()
		const output = page.getByLabel(
			kind === 'click' ? 'Caller clicks' : 'Caller touches',
			{ exact: true }
		)
		const before = Number(await output.textContent())
		await backdrop(dialog, kind)
		await expect(dialog).toBeVisible()
		await expect(output).toHaveText(String(before + 1))
		await expect(
			page.getByLabel('Cancel callbacks', { exact: true })
		).toHaveText('0')
	})
}
for (const nativeRequestClose of [true, false]) {
	test(`fallback honors cancel handlers with requestClose ${nativeRequestClose ? 'available' : 'unavailable'}`, async ({
		page
	}) => {
		const dialog = await fallback(page, nativeRequestClose)
		await dialog
			.getByRole('button', { name: 'Block cancel requests', exact: true })
			.click()
		await backdrop(dialog)
		await expect(dialog).toBeVisible()
		await expect(
			page.getByLabel('Cancel callbacks', { exact: true })
		).toHaveText('1')
		await dialog
			.getByRole('button', { name: 'Block cancel requests', exact: true })
			.click()
		await backdrop(dialog)
		await expect(dialog).not.toBeVisible()
	})
}
test('fallback padding and content do not dismiss, and closedby changes are respected', async ({
	page
}) => {
	const dialog = await fallback(page)
	await dialog
		.getByRole('heading', { name: 'Callback dialog', exact: true })
		.click()
	await dialog.evaluate((element) => {
		const bounds = element.getBoundingClientRect()
		element.dispatchEvent(
			new MouseEvent('click', {
				bubbles: true,
				cancelable: true,
				clientX: bounds.left + 2,
				clientY: bounds.top + 2
			})
		)
	})
	await expect(dialog).toBeVisible()
	await expect(page.getByLabel('Cancel callbacks', { exact: true })).toHaveText(
		'0'
	)
	for (const name of ['Disable light dismiss', 'Use close requests']) {
		await dialog.getByRole('button', { name, exact: true }).click()
		await backdrop(dialog)
		await expect(dialog).toBeVisible()
	}
	await dialog
		.getByRole('button', { name: 'Enable light dismiss', exact: true })
		.click()
	await backdrop(dialog)
	await expect(dialog).not.toBeVisible()
})
