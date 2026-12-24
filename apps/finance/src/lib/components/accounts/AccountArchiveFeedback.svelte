<script lang="ts">
	import { StatusMessage } from 'delightful-ui'
	let {
		feedback
	}: {
		feedback: import('../../contracts/account-archive-feedback.js').AccountArchiveFeedback | null
	} = $props()
</script>

{#if feedback}<StatusMessage text={feedback.text} variant={feedback.variant} />{/if}
