import { afterEach, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { savedBookContent } from './content.js'
import { bookContentFixture } from './fixtures.test-support.js'

const content = bookContentFixture()
const windows: JSDOM[] = []
afterEach(() => {
	for (const window of windows.splice(0)) window.window.close()
	vi.restoreAllMocks()
})
function document() {
	const dom = new JSDOM('<main><button id="account">Account</button></main>')
	windows.push(dom)
	return dom.window.document
}

it('re-sanitizes persisted book markup without live remote resources or named-control collisions', () => {
	const doc = document()
	const lease = savedBookContent(
		{
			...content,
			chapter: {
				...content.chapter,
				html: '<h2 id="epub-start">Chapter</h2><p id="account" style="background:url(https://spy.example)">Body</p><script>alert(1)</script><iframe src="https://spy.example"></iframe><svg><image href="https://spy.example"/></svg><form><input name="account"></form><img src="https://spy.example" srcset="https://spy.example 2x" onerror="alert(1)"><a href="javascript:alert(1)">Bad</a>',
				fragments: { start: 'epub-start' }
			}
		},
		doc
	)
	try {
		expect(
			lease.fragment.querySelector('script,iframe,svg,form,input,[src],[srcset],[onerror],[style]')
		).toBeNull()
		expect(lease.fragment.querySelector('a')?.hasAttribute('href')).toBe(false)
		expect(
			[...lease.fragment.querySelectorAll('[id]')].every((node) =>
				node.id.startsWith('clipper-book-')
			)
		).toBe(true)
		doc.querySelector('main')?.append(lease.fragment)
		expect(doc.getElementById('account')?.tagName).toBe('BUTTON')
		expect(doc.getElementById(lease.fragments.get('start') ?? '')?.textContent).toBe('Chapter')
	} finally {
		lease.release()
	}
})

it('keeps chapter links on this book route and preserves Unicode fragment targets', () => {
	const lease = savedBookContent(
		{
			...content,
			chapter: {
				...content.chapter,
				html: '<a data-epub-target="OPS/chapter.xhtml" data-epub-fragment="epub-café" href="#epub-café">Next</a><a href="https://example.com/original">Original</a><a href="mailto:reader@example.com">Email</a>'
			}
		},
		document()
	)
	try {
		const links = lease.fragment.querySelectorAll('a')
		const url = new URL(links[0]?.getAttribute('href') ?? '', 'https://clipper.invalid')
		expect(url.pathname).toBe(`/books/${content.book.id}`)
		expect(url.searchParams.get('chapter')).toBe('OPS/chapter.xhtml')
		expect(decodeURIComponent(url.hash.slice(1))).toBe('café')
		expect(links[1]?.getAttribute('rel')).toBe('noreferrer')
		expect(links[1]?.hasAttribute('data-sveltekit-reload')).toBe(true)
		expect(links[2]?.getAttribute('href')).toBe('mailto:reader@example.com')
	} finally {
		lease.release()
	}
})

it('shares one native Blob URL per image path and releases it exactly once', () => {
	const path = content.resources[0]?.path
	if (!path) throw new Error('Missing image fixture')
	const create = vi.spyOn(URL, 'createObjectURL'),
		revoke = vi.spyOn(URL, 'revokeObjectURL')
	const lease = savedBookContent(
		{
			...content,
			chapter: {
				...content.chapter,
				html: `<img alt="First" data-epub-resource="${path}"><img alt="Again" data-epub-resource="${path}">`
			}
		},
		document()
	)
	expect(create).toHaveBeenCalledOnce()
	const urls = [...lease.fragment.querySelectorAll('img')].map((image) => image.getAttribute('src'))
	expect(urls[0]).toMatch(/^blob:/u)
	expect(urls[1]).toBe(urls[0])
	lease.release()
	lease.release()
	expect(revoke).toHaveBeenCalledExactlyOnceWith(urls[0])
})
