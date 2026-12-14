<script lang="ts">
	let { data } = $props()
	import ReaderAnnotations from '../../../lib/annotations/ReaderAnnotations.svelte'
	import { page } from '$app/state'
	import { tick, untrack } from 'svelte'
	import { Button, Details, Heading, StatusMessage } from 'delightful-ui'
	import { useWorkerLibrary } from '../../../lib/runtime/worker/context.js'
	import type { LibraryClient } from '../../../lib/runtime/worker/client.js'
	import type { LibraryIntent } from '../../../lib/runtime/worker/protocol.js'
	import AccountDrawer from '../../../lib/integrations/AccountDrawer.svelte'
	import SavedContent from '../../../lib/integrations/SavedContent.svelte'
	import ReaderView from '../../../lib/components/reader/ReaderView.svelte'
	import ReaderSettingsDrawer from '../../../lib/components/reader/ReaderSettingsDrawer.svelte'
	import ReaderTopNavigation from '../../../lib/components/reader/ReaderTopNavigation.svelte'

	function fragmentFromHash(hash: string) {
		try {
			return hash ? decodeURIComponent(hash.slice(1)) : undefined
		} catch {
			return undefined
		}
	}
	const runtime = useWorkerLibrary()
	const actor = $derived(runtime.actor)
	const id = $derived(page.params.id ?? '')
	const chapter = $derived(page.url.searchParams.get('chapter') ?? undefined)
	const fragment = $derived(fragmentFromHash(page.url.hash))
	let binding = $state.raw<{
		owner: LibraryClient
		id: string
		chapter: string | undefined
		fragment: string | undefined
		requestId: string
	}>()
	let annotation = $state.raw<{ root: HTMLElement; requestId: string }>()
	let surface: { requestId: string; detach: () => void } | undefined
	function release(requestId: string | undefined) {
		if (annotation?.requestId === requestId) annotation = undefined
		if (!surface || surface.requestId !== requestId) return
		const previous = surface
		surface = undefined
		previous.detach()
	}
	const client = $derived(
		binding &&
			binding.owner === actor &&
			binding.id === id &&
			binding.chapter === chapter &&
			binding.fragment === fragment
			? binding.owner
			: undefined
	)
	const book = $derived(
		$client?.bookReader.target?.requestId === binding?.requestId ? $client?.bookReader : undefined
	)
	const view = $derived($client?.view)
	const message = $derived(book?.message ?? view?.bookMessage)
	const reading = $derived(view?.readerExperience)
	const controlsId = $props.id()
	let settingsOpen = $state(false)
	let settingsDrawer: ReturnType<typeof ReaderSettingsDrawer> | undefined = $state()
	let navigation: ReturnType<typeof ReaderTopNavigation> | undefined = $state()
	let showControls: ReturnType<typeof Button> | undefined = $state()
	let accountDrawer: ReturnType<typeof AccountDrawer> | undefined = $state()
	const accountControl = $derived(accountDrawer?.getControl())
	$effect(() => {
		if (book?.kind !== 'available') settingsOpen = false
	})
	function send(event: Extract<LibraryIntent, { type: 'READER_EVENT' }>['event']) {
		client?.send({ type: 'READER_EVENT', event })
	}
	let previousFocus = false
	$effect.pre(() => {
		const focused = reading?.focused ?? false
		if (!focused && !previousFocus) return
		previousFocus = focused
		let active = true
		void tick().then(() => {
			if (!active) return
			if (focused) showControls?.focus({ preventScroll: true })
			else settingsDrawer?.focusControl()
		})
		return () => {
			active = false
		}
	})
	function ready(
		root: HTMLElement,
		fragments: ReadonlyMap<string, string> | undefined,
		requestId: string | undefined
	) {
		if (!binding || book?.kind !== 'available' || book.target?.requestId !== binding.requestId)
			return
		if (!requestId || requestId !== binding.requestId) return
		const targetId = book.target.fragment ? fragments?.get(book.target.fragment) : undefined
		const target = targetId ? root.ownerDocument.getElementById(targetId) : undefined
		if (target && root.contains(target)) {
			target.focus({ preventScroll: true })
			target.scrollIntoView({ block: 'start' })
		} else root.scrollIntoView({ block: 'start' })
		const scroller = root.closest('main')
		if (client && scroller && book.attachment) {
			release(requestId)
			annotation = { root, requestId }
			surface = {
				requestId,
				detach: client.attach({ root, scroller }, book.content.book.id, book.attachment)
			}
		}
	}
	$effect(() => {
		const owner = actor,
			documentId = id,
			path = chapter,
			targetFragment = fragment
		if (!owner) return
		return untrack(() => {
			const requestId = crypto.randomUUID()
			owner.send({
				type: 'OPEN_BOOK',
				id: documentId,
				requestId,
				...(path !== undefined ? { chapter: path } : {}),
				...(targetFragment !== undefined ? { fragment: targetFragment } : {})
			})
			binding = { owner, id: documentId, chapter: path, fragment: targetFragment, requestId }
			return () => {
				release(requestId)
				binding = undefined
				owner.send({ type: 'CLOSE_BOOK', requestId })
			}
		})
	})
</script>

<svelte:head><title>{book?.title ?? data.bookHeading}</title></svelte:head>
<div class="page-workspace">
	<AccountDrawer bind:this={accountDrawer} open={false} focused={reading?.focused ?? false} />
	<div class="page-content" inert={accountDrawer?.isModal() ?? false}>
		{#if book?.kind === 'available' && reading && client}
			{#if !reading.focused}
				<ReaderTopNavigation
					labels={reading.labels}
					label={data.bookHeading}
					bind:this={navigation}
					{controlsId}
					open={settingsOpen}
					ontoggle={() => (settingsOpen = !settingsOpen)}
					{accountControl}
				/>
			{:else}
				<div class="reader-toggle" data-reader-overlay>
					<Button bind:this={showControls} onclick={() => send({ type: 'SHOW_CONTROLS' })}
						>{reading.labels.showControls}</Button
					>
				</div>
			{/if}
			<div class="reader-workspace">
				<div class="reader-body" inert={settingsDrawer?.isModal() ?? false}>
					{#if reading.message}<StatusMessage {...reading.message} />{/if}
					{#if book.message}<StatusMessage {...book.message} />{/if}
					<article>
						<header class="article-header">
							<Heading level="h1" size="xxl" align="center">{book.title}</Heading>
							{#if book.content.book.epub.metadata.creator}<p>
									{book.content.book.epub.metadata.creator}
								</p>{/if}
						</header>
						<ReaderView preferences={reading.preferences}>
							{#key book.target?.requestId}{#key book.generation}
									{@const requestId = book.target?.requestId}
									<SavedContent
										labels={reading.labels}
										book={book.content}
										onready={(root, fragments) => ready(root, fragments, requestId)}
										onrelease={() => release(requestId)}
									/>
								{/key}{/key}
						</ReaderView>
						<nav class="chapter-navigation" aria-label={reading.labels.chapters}>
							{#if book.previous}<a href={book.previous} rel="prev"
									>{reading.labels.previousChapter}</a
								>{/if}
							{#if book.next}<a href={book.next} rel="next">{reading.labels.nextChapter}</a>{/if}
						</nav>
					</article>
					{#key book.target?.requestId}
						<ReaderAnnotations
							{client}
							documentId={id}
							root={annotation?.root}
							book={book.attachment}
						/>
					{/key}
				</div>
				<ReaderSettingsDrawer
					labels={reading.labels}
					bind:this={settingsDrawer}
					id={controlsId}
					bind:open={settingsOpen}
					sourceUrl={undefined}
					preferences={reading.preferences}
					progress={book.progress}
					progressText={book.progressText}
					focused={reading.focused}
					enabled={reading.enabled}
					headings={[]}
					onchange={(change) => send({ type: 'CHANGE', change })}
					onfocus={() => send({ type: 'FOCUS' })}
					onreflow={() => send({ type: 'REFLOW' })}
					onclose={() => navigation?.focusTrigger()}
				>
					{#snippet contents(onnavigate)}
						<Details summary={reading.labels.contents}>
							<nav aria-label={reading.labels.contents}>
								<ol>
									{#each book.contents as entry, index (entry.href + ':' + index)}<li>
											<a href={entry.href} onclick={onnavigate}>{entry.label}</a>
										</li>{/each}
								</ol>
							</nav>
						</Details>
					{/snippet}
				</ReaderSettingsDrawer>
			</div>
		{:else if message}
			<StatusMessage {...message} />
		{/if}
	</div>
</div>

<style>
	.page-workspace,
	.reader-workspace {
		position: relative;
		display: flex;
		min-inline-size: 0;
	}
	.page-content,
	.reader-body {
		flex: 1 1 0%;
		min-inline-size: 0;
	}
	.reader-workspace {
		align-items: flex-start;
	}
	.reader-toggle {
		position: sticky;
		inset-block-start: 0;
		z-index: 3;
	}
	.chapter-navigation {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--dui-space-md);
		margin-block: var(--dui-space-md);
	}
	@media (max-width: 48rem) {
		.page-workspace,
		.reader-workspace {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
		}
		.page-content,
		.reader-body {
			grid-area: 1 / 1;
		}
	}
</style>
