<script lang="ts">
	import type { CropCorner } from './machine.js'
	import CropperHandle from './CropperHandle.svelte'

	let {
		labels,
		onpointerdown,
		onkeydown
	}: {
		labels: import('#lib/localization/cropper.js').CropperLabels
		onpointerdown: (event: PointerEvent, corner: CropCorner) => void
		onkeydown: (event: KeyboardEvent, corner: CropCorner) => void
	} = $props()
</script>

<CropperHandle
	corner="topLeft"
	label={labels.cropResizeTopLeft}
	style="top:0;left:0;transform:translate(-50%,-50%);cursor:nwse-resize"
	{onpointerdown}
	{onkeydown}
/>
<CropperHandle
	corner="topRight"
	label={labels.cropResizeTopRight}
	style="top:0;right:0;transform:translate(50%,-50%);cursor:nesw-resize"
	{onpointerdown}
	{onkeydown}
/>
<CropperHandle
	corner="bottomLeft"
	label={labels.cropResizeBottomLeft}
	style="bottom:0;left:0;transform:translate(-50%,50%);cursor:nesw-resize"
	{onpointerdown}
	{onkeydown}
/>
<CropperHandle
	corner="bottomRight"
	label={labels.cropResizeBottomRight}
	style="right:0;bottom:0;transform:translate(50%,50%);cursor:nwse-resize"
	{onpointerdown}
	{onkeydown}
/>
