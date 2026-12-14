import { m } from '../../paraglide/messages.js'
import { createFinanceFormFeedback, financeFormReasonText } from '../forms/localization.js'
import { createProfileFormOptions as createSharedProfile } from 'delightful-local-first/profile/workflow'
export {
	profileScope,
	sameProfileScope,
	createProfileAvailability,
	selectProfileAvailability
} from 'delightful-local-first/profile/workflow'
import type { ProfileObservation } from '#lib/contracts/profile-contract.js'
import { imageProcessingMachine } from '../images/image-processing.js'
import {
	profileNameFormSchema,
	profileAvatarFormSchema,
	profileAvatarValuesSchema,
	avatarMimeType
} from '#lib/validation/identity.js'
import type { z } from 'zod'
export function createProfileFormOptions(deps: {
	binding: object
	observe: () => ProfileObservation
	saveName: (id: string, user: string, name: string | null) => Promise<unknown>
	saveAvatar: (
		id: string,
		user: string,
		values: z.output<typeof profileAvatarValuesSchema>
	) => Promise<unknown>
}) {
	const forms = createSharedProfile({
		...deps,
		saveSettlement: 'locallyPersisted',
		nameSchema: profileNameFormSchema,
		avatarSchema: profileAvatarFormSchema,
		avatarValuesSchema: profileAvatarValuesSchema,
		mimeType: (value) => avatarMimeType.safeParse(value).data ?? 'image/png',
		processImage: imageProcessingMachine,
		validateBytes: ({ bytes, mimeType }) =>
			profileAvatarValuesSchema.safeParse({ avatarData: bytes, avatarMimeType: mimeType })
	})
	return {
		name: {
			...forms.name,
			feedback: createFinanceFormFeedback({
				subject: () => m['nouns.profile']({ count: 1 }),
				reasonText: financeFormReasonText,
				invalidMessages: () => [m['profile.name_invalid']()],
				successMessage: () =>
					m['status.saved_subject_name']({
						subject: m['nouns.profile']({ count: 1 }),
						name: m['labels.display_name']()
					})
			})
		},
		avatar: {
			...forms.avatar,
			feedback: createFinanceFormFeedback({
				subject: () => m['nouns.profile']({ count: 1 }),
				reasonText: financeFormReasonText,
				invalidMessages: () => [m['forms.validation_error']()],
				successMessage: () =>
					m['status.saved_subject']({ subject: m['nouns.avatar']({ count: 1 }) })
			})
		}
	}
}
