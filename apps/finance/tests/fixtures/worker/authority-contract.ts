import { z } from 'zod'
import { ORGANIZATION_ROLE } from '../../../src/lib/domain/organization-role.js'
import { ACCOUNT_ACCESS } from '../../../src/lib/domain/account-access.js'
import {
	accountGrantAccessSchema,
	accountSharingBundleSchema
} from '../../../src/lib/validation/accounts.js'

const membership = z.strictObject({
	organizationId: z.uuid(),
	userId: z.uuid(),
	profileId: z.uuid().nullable().optional(),
	role: z.enum(ORGANIZATION_ROLE),
	accountAccessMode: z.enum(ACCOUNT_ACCESS)
})
const grant = z.strictObject({
	organizationId: z.uuid(),
	userId: z.uuid(),
	accountId: z.uuid(),
	access: accountGrantAccessSchema,
	canDelete: z.boolean(),
	membershipId: z.uuid().nullable().optional(),
	sharingBundle: accountSharingBundleSchema.nullable().optional()
})
/** Explicit precondition commands only. Tests still attempt protected domain writes through their native client. */
export const authorityFixtureCommand = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('session'), name: z.string().min(1).max(80) }),
	z.strictObject({ kind: z.literal('member'), data: membership }),
	z.strictObject({ kind: z.literal('grant'), data: grant }),
	z.strictObject({
		kind: z.literal('changeMember'),
		id: z.uuid(),
		data: membership.pick({ role: true, accountAccessMode: true, profileId: true }).partial()
	}),
	z.strictObject({ kind: z.literal('deleteMember'), id: z.uuid() })
])
export const authorityFixtureReceipt = z.strictObject({ id: z.uuid() })
export type AuthorityFixtureCommand = z.input<typeof authorityFixtureCommand>
