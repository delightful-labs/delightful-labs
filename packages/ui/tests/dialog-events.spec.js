import { expect, test } from '@playwright/test'

/** @param {import('@playwright/test').Page} page
 * @param {'native' | 'fallback' | 'legacy'} mode */
async function open(page, mode) {
	await page.addInitScript((mode) => {
		if (mode !== 'native')
			Reflect.deleteProperty(HTMLDialogElement.prototype, 'closedBy')
		if (mode === 'legacy')
			Reflect.deleteProperty(HTMLDialogElement.prototype, 'requestClose')
	}, mode)
	await page.goto('/?dialog-events')
	const fixture = page.getByTestId('dialog-events')
	await fixture
		.getByRole('button', { name: 'Open dialog', exact: true })
		.click()
	const dialog = fixture.getByRole('dialog', {
		name: 'Review dialog',
		exact: true
	})
	await expect(dialog).toBeVisible()
	return { fixture, dialog }
}

/** @param {import('@playwright/test').Locator} dialog
 * @param {boolean} ctrlKey */
async function touch(dialog, ctrlKey) {
	await dialog.evaluate((element, ctrlKey) => {
		const point = new Touch({
			identifier: 1,
			target: element,
			clientX: 2,
			clientY: 2
		})
		element.dispatchEvent(
			new TouchEvent('touchend', {
				changedTouches: [point],
				bubbles: true,
				cancelable: true,
				ctrlKey
			})
		)
	}, ctrlKey)
}

for (const mode of ['native', 'fallback']) {
	test(`composes caller click and touch handlers once for content events: ${mode}`, async ({
		page
	}) => {
		if (mode !== 'native' && mode !== 'fallback')
			throw new Error('Unexpected dialog mode')
		const { fixture, dialog } = await open(page, mode)
		const note = dialog.getByRole('textbox', {
			name: 'Dialog note',
			exact: true
		})
		await note.click()
		await expect(fixture.getByTestId('clicks')).toHaveText('1')
		await note.dispatchEvent('touchend', { bubbles: true, cancelable: true })
		await expect(fixture.getByTestId('touches')).toHaveText('1')
		await expect(fixture.getByTestId('order')).toHaveText('click,touch')
		await expect(dialog).toBeVisible()
	})
}

test('caller prevention suppresses fallback click/touch dismissal and accepted requests preserve order', async ({
	page
}) => {
	const { fixture, dialog } = await open(page, 'fallback')
	await dialog.dispatchEvent('click', {
		clientX: 2,
		clientY: 2,
		ctrlKey: true,
		cancelable: true
	})
	await touch(dialog, true)
	await expect(dialog).toBeVisible()
	await expect(fixture.getByTestId('clicks')).toHaveText('1')
	await expect(fixture.getByTestId('touches')).toHaveText('1')
	await expect(fixture.getByTestId('cancels')).toHaveText('0')
	await touch(dialog, false)
	await expect(dialog).toBeHidden()
	await expect(fixture.getByTestId('order')).toHaveText(
		'click,touch,touch,cancel,close'
	)
	await expect(
		fixture.getByRole('button', { name: 'Open dialog', exact: true })
	).toBeFocused()
})

for (const mode of ['native', 'fallback', 'legacy']) {
	test(`cancel prevents closure and allows subsequent dismissal: ${mode}`, async ({
		page
	}) => {
		if (mode !== 'native' && mode !== 'fallback' && mode !== 'legacy')
			throw new Error('Unexpected dialog mode')
		const { fixture, dialog } = await open(page, mode)
		const guard = dialog.getByRole('button', {
			name: 'Prevent Escape',
			exact: true
		})
		await guard.click()
		if (mode === 'native') await page.mouse.click(2, 2)
		else
			await dialog.dispatchEvent('click', {
				clientX: 2,
				clientY: 2,
				cancelable: true
			})
		await expect(fixture.getByTestId('cancels')).toHaveText('1')
		await expect(dialog).toBeVisible()
		await guard.click()
		if (mode === 'native') await page.mouse.click(2, 2)
		else
			await dialog.dispatchEvent('click', {
				clientX: 2,
				clientY: 2,
				cancelable: true
			})
		await expect(dialog).toBeHidden()
		await expect(fixture.getByTestId('cancels')).toHaveText('2')
		await expect(
			fixture.getByRole('button', { name: 'Open dialog', exact: true })
		).toBeFocused()
	})
}

test('fallback distinguishes dialog padding and respects closedby opt-in', async ({
	page
}) => {
	const { fixture, dialog } = await open(page, 'fallback')
	await dialog.click({ position: { x: 1, y: 1 } })
	await expect(fixture.getByTestId('clicks')).toHaveText('1')
	await expect(dialog).toBeVisible()
	for (const value of ['none', 'closerequest']) {
		await dialog.evaluate(
			(element, value) => element.setAttribute('closedby', value),
			value
		)
		await dialog.dispatchEvent('click', {
			clientX: 2,
			clientY: 2,
			cancelable: true
		})
		await expect(dialog).toBeVisible()
	}
	await expect(fixture.getByTestId('cancels')).toHaveText('0')
	await dialog.evaluate((element) => element.setAttribute('closedby', 'ANY'))
	await dialog.dispatchEvent('click', {
		clientX: 2,
		clientY: 2,
		cancelable: true
	})
	await expect(dialog).toBeHidden()
	await expect(fixture.getByTestId('cancels')).toHaveText('1')
})
