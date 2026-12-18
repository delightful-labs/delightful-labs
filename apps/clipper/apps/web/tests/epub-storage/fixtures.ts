import { z } from 'zod'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { preparedBookSchema } from 'delightful-epub/contracts'
import { prepareEpubStorage } from '../../src/lib/epub/storage.js'

const corpus = fileURLToPath(
	new URL('../../../../test-results/epub-package-browser/books/', import.meta.url)
)
export async function draftFor(libraryId: string, name = 'epubjs-alice') {
	const data: unknown = JSON.parse(await readFile(join(corpus, `${name}.json`), 'utf8'))
	// Decode only the fixture's byte transport; the production schema admits the entire result.
	const transported = preparedBookSchema
		.omit({ resources: true })
		.extend({
			resources: z.array(
				preparedBookSchema.shape.resources.element
					.omit({ bytes: true })
					.extend({ bytes: z.array(z.number().int().min(0).max(255)) })
			)
		})
		.parse(data)
	const prepared = preparedBookSchema.parse({
		...transported,
		resources: transported.resources.map((resource) => ({
			...resource,
			bytes: new Uint8Array(resource.bytes)
		}))
	})
	const archive = new Uint8Array(await readFile(join(corpus, `${name}.epub`)))
	return prepareEpubStorage(libraryId, archive, prepared)
}
