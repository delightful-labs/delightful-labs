<script lang="ts">
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { page } from '$app/state'
	import { resolve } from '$app/paths'
	import { Text } from 'delightful-ui'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'

	const info = $derived(
		page.status === 404
			? page.data.bootstrap.errors.notFound
			: page.data.bootstrap.errors.unexpected
	)
	const title = $derived(info.title)
</script>

<svelte:head>
	<title>{page.status} · {title} · {page.data.bootstrap.appName}</title>
</svelte:head>

<div>
	<PageHeader title={`${page.status} · ${title}`} />
	<Text>
		{info.description}
	</Text>
	<Text><AppLink href={resolve('/')}>{page.data.bootstrap.back}</AppLink></Text>
</div>
