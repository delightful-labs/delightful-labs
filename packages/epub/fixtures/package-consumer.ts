import {
	limitsSchema,
	publicationSchema,
	type EpubLimits,
	type EpubPublication
} from 'delightful-epub'
import { preparedBookSchema } from 'delightful-epub/contracts'
import { preparedChapterResourcePaths } from 'delightful-epub/prepared'

const limits: EpubLimits = limitsSchema.parse({})
const admitPublication = (input: unknown): EpubPublication => publicationSchema.parse(input)
void limits
void admitPublication
void preparedBookSchema
void preparedChapterResourcePaths
