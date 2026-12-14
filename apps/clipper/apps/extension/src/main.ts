import { mount } from 'svelte'
import 'delightful-ui/theme.css'
import App from './App.svelte'
import { t, action } from '@delightful-clipper/web/localization'
const target = document.getElementById('app')
if (!target) throw new Error('Extension mount target missing')
mount(App, {
	target,
	props: {
		title: t('app.title'),
		openLibrary: action('open', 'library'),
		reloadLabel: action('reload', 'page')
	}
})
