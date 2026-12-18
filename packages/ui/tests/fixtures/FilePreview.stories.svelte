<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import FilePreview from './FilePreview.svelte'
	const { Story } = defineMeta({
		title: 'Tests/FilePreview',
		component: FilePreview
	})
</script>

<Story name="Default" />
