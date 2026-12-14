<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { Details } from 'delightful-ui'
	import type { ReaderHeading } from '../../reader/structure.js'
	let {
		labels,
		headings,
		onnavigate
	}: { labels: ReaderControlLabels; headings: ReaderHeading[]; onnavigate?: () => void } = $props()
</script>

{#if headings.length}
	<Details summary={labels.contents}>
		<nav aria-label={labels.contents} data-reader-contents>
			<ol>
				{#each headings as heading (heading.id)}<li>
						<a href={'#' + heading.id} onclick={onnavigate}>{heading.text}</a>
					</li>{/each}
			</ol>
		</nav>
	</Details>
{/if}
