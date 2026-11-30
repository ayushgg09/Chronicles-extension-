/**
 * Chronicle frontend entry point — loaded in the browser by Lumiverse.
 *
 * Mounts:
 *   - Chronicle's drawer tab and floating widgets (State Tracker + Lore & World)
 *   - State Tracker cards under assistant messages
 *
 * Zero Character Editor tabs, zero CYOA choice buttons, zero narrator rulebook UI.
 */

import type { SpindleFrontendContext, SpindleFrontendTeardown } from 'lumiverse-spindle-types'

import { Bridge } from './frontend/bridge.js'
import { createLayout, layoutForOneWindow } from './frontend/layout.js'
import { mountMessageCards } from './frontend/message-cards.js'
import { isMobileViewportOrDevice } from './frontend/mobile.js'
import { mountPanel, PANEL_CSS } from './frontend/panel.js'
import type { PrefsResult } from './protocol.js'

export function setup(ctx: SpindleFrontendContext): SpindleFrontendTeardown {
    const removeStyle = ctx.dom.addStyle(PANEL_CSS)
    const bridge = new Bridge(ctx)

    const panel = createLayout({
        registerTab: (options) => ctx.ui.registerDrawerTab(options),
        createWidget: ({ title, width, height, initialPosition, chromeless }) =>
            ctx.ui.createFloatWidget({
                width,
                height,
                initialPosition,
                snapToEdge: true,
                tooltip: title,
                ...(chromeless ? { chromeless: true } : {}),
            }),
        mount: (root, slots) => mountPanel(root, bridge, ctx, slots),
        readLayout: () =>
            bridge.request<PrefsResult>('prefs.get', {}).then((result) => ({
                layout: layoutForOneWindow(result.prefs?.oneWindow, isMobileViewportOrDevice(window)),
                positions: result.prefs?.widgetPositions ?? {},
                sizes: result.prefs?.widgetSizes ?? {},
                minimized: result.prefs?.widgetMinimized ?? {},
                mobileWidget: result.prefs?.mobileWidget !== false,
            })),
        savePositions: (widgetPositions) => {
            bridge.request<PrefsResult>('prefs.patch', { patch: { widgetPositions } }).catch(() => undefined)
        },
        saveSizes: (widgetSizes) => {
            bridge.request<PrefsResult>('prefs.patch', { patch: { widgetSizes } }).catch(() => undefined)
        },
        saveMinimized: (widgetMinimized) => {
            bridge.request<PrefsResult>('prefs.patch', { patch: { widgetMinimized } }).catch(() => undefined)
        },
        onLayoutChange: (handler) =>
            bridge.on((event) => {
                if (event.name !== 'prefs.changed') return
                const prefs = (event.data as { prefs?: { oneWindow?: unknown } } | undefined)?.prefs
                if (prefs && prefs.oneWindow !== undefined) {
                    handler(layoutForOneWindow(prefs.oneWindow, isMobileViewportOrDevice(window)))
                }
            }),
        isMobile: () => isMobileViewportOrDevice(window),
        viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    })

    const messageCards = mountMessageCards(bridge, ctx)

    const unsubscribe = ['CHAT_SWITCHED', 'CHAT_CHANGED'].map((event) =>
        ctx.events.on(event, () => {
            panel.refreshTracker()
        }),
    )

    ctx.ready()

    return () => {
        for (const off of unsubscribe) off()
        messageCards.destroy()
        panel.destroy()
        bridge.dispose()
        removeStyle()
        ctx.dom.cleanup()
    }
}
