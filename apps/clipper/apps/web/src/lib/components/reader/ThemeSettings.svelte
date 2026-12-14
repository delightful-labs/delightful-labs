<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { RadioGroup, RadioItem } from 'delightful-ui'
	import type { ReaderPreferences } from '../../reader/schema.js'
	let {
		labels,
		value,
		disabled = false,
		onchange
	}: {
		labels: ReaderControlLabels
		value: ReaderPreferences['theme']
		disabled?: boolean
		onchange: (value: ReaderPreferences['theme']) => void
	} = $props()
</script>

<RadioGroup
	label={labels.theme}
	bind:value={
		() => value,
		(value) => {
			if (value === 'light' || value === 'dark' || value === 'system') onchange(value)
		}
	}
	{disabled}
>
	<RadioItem value="light">{labels.light}</RadioItem>
	<RadioItem value="dark">{labels.dark}</RadioItem>
	<RadioItem value="system">{labels.system}</RadioItem>
</RadioGroup>
