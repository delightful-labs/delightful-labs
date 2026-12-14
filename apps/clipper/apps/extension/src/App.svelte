<script lang="ts">
	import Application from '@delightful-clipper/web/application'
	import { accountWorker } from './account-client.js'
	import Settings from './Settings.svelte'
	let {
		title,
		openLibrary,
		reloadLabel
	}: { title: string; openLibrary: string; reloadLabel: string } = $props()
	const createWorker = () =>
		accountWorker(new Worker(new URL('./settings.worker.ts', import.meta.url), { type: 'module' }))
	const appId = __CLIPPER_APP_ID__
	const serverUrl = __CLIPPER_SERVER__
</script>

<svelte:head><title>{title}</title></svelte:head>
<main>
	<h1>{title}</h1>
	<Application
		{reloadLabel}
		{appId}
		{serverUrl}
		gatewayEnabled={false}
		atprotoEnabled={false}
		{createWorker}><Settings label={openLibrary} /></Application
	>
</main>

<style>
	main {
		max-width: 55rem;
		margin: 2rem auto;
		padding: 1rem;
	}
</style>
