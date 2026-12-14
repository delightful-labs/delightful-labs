<script lang="ts">
	import RecoveryPhrase from 'delightful-local-first/recovery/svelte'
	import type {
		RecoveryScopeSource,
		RecoveryPhraseCapability
	} from 'delightful-local-first/recovery/contracts'
	let {
		binding
	}: { binding: { source: RecoveryScopeSource; capability: RecoveryPhraseCapability } } = $props()
</script>

<RecoveryPhrase source={binding.source} capability={binding.capability} />
