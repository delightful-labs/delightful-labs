<script lang="ts">
	import Shared from 'delightful-local-first/profile/avatar-form'
	import type { ComponentProps } from 'svelte'
	import { avatarMimeType, profileAvatarFormSchema } from '#lib/validation/identity.js'
	import PhotoCropper from '../photo-cropper/PhotoCropper.svelte'
	let {
		cropperLabels,
		...props
	}: Omit<ComponentProps<typeof Shared>, 'validateFile' | 'accept' | 'cropper'> & {
		cropperLabels: import('#lib/localization/cropper.js').CropperLabels
	} = $props()
</script>

<Shared
	{...props}
	validateFile={(file) => profileAvatarFormSchema.safeParse({ action: 'upload', file }).success}
	accept={avatarMimeType.options.join(',')}
>
	{#snippet cropper(file, oncomplete, oncancel)}<PhotoCropper
			labels={cropperLabels}
			{file}
			mask="circle"
			{oncomplete}
			{oncancel}
		/>{/snippet}
</Shared>
