/**
 * Chronicle State Tracker + Lore & World Panel.
 *
 * Renders ONLY the active Chronicle runtime surfaces:
 *   1. State Tracker widget: status lights (State, Lore, World), Run / Stop,
 *      History stepper, Raw memo editor, Direct instruction bar, rendered state cards,
 *      and Lore token warning chip.
 *   2. Lore & World widget:
 *      - Lorebook Agent tab (Campaign name, Run / Undo / Redo / Cleanup / Full Audit,
 *        Instructed pass bar, Campaign Lorebooks list, Terminal drawer)
 *      - World Progression tab (Enable, Run Report Now, Reset Timeline, World Skeleton
 *        generator & purge, Active Reports viewer)
 *      - Campaign Records tab (Search, edit, pin, delete lorebook entries)
 */

import { renderBottomXpBar, renderTrackerHtml } from '../tracker/render.js'
import { buildTrackerView, type TrackerSettings } from '../tracker/view.js'
import { LIVE, describePosition, indexAt, stepHistory, type HistoryEntry } from '../tracker/history-view.js'
import { memoTokenEstimate } from '../tracker/change-log.js'
import { createRecordsFold } from './campaign-records.js'
import { createTerminalFold } from './terminal-fold.js'
import { createLoreChip } from './lore-chip.js'
import type { Bridge } from './bridge.js'
import type {
    AgentAuditResult,
    AgentRedoResult,
    AgentRunResult,
    AgentUndoResult,
    CampaignBooksResult,
    CampaignNameResult,
    CampaignRecordsResult,
    StatusResult,
    TerminalResult,
    TrackerHistoryResult,
    TrackerResult,
    WorldRunResult,
    WorldSkeletonResult,
    WorldStatusResult,
} from '../protocol.js'

export interface TrackerPanelHost {
    dom: {
        createElement: <K extends keyof HTMLElementTagNameMap>(
            tag: K,
            attrs?: Record<string, string>,
        ) => HTMLElementTagNameMap[K]
    }
    getActiveChat(): { chatId: string | null; characterId: string | null }
    ui?: {
        showConfirm(options: {
            title?: string
            message?: string
            variant?: 'info' | 'warning' | 'danger' | 'success'
            confirmLabel?: string
        }): Promise<{ confirmed: boolean }>
        showModal?(options: { title: string; width?: number; maxHeight?: number }): { root: HTMLElement; dismiss(): void }
    }
}

export interface TrackerPanel {
    refresh(): Promise<void>
    setSettings(settings: TrackerSettings): void
    instruct(instruction: string): Promise<void>
    applyStatus(status: StatusResult | null): void
    destroy(): void
}

export function mountTrackerPanel(
    root: HTMLElement,
    bridge: Bridge,
    host: TrackerPanelHost,
    initialSettings: TrackerSettings = {},
    slots: {
        rest?: HTMLElement
        scene?: HTMLElement
        head?: HTMLElement
        lights?: HTMLElement
        foot?: HTMLElement
        sceneHead?: HTMLElement
        sceneFoot?: HTMLElement
    } = {},
): TrackerPanel {
    const el = host.dom.createElement
    let settings: TrackerSettings = { ...initialSettings }
    let currentMemo = ''
    let historyEntries: HistoryEntry[] = []
    let historyPos: number | typeof LIVE = LIVE
    let showRaw = false
    let destroyed = false

    const chatId = (): string | null => host.getActiveChat().chatId

    // ── Status lights (State Tracker, Lorebook Agent, World Progression) ──
    const lightsRow = el('div', { class: 'lh-lights' })
    const makeLight = (label: string) => {
        const pill = el('span', { class: 'lh-light lh-light--idle' })
        pill.textContent = label
        lightsRow.append(pill)
        return (state: 'idle' | 'running' | 'done' | 'failed') => {
            pill.className = `lh-light lh-light--${state}`
        }
    }
    const setTrackerLight = makeLight('State')
    const setAgentLight = makeLight('Lore')
    const setWorldLight = makeLight('World')

    const loreChip = createLoreChip(el as never, {
        load: () => {
            const cid = chatId()
            if (!cid) return Promise.resolve({ books: [], totalTokens: 0, threshold: 10000 })
            return bridge.request('lore.load', { chatId: cid })
        },
        fail: (err) => setNotice(String(err)),
    })
    lightsRow.append(loreChip.root)

    if (slots.lights) slots.lights.replaceChildren(lightsRow)
    else if (slots.head) slots.head.replaceChildren(lightsRow)
    else root.append(lightsRow)

    // ── State Tracker controls ────────────────────────────────────────────
    const trackerWrap = el('div', { class: 'lh-tracker-wrap' })
    const notice = el('div', { class: 'lh-tracker-notice', role: 'status' })
    const setNotice = (msg: string): void => { notice.textContent = msg }

    const toolbar = el('div', { class: 'lh-tracker-bar' })
    const runBtn = el('button', { type: 'button', class: 'lh-button' })
    runBtn.textContent = 'Run tracker'
    const stopBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    stopBtn.textContent = 'Stop'
    const rawBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    rawBtn.textContent = 'Raw memo'
    const prevBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    prevBtn.textContent = '◀'
    const nextBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    nextBtn.textContent = '▶'
    const posLabel = el('span', { class: 'lh-tracker-pos' })
    toolbar.append(runBtn, stopBtn, rawBtn, prevBtn, posLabel, nextBtn)

    const instructRow = el('div', { class: 'lh-tracker-bar' })
    const instructInput = el('input', { type: 'text', class: 'lh-input', placeholder: 'Direct instruction to State Tracker…' }) as HTMLInputElement
    const instructBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    instructBtn.textContent = 'Send'
    instructRow.append(instructInput, instructBtn)

    const cardsBox = el('div', { class: 'lh-tracker-cards' })
    const rawBox = el('div', { class: 'lh-tracker-raw' })
    rawBox.hidden = true
    const rawArea = el('textarea', { class: 'lh-input', rows: '14' }) as HTMLTextAreaElement
    const saveRawBtn = el('button', { type: 'button', class: 'lh-button' })
    saveRawBtn.textContent = 'Save memo'
    rawBox.append(rawArea, saveRawBtn)

    trackerWrap.append(toolbar, instructRow, notice, cardsBox, rawBox)
    root.append(trackerWrap)

    const xpFoot = el('div', { class: 'lh-tracker-xp' })
    if (slots.foot) slots.foot.replaceChildren(xpFoot)
    else root.append(xpFoot)

    function activeMemo(): string {
        if (historyPos === LIVE) return currentMemo
        const idx = indexAt(historyEntries, historyPos)
        return idx >= 0 ? (historyEntries[idx]?.memo ?? currentMemo) : currentMemo
    }

    function drawTracker(): void {
        const memo = activeMemo()
        posLabel.textContent = describePosition(historyEntries, historyPos)
        const tokens = memoTokenEstimate(memo)
        rawBtn.textContent = showRaw ? 'Cards view' : `Raw (~${tokens} tok)`
        cardsBox.hidden = showRaw
        rawBox.hidden = !showRaw
        rawArea.value = memo

        if (!memo.trim()) {
            cardsBox.innerHTML = '<div class="lh-empty">No state recorded for this chat yet. Send a message or press Run tracker.</div>'
            xpFoot.innerHTML = ''
            return
        }
        const view = buildTrackerView(memo, settings)
        cardsBox.innerHTML = renderTrackerHtml(view)
        xpFoot.innerHTML = renderBottomXpBar(view)
    }

    runBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return setNotice('Open a chat first.')
        setTrackerLight('running')
        setNotice('Running State Tracker…')
        bridge.request('tracker.run', { chatId: cid })
            .then(() => { setTrackerLight('done'); return refresh() })
            .catch((err) => { setTrackerLight('failed'); setNotice(String(err)) })
    })

    stopBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request('tracker.cancel', { chatId: cid }).catch(() => undefined)
        setNotice('Stop requested.')
    })

    rawBtn.addEventListener('click', () => {
        showRaw = !showRaw
        drawTracker()
    })

    saveRawBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request<TrackerResult>('tracker.setMemo', { chatId: cid, memo: rawArea.value })
            .then((res) => {
                currentMemo = res.memo ?? rawArea.value
                historyPos = LIVE
                setNotice('Saved raw memo.')
                drawTracker()
            })
            .catch((err) => setNotice(String(err)))
    })

    prevBtn.addEventListener('click', () => {
        historyPos = stepHistory(historyEntries, historyPos, -1)
        drawTracker()
    })

    nextBtn.addEventListener('click', () => {
        historyPos = stepHistory(historyEntries, historyPos, 1)
        drawTracker()
    })

    async function instruct(instruction: string): Promise<void> {
        const cid = chatId()
        if (!cid || !instruction.trim()) return
        setTrackerLight('running')
        setNotice('Running instructed State Tracker pass…')
        try {
            await bridge.request('tracker.instruct', { chatId: cid, instruction: instruction.trim() })
            setTrackerLight('done')
            await refresh()
        } catch (err) {
            setTrackerLight('failed')
            setNotice(String(err))
        }
    }

    instructBtn.addEventListener('click', () => {
        const text = instructInput.value.trim()
        if (!text) return
        instructInput.value = ''
        void instruct(text)
    })

    // ── Second Widget: Lorebook Agent · World Progression · Campaign Records ─
    const secondaryRoot = slots.scene ?? slots.rest ?? root
    const secHead = slots.sceneHead ?? el('div', { class: 'lh-sec-tabs' })
    const secBody = el('div', { class: 'lh-sec-body' })
    if (!slots.sceneHead) secondaryRoot.append(secHead)
    secondaryRoot.append(secBody)

    const paneAgent = el('div', { class: 'lh-sec-pane' })
    const paneWorld = el('div', { class: 'lh-sec-pane' })
    const paneRecords = el('div', { class: 'lh-sec-pane' })
    paneWorld.hidden = true
    paneRecords.hidden = true
    secBody.append(paneAgent, paneWorld, paneRecords)

    let activeSecTab: 'agent' | 'world' | 'records' = 'agent'
    const tabBtns: Record<'agent' | 'world' | 'records', HTMLButtonElement> = {
        agent: el('button', { type: 'button', class: 'lh-tab lh-tab--active' }) as HTMLButtonElement,
        world: el('button', { type: 'button', class: 'lh-tab' }) as HTMLButtonElement,
        records: el('button', { type: 'button', class: 'lh-tab' }) as HTMLButtonElement,
    }
    tabBtns.agent.textContent = '🧭 Lorebook Agent'
    tabBtns.world.textContent = '🌐 World Progression'
    tabBtns.records.textContent = '📚 Campaign Records'
    secHead.replaceChildren(tabBtns.agent, tabBtns.world, tabBtns.records)

    function selectSecTab(which: 'agent' | 'world' | 'records'): void {
        activeSecTab = which
        paneAgent.hidden = which !== 'agent'
        paneWorld.hidden = which !== 'world'
        paneRecords.hidden = which !== 'records'
        for (const key of ['agent', 'world', 'records'] as const) {
            tabBtns[key].classList.toggle('lh-tab--active', key === which)
        }
        if (which === 'records') void recordsFold.refresh()
        if (which === 'world') void refreshWorld()
        if (which === 'agent') void refreshAgentMeta()
    }
    tabBtns.agent.addEventListener('click', () => selectSecTab('agent'))
    tabBtns.world.addEventListener('click', () => selectSecTab('world'))
    tabBtns.records.addEventListener('click', () => selectSecTab('records'))

    // ── Lorebook Agent pane ──
    const agentStatus = el('div', { class: 'lh-tracker-notice', role: 'status' })
    const campaignRow = el('div', { class: 'lh-tracker-bar' })
    const campaignInput = el('input', { type: 'text', class: 'lh-input', placeholder: 'Campaign prefix for World Books' }) as HTMLInputElement
    const campaignSave = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    campaignSave.textContent = 'Set name'
    campaignRow.append(campaignInput, campaignSave)

    const agentActions = el('div', { class: 'lh-tracker-bar' })
    const agentRunBtn = el('button', { type: 'button', class: 'lh-button' })
    agentRunBtn.textContent = 'Run agent now'
    const agentUndoBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    agentUndoBtn.textContent = 'Undo'
    const agentRedoBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    agentRedoBtn.textContent = 'Redo'
    const agentCleanBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    agentCleanBtn.textContent = 'Cleanup'
    const agentAuditBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    agentAuditBtn.textContent = 'Full audit'
    agentActions.append(agentRunBtn, agentUndoBtn, agentRedoBtn, agentCleanBtn, agentAuditBtn)

    const agentInstructRow = el('div', { class: 'lh-tracker-bar' })
    const agentInstructIn = el('input', { type: 'text', class: 'lh-input', placeholder: 'Direct instruction to Lorebook Agent…' }) as HTMLInputElement
    const agentInstructBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    agentInstructBtn.textContent = 'Send'
    agentInstructRow.append(agentInstructIn, agentInstructBtn)

    const booksList = el('div', { class: 'lh-books-list' })
    const terminalFold = createTerminalFold(el as never, {
        load: () => {
            const cid = chatId()
            if (!cid) return Promise.resolve({ chatId: '', entries: [] } as TerminalResult)
            return bridge.request<TerminalResult>('terminal.get', { chatId: cid })
        },
        clear: () => {
            const cid = chatId()
            if (!cid) return Promise.resolve()
            return bridge.request('terminal.clear', { chatId: cid }).then(() => undefined)
        },
    })

    paneAgent.append(campaignRow, agentActions, agentInstructRow, agentStatus, booksList, terminalFold.root)

    campaignSave.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request<CampaignNameResult>('campaign.name', { chatId: cid, name: campaignInput.value.trim() })
            .then((res) => { campaignInput.value = res.name; agentStatus.textContent = `Campaign set to "${res.name}".`; void refreshAgentMeta() })
            .catch((err) => { agentStatus.textContent = String(err) })
    })

    agentRunBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setAgentLight('running')
        agentStatus.textContent = 'Running Lorebook Agent…'
        bridge.request<AgentRunResult>('agent.run', { chatId: cid })
            .then((res) => { setAgentLight('done'); agentStatus.textContent = res.summary || 'Agent pass finished.'; void refreshAgentMeta() })
            .catch((err) => { setAgentLight('failed'); agentStatus.textContent = String(err) })
    })

    agentInstructBtn.addEventListener('click', () => {
        const cid = chatId()
        const text = agentInstructIn.value.trim()
        if (!cid || !text) return
        agentInstructIn.value = ''
        setAgentLight('running')
        agentStatus.textContent = 'Running instructed agent pass…'
        bridge.request<AgentRunResult>('agent.instruct', { chatId: cid, instruction: text })
            .then((res) => { setAgentLight('done'); agentStatus.textContent = res.summary || 'Instructed pass finished.'; void refreshAgentMeta() })
            .catch((err) => { setAgentLight('failed'); agentStatus.textContent = String(err) })
    })

    agentUndoBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request<AgentUndoResult>('agent.undo', { chatId: cid })
            .then((res) => { agentStatus.textContent = res.summary || 'Undid last agent pass.'; void refreshAgentMeta() })
            .catch((err) => { agentStatus.textContent = String(err) })
    })

    agentRedoBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request<AgentRedoResult>('agent.redo', { chatId: cid })
            .then((res) => { agentStatus.textContent = res.summary || 'Redid agent pass.'; void refreshAgentMeta() })
            .catch((err) => { agentStatus.textContent = String(err) })
    })

    agentCleanBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setAgentLight('running')
        agentStatus.textContent = 'Running Lorebook cleanup…'
        bridge.request<AgentRunResult>('agent.cleanup', { chatId: cid })
            .then((res) => { setAgentLight('done'); agentStatus.textContent = res.summary || 'Cleanup finished.' })
            .catch((err) => { setAgentLight('failed'); agentStatus.textContent = String(err) })
    })

    agentAuditBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setAgentLight('running')
        agentStatus.textContent = 'Running full-chat audit…'
        bridge.request<AgentAuditResult>('agent.audit', { chatId: cid })
            .then((res) => { setAgentLight('done'); agentStatus.textContent = res.summary || 'Full audit finished.'; void refreshAgentMeta() })
            .catch((err) => { setAgentLight('failed'); agentStatus.textContent = String(err) })
    })

    async function refreshAgentMeta(): Promise<void> {
        const cid = chatId()
        if (!cid) return
        const [nameRes, booksRes] = await Promise.all([
            bridge.request<CampaignNameResult>('campaign.name', { chatId: cid }).catch(() => null),
            bridge.request<CampaignBooksResult>('campaign.books', { chatId: cid }).catch(() => null),
        ])
        if (nameRes) campaignInput.value = nameRes.name ?? ''
        booksList.replaceChildren()
        if (booksRes?.books?.length) {
            const title = el('div', { class: 'lh-subhead' })
            title.textContent = 'Campaign World Books'
            booksList.append(title)
            for (const b of booksRes.books) {
                const row = el('div', { class: 'lh-book-row' })
                const dot = el('span')
                dot.textContent = b.attached ? '🟢 ' : '🔴 '
                const name = el('span')
                name.textContent = b.name
                row.append(dot, name)
                if (!b.attached) {
                    const attach = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
                    attach.textContent = 'Attach'
                    attach.addEventListener('click', () => {
                        bridge.request('campaign.attach', { chatId: cid, bookId: b.id })
                            .then(() => refreshAgentMeta())
                            .catch((err) => { agentStatus.textContent = String(err) })
                    })
                    row.append(attach)
                }
                booksList.append(row)
            }
        }
    }

    // ── World Progression pane ──
    const worldStatus = el('div', { class: 'lh-tracker-notice', role: 'status' })
    const worldActions = el('div', { class: 'lh-tracker-bar' })
    const worldRunBtn = el('button', { type: 'button', class: 'lh-button' })
    worldRunBtn.textContent = 'Write report now'
    const worldResetBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    worldResetBtn.textContent = 'Reset timeline'
    const worldConsolidateBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    worldConsolidateBtn.textContent = 'Consolidate'
    worldActions.append(worldRunBtn, worldResetBtn, worldConsolidateBtn)

    const skelFold = el('details', { class: 'lh-dial-card' })
    const skelSum = el('summary')
    skelSum.textContent = 'World Skeleton (Day 0 baseline)'
    const skelBody = el('div', { class: 'lh-dial-body' })
    const skelSource = el('textarea', { class: 'lh-input', rows: '4', placeholder: 'Describe your setting, factions, regions, or conflicts to seed off-screen locations…' }) as HTMLTextAreaElement
    const skelRow = el('div', { class: 'lh-tracker-bar' })
    const skelGenBtn = el('button', { type: 'button', class: 'lh-button' })
    skelGenBtn.textContent = 'Generate skeleton'
    const skelPurgeBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet lh-button--danger' })
    skelPurgeBtn.textContent = 'Purge skeleton'
    skelRow.append(skelGenBtn, skelPurgeBtn)
    skelBody.append(skelSource, skelRow)
    skelFold.append(skelSum, skelBody)

    const worldReportsBox = el('div', { class: 'lh-world-reports' })
    paneWorld.append(worldActions, worldStatus, skelFold, worldReportsBox)

    worldRunBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setWorldLight('running')
        worldStatus.textContent = 'Generating World Progression report…'
        bridge.request<WorldRunResult>('world.run', { chatId: cid })
            .then((res) => { setWorldLight('done'); worldStatus.textContent = res.summary || 'World report generated.'; void refreshWorld() })
            .catch((err) => { setWorldLight('failed'); worldStatus.textContent = String(err) })
    })

    worldResetBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request('world.reset', { chatId: cid })
            .then(() => { worldStatus.textContent = 'Timeline reset.'; void refreshWorld() })
            .catch((err) => { worldStatus.textContent = String(err) })
    })

    worldConsolidateBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setWorldLight('running')
        bridge.request('world.consolidate', { chatId: cid })
            .then(() => { setWorldLight('done'); worldStatus.textContent = 'Consolidated older reports.'; void refreshWorld() })
            .catch((err) => { setWorldLight('failed'); worldStatus.textContent = String(err) })
    })

    skelGenBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        setWorldLight('running')
        worldStatus.textContent = 'Generating World Skeleton…'
        bridge.request<WorldSkeletonResult>('world.skeleton', { chatId: cid, source: skelSource.value })
            .then((res) => { setWorldLight('done'); worldStatus.textContent = `Skeleton ready (${res.counts?.locations ?? 0} locations, ${res.counts?.factions ?? 0} factions).`; void refreshWorld() })
            .catch((err) => { setWorldLight('failed'); worldStatus.textContent = String(err) })
    })

    skelPurgeBtn.addEventListener('click', () => {
        const cid = chatId()
        if (!cid) return
        bridge.request('world.purge', { chatId: cid })
            .then(() => { worldStatus.textContent = 'World Skeleton purged.'; void refreshWorld() })
            .catch((err) => { worldStatus.textContent = String(err) })
    })

    async function refreshWorld(): Promise<void> {
        const cid = chatId()
        if (!cid) return
        const res = await bridge.request<WorldStatusResult>('world.get', { chatId: cid }).catch(() => null)
        worldReportsBox.replaceChildren()
        if (!res) return
        worldStatus.textContent = res.nextDueLabel ? `Next report due: ${res.nextDueLabel}` : `${res.activeReports?.length ?? 0} active reports`
        for (const r of res.activeReports ?? []) {
            const card = el('details', { class: 'lh-dial-card' })
            const s = el('summary')
            s.textContent = r.label || 'World Report'
            const pre = el('pre', { class: 'lh-wr-body' })
            pre.textContent = r.content
            card.append(s, pre)
            worldReportsBox.append(card)
        }
    }

    // ── Campaign Records pane ──
    const recordsFold = createRecordsFold({
        el,
        load: () => {
            const cid = chatId()
            if (!cid) return Promise.resolve({ prefix: '', books: [], mapping: false, mapped: [], allBooks: [] } as CampaignRecordsResult)
            return bridge.request<CampaignRecordsResult>('records.list', { chatId: cid })
        },
        update: (bookId, entryId, patch) => {
            const cid = chatId()
            if (!cid) return Promise.resolve()
            return bridge.request('records.update', { chatId: cid, bookId, entryId, patch }).then(() => undefined)
        },
        remove: (bookId, entryId) => {
            const cid = chatId()
            if (!cid) return Promise.resolve({ prefix: '', books: [], mapping: false, mapped: [], allBooks: [] } as CampaignRecordsResult)
            return bridge.request<CampaignRecordsResult>('records.remove', { chatId: cid, bookId, entryId })
        },
        pin: (bookId, entryId, constant) => {
            const cid = chatId()
            if (!cid) return Promise.resolve()
            return bridge.request('records.pin', { chatId: cid, bookId, entryId, constant }).then(() => undefined)
        },
        confirm: async (message) => {
            if (!host.ui?.showConfirm) return true
            return (await host.ui.showConfirm({ title: 'Campaign Records', message, variant: 'danger', confirmLabel: 'Delete' })).confirmed
        },
        fail: (err) => setNotice(String(err)),
    })
    paneRecords.append(recordsFold.root)

    // ── Live backend events ───────────────────────────────────────────────
    const unsub = bridge.on((event) => {
        if (destroyed) return
        const data = (event.data ?? {}) as Record<string, unknown>
        if (event.name === 'tracker.started' && data.chatId === chatId()) {
            setTrackerLight('running')
        } else if (event.name === 'tracker.changed' && data.chatId === chatId()) {
            setTrackerLight('done')
            if (typeof data.memo === 'string') {
                currentMemo = data.memo
                historyPos = LIVE
                drawTracker()
            }
        } else if (event.name === 'agent.changed' && data.chatId === chatId()) {
            setAgentLight('done')
            if (activeSecTab === 'agent') void refreshAgentMeta()
            if (activeSecTab === 'records') void recordsFold.refresh()
        } else if (event.name === 'world.changed' && data.chatId === chatId()) {
            setWorldLight('done')
            if (activeSecTab === 'world') void refreshWorld()
        }
    })

    async function refresh(): Promise<void> {
        const cid = chatId()
        if (!cid) {
            currentMemo = ''
            historyEntries = []
            historyPos = LIVE
            drawTracker()
            return
        }
        const [tr, hist] = await Promise.all([
            bridge.request<TrackerResult>('tracker.get', { chatId: cid }).catch(() => null),
            bridge.request<TrackerHistoryResult>('tracker.history', { chatId: cid }).catch(() => null),
        ])
        if (destroyed) return
        currentMemo = tr?.memo ?? ''
        historyEntries = hist?.entries ?? []
        historyPos = LIVE
        drawTracker()
        void loreChip.refresh()
        if (activeSecTab === 'agent') void refreshAgentMeta()
        else if (activeSecTab === 'world') void refreshWorld()
        else if (activeSecTab === 'records') void recordsFold.refresh()
    }

    void refresh()

    return {
        refresh,
        setSettings(next) {
            settings = { ...next }
            drawTracker()
        },
        instruct,
        applyStatus(_status) {
            // Status is shown on the settings tab header.
        },
        destroy() {
            destroyed = true
            unsub()
        },
    }
}
