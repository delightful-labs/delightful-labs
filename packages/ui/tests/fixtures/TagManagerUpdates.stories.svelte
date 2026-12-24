<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import TagManagerUpdates from './TagManagerUpdates.svelte'
	const { Story } = defineMeta({
		title: 'Tests/TagManagerUpdates',
		component: TagManagerUpdates
	})
</script>

<Story name="Default" />
