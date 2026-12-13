/**
 * Aqua client plugin body: the toggleable glassmorphism skin. Owns the durable
 * enable flag (localStorage), applies/retracts the theme layer through
 * {@link AquaLayer}, and registers three settings surfaces:
 * - the master on/off card as a Settings section page (`settings.section`,
 *   same shape as the other plugin cards);
 * - a compact enable toggle into the General section (`settings.general.item`,
 *   order 11.4, right under the built-in 字号大小 row which sits at 11);
 * - every glass knob into the General section's Appearance row area
 *   (`settings.general.item`, order 11.5, directly under the enable toggle).
 *
 * The fractional orders are deliberate: the host general section sorts by
 * `priority` then `order` (both numeric, stable), with 外观 = 10、字号大小 = 11
 * and other entries at 12+, so 11.4/11.5 lands the glass switch exactly under
 * 字号大小 without colliding with any built-in row.
 * One click on the master switch returns the stock UI (every layer is an
 * effect, disposed on flip).
 */
// dsh 0.1.5 移除 @deepseek-ai/dsh-client-runtime；客户端 Context 即 Cordis 的 Context。
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { BoundActions } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls the `plugins.tab` SlotMap merge (from plugin-manager).
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
// Type-only: pulls the `settings.general.item` SlotMap merge.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { AquaPluginCard, type AquaPluginCardInjected } from './AquaPluginCard.tsx'
import { AquaAppearanceRow, type AquaAppearanceRowInjected } from './AquaAppearanceRow.tsx'
import { AquaEnableRow, type AquaEnableRowInjected } from './AquaEnableRow.tsx'
import { createAquaRowStore, type AquaSettingsPayload } from './settings-store.ts'
import { en, NS, zh } from './locales.ts'
import { AquaLayer } from './theme-layer.ts'
// Side-effect imports: the theme-layer stylesheet (unloaded with the plugin)
// and the self-hosted Space Grotesk @font-face (no shell dependency).
import './aqua.module.css'
import './fonts.module.css'

/** Required services: theme override stack plus the settings-card surfaces. */
export const inject = ['theme', 'slots', 'locale']

/**
 * Client plugin body.
 * @param ctx - client cordis context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-aqua: settings dictionaries')

  // The layer owns its lifecycle: enable flag, token stack, and CSS attribute
  // are all effects released on disable/dispose.
  const layer = new AquaLayer(ctx)

  // Two store mirrors of the same layer state: one for the Plugins card
  // (master switch) and one for the General section's Appearance row (knobs).
  const pluginStore = createAquaRowStore()
  const appearanceStore = createAquaRowStore()
  let pluginBound: BoundActions<typeof pluginStore> | undefined
  let appearanceBound: BoundActions<typeof appearanceStore> | undefined
  let revision = 0
  const payload = (): AquaSettingsPayload => {
    const s = layer.getSettings()
    return {
      enabled: layer.getEnabled(),
      mode: s.mode,
      blur: s.blur,
      frost: s.frost,
      fluidHue: s.fluidHue,
      bgBrightness: s.bgBrightness,
      dark: layer.getDark(),
      background: s.background,
      wallpaper: s.wallpaper,
      wallpaperBlur: s.wallpaperBlur,
      wallpaperFrost: s.wallpaperFrost,
    }
  }
  const sync = (): void => {
    const next = payload()
    pluginBound?.sync(next, revision)
    appearanceBound?.sync(next, revision)
    revision += 1
  }
  // The Appearance switch flips the brightness knob's half-range; re-sync
  // both stores so the row re-renders with the new range.
  ctx.effect(() => ctx.on('theme/change', () => { sync() }), 'ui-aqua: appearance scheme sync')

  const pluginInjected = (actions: BoundActions<typeof pluginStore>): AquaPluginCardInjected => {
    pluginBound = actions
    // Re-sync from the layer so no flip is lost between registration and
    // first render (the store's revision guard drops stale duplicates).
    sync()
    return {
      setEnabled: (enabled) => {
        layer.setEnabled(enabled)
        sync()
      },
    }
  }
  const appearanceInjected = (actions: BoundActions<typeof appearanceStore>): AquaAppearanceRowInjected => {
    appearanceBound = actions
    sync()
    return {
      setMode: (mode) => {
        layer.setMode(mode)
        sync()
      },
      setBlur: (blur) => {
        layer.setBlur(blur)
        sync()
      },
      setFrost: (frost) => {
        layer.setFrost(frost)
        sync()
      },
      setFluidHue: (fluidHue) => {
        layer.setFluidHue(fluidHue)
        sync()
      },
      setBgBrightness: (bgBrightness) => {
        layer.setBgBrightness(bgBrightness)
        sync()
      },
      setBackground: (background) => {
        layer.setBackground(background)
        sync()
      },
      setWallpaper: (wallpaper) => {
        layer.setWallpaper(wallpaper)
        sync()
      },
      setWallpaperBlur: (wallpaperBlur) => {
        layer.setWallpaperBlur(wallpaperBlur)
        sync()
      },
      setWallpaperFrost: (wallpaperFrost) => {
        layer.setWallpaperFrost(wallpaperFrost)
        sync()
      },
    }
  }
  const enableInjected = (actions: BoundActions<typeof appearanceStore>): AquaEnableRowInjected => {
    appearanceBound = actions
    sync()
    return {
      setEnabled: (enabled) => {
        layer.setEnabled(enabled)
        sync()
      },
    }
  }

  // Master switch card: mountable on either surface (flip CARD_SURFACE to restore
  // the Settings-sidebar entry).
  //   'plugins.tab'      → Plugins-page tab row (default; the slot the official
  //                        Discover/market tab uses; order 100 places it after 插件市场)
  //   'settings.section' → Settings dialog sidebar entry (old behavior; order 5)
  // History: 0.2.0 removed `settings.plugin.item`; 0.2.2-rc.3 removed the
  // short-lived `settings.plugins.tab` slot together with its package
  // (upgrade guide settings-section-plugins-page); the interim replacement
  // `settings.section` crowded the Settings sidebar (observed on 0.3.0-rc.1).
  // Tab/section label: bind t at registration time (same pattern as dsh-sync)
  // with a zh fallback when binding is unavailable.
  const CARD_SURFACE: 'plugins.tab' | 'settings.section' = 'plugins.tab'
  const surface = CARD_SURFACE === 'settings.section' ? 'settings.section' : 'plugins.tab'
  const sectionT = (ctx.locale as { bind?: (ns: string) => (key: string) => string }).bind?.(NS) ?? null
  ctx.slots.inject(surface, () => ctx.slots.register({
    name: surface,
    id: 'aqua',
    ...(surface === 'plugins.tab' ? { order: 100 } : { order: 5, key: NS }),
    store: pluginStore,
    locale: NS,
    label: sectionT === null ? () => zh['aqua.title'] : () => sectionT('aqua.title'),
    inject: pluginInjected,
  }, AquaPluginCard))

  // Enable toggle row in the General section: right under 字号大小 (11).
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'aqua-enable',
    order: 11.4,
    store: appearanceStore,
    locale: NS,
    inject: enableInjected,
  }, AquaEnableRow))

  // Glass knobs row in the General section, directly under the enable toggle.
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'aqua',
    order: 11.5,
    store: appearanceStore,
    locale: NS,
    inject: appearanceInjected,
  }, AquaAppearanceRow))
}
