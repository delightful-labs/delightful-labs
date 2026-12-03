import { bookChapterPayloadSchema } from './reader-contracts.js'

/** Prepared DOM fixture only; real archives/native reads have separate qualification. */
export function bookContentFixture() {
	return bookChapterPayloadSchema.parse({
		book: {
			id: '11111111-1234-4567-8910-111111111111',
			epub: {
				id: '22222222-1234-4567-8910-222222222222',
				archiveHash: '0'.repeat(64),
				sourceBytes: 1,
				metadata: {
					title: 'Reader book',
					creator: 'Fixture author',
					language: 'en',
					identifier: '',
					direction: 'ltr'
				},
				spine: [{ path: 'chapter.xhtml', index: 0, linear: true }],
				navigation: [],
				preparationVersion: 'structural-1'
			}
		},
		chapter: {
			id: '33333333-1234-4567-8910-333333333333',
			path: 'chapter.xhtml',
			index: 0,
			linear: true,
			preparationVersion: 'structural-1',
			html: '<h2 id="epub-start">Reader text</h2><img alt="Pixel" data-epub-resource="images/pixel.png">',
			text: 'Reader text',
			textHash: '9658720097a7044bb5ae1a2fb21d7d341ebdce4684be3c831427f75476c6cc73',
			fragments: { start: 'epub-start' }
		},
		resources: [
			{
				path: 'images/pixel.png',
				mediaType: 'image/png',
				bytes: Uint8Array.from(
					atob(
						'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC'
					),
					(character) => character.charCodeAt(0)
				)
			}
		]
	})
}
