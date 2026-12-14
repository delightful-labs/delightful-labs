<script lang="ts">
	import { t, action, noun } from '../localization/index.js'
	import { untrack } from 'svelte'
	import { MediaQuery } from 'svelte/reactivity'
	import { page } from '$app/state'
	import {
		Button,
		Drawer,
		Heading,
		Icon,
		Navigation,
		NavigationLink,
		StatusMessage
	} from 'delightful-ui'
	import CloseIcon from 'tdesign-icons-svg/src/close.svg?component'
	import MenuIcon from 'tdesign-icons-svg/src/menu.svg?component'
	import { getAccountSettings } from '../runtime/account-settings.js'
	import ConnectionStatus from './ConnectionStatus.svelte'

	let { focused = false, open }: { focused?: boolean; open?: boolean } = $props()
	const settings = getAccountSettings()

	let drawer: ReturnType<typeof Drawer> | undefined = $state()
	let trigger: ReturnType<typeof Button> | undefined = $state()
	const viewport = new MediaQuery('(max-width: 48rem)', false)
	const mobile = $derived(viewport.current)
	const drawerOpen = $derived(drawer?.isOpen() ?? false)
	const modal = $derived(mobile && drawerOpen && !focused)

	export function getControl() {
		return accountControl
	}

	export function isModal() {
		return modal
	}

	$effect(() => {
		const shouldOpen = open ?? !mobile
		const panel = drawer
		// Apply caller or viewport defaults without observing manual toggles.
		untrack(() => {
			if (!shouldOpen) panel?.close()
			else if (!panel?.isOpen()) panel?.toggle()
		})
	})
</script>

{#snippet accountControl()}
	{#if !focused}
		<Button
			bind:this={trigger}
			type="button"
			aria-label={drawerOpen ? action('close', 'account') : action('show', 'account')}
			aria-controls={drawer?.getId()}
			aria-expanded={drawerOpen}
			onclick={() => drawer?.toggle()}
			appearance="flat"
		>
			<Icon icon={drawerOpen ? CloseIcon : MenuIcon} width="24" height="24" />
		</Button>
	{/if}
{/snippet}

<Drawer
	bind:this={drawer}
	hidden={focused}
	class="account-drawer"
	heading={noun('account')}
	headingHidden
	showCloseButton={false}
	closeLabel={action('close', 'account')}
	onopenchange={(open) => {
		if (!open) trigger?.focus({ preventScroll: true })
	}}
>
	<div class="sidebar-content">
		<div class="drawer-brand">
			<Heading level="h2" size="lg"><a href="/">{t('app.title')}</a></Heading>
		</div>
		<Navigation label={t('library.heading')}>
			<li>
				<NavigationLink
					href="/"
					aria-current={page.url.pathname === '/' ? 'page' : undefined}
					onclick={() => {
						if (mobile) drawer?.close()
					}}>{t('library.all_articles')}</NavigationLink
				>
			</li>
			<li>
				<NavigationLink
					href="/account"
					aria-current={page.url.pathname === '/account' ? 'page' : undefined}
					onclick={() => {
						if (mobile) drawer?.close()
					}}>{noun('account')}</NavigationLink
				>
			</li>
		</Navigation>
		<div class="account-panel">
			{#if settings.accountMessage?.text}<StatusMessage {...settings.accountMessage} />{/if}
			<ConnectionStatus message={settings.connectionMessage} />
		</div>
	</div>
</Drawer>
{#if modal}
	<button
		class="drawer-dismiss"
		type="button"
		aria-label={action('close', 'account')}
		onclick={() => drawer?.close()}
	></button>
{/if}

<style>
	:global(.account-drawer) {
		--dui-drawer-width: 20rem;
		--dui-drawer-panel-border-inline-end: var(
				--dui-dialog-border-width,
				var(--dui-border-width, 2px)
			)
			solid var(--dui-dialog-border-color, var(--dui-color-foreground, currentColor));
	}

	.sidebar-content {
		display: grid;
		gap: var(--dui-space-md);
	}
	.account-panel {
		margin-block-start: auto;
	}
	.drawer-dismiss {
		position: absolute;
		inset-block: 0;
		inset-inline-end: 0;
		inline-size: 3.5rem;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		z-index: 2;
	}
	@media (max-width: 48rem) {
		:global(.account-drawer) {
			--dui-drawer-width: calc(100vw - 3.5rem);
			grid-area: 1 / 1;
			z-index: 1;
		}
	}
</style>
