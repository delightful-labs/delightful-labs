import {
	limitsSchema,
	publicationSchema,
	type EpubLimits,
	type EpubPublication
} from 'delightful-epub'
import { preparedBookSchema } from 'delightful-epub/contracts'

const limits: EpubLimits = limitsSchema.parse({})
const admitPublication = (input: unknown): EpubPublication => publicationSchema.parse(input)
void limits
void admitPublication
void preparedBookSchema
