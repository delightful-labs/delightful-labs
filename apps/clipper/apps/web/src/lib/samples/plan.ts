import { newDocument } from '../capture/document-schema.js'
import { faker } from '@faker-js/faker/locale/en'
import { articleId } from '../capture/source.js'
import { captureDocumentSchema } from '../capture/capture-document-schema.js'
import { articleStatuses } from '../capture/organization.js'
import { tagKey, tagNameSchema } from '../capture/tags.js'
import { prepareSave } from '../storage/prepare.js'
export const FAKE_ARTICLE_COUNT = 24
/** Payload construction only, matching Finance's English locale and stable scoped identities. */
export async function prepareFakeData(libraryId: string) {
	const tags = Array.from({ length: 3 }, () => tagNameSchema.parse(faker.word.noun()))
	return Promise.all(
		Array.from({ length: FAKE_ARTICLE_COUNT }, async (_, index) => {
			const url = `https://example.invalid/clipper-samples/v1/${index}`
			const [id, operationId, tagId] = await Promise.all(
				['', '/snapshot', '/tag'].map((suffix) => articleId(libraryId, url + suffix))
			)
			if (!id || !operationId || !tagId) throw new Error('Missing sample identity')
			const title = faker.lorem.sentence({ min: 4, max: 9 })
			const text = faker.lorem.paragraphs(5)
			const content = await prepareSave(libraryId, {
				operationId,
				documentId: id,
				title,
				text,
				bytes: new TextEncoder().encode(text),
				mediaType: 'text/plain',
				source: {
					submittedUrl: url,
					finalUrl: url,
					provenance: JSON.stringify({ source: 'fake-data', version: 1 })
				}
			})
			const parent = { libraryId, documentId: id, parents: '[]' }
			const name = tags[index % tags.length]
			const status = articleStatuses[index % articleStatuses.length]
			if (!name || !status) throw new Error('Missing sample classification')
			const article = captureDocumentSchema.parse({
				...newDocument(id, libraryId, url),
				status: index % 10 === 9 ? 'trashed' : status,
				...(index % 10 === 9 ? { previousStatus: status } : {}),
				favorite: index % 4 === 0,
				createdAt: new Date(),
				libraryId,
				attachment: content.attachment,
				operationId,
				failure: null
			})
			return {
				content,
				article,
				tag: { id: tagId, ...parent, key: tagKey(name), name, assigned: true }
			}
		})
	)
}
export type FakeDataPlan = Awaited<ReturnType<typeof prepareFakeData>>
