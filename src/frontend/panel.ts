/**
 * Chronicle Settings Drawer Panel.
 *
 * Houses only the six clean Chronicle categories:
 *   - General & appearance (per-chat toggle, widget layout, theme, display groups, cartridge export/import)
 *   - Connections & models (State Tracker & Wizard, Lorebook Agent & World Progression, Pass output length)
 *   - Wizard & custom systems (Game System Wizard with all advanced options, Saved systems, Custom fields)
 *   - State Tracker (Tracker prompt, time formats, Tracker modules & card order, Advanced tracker dials)
 *   - Lorebook Agent (Agent prompts, Agent modules, Custom tags, Character [CORE] sections, Pass/Cleanup/Lorebook dials)
 *   - World Progression (Report prompt, Location rotation, Timing & narrative input, Report consolidation)
 */

import { SETTINGS_SCHEMA, type SettingsBag } from '../settings/schema.js'
import { bindSettings, type BoundSettings } from './binder.js'
import { CATEGORIES_CSS, createSettingsCategories, createSettingsSearch } from './categories.js'
import { CARDS_CSS } from './category-copy.js'
import { createConnectionsCategory } from './connections-category.js'
import { createDisplayGroupsCard, DISPLAY_GROUPS_CARD_CSS } from './display-groups-card.js'
import { DISPLAY_GROUP_CSS, readDisplayGroups } from '../tracker/display-groups.js'
import { FONT_SIZE_CSS, applyFontSizes, readFontSize, sizeRoot } from './font-sizes.js'
import { HELP_TIP_CSS } from './help-tip.js'
import { ICONS_CSS } from './icons.js'
import { PREF_DIALS_CSS, PREF_DIAL_GROUPS, createPrefDials } from './pref-dials.js'
import { RECORDS_FOLD_CSS } from './campaign-records.js'
import { TERMINAL_FOLD_CSS } from './terminal-fold.js'
import { THEME_CSS, applyTheme, readThemeId, themeOptions } from './themes.js'
import { BAR_ANIMATION_CSS, RECOLOR_CSS } from './bar-animation.js'
import { DAY_NIGHT_CSS } from './day-night.js'
import { TAB_MODE_CSS } from '../tracker/tab-mode.js'
import { mountTrackerPanel, type TrackerPanel, type TrackerPanelHost } from './tracker-panel.js'
import { mountTrackerModulesEditor, type TrackerModulesEditor } from './tracker-modules.js'
import { mountGameSystemsEditor, type GameSystemsEditor } from './game-systems.js'
import { mountCustomFieldsEditor, type CustomField, type CustomFieldsEditor } from './custom-fields.js'
import { mountAgentModulesEditor, type AgentModule, type AgentModulesEditor } from './agent-modules.js'
import { mountCustomTagsEditor, type CustomTagsEditor } from './custom-tags.js'
import { mountSectionsEditor, type SectionsEditor } from './sections-editor.js'
import { mountGameSystemWizard, type WizardPanel } from './wizard-panel.js'
import { downloadText } from './download.js'
import { syncSystemsToFields, type GameSystem, type LinkedField } from '../settings/game-systems.js'
import type { WizardSaveTarget } from '../tracker/wizard.js'
import type { Bridge } from './bridge.js'
import type {
    CartridgeExportResult,
    ConnectionsResult,
    PrefsResult,
    SettingsResult,
    StatusResult,
    WorldBooksResult,
} from '../protocol.js'

export interface PanelHost extends TrackerPanelHost {
    ui: {
        showConfirm(options: {
            title?: string
            message?: string
            variant?: 'info' | 'warning' | 'danger' | 'success'
            confirmLabel?: string
        }): Promise<{ confirmed: boolean }>
        showModal?(options: { title: string; width?: number; maxHeight?: number }): { root: HTMLElement; dismiss(): void }
    }
    uploads: {
        pickFile(options?: { accept?: string[]; multiple?: boolean; maxSizeBytes?: number }): Promise<
            Array<{ name: string; bytes: Uint8Array; mimeType?: string }>
        >
    }
}

export interface PanelSlots {
    rest?: HTMLElement
    scene?: HTMLElement
    sceneHead?: HTMLElement
    sceneFoot?: HTMLElement
    trackerHead?: HTMLElement
    trackerLights?: HTMLElement
    trackerFoot?: HTMLElement
    widgets?: {
        show(which: 'tracker' | 'scene' | 'one'): void
        toggle(which: 'tracker' | 'scene' | 'one'): void
        reset(): void
        one?: boolean
        mobileWidget?(on: boolean): void
        suppress?(off: boolean): void
    }
}

export interface Panel {
    refreshTracker(): void
    destroy(): void
}

function wizardTarget(settings: Record<string, unknown>): WizardSaveTarget {
    const list = (value: unknown): Array<Record<string, unknown>> =>
        Array.isArray(value) ? (value as Array<Record<string, unknown>>) : []
    return {
        customSyspromptLibrary: list(settings.customSyspromptLibrary),
        customFields: list(settings.customFields),
        gameSystems: list(settings.gameSystems),
        ...(settings.modules && typeof settings.modules === 'object' ? { modules: settings.modules as Record<string, boolean> } : {}),
    }
}

export const PANEL_CSS = `
${CATEGORIES_CSS}
${CARDS_CSS}
${PREF_DIALS_CSS}
${DISPLAY_GROUPS_CARD_CSS}
${DISPLAY_GROUP_CSS}
${HELP_TIP_CSS}
${ICONS_CSS}
${THEME_CSS}
${FONT_SIZE_CSS}
${BAR_ANIMATION_CSS}
${RECOLOR_CSS}
${DAY_NIGHT_CSS}
${TAB_MODE_CSS}
${RECORDS_FOLD_CSS}
${TERMINAL_FOLD_CSS}
.chronicle-panel { display: flex; flex-direction: column; gap: 8px; padding: 8px; font-size: 13px; color: var(--lumiverse-text, inherit); }
.lh-status { font-size: 0.8em; opacity: 0.8; }
.lh-chat-switch { display: flex; align-items: center; gap: 6px; font-weight: 600; cursor: pointer; }
.lh-lights { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 4px 6px; }
.lh-light { font-size: 0.75em; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.3)); }
.lh-light--running { background: rgba(245, 158, 11, 0.2); border-color: #f59e0b; }
.lh-light--done { background: rgba(16, 185, 129, 0.18); border-color: #10b981; }
.lh-light--failed { background: rgba(239, 68, 68, 0.2); border-color: #ef4444; }
.lh-tracker-wrap { display: flex; flex-direction: column; gap: 8px; }
.lh-tracker-bar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.lh-tracker-bar .lh-input { flex: 1 1 120px; }
.lh-tracker-notice { font-size: 0.8em; opacity: 0.82; min-height: 1.1em; }
.lh-tracker-pos { font-size: 0.78em; opacity: 0.78; }
.lh-sec-tabs { display: flex; gap: 4px; flex-wrap: wrap; padding: 4px; border-bottom: 1px solid var(--lumiverse-border, rgba(127,127,127,0.25)); }
.lh-tab { padding: 4px 8px; border-radius: 5px; border: 1px solid transparent; background: transparent; cursor: pointer; color: inherit; font-size: 0.82em; }
.lh-tab--active { border-color: var(--lumiverse-border, rgba(127,127,127,0.35)); background: rgba(127,127,127,0.12); font-weight: 600; }
.lh-sec-body { padding: 6px 0; display: flex; flex-direction: column; gap: 8px; }
.lh-sec-pane { display: flex; flex-direction: column; gap: 8px; }
.lh-button { padding: 4px 10px; border-radius: 5px; border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.35)); background: rgba(127,127,127,0.12); color: inherit; cursor: pointer; font-size: 0.84em; }
.lh-button--quiet { background: transparent; }
.lh-button--danger { border-color: #ef4444; color: #ef4444; }
.lh-input, .lh-select { padding: 4px 6px; border-radius: 4px; border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.35)); background: transparent; color: inherit; font-size: 0.85em; }
.lh-empty { padding: 12px; opacity: 0.75; text-align: center; font-size: 0.85em; }
.lh-books-list { display: flex; flex-direction: column; gap: 4px; }
.lh-book-row { display: flex; align-items: center; gap: 6px; font-size: 0.82em; }
.lh-subhead { font-weight: 600; font-size: 0.82em; opacity: 0.85; }
.lh-world-reports { display: flex; flex-direction: column; gap: 6px; }
.lh-wr-body { white-space: pre-wrap; font-family: inherit; font-size: 0.82em; margin: 6px 0 0; }
`

export function mountPanel(root: HTMLElement, bridge: Bridge, host: PanelHost, slots: PanelSlots = {}): Panel {
    const el = host.dom.createElement
    const settingsRoot = slots.rest ?? root

    root.classList.add('chronicle-panel', 'adventuretime-panel')
    root.replaceChildren()
    sizeRoot(root, 'tracker')
    if (slots.rest) {
        slots.rest.classList.add('chronicle-panel', 'adventuretime-panel')
        slots.rest.replaceChildren()
        sizeRoot(slots.rest, 'settings')
    }
    if (slots.scene) {
        slots.scene.classList.add('chronicle-panel', 'adventuretime-panel')
        slots.scene.replaceChildren()
        sizeRoot(slots.scene, 'agent')
    }

    let latestSettings: SettingsBag = {}
    let bound: BoundSettings | null = null
    let tracker: TrackerPanel | null = null
    let trackerModules: TrackerModulesEditor | null = null
    let gameSystems: GameSystemsEditor | null = null
    let customFields: CustomFieldsEditor | null = null
    let agentModules: AgentModulesEditor | null = null
    let customTags: CustomTagsEditor | null = null
    let npcSections: SectionsEditor | null = null
    let wizard: WizardPanel | null = null
    let factoryAgentModules: Record<string, AgentModule> | null = null

    const status = el('div', { class: 'lh-status', role: 'status' })
    const fail = (error: unknown): void => {
        status.textContent = error instanceof Error ? error.message : String(error)
    }

    // ── Per-chat enable/disable switch ────────────────────────────────────
    const chatSwitch = el('label', { class: 'lh-chat-switch' })
    const chatSwitchInput = el('input', { type: 'checkbox', 'data-lh-field': 'chat-enabled' }) as HTMLInputElement
    chatSwitchInput.checked = true
    const chatSwitchText = el('span')
    chatSwitchText.textContent = 'Chronicle is on in this chat'
    chatSwitch.append(chatSwitchInput, chatSwitchText)

    let disabledChats: Record<string, boolean> = {}
    const showChatSwitch = (): void => {
        const cid = host.getActiveChat().chatId
        chatSwitch.hidden = !cid
        chatSwitchInput.checked = !(cid && disabledChats[cid] === true)
        if (cid) slots.widgets?.suppress?.(disabledChats[cid] === true)
    }
    chatSwitchInput.addEventListener('change', () => {
        const cid = host.getActiveChat().chatId
        if (!cid) return
        const enabled = chatSwitchInput.checked
        bridge.request<PrefsResult>('chat.enable', { chatId: cid, enabled })
            .then((res) => {
                if (res.prefs?.disabledChats) disabledChats = res.prefs.disabledChats
                showChatSwitch()
            })
            .catch((err) => {
                chatSwitchInput.checked = !enabled
                fail(err)
            })
    })

    // ── Settings categories & search ──────────────────────────────────────
    const categories = createSettingsCategories(el as never)
    const search = createSettingsSearch(el as never, categories.root)

    settingsRoot.append(chatSwitch, status, search.root, categories.root)

    // ── General category: Widget controls, Appearance, Display groups, Cartridge ──
    const generalBody = categories.bodies.general
    const widgetRow = el('div', { class: 'lh-tracker-bar lh-search-item' })
    if (slots.widgets) {
        const toggleTrackerBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
        toggleTrackerBtn.textContent = slots.widgets.one ? 'Toggle Chronicle window' : 'Toggle State Tracker'
        toggleTrackerBtn.addEventListener('click', () => slots.widgets?.toggle(slots.widgets.one ? 'one' : 'tracker'))
        widgetRow.append(toggleTrackerBtn)
        if (!slots.widgets.one) {
            const toggleSceneBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
            toggleSceneBtn.textContent = 'Toggle Lore & World'
            toggleSceneBtn.addEventListener('click', () => slots.widgets?.toggle('scene'))
            widgetRow.append(toggleSceneBtn)
        }
        const resetWidgetsBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
        resetWidgetsBtn.textContent = 'Reset widget layout'
        resetWidgetsBtn.addEventListener('click', () => slots.widgets?.reset())
        widgetRow.append(resetWidgetsBtn)
    }

    const themeRow = el('div', { class: 'lh-tracker-bar lh-search-item' })
    const themeLabel = el('span')
    themeLabel.textContent = 'Theme'
    const themeSelect = el('select', { class: 'lh-input' }) as HTMLSelectElement
    for (const opt of themeOptions()) {
        const o = el('option', { value: opt.id }) as HTMLOptionElement
        o.textContent = opt.label
        themeSelect.append(o)
    }
    themeSelect.addEventListener('change', () => {
        applyTheme(themeSelect.value)
        bridge.request('prefs.patch', { patch: { theme: themeSelect.value } }).catch(fail)
    })
    themeRow.append(themeLabel, themeSelect)

    const oneWindowLabel = el('label', { class: 'lh-chat-switch lh-search-item' })
    const oneWindowInput = el('input', { type: 'checkbox' }) as HTMLInputElement
    const oneWindowText = el('span')
    oneWindowText.textContent = 'Combine widgets into one window'
    oneWindowLabel.append(oneWindowInput, oneWindowText)
    oneWindowInput.addEventListener('change', () => {
        bridge.request('prefs.patch', { patch: { oneWindow: oneWindowInput.checked } }).catch(fail)
    })

    const cartridgeRow = el('div', { class: 'lh-tracker-bar lh-search-item' })
    const exportBtn = el('button', { type: 'button', class: 'lh-button' })
    exportBtn.textContent = 'Export config'
    exportBtn.addEventListener('click', () => {
        bridge.request<CartridgeExportResult>('cartridge.export', {})
            .then((res) => {
                downloadText(JSON.stringify(res.cartridge ?? res, null, 2), 'chronicle-config.json', 'application/json')
                status.textContent = 'Exported Chronicle configuration.'
            })
            .catch(fail)
    })
    const importBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    importBtn.textContent = 'Import config'
    importBtn.addEventListener('click', () => {
        host.uploads.pickFile({ accept: ['.json', 'application/json'], multiple: false })
            .then(async (files) => {
                const file = files[0]
                if (!file) return
                const parsed = JSON.parse(new TextDecoder().decode(file.bytes))
                const res = await bridge.request<SettingsResult>('cartridge.import', { cartridge: parsed })
                applySettings(res.settings)
                status.textContent = `Imported "${file.name}".`
            })
            .catch(fail)
    })
    cartridgeRow.append(exportBtn, importBtn)

    const displayGroupsCard = createDisplayGroupsCard(el as never, {
        save: (groups) => bridge.request('prefs.patch', { patch: { displayGroups: groups } }).then(() => undefined),
        fail,
    })

    generalBody.append(widgetRow, themeRow, oneWindowLabel, cartridgeRow, displayGroupsCard.root)

    // ── Connections category ──────────────────────────────────────────────
    const connections = createConnectionsCategory({
        el: el as never,
        savePrefs: (patch) => bridge.request('prefs.patch', { patch }).then(() => undefined),
        textConnections: () => bridge.request<ConnectionsResult>('connections.list', {}),
        fail,
    })
    categories.bodies.connections.append(connections.root)
    categories.folds.connections.addEventListener('toggle', () => {
        if (categories.folds.connections.open) connections.load()
    })

    // ── Preference dials per category ─────────────────────────────────────
    const dialControllers = PREF_DIAL_GROUPS.map((group) => {
        const ctrl = createPrefDials(group, {
            el: el as never,
            savePrefs: (patch) => bridge.request('prefs.patch', { patch }).then(() => undefined),
            listBooks: () =>
                bridge.request<WorldBooksResult>('world.books', {}).then((r) => (r.books ?? []).map((b) => b.name)),
            fail,
        })
        categories.bodies[group.category].append(ctrl.root)
        return ctrl
    })

    // ── Wizard mount inside Wizard & custom systems category ──────────────
    const wizardHost = el('div', { class: 'lh-wizard-mount' })
    categories.bodies.systems.prepend(wizardHost)

    // ── Settings commit helper ────────────────────────────────────────────
    function commitSettings(patch: SettingsBag): void {
        bridge.request<SettingsResult>('settings.patch', { patch })
            .then((res) => applySettings(res.settings))
            .catch(fail)
    }

    function applySettings(next: SettingsBag): void {
        latestSettings = { ...next }
        bound?.setSettings(latestSettings)
        tracker?.setSettings(latestSettings as never)
        wizard?.setSettings(wizardTarget(latestSettings))
        trackerModules?.setData(
            (latestSettings.modules ?? {}) as Record<string, boolean>,
            Array.isArray(latestSettings.blockOrder) ? (latestSettings.blockOrder as string[]) : [],
            (latestSettings.stockPrompts ?? {}) as Record<string, string>,
            Array.isArray(latestSettings.customFields) ? (latestSettings.customFields as CustomField[]) : [],
        )
        gameSystems?.setData(
            Array.isArray(latestSettings.gameSystems) ? (latestSettings.gameSystems as GameSystem[]) : [],
            Array.isArray(latestSettings.customFields) ? (latestSettings.customFields as LinkedField[]) : [],
        )
        customFields?.setData(
            Array.isArray(latestSettings.customFields) ? (latestSettings.customFields as CustomField[]) : [],
        )
        agentModules?.setData(
            (latestSettings.routerModules ?? {}) as Record<string, AgentModule>,
            factoryAgentModules ?? undefined,
        )
        customTags?.setData(
            Array.isArray(latestSettings.routerCustomTags) ? (latestSettings.routerCustomTags as never[]) : [],
        )
        npcSections?.setData(
            Array.isArray(latestSettings.npcCoreSections) ? (latestSettings.npcCoreSections as never[]) : [],
            (latestSettings.npcSectionPresets ?? {}) as Record<string, never[]>,
        )
    }

    function applyPrefs(prefs: Record<string, unknown>): void {
        if (prefs.disabledChats && typeof prefs.disabledChats === 'object') {
            disabledChats = prefs.disabledChats as Record<string, boolean>
            showChatSwitch()
        }
        const themeId = readThemeId(prefs.theme)
        themeSelect.value = themeId
        applyTheme(themeId)
        oneWindowInput.checked = prefs.oneWindow === true
        applyFontSizes(readFontSize(prefs.fontSizes))
        displayGroupsCard.setGroups(readDisplayGroups(prefs.displayGroups))
        connections.applyPrefs(prefs)
        wizard?.applyPrefs(prefs as never)
        for (const ctrl of dialControllers) ctrl.applyPrefs(prefs)
    }

    // ── Mount State Tracker + Lore & World panel ──────────────────────────
    tracker = mountTrackerPanel(root, bridge, host, latestSettings as never, {
        rest: slots.rest,
        scene: slots.scene,
        head: slots.trackerHead,
        lights: slots.trackerLights,
        foot: slots.trackerFoot,
        sceneHead: slots.sceneHead,
        sceneFoot: slots.sceneFoot,
    })

    // ── Mount Wizard with ALL advanced options ────────────────────────────
    wizard = mountGameSystemWizard(wizardHost, { createElement: el }, {
        bridge,
        chatId: () => host.getActiveChat().chatId,
        settings: () => wizardTarget(latestSettings),
        onSave: (patch, seed) => {
            commitSettings(patch as unknown as SettingsBag)
            if (seed) void tracker?.instruct(seed)
        },
    })

    // ── Mount declarative schema sections & dedicated editors ─────────────
    const schemaHost = el('div')
    bound = bindSettings(
        schemaHost,
        { createElement: el },
        SETTINGS_SCHEMA,
        latestSettings,
        {
            onPatch: commitSettings,
            onReset: (group) => {
                host.ui.showConfirm({
                    title: 'Reset section',
                    message: 'Restore this section to Chronicle factory defaults?',
                    variant: 'warning',
                    confirmLabel: 'Reset',
                }).then((ans) => {
                    if (!ans.confirmed) return
                    bridge.request<SettingsResult>('settings.reset', { group })
                        .then((res) => applySettings(res.settings))
                        .catch(fail)
                })
            },
        },
    )

    for (const section of SETTINGS_SCHEMA) {
        const node = schemaHost.querySelector(`[data-lh-section="${section.id}"]`)
        if (node) categories.bodies[section.category].append(node)
    }

    // Mount managed editors inside their schema slots
    const mountSlot = (key: string): HTMLElement | null =>
        categories.root.querySelector<HTMLElement>(`[data-lh-managed="${key}"]`)

    const modSlot = mountSlot('modules')
    if (modSlot) {
        trackerModules = mountTrackerModulesEditor(modSlot, { createElement: el }, {}, [], {}, [], (change) => {
            commitSettings(change as unknown as SettingsBag)
        })
    }
    const sysSlot = mountSlot('gameSystems')
    if (sysSlot) {
        gameSystems = mountGameSystemsEditor(sysSlot, { createElement: el }, [], [], {
            onChange: (nextSystems) => {
                const synced = syncSystemsToFields(nextSystems, (latestSettings.customFields ?? []) as LinkedField[])
                commitSettings({ gameSystems: nextSystems, customFields: synced })
            },
            onEdit: (id) => wizard?.edit(id),
        })
    }
    const cfSlot = mountSlot('customFields')
    if (cfSlot) {
        customFields = mountCustomFieldsEditor(cfSlot, { createElement: el }, [], (nextFields) => {
            commitSettings({ customFields: nextFields })
        })
    }
    const amSlot = mountSlot('routerModules')
    if (amSlot) {
        agentModules = mountAgentModulesEditor(amSlot, { createElement: el }, {}, (nextMods) => {
            commitSettings({ routerModules: nextMods })
        })
    }
    const ctSlot = mountSlot('routerCustomTags')
    if (ctSlot) {
        customTags = mountCustomTagsEditor(ctSlot, { createElement: el }, [], (nextTags) => {
            commitSettings({ routerCustomTags: nextTags })
        })
    }
    const npcSlot = mountSlot('npcCoreSections')
    if (npcSlot) {
        npcSections = mountSectionsEditor(npcSlot, { createElement: el }, 'npc', [], {}, (change) => {
            commitSettings(change as unknown as SettingsBag)
        })
    }

    // ── Initial data load ─────────────────────────────────────────────────
    void Promise.all([
        bridge.request<SettingsResult>('settings.get', {}),
        bridge.request<SettingsResult>('settings.factory', {}).catch(() => null),
        bridge.request<PrefsResult>('prefs.get', {}),
        bridge.request<StatusResult>('status.get', {}).catch(() => null),
    ]).then(([setRes, facRes, prefRes, stRes]) => {
        if (facRes?.settings?.routerModules) {
            factoryAgentModules = facRes.settings.routerModules as Record<string, AgentModule>
        }
        applySettings(setRes.settings ?? {})
        applyPrefs((prefRes.prefs ?? {}) as Record<string, unknown>)
        if (stRes) {
            const missing = stRes.missing?.length ? ` · Missing permissions: ${stRes.missing.map((m) => m.name).join(', ')}` : ''
            status.textContent = `Chronicle v${stRes.version}${missing}`
            tracker?.applyStatus(stRes)
        }
        showChatSwitch()
    }).catch(fail)

    const unsub = bridge.on((event) => {
        if (event.name === 'settings.changed') {
            const s = (event.data as { settings?: SettingsBag } | undefined)?.settings
            if (s) applySettings(s)
        } else if (event.name === 'prefs.changed') {
            const p = (event.data as { prefs?: Record<string, unknown> } | undefined)?.prefs
            if (p) applyPrefs(p)
        }
    })

    return {
        refreshTracker() {
            showChatSwitch()
            void tracker?.refresh()
        },
        destroy() {
            unsub()
            tracker?.destroy()
            wizard?.destroy()
            trackerModules?.destroy()
            gameSystems?.destroy()
            customFields?.destroy()
            agentModules?.destroy()
            customTags?.destroy()
            npcSections?.destroy()
        },
    }
}
