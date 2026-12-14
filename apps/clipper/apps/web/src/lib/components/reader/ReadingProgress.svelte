<script lang="ts">
	let { text }: { text: string } = $props()
</script>

<span class="reading-progress">{text} </span>

<style>
	.reading-progress {
		display: inline-flex;
		align-items: center;
		gap: var(--dui-spacing-xs);
	}
</style>
