<script lang="ts" generics="Result,Reason">
	import Shared from 'delightful-local-first/forms/feedback-view'
	import type { ComponentProps } from 'svelte'
	let props: ComponentProps<typeof Shared<Result, Reason>> = $props()
</script>

<Shared {...props} />
