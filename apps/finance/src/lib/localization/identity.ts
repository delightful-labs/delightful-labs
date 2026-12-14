import { m } from '../paraglide/messages.js'
import { createSharingLabels } from 'delightful-local-first/workspace/sharing/messages'
import type { WorkerSharingLabels } from '../contracts/worker-sharing.js'
import type { WorkerProfileForms } from '../contracts/worker-forms.js'

export function profileControlText(): WorkerProfileForms['labels'] {
	return {
		name: {
			profile: m['nouns.profile']({ count: 1 }),
			description: m['profile.name_description'](),
			displayName: m['labels.display_name'](),
			save: m['actions.save']()
		},
		avatar: {
			formats: m['images.formats'](),
			maxSize: m['images.max_file_size'](),
			resize: m['images.avatar_resize'](),
			avatar: m['nouns.avatar']({ count: 1 }),
			select: m['actions.select_subject']({ subject: m['nouns.image']({ count: 1 }) }),
			details: m['labels.subject_details']({ subject: m['nouns.avatar']({ count: 1 }) }),
			close: m['actions.close'](),
			remove: m['actions.remove_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
			clear: m['actions.clear_selected_subject']({ subject: m['nouns.image']({ count: 1 }) }),
			edit: m['actions.edit_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
			invalid: m['forms.validation_error'](),
			save: m['actions.save_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
			cropTitle: m['images.crop_avatar_title']()
		}
	}
}
export function sharingControlText(name: string | undefined): WorkerSharingLabels {
	const heading = name ?? m['nouns.account']({ count: 1 })
	return {
		heading,
		...createSharingLabels('en', {
			resource: heading,
			status: m['labels.status_subject']({ subject: m['nouns.permission']({ count: 1 }) }),
			workspace: m['nouns.workspace']({ count: 1 }),
			settings: m['labels.subject_settings']({ subject: m['nouns.account']({ count: 1 }) })
		}),
		removeAccess: m['actions.remove_subject']({
			subject: m['nouns.permission']({ count: 1 })
		}),
		signIn: m['login.atproto_sign_in']()
	}
}
