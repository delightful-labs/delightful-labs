import {
	ageBroker,
	elapsed
} from '../../../../../../packages/local-first/fixtures/foundation/native-proof.js'
import { test, closeSeedReplica } from '../seed-fixture.js'
import { expect, type Page } from '@playwright/test'
import { openArticleActions } from '../article-actions.js'

/** The application stays real; vary only proof time/signature in the joining worker. */
async function joiningWorker(
	page: Page,
	mode: 'fresh' | 'expired' | 'forged' | 'audience' | 'identity'
) {
	await page.context().route(/\/application\.worker\.ts\?(?=.*worker_file)/, async (route) => {
		const response = await route.fetch()
		const preamble = `
			const testNow = Date.now.bind(Date);
			Date.now = () => testNow() + ${mode === 'expired' ? 0 : elapsed};
			const testPublish = self.postMessage;
			self.postMessage = function(data, ...args) {
				if(data?.type === 'VIEW' && data.account?.status === 'rootFailed')
					Date.now = () => testNow() + ${elapsed};
				return Reflect.apply(testPublish, self, [data, ...args]);
			};
			const testPost = MessagePort.prototype.postMessage;
			let testFirst = true;
			MessagePort.prototype.postMessage = function(data, ...args) {
				if(testFirst && data?.type === 'connect-runtime' && data.options?.selfSignedClientProof) {
					testFirst = false;
					if(${JSON.stringify(mode)} === 'forged') {
						const proof = data.options.selfSignedClientProof;
						const parts = proof.token.split('.');
						parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
						data = {...data, options:{...data.options, selfSignedClientProof:{...proof, token:parts.join('.')}}};
					}
					if(${JSON.stringify(mode)} === 'audience' || ${JSON.stringify(mode)} === 'identity') {
						const proof = data.options.selfSignedClientProof;
						const change = ${JSON.stringify(mode)} === 'audience' ? {appId:'different-app'} : {claimedAuthor:'different-account'};
						data = {...data, options:{...data.options, selfSignedClientProof:{...proof,...change}}};
					}
				}
				return Reflect.apply(testPost, this, [data, ...args]);
			};
		`
		await route.fulfill({ response, body: preamble + '\n' + (await response.text()) })
	})
}

for (const mode of ['fresh', 'expired', 'forged', 'audience', 'identity'] as const) {
	test(
		mode === 'fresh'
			? 'a new tab opens the same library after the broker proof expires'
			: `refuses a ${mode} proof and recovers through visible Retry while retaining offline edits`,
		async ({ page, browser, context }) => {
			await closeSeedReplica(page)
			await page.goto('/')
			await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
			await page.evaluate(async () => {
				const path = '/tests/article-driver.ts'
				await (
					await import(/* @vite-ignore */ path)
				).supplied('https://example.com/long-lived-broker')
			})
			await expect(page.getByRole('link', { name: 'Supplied clip', exact: true })).toBeVisible()
			await ageBroker(browser, new URL(page.url()).origin)
			const joining = await context.newPage()
			const diagnostics: string[] = []
			joining.on('console', (message) => {
				if (message.text().includes('Machine failure')) diagnostics.push(message.text())
			})

			await joiningWorker(joining, mode)
			await closeSeedReplica(joining)
			await joining.goto('/')
			await expect
				.poll(async () => {
					const worker = joining
						.workers()
						.find((worker) => worker.url().includes('application.worker'))
					return worker ? worker.evaluate(() => Date.now()) : 0
				})
				.toBeGreaterThan(Date.now() + (mode === 'expired' ? -10_000 : elapsed - 10_000))
			if (mode !== 'fresh') {
				await expect(
					joining
						.getByRole('main')
						.getByText('The library could not be saved on this device. Retry to continue.', {
							exact: true
						})
				).toBeVisible()
				await expect(
					joining.getByRole('region', { name: 'Saved articles', exact: true })
				).toHaveCount(0)
				await expect(page.getByRole('link', { name: 'Supplied clip', exact: true })).toBeVisible()
				await context.setOffline(true)
				await (
					await openArticleActions(page.locator('[data-article-id]'))
				)
					.getByRole('button', { name: 'Favorite', exact: true })
					.click()
				await expect(
					(await openArticleActions(page.locator('[data-article-id]'))).getByRole('button', {
						name: 'Remove favorite',
						exact: true
					})
				).toBeEnabled()
				await joining.getByRole('main').getByRole('button', { name: 'Retry', exact: true }).click()
			}
			try {
				await expect(
					joining.getByRole('link', { name: 'Supplied clip', exact: true })
				).toBeVisible()
			} catch (error) {
				console.info(
					JSON.stringify({ mode, view: await joining.getByRole('main').innerText(), diagnostics })
				)
				throw error
			}
			await expect(joining.locator('[data-article-id]')).toHaveCount(1)
			const actions = await openArticleActions(joining.locator('[data-article-id]'))
			if (mode !== 'fresh') {
				await expect(
					actions.getByRole('button', { name: 'Remove favorite', exact: true })
				).toHaveAttribute('aria-pressed', 'true')
				await actions.getByRole('button', { name: 'Remove favorite', exact: true }).click()
				await expect(
					(await openArticleActions(page.locator('[data-article-id]'))).getByRole('button', {
						name: 'Favorite',
						exact: true
					})
				).toHaveAttribute('aria-pressed', 'false')
			} else {
				await actions.getByRole('button', { name: 'Favorite', exact: true }).click()
				await expect(
					(await openArticleActions(page.locator('[data-article-id]'))).getByRole('button', {
						name: 'Remove favorite',
						exact: true
					})
				).toHaveAttribute('aria-pressed', 'true')
			}
			await expect(
				joining.getByRole('main').getByRole('button', { name: 'Retry', exact: true })
			).toHaveCount(0)
			await closeSeedReplica(joining)
			await joining.close()
		}
	)
}
