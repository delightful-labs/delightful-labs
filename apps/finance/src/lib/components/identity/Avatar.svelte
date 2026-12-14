<script lang="ts" module>
	export type { AvatarImage } from 'delightful-local-first/profile/avatar-view'
</script>

<script lang="ts">
	import Shared from 'delightful-local-first/profile/avatar-view'
	import type { ComponentProps } from 'svelte'
	let {
		copy,
		alt = copy.imagesAvatarAlt,
		...props
	}: Omit<ComponentProps<typeof Shared>, 'alt'> & {
		alt?: string
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'imagesAvatarAlt'
		>
	} = $props()
</script>

<Shared {...props} {alt} />
