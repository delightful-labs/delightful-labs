import { test, expect } from '@playwright/test'

test(
	'confirms deletion and does not recreate the final workspace after reload',
	{ tag: ['@workspaces'] },
	async ({ page }) => {
		await page.goto('/settings/workspace')
		await expect(page).toHaveURL((url) => Boolean(url.searchParams.get('workspace')))
		const trigger = page.getByRole('button', { name: 'Delete Workspace', exact: true })
		await expect(trigger).toBeEnabled()
		const nameInput = page.getByRole('textbox', { name: 'Workspace name', exact: true })
		await expect(nameInput).not.toHaveValue('')
		const name = await nameInput.inputValue()
		await trigger.click()
		const dialog = page.getByRole('dialog', { name: 'Delete Workspace', exact: true })
		await expect(dialog).toBeVisible()
		await expect(
			dialog.getByText(`Delete ${name}? This cannot be undone.`, { exact: true })
		).toBeVisible()
		await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
		await page.keyboard.press('Escape')
		await expect(dialog).not.toBeVisible()
		await expect(trigger).toBeFocused()
		await trigger.click()
		await dialog.getByRole('button', { name: 'Delete Workspace', exact: true }).click()
		await expect(
			page.getByRole('status').filter({ hasText: `Workspace ${name} removed.` })
		).toBeVisible()
		await expect(
			page.getByRole('textbox', { name: 'Workspace name', exact: true })
		).not.toBeVisible()
		await page.reload()
		await expect(page.getByRole('button', { name: 'Create Workspace', exact: true })).toBeEnabled()
		await expect(
			page.getByRole('textbox', { name: 'Workspace name', exact: true })
		).not.toBeVisible()
		await expect(page).not.toHaveURL((url) => Boolean(url.searchParams.get('workspace')))
	}
)
