/**
 * Connections & models category for Chronicle.
 * Only exposes the two text connections Chronicle actually uses:
 * State Tracker (also used by the Wizard) and Lorebook Agent (also used by World Progression).
 */

import type { ConnectionChoice } from '../protocol.js'
import { createHelpTip } from './help-tip.js'

type El = (tag: string, attrs?: Record<string, string>) => HTMLElement

export interface ConnectionsCategoryHost {
    el: El
    savePrefs(patch: Record<string, unknown>): Promise<void>
    textConnections(): Promise<{ connections: ConnectionChoice[]; unavailable?: string }>
    fail(error: unknown): void
}

export interface ConnectionsCategory {
    root: HTMLElement
    applyPrefs(prefs: Record<string, unknown>): void
    load(): void
}

export interface ConnectionRowDef {
    key: string
    field: string
    label: string
    blank: string
    hint: string
    kind: 'text'
}

export const NARRATOR_BLANK = 'Use the chat’s active connection'
export const MAX_TOKENS_FIELD = 'connection-max-tokens'

export const CONNECTION_ROWS: readonly ConnectionRowDef[] = [
    {
        key: 'trackerConnectionId',
        field: 'connection-tracker',
        label: 'State Tracker & Wizard',
        blank: NARRATOR_BLANK,
        hint: 'The text model that updates the background state memo after replies and drafts custom modules in the Wizard.',
        kind: 'text',
    },
    {
        key: 'agentConnectionId',
        field: 'connection-agent',
        label: 'Lorebook Agent & World Progression',
        blank: NARRATOR_BLANK,
        hint: 'The text model that files long-term memories into campaign World Books and writes off-screen World Progression reports.',
        kind: 'text',
    },
]

let sequence = 0

export function createConnectionsCategory(host: ConnectionsCategoryHost): ConnectionsCategory {
    const { el } = host
    const root = el('div', { class: 'lh-connections' })
    const chosen: Record<string, string> = {}
    let texts: ConnectionChoice[] = []
    let textsUnavailable = ''
    let asked = false
    const selects = new Map<string, { select: HTMLSelectElement; status: HTMLElement; def: ConnectionRowDef }>()
    let ids = 0

    function labelLine(text: string, control: HTMLElement, help: string): { line: HTMLElement; note: HTMLElement } {
        control.id = `lh-conn-control-${++sequence}-${++ids}`
        const name = el('label', { class: 'lh-conn-label', for: control.id })
        name.textContent = text
        const tip = createHelpTip(el, text, help)
        const line = el('span', { class: 'lh-conn-label-line' })
        line.append(name, tip.button)
        return { line, note: tip.note }
    }

    for (const def of CONNECTION_ROWS) {
        const row = el('div', { class: 'lh-conn lh-search-item', 'data-lh-field': def.field })
        const select = el('select', { class: 'lh-input' }) as HTMLSelectElement
        const { line, note } = labelLine(def.label, select, def.hint)
        const status = el('div', { class: 'lh-conn-hint', role: 'status' })
        status.hidden = true
        row.append(line, note, select, status)
        select.addEventListener('change', () => {
            chosen[def.key] = select.value
            host.savePrefs({ [def.key]: select.value }).catch(host.fail)
        })
        selects.set(def.key, { select, status, def })
        root.append(row)
    }

    const allRow = el('div', { class: 'lh-conn lh-search-item', 'data-lh-field': 'connection-all' })
    const allSelect = el('select', { class: 'lh-input' }) as HTMLSelectElement
    const allButton = el('button', { type: 'button', class: 'lh-button' }) as HTMLButtonElement
    allButton.textContent = 'Apply to all'
    const allHead = labelLine(
        'Apply to all connections',
        allSelect,
        'Sets both background text connections above to the chosen connection. Choose the blank option to return both to the chat’s active connection.',
    )
    allRow.append(allHead.line, allHead.note, allSelect, allButton)
    allButton.addEventListener('click', () => {
        const patch: Record<string, unknown> = {}
        for (const def of CONNECTION_ROWS) patch[def.key] = allSelect.value
        host.savePrefs(patch).catch(host.fail)
    })
    root.append(allRow)

    const tokensRow = el('div', { class: 'lh-conn lh-search-item', 'data-lh-field': MAX_TOKENS_FIELD })
    const tokensInput = el('input', { type: 'number', class: 'lh-input', min: '0', step: '1', placeholder: 'Provider default' }) as HTMLInputElement
    const tokensHead = labelLine(
        'Pass output length',
        tokensInput,
        'Maximum reply length in tokens for Chronicle’s background passes. Leave blank to use the provider default.',
    )
    tokensRow.append(tokensHead.line, tokensHead.note, tokensInput)
    let maxTokens = 0
    tokensInput.addEventListener('change', () => {
        const n = Math.floor(Number(tokensInput.value))
        const next = Number.isFinite(n) && n > 0 ? n : 0
        tokensInput.value = next ? String(next) : ''
        maxTokens = next
        host.savePrefs({ passMaxTokens: next }).catch(host.fail)
    })
    root.append(tokensRow)

    function fill(select: HTMLSelectElement, blankLabel: string, value: string): void {
        select.replaceChildren()
        const blank = el('option', { value: '' }) as HTMLOptionElement
        blank.textContent = blankLabel
        select.append(blank)
        let matched = value === ''
        for (const item of texts) {
            const opt = el('option', { value: item.id }) as HTMLOptionElement
            opt.textContent = item.model ? `${item.name} (${item.model})` : item.name
            if (item.id === value) matched = true
            select.append(opt)
        }
        if (value && !matched) {
            const missing = el('option', { value }) as HTMLOptionElement
            missing.textContent = `${value} (missing)`
            select.append(missing)
        }
        select.value = value
    }

    function redraw(): void {
        fill(allSelect, NARRATOR_BLANK, allSelect.value)
        for (const [key, entry] of selects) {
            fill(entry.select, entry.def.blank, chosen[key] ?? '')
            if (textsUnavailable) {
                entry.status.textContent = textsUnavailable
                entry.status.hidden = false
            } else {
                entry.status.textContent = ''
                entry.status.hidden = true
            }
        }
        tokensInput.value = maxTokens > 0 ? String(maxTokens) : ''
    }

    redraw()

    return {
        root,
        applyPrefs(prefs) {
            for (const def of CONNECTION_ROWS) {
                if (typeof prefs[def.key] === 'string') chosen[def.key] = prefs[def.key] as string
            }
            if (typeof prefs.passMaxTokens === 'number') maxTokens = prefs.passMaxTokens
            redraw()
        },
        load() {
            if (asked) return
            asked = true
            host.textConnections()
                .then((res) => {
                    texts = res.connections ?? []
                    textsUnavailable = res.unavailable ?? ''
                    redraw()
                })
                .catch((err) => {
                    asked = false
                    host.fail(err)
                })
        },
    }
}
