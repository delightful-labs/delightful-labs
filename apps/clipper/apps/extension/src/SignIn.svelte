<script lang="ts">
	import { onMount } from 'svelte'
	import { Button, StatusMessage, Textarea } from 'delightful-ui'
	import { openApplicationClient } from '@delightful-clipper/web/worker/client'
	import { accountWorker, type ConnectionView } from './account-client.js'
	let view = $state<ConnectionView>()
	const labels = $derived(view?.labels)
	let phrase = $state('')
	let native: ReturnType<typeof accountWorker> | undefined
	onMount(() => {
		const client = openApplicationClient({
			appId: __CLIPPER_APP_ID__,
			serverUrl: __CLIPPER_SERVER__,
			createWorker: () => {
				native = accountWorker(
					new Worker(new URL('./signin.worker.ts', import.meta.url), { type: 'module' }),
					(next) => {
						view = next
					},
					() => window.close()
				)
				return native
			},
			publish: () => {},
			recovery: () => {},
			failed: () => {
				if (view) view = { ...view, canRestore: false, canRetry: false }
			}
		})
		return () => {
			phrase = ''
			client.close()
		}
	})
</script>

<svelte:head><title>{labels?.title}</title></svelte:head>
{#if labels && view}
	<main>
		<h1>{labels.restore}</h1>
		{#if view.message}<StatusMessage {...view.message} />{/if}
		<form
			onsubmit={(event) => {
				event.preventDefault()
				const value = phrase
				phrase = ''
				native?.post({ type: 'RESTORE', phrase: value })
			}}
		>
			<Textarea
				label={labels.phrase}
				bind:value={phrase}
				autocomplete="off"
				spellcheck={false}
				required
				disabled={!view.canRestore}
			/>
			<Button type="submit" disabled={!view.canRestore}>{labels.restore}</Button>
		</form>
		{#if view.canRetry}<Button onclick={() => native?.post({ type: 'RETRY' })}
				>{labels.retry}</Button
			>{/if}
		<a href={__CLIPPER_WEB__} target="_blank" rel="noreferrer">{labels.openLibrary}</a>
	</main>
{/if}

<style>
	main {
		max-width: 32rem;
		margin: 1.5rem auto;
		padding: 1rem;
	}
	form {
		display: grid;
		gap: 1rem;
		margin-block: 1rem;
	}
</style>
