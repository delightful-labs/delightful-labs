<script lang="ts">
	import Shared from 'delightful-local-first/profile/name-view'
	import type { ComponentProps } from 'svelte'
	import { m } from '#lib/paraglide/messages.js'
	let props: Omit<ComponentProps<typeof Shared>, 'labels'> = $props()
</script>

<Shared
	{...props}
	labels={{
		profile: m['nouns.profile']({ count: 1 }),
		description: m['profile.name_description'](),
		displayName: m['labels.display_name'](),
		save: m['actions.save'](),
		retry: m['actions.retry']()
	}}
/>
