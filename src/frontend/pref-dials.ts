/**
 * Preference dials for Chronicle.
 * Only covers the kept systems: General display, State Tracker, Lorebook Agent, and World Progression.
 */

import { setCardIcon } from './icons.js'
import type { SettingsCategoryId } from '../settings/schema.js'
import { attachCardHelp, createHelpTip } from './help-tip.js'

export type DialKind = 'switch' | 'number' | 'select' | 'text' | 'prompt' | 'books'

export interface DialRow {
    key: string
    kind: DialKind
    label: string
    hint?: string
    min?: number
    max?: number
    step?: number
    options?: ReadonlyArray<{ value: string; label: string }>
    placeholder?: string
    visibleWhen?: (prefs: Record<string, unknown>) => boolean
}

export interface DialSection {
    id: string
    icon: string
    title: string
    lead: string
    rows: readonly DialRow[]
}

export interface DialGroup {
    id: string
    category: SettingsCategoryId
    sections: readonly DialSection[]
}

export function dialRows(groups: readonly DialGroup[] = PREF_DIAL_GROUPS): DialRow[] {
    return groups.flatMap((g) => g.sections.flatMap((s) => [...s.rows]))
}

export function dialCopy(key: string): { label: string; hint: string } {
    const row = dialRows().find((r) => r.key === key)
    return { label: row?.label ?? '', hint: row?.hint ?? '' }
}

export const PREF_DIAL_GROUPS: readonly DialGroup[] = [
    {
        id: 'general',
        category: 'general',
        sections: [
            {
                id: 'display',
                icon: '🎒',
                title: 'Inventory card display',
                lead: '',
                rows: [
                    { key: 'inventoryShowTotal', kind: 'switch', label: 'Show total inventory value', hint: 'When on, the Inventory card header shows the sum of item values and currency. Default: off.' },
                    { key: 'inventoryWorthMode', kind: 'select', label: 'Item worth display', hint: 'Choose whether item values show as a hover tooltip or inline badge.', options: [{ value: 'hover', label: 'Tooltip on hover' }, { value: 'display', label: 'Badge beside the item' }] },
                ],
            },
        ],
    },
    {
        id: 'tracker',
        category: 'tracker',
        sections: [
            {
                id: 'advanced',
                icon: '🎛️',
                title: 'Advanced tracker',
                lead: 'Controls how much story the background State Tracker reads, how often it runs, and what goes into its prompt.',
                rows: [
                    { key: 'trackerLookbackMode', kind: 'select', label: 'Story the tracker reads', hint: 'Current exchange reads your last message and the reply to it. Default: current exchange.', options: [{ value: 'since-last-user', label: 'Current exchange (recommended)' }, { value: 'fixed', label: 'Fixed number of messages' }] },
                    { key: 'trackerLookbackCount', kind: 'number', label: 'Messages per pass', hint: 'Used with "Fixed number of messages" (1–50). Default: 2.', min: 1, max: 50, visibleWhen: (p) => p.trackerLookbackMode === 'fixed' },
                    { key: 'trackerRunEvery', kind: 'number', label: 'Replies between tracker passes', hint: '1 runs after every reply. Higher numbers make fewer calls. Default: 1.', min: 1, max: 20 },
                    { key: 'trackerDirectLookback', kind: 'number', label: 'Messages an instructed pass reads', hint: 'Messages read when you send a manual instruction from the Tracker widget (0–50). Default: 5.', min: 0, max: 50 },
                    { key: 'frameworkEnabled', kind: 'switch', label: 'Chronicle is on in every chat', hint: 'Master switch. When off, nothing is injected into prompts and no automatic background pass runs. Manual buttons still work. Default: on.' },
                    { key: 'trackerFullReviewMode', kind: 'switch', label: 'Full Review Mode', hint: 'Rewrites the complete memo every pass instead of diffs. Useful for smaller models. Default: off.' },
                    { key: 'trackerHistoryStates', kind: 'number', label: 'Memo states shown', hint: 'How many recent memo states are shown to the tracker (1–10). Default: 1.', min: 1, max: 10 },
                    { key: 'trackerInjectLorebooks', kind: 'switch', label: 'Send lorebooks to the tracker', hint: 'Prepends a WORLD LORE section to tracker passes for name and place consistency. Default: off.' },
                    { key: 'trackerLorebookFilter', kind: 'books', label: 'Lorebooks the tracker reads', hint: 'Select specific lorebooks, or leave all unchecked to use lorebooks linked to this chat.', visibleWhen: (p) => p.trackerInjectLorebooks === true },
                    { key: 'trackerUserPromptSuffix', kind: 'prompt', label: 'User prompt suffix', hint: 'Closing line of every tracker prompt. Leave blank for the default.', placeholder: '## OUTPUT ONLY CHANGED SECTIONS:' },
                    { key: 'trackerSwipeRollback', kind: 'switch', label: 'Roll back the memo on a swipe', hint: 'Starts from the pre-reply memo when regenerating or swiping so turns are not counted twice. Default: on.' },
                ],
            },
        ],
    },
    {
        id: 'agent',
        category: 'agent',
        sections: [
            {
                id: 'core',
                icon: '🧭',
                title: 'Agent passes',
                lead: 'How often the Lorebook Agent runs, how much chat it reads, and how many research steps it may take.',
                rows: [
                    { key: 'agentRunEvery', kind: 'number', label: 'Replies between automatic passes', hint: 'Run an automatic agent pass every N replies (0 = manual only). Default: 3.', min: 0, max: 50 },
                    { key: 'agentLookback', kind: 'number', label: 'Messages to read', hint: 'Used when "Automatic pass reads" is set to Fixed count (0 = whole chat). Default: 0.', min: 0, max: 100000 },
                    { key: 'agentMaxTurns', kind: 'number', label: 'Research turns', hint: 'Maximum model calls per agent pass (1–20). Default: 5.', min: 1, max: 20 },
                    { key: 'agentDirectLookback', kind: 'number', label: 'Messages an instructed pass reads', hint: 'Messages read on manual instructed passes (0 = whole chat). Default: 10.', min: 0, max: 100 },
                    { key: 'agentEnabled', kind: 'switch', label: 'Automatic agent passes', hint: 'Run the Lorebook Agent automatically in the background. Default: on.' },
                    { key: 'agentLookbackMode', kind: 'select', label: 'Automatic pass reads', hint: 'Choose how far back automatic passes read. Default: since the last run.', options: [{ value: 'since_last_run', label: 'Since the last run (recommended)' }, { value: 'since_last_user', label: 'Since the last user message' }, { value: 'fixed', label: 'Fixed count of messages' }] },
                    { key: 'agentSwipeRollback', kind: 'switch', label: 'Roll back the agent pass on a swipe', hint: 'Undoes the automatic lorebook pass when a reply is swiped or regenerated. Default: on.' },
                ],
            },
            {
                id: 'cleanup',
                icon: '🧹',
                title: 'Cleanup & full audit',
                lead: 'Keep long-term memory entries concise and audit full chat histories in chunks.',
                rows: [
                    { key: 'agentCleanupUseThreshold', kind: 'switch', label: 'Use token threshold', hint: 'Only inspect entries at or above the token threshold during cleanup. Default: on.' },
                    { key: 'agentCleanupThreshold', kind: 'number', label: 'Token threshold', hint: 'Entries at or above this size are flagged as bloated (50–5000). Default: 300.', min: 50, max: 5000 },
                    { key: 'agentCleanupEvery', kind: 'number', label: 'Auto-cleanup every N passes', hint: 'Run cleanup automatically every N passes that detect bloat (0 = manual only). Default: 0.', min: 0, max: 100 },
                    { key: 'agentAuditTokens', kind: 'number', label: 'Full audit context tokens', hint: 'Chunk size in tokens for full-chat audits. Default: 32000.', min: 4000, max: 1000000 },
                    { key: 'loreWarnTokens', kind: 'number', label: 'Warn when active lore exceeds N tokens', hint: 'Shows a warning chip in the Tracker widget when active lore exceeds this token budget (0 = off). Default: 10000.', min: 0, max: 1000000 },
                ],
            },
            {
                id: 'books',
                icon: '📚',
                title: 'Lorebooks',
                lead: 'Automatic attachment of campaign World Books created by the Lorebook Agent.',
                rows: [
                    { key: 'attachBooksToCard', kind: 'switch', label: 'Attach new lorebooks automatically', hint: 'Automatically attach campaign lorebooks when created so Lumiverse activates their memories. Default: on.' },
                    { key: 'attachBooksTarget', kind: 'select', label: 'Attach to', hint: 'Attach to this chat only (recommended) or to the character card.', options: [{ value: 'chat', label: 'This chat only (recommended)' }, { value: 'card', label: 'Character card' }] },
                ],
            },
        ],
    },
    {
        id: 'world',
        category: 'world',
        sections: [
            {
                id: 'rotation',
                icon: '🔀',
                title: 'Location rotation',
                lead: 'World Progression advances off-screen locations, not individual named characters.',
                rows: [
                    { key: 'worldProgressionLocationsPerReport', kind: 'number', label: 'Locations per report', hint: 'How many locations each report covers (1–12). Default: 3.', min: 1, max: 12 },
                    { key: 'worldProgressionLocationRandomize', kind: 'switch', label: 'Randomize equally old locations', hint: 'Randomize among locations with the same staleness. Default: on.' },
                    { key: 'worldProgressionExclusionList', kind: 'text', label: 'Excluded places', hint: 'Comma-separated lorebook titles that World Progression should skip.' },
                ],
            },
            {
                id: 'timing',
                icon: '🕒',
                title: 'Timing & narrative input',
                lead: 'Controls when off-screen World Progression reports run and how many stay injected.',
                rows: [
                    { key: 'worldProgressionEnabled', kind: 'switch', label: 'Write World Progression reports', hint: 'Automatically generate off-screen reports as in-world [TIME] advances. Default: off.' },
                    { key: 'worldProgressionIntervalHours', kind: 'number', label: 'In-world hours between reports', hint: 'In-world hours elapsed before generating a new report. Default: 24.', min: 1, max: 720 },
                    { key: 'worldProgressionMaxActiveReports', kind: 'number', label: 'Active reports injected', hint: 'How many recent reports are injected as background context. Default: 3.', min: 1, max: 10 },
                    { key: 'worldProgressionHistoryLookback', kind: 'number', label: 'Past reports read', hint: 'How many past reports the model reads for continuity. Default: 3.', min: 0, max: 12 },
                    { key: 'worldProgressionNarrativeMessages', kind: 'number', label: 'Recent story messages read', hint: 'Recent chat messages provided to World Progression (0–50). Default: 10.', min: 0, max: 50 },
                ],
            },
            {
                id: 'consolidation',
                icon: '📦',
                title: 'Report consolidation',
                lead: 'Periodically compresses older reports into a summary so the World lorebook stays lean.',
                rows: [
                    { key: 'worldProgressionConsolidateEnabled', kind: 'switch', label: 'Consolidate older reports', hint: 'Summarize older reports once the threshold is reached. Default: off.' },
                    { key: 'worldProgressionConsolidateThreshold', kind: 'number', label: 'Consolidate after N reports', hint: 'Minimum report count before consolidation triggers. Default: 6.', min: 3, max: 30, visibleWhen: (p) => p.worldProgressionConsolidateEnabled === true },
                ],
            },
        ],
    },
]

export const PREF_DIALS_CSS = `
.lh-dials { display: flex; flex-direction: column; gap: 8px; }
.lh-dial-card { border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.25)); border-radius: var(--lumiverse-radius, 6px); padding: 6px 8px; background: var(--lh-card-bg, rgba(127,127,127,0.03)); }
.lh-dial-card > summary { cursor: pointer; display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 0.88em; list-style: none; }
.lh-dial-card > summary::-webkit-details-marker { display: none; }
.lh-dial-body { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.lh-dial-row { display: flex; flex-direction: column; gap: 3px; font-size: 0.82em; }
.lh-dial-row[hidden] { display: none; }
.lh-dial-line { display: flex; align-items: center; gap: 6px; }
.lh-dial-books { display: flex; flex-direction: column; gap: 4px; max-height: 150px; overflow: auto; padding: 4px 6px; border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.25)); border-radius: 4px; }
`

export interface PrefDialsHost {
    el: (tag: string, attrs?: Record<string, string>) => HTMLElement
    savePrefs(patch: Record<string, unknown>): Promise<void>
    listBooks?: () => Promise<string[]>
    fail(error: unknown): void
}

export interface PrefDials {
    root: HTMLElement
    applyPrefs(prefs: Record<string, unknown>): void
}

export function createPrefDials(group: DialGroup, host: PrefDialsHost): PrefDials {
    const { el } = host
    const root = el('div', { class: 'lh-dials', 'data-lh-dials': group.id })
    let latest: Record<string, unknown> = {}
    let availableBooks: string[] = []
    const bindings: Array<() => void> = []

    for (const section of group.sections) {
        const card = el('details', { class: 'lh-dial-card', 'data-lh-dial-section': section.id }) as HTMLDetailsElement
        const summary = el('summary')
        const icon = el('span', { class: 'lh-card-icon', 'aria-hidden': 'true' })
        setCardIcon(icon, section.title, section.icon)
        const title = el('span')
        title.textContent = section.title
        summary.append(icon, title)
        const body = el('div', { class: 'lh-dial-body' })
        card.append(summary, body)
        if (section.lead) attachCardHelp(el, card, summary, title, section.lead)

        for (const rowDef of section.rows) {
            const row = el('div', { class: 'lh-dial-row lh-search-item', 'data-lh-field': rowDef.key })
            const line = el('div', { class: 'lh-dial-line' })
            let syncControl = (): void => undefined

            if (rowDef.kind === 'switch') {
                const input = el('input', { type: 'checkbox' }) as HTMLInputElement
                const label = el('label')
                label.textContent = rowDef.label
                line.append(input, label)
                input.addEventListener('change', () => {
                    latest[rowDef.key] = input.checked
                    host.savePrefs({ [rowDef.key]: input.checked }).catch(host.fail)
                    syncAll()
                })
                syncControl = () => { input.checked = latest[rowDef.key] === true }
            } else if (rowDef.kind === 'number') {
                const label = el('label')
                label.textContent = rowDef.label
                const input = el('input', {
                    type: 'number',
                    class: 'lh-input',
                    ...(rowDef.min !== undefined ? { min: String(rowDef.min) } : {}),
                    ...(rowDef.max !== undefined ? { max: String(rowDef.max) } : {}),
                    ...(rowDef.step !== undefined ? { step: String(rowDef.step) } : {}),
                }) as HTMLInputElement
                line.append(label)
                row.append(line, input)
                input.addEventListener('change', () => {
                    const n = Number(input.value)
                    if (!Number.isFinite(n)) return
                    latest[rowDef.key] = n
                    host.savePrefs({ [rowDef.key]: n }).catch(host.fail)
                    syncAll()
                })
                syncControl = () => { input.value = latest[rowDef.key] !== undefined ? String(latest[rowDef.key]) : '' }
            } else if (rowDef.kind === 'select') {
                const label = el('label')
                label.textContent = rowDef.label
                const select = el('select', { class: 'lh-input' }) as HTMLSelectElement
                for (const opt of rowDef.options ?? []) {
                    const o = el('option', { value: opt.value }) as HTMLOptionElement
                    o.textContent = opt.label
                    select.append(o)
                }
                line.append(label)
                row.append(line, select)
                select.addEventListener('change', () => {
                    latest[rowDef.key] = select.value
                    host.savePrefs({ [rowDef.key]: select.value }).catch(host.fail)
                    syncAll()
                })
                syncControl = () => { if (typeof latest[rowDef.key] === 'string') select.value = latest[rowDef.key] as string }
            } else if (rowDef.kind === 'text' || rowDef.kind === 'prompt') {
                const label = el('label')
                label.textContent = rowDef.label
                const input = el(rowDef.kind === 'prompt' ? 'textarea' : 'input', {
                    class: 'lh-input',
                    ...(rowDef.kind === 'text' ? { type: 'text' } : { rows: '2' }),
                    ...(rowDef.placeholder ? { placeholder: rowDef.placeholder } : {}),
                }) as HTMLInputElement | HTMLTextAreaElement
                line.append(label)
                row.append(line, input)
                input.addEventListener('change', () => {
                    latest[rowDef.key] = input.value
                    host.savePrefs({ [rowDef.key]: input.value }).catch(host.fail)
                })
                syncControl = () => { input.value = typeof latest[rowDef.key] === 'string' ? (latest[rowDef.key] as string) : '' }
            } else if (rowDef.kind === 'books') {
                const label = el('label')
                label.textContent = rowDef.label
                const list = el('div', { class: 'lh-dial-books' })
                line.append(label)
                row.append(line, list)
                let loaded = false
                const drawBooks = (): void => {
                    const picked = new Set(Array.isArray(latest[rowDef.key]) ? (latest[rowDef.key] as string[]) : [])
                    list.replaceChildren()
                    if (!availableBooks.length) {
                        const empty = el('span')
                        empty.textContent = 'No lorebooks loaded yet.'
                        list.append(empty)
                        return
                    }
                    for (const name of availableBooks) {
                        const item = el('label', { class: 'lh-dial-line' })
                        const box = el('input', { type: 'checkbox' }) as HTMLInputElement
                        box.checked = picked.has(name)
                        box.addEventListener('change', () => {
                            if (box.checked) picked.add(name)
                            else picked.delete(name)
                            const next = [...picked]
                            latest[rowDef.key] = next
                            host.savePrefs({ [rowDef.key]: next }).catch(host.fail)
                        })
                        const span = el('span')
                        span.textContent = name
                        item.append(box, span)
                        list.append(item)
                    }
                }
                card.addEventListener('toggle', () => {
                    if (card.open && !loaded && host.listBooks) {
                        loaded = true
                        host.listBooks().then((names) => { availableBooks = names; drawBooks() }).catch(() => undefined)
                    }
                })
                syncControl = drawBooks
            }

            if (rowDef.hint) {
                const tip = createHelpTip(el, rowDef.label, rowDef.hint)
                line.append(tip.button)
                if (!line.parentNode) row.append(line)
                row.append(tip.note)
            } else if (!line.parentNode) {
                row.append(line)
            }

            bindings.push(() => {
                row.hidden = rowDef.visibleWhen ? !rowDef.visibleWhen(latest) : false
                syncControl()
            })
            body.append(row)
        }

        root.append(card)
    }

    function syncAll(): void {
        for (const fn of bindings) fn()
    }

    return {
        root,
        applyPrefs(prefs) {
            latest = { ...prefs }
            syncAll()
        },
    }
}
