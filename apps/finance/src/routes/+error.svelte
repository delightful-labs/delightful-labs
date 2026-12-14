<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { page } from '$app/state'
	import { resolve } from '$app/paths'
	import { Text } from 'delightful-ui'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'

	const info = $derived(
		page.status === 404
			? { title: m['errors.not_found_title'](), description: m['errors.not_found_description']() }
			: { title: m['errors.unexpected_title'](), description: m['errors.unexpected_description']() }
	)
	const title = $derived(info.title)
</script>

<svelte:head>
	<title>{page.status} · {title} · {m['app.name']()}</title>
</svelte:head>

<div>
	<PageHeader title={`${page.status} · ${title}`} />
	<Text>
		{info.description}
	</Text>
	<Text
		><AppLink href={resolve('/')}
			>{m['actions.back_to_subject']({ subject: m['navigation.overview']() })}</AppLink
		></Text
	>
</div>
