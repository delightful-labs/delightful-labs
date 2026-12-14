import type { FinanceControlLabels } from '../contracts/worker-control-labels.js'
import { m } from '../paraglide/messages.js'

export function editorLabels(): EditorLabels {
	return {
		cropMode: m['image_editor.crop_mode'](),
		rectangle: m['image_editor.rectangle'](),
		perspective: m['image_editor.perspective'](),
		square: m['image_editor.square'](),
		blackWhite: m['image_editor.black_white'](),
		contrast: m['image_editor.contrast'](),
		reset: m['image_editor.reset'](),
		edit: m['image_editor.edit'](),
		preview: m['image_editor.preview'](),
		cancel: m['image_editor.cancel'](),
		applyChanges: m['image_editor.apply_changes'](),
		resizeTopLeft: m['image_editor.resize_top_left'](),
		resizeTopRight: m['image_editor.resize_top_right'](),
		resizeBottomRight: m['image_editor.resize_bottom_right'](),
		resizeBottomLeft: m['image_editor.resize_bottom_left'](),
		instructions: m['image_editor.instructions'](),
		image: m['image_editor.image'](),
		reposition: m['image_editor.reposition']()
	}
}
export type EditorLabels = FinanceControlLabels['imageEditor']
