import type { FinanceControlLabels } from '../contracts/worker-control-labels.js'
import { m } from '../paraglide/messages.js'

export function cropperLabels(): CropperLabels {
	return {
		cropInstruction: m['profile.crop_instruction'](),
		image: m['nouns.image']({ count: 1 }),
		cropReposition: m['profile.crop_reposition'](),
		cropFailed: m['profile.crop_failed'](),
		cancel: m['actions.cancel'](),
		cropApply: m['profile.crop_apply'](),
		cropResizeTopLeft: m['profile.crop_resize_top_left'](),
		cropResizeTopRight: m['profile.crop_resize_top_right'](),
		cropResizeBottomLeft: m['profile.crop_resize_bottom_left'](),
		cropResizeBottomRight: m['profile.crop_resize_bottom_right']()
	}
}
export type CropperLabels = FinanceControlLabels['cropper']
