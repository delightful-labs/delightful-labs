<script lang="ts">
	import { mount, unmount, type ComponentProps } from 'svelte'
	import ArticleImage from '../components/reader/ArticleImage.svelte'
	import type { ImageView } from '../images/view-machine.js'
	import { imageUrlSchema } from '../images/schema.js'
	import type { AssetResult } from '../contracts/storage.js'
	import { savedContent } from '../reader/content.js'
	import { highlightCode } from '../reader/syntax/surface-machine.js'
	import 'microlighter/themes/github.css'
	import { savedBookContent } from '../epub/content.js'
	import type { BookChapterPayload } from '../epub/reader-contracts.js'

	type ImageLabels = ComponentProps<typeof ArticleImage>['labels']
	type Content = {
		labels: ImageLabels
		book: BookChapterPayload | undefined
		imageViews: Record<string, ImageView>
		onretryimage: ((url: string) => void) | undefined
		onimageerror: ((id: string, url: string) => void) | undefined
		asset: AssetResult
		text: string
		sourceUrl: string | undefined
		onready?: ((node: HTMLElement, fragments?: ReadonlyMap<string, string>) => void) | undefined
		onrelease?: (() => void) | undefined
		onlink?: ((event: MouseEvent, node: HTMLElement) => void) | undefined
	}
	let {
		labels,
		asset = { kind: 'unavailable', reason: 'missing' },
		book,
		imageViews = {},
		onretryimage,
		onimageerror,
		text = '',
		sourceUrl,
		onready,
		onrelease,
		onlink
	}: {
		labels: ImageLabels
		asset?: AssetResult
		book?: BookChapterPayload
		imageViews?: Record<string, ImageView>
		onretryimage?: ((url: string) => void) | undefined
		onimageerror?: ((id: string, url: string) => void) | undefined
		text?: string
		sourceUrl?: string | undefined
		onready?: (node: HTMLElement, fragments?: ReadonlyMap<string, string>) => void
		onrelease?: () => void
		onlink?: (event: MouseEvent, node: HTMLElement) => void
	} = $props()

	function render(node: HTMLElement, input: Content) {
		const images: {
			url: string
			props: {
				labels: ImageLabels
				view: ImageView | undefined
				alt: string
				onretry: () => void
				onerror: (url: string) => void
			}
			component: ReturnType<typeof mount>
		}[] = []
		const clearImages = () => {
			for (const image of images.splice(0)) void unmount(image.component)
		}
		let current = input
		let releaseSyntax: (() => void) | undefined
		let releaseBook: (() => void) | undefined
		const link = (event: MouseEvent) => current.onlink?.(event, node)
		node.addEventListener('click', link)
		let previous:
			| {
					bytes: Uint8Array | undefined
					book: BookChapterPayload | undefined
					mediaType: string | undefined
					text: string
					sourceUrl: string | undefined
			  }
			| undefined

		function update(value: Content) {
			current = value
			for (const image of images) {
				image.props.view = value.imageViews[image.url]
				image.props.labels = value.labels
			}
			const bytes = value.asset.kind === 'available' ? value.asset.bytes : undefined
			const mediaType = value.asset.kind === 'available' ? value.asset.mediaType : undefined
			// Typed arrays are not Svelte proxies; preserve selection/focus during unrelated updates.
			if (
				previous &&
				previous.book === value.book &&
				previous.bytes === bytes &&
				previous.mediaType === mediaType &&
				previous.text === value.text &&
				previous.sourceUrl === value.sourceUrl
			)
				return
			if (previous) value.onrelease?.()
			releaseSyntax?.()
			clearImages()
			previous = {
				bytes,
				mediaType,
				text: value.text,
				sourceUrl: value.sourceUrl,
				book: value.book
			}
			let preparedBook: ReturnType<typeof savedBookContent> | undefined
			if (value.book) {
				try {
					preparedBook = savedBookContent(value.book, node.ownerDocument)
				} catch {
					/* Keep the chapter's text readable if DOM preparation fails. */
				}
			}
			const fragment = value.book
				? preparedBook?.fragment
				: savedContent(value.asset, node.ownerDocument, value.sourceUrl)
			node.classList.toggle('plain', !fragment)
			node.replaceChildren(
				fragment ?? node.ownerDocument.createTextNode(value.book?.chapter.text ?? value.text)
			)
			releaseBook?.()
			releaseBook = preparedBook?.release
			try {
				value.onready?.(node, preparedBook?.fragments)
				releaseSyntax = highlightCode(node)
			} catch (error) {
				releaseBook?.()
				releaseBook = undefined
				throw error
			}
			for (const image of node.querySelectorAll('img[data-clipper-image]')) {
				let source: string
				try {
					source = imageUrlSchema.parse(
						decodeURIComponent(image.getAttribute('data-clipper-image') ?? '')
					)
				} catch {
					image.remove()
					continue
				}
				const holder = node.ownerDocument.createElement('span')
				holder.setAttribute('data-reader-image', '')
				const props = $state({
					labels: value.labels,
					view: value.imageViews[source],
					alt: image.getAttribute('alt') ?? '',
					onerror: (url: string) => {
						const id = current.imageViews[source]?.id
						if (id) current.onimageerror?.(id, url)
					},
					onretry: () => {
						const id = current.imageViews[source]?.id
						if (id) current.onretryimage?.(id)
					}
				})
				image.replaceWith(holder)
				images.push({
					url: source,
					props,
					component: mount(ArticleImage, { target: holder, props })
				})
			}
		}

		update(input)
		return {
			update,
			destroy: () => {
				try {
					current.onrelease?.()
					releaseSyntax?.()
					clearImages()
					node.removeEventListener('click', link)
					previous = undefined
				} finally {
					node.replaceChildren()
					releaseBook?.()
					releaseBook = undefined
				}
			}
		}
	}
</script>

<div
	class="reader"
	data-syntax-theme="github"
	use:render={{
		labels,
		asset,
		book,
		imageViews,
		onretryimage,
		onimageerror,
		text,
		sourceUrl,
		onready,
		onrelease,
		onlink
	}}
></div>

<style>
	.reader {
		color-scheme: inherit;
		font-family: var(--reader-font, Georgia, serif);
		font-size: var(--reader-size, 20px);
		line-height: var(--reader-spacing, 1.6);
		max-width: var(--reader-width, 65%);
		margin-inline: auto;
		overflow-wrap: anywhere;
	}

	.reader:global(.plain) {
		white-space: pre-wrap;
	}

	.reader :global(pre) {
		white-space: pre-wrap;
	}

	.reader :global(svg) {
		max-width: 100%;
		height: auto;
	}

	.reader :global(table) {
		display: block;
		max-width: 100%;
		overflow-x: auto;
		border-collapse: collapse;
	}

	.reader :global(th),
	.reader :global(td) {
		border: 1px solid currentColor;
		padding: 0.4rem;
		text-align: start;
	}

	.reader :global(blockquote) {
		border-inline-start: 2px solid currentColor;
		padding-inline-start: 1rem;
		margin-inline: 0;
	}

	.reader :global([id]) {
		scroll-margin-block: 1rem;
	}
</style>
