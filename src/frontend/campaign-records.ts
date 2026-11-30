/**
 * Campaign Records UI for Chronicle.
 * Displays, searches, edits, pins, and deletes entries across the campaign's
 * Lorebook Agent and World Progression books.
 */

import type { CampaignRecordsResult, RecordBookDTO, RecordEntryDTO } from '../protocol.js'

type El = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, string>) => HTMLElementTagNameMap[K]

export const RECORDS_FOLD_CSS = `
.lh-records { display: flex; flex-direction: column; gap: 8px; font-size: 0.84em; }
.lh-records-bar { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.lh-records-bar .lh-input { flex: 1 1 120px; }
.lh-records-book { border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.25)); border-radius: var(--lumiverse-radius, 6px); padding: 6px 8px; }
.lh-records-book > summary { cursor: pointer; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.lh-records-list { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.lh-records-entry { border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.2)); border-radius: 5px; padding: 6px; display: flex; flex-direction: column; gap: 6px; }
.lh-records-entry-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; cursor: pointer; }
.lh-records-entry-title { font-weight: 600; }
.lh-records-entry-meta { font-size: 0.82em; opacity: 0.72; }
.lh-records-entry-body { display: flex; flex-direction: column; gap: 6px; }
.lh-records-entry-body textarea { width: 100%; min-height: 110px; box-sizing: border-box; font-family: inherit; }
.lh-records-actions { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.lh-records-status { font-size: 0.82em; opacity: 0.8; }
`

export interface RecordsFoldHost {
    el: El
    load(): Promise<CampaignRecordsResult>
    update(bookId: string, entryId: string, patch: { title?: string; keys?: string[]; content?: string }): Promise<void>
    remove(bookId: string, entryId: string): Promise<CampaignRecordsResult>
    pin(bookId: string, entryId: string, constant: boolean): Promise<void>
    confirm(message: string): Promise<boolean>
    fail(error: unknown): void
}

export interface RecordsFold {
    root: HTMLElement
    refresh(): Promise<void>
}

export function createRecordsFold(host: RecordsFoldHost): RecordsFold {
    const { el } = host
    const root = el('div', { class: 'lh-records' })
    const bar = el('div', { class: 'lh-records-bar' })
    const search = el('input', { type: 'text', class: 'lh-input', placeholder: 'Filter lorebook records…' }) as HTMLInputElement
    const refreshBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
    refreshBtn.textContent = 'Refresh'
    const status = el('div', { class: 'lh-records-status', role: 'status' })
    const container = el('div', { class: 'lh-records-list' })
    bar.append(search, refreshBtn)
    root.append(bar, status, container)

    let data: CampaignRecordsResult | null = null
    const openEntries = new Set<string>()

    function renderEntry(book: RecordBookDTO, entry: RecordEntryDTO): HTMLElement {
        const key = `${book.id}:${entry.id}`
        const card = el('div', { class: 'lh-records-entry' })
        const head = el('div', { class: 'lh-records-entry-head' })
        const title = el('span', { class: 'lh-records-entry-title' })
        title.textContent = `${entry.constant ? '📌 ' : ''}${entry.title}`
        const meta = el('span', { class: 'lh-records-entry-meta' })
        meta.textContent = `~${entry.tokens} tok`
        head.append(title, meta)
        head.addEventListener('click', () => {
            if (openEntries.has(key)) openEntries.delete(key)
            else openEntries.add(key)
            draw()
        })
        card.append(head)

        if (openEntries.has(key)) {
            const body = el('div', { class: 'lh-records-entry-body' })
            const titleIn = el('input', { type: 'text', class: 'lh-input', value: entry.title }) as HTMLInputElement
            const keysIn = el('input', { type: 'text', class: 'lh-input', value: entry.keys.join(', '), placeholder: 'Keywords (comma-separated)' }) as HTMLInputElement
            const contentIn = el('textarea', { class: 'lh-input' }) as HTMLTextAreaElement
            contentIn.value = entry.content

            const actions = el('div', { class: 'lh-records-actions' })
            const saveBtn = el('button', { type: 'button', class: 'lh-button' })
            saveBtn.textContent = 'Save'
            saveBtn.addEventListener('click', () => {
                const keys = keysIn.value.split(',').map((s) => s.trim()).filter(Boolean)
                host.update(book.id, entry.id, { title: titleIn.value.trim(), keys, content: contentIn.value })
                    .then(() => {
                        entry.title = titleIn.value.trim() || entry.title
                        entry.keys = keys
                        entry.content = contentIn.value
                        status.textContent = `Saved "${entry.title}".`
                        draw()
                    })
                    .catch(host.fail)
            })

            const pinBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet' })
            pinBtn.textContent = entry.constant ? 'Unpin' : 'Pin (always active)'
            pinBtn.addEventListener('click', () => {
                const next = !entry.constant
                host.pin(book.id, entry.id, next)
                    .then(() => {
                        entry.constant = next
                        status.textContent = `${next ? 'Pinned' : 'Unpinned'} "${entry.title}".`
                        draw()
                    })
                    .catch(host.fail)
            })

            const delBtn = el('button', { type: 'button', class: 'lh-button lh-button--quiet lh-button--danger' })
            delBtn.textContent = 'Delete'
            delBtn.addEventListener('click', () => {
                host.confirm(`Delete "${entry.title}" from ${book.name}?`)
                    .then((ok) => {
                        if (!ok) return
                        return host.remove(book.id, entry.id).then((fresh) => {
                            data = fresh
                            openEntries.delete(key)
                            status.textContent = `Deleted "${entry.title}".`
                            draw()
                        })
                    })
                    .catch(host.fail)
            })

            actions.append(saveBtn, pinBtn, delBtn)
            body.append(titleIn, keysIn, contentIn, actions)
            card.append(body)
        }

        return card
    }

    function draw(): void {
        container.replaceChildren()
        if (!data) {
            status.textContent = 'Open a chat to view campaign lorebooks.'
            return
        }
        const query = search.value.trim().toLowerCase()
        if (!data.books.length) {
            status.textContent = data.prefix
                ? `No lorebooks found for campaign "${data.prefix}" yet. Run the Lorebook Agent to create them.`
                : 'No campaign lorebooks found for this chat yet.'
            return
        }
        let shownEntries = 0
        for (const book of data.books) {
            const matched = query
                ? book.entries.filter((e) =>
                    e.title.toLowerCase().includes(query)
                    || e.keys.some((k) => k.toLowerCase().includes(query))
                    || e.content.toLowerCase().includes(query))
                : book.entries
            if (query && !matched.length) continue
            shownEntries += matched.length
            const fold = el('details', { class: 'lh-records-book' }) as HTMLDetailsElement
            if (query) fold.open = true
            const summary = el('summary')
            const label = el('span')
            label.textContent = `${book.kind || book.name} (${matched.length})`
            summary.append(label)
            const list = el('div', { class: 'lh-records-list' })
            for (const entry of matched) list.append(renderEntry(book, entry))
            fold.append(summary, list)
            container.append(fold)
        }
        status.textContent = `${data.books.length} lorebook${data.books.length === 1 ? '' : 's'} · ${shownEntries} entr${shownEntries === 1 ? 'y' : 'ies'}`
    }

    search.addEventListener('input', draw)
    refreshBtn.addEventListener('click', () => { void refresh() })

    async function refresh(): Promise<void> {
        status.textContent = 'Loading records…'
        try {
            data = await host.load()
            draw()
        } catch (err) {
            status.textContent = ''
            host.fail(err)
        }
    }

    return { root, refresh }
}
