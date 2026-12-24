<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import CurrencyGrouping from './CurrencyGrouping.svelte'
	const { Story } = defineMeta({
		title: 'Tests/CurrencyGrouping',
		component: CurrencyGrouping
	})
</script>

<Story name="Default" />
