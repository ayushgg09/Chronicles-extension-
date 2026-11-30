/**
 * Campaign Records backend for Chronicle.
 * Lists, edits, pins, and removes entries across the campaign's Lorebook Agent
 * and World Progression books — without maps, portraits, or relationship bars.
 */

import { bookBelongsToCampaign, resolveCampaignPrefix } from '../agent/campaign.js'
import { stripMapSection } from '../tracker/text-clean.js'
import type { CampaignRecordsResult, RecordBookDTO, RecordEntryDTO, RecordEntryResult } from '../protocol.js'

export interface RecordsLoreStore {
    listBooks(): Promise<Array<{ id: string; name: string }>>
    listEntries(bookId: string): Promise<Array<{
        id: string
        name: string
        keys: string[]
        secondaryKeys?: string[]
        content: string
        constant?: boolean
        enabled?: boolean
        extensions?: Record<string, unknown>
    }>>
    updateEntry(
        bookId: string,
        entryId: string,
        patch: { name?: string; keys?: string[]; content?: string; constant?: boolean; enabled?: boolean },
    ): Promise<unknown>
    deleteEntry(bookId: string, entryId: string): Promise<unknown>
}

export interface CampaignRecordsDeps {
    store: (userId: string | undefined) => RecordsLoreStore
    campaignName: (chatId: string, userId: string | undefined) => Promise<string>
    log: { info(m: string): void; warn(m: string): void }
}

export interface CampaignRecords {
    list(chatId: string, userId: string | undefined): Promise<CampaignRecordsResult>
    update(
        chatId: string,
        bookId: string,
        entryId: string,
        patch: { title?: string; keys?: string[]; content?: string },
        userId: string | undefined,
    ): Promise<RecordEntryResult>
    remove(chatId: string, bookId: string, entryId: string, userId: string | undefined): Promise<CampaignRecordsResult>
    pin(chatId: string, bookId: string, entryId: string, constant: boolean, userId: string | undefined): Promise<RecordEntryResult>
}

function estimateTokens(content: string): number {
    return Math.ceil(stripMapSection(content).length / 4)
}

function bookKind(name: string, prefix: string): string {
    if (!prefix) return name
    const lead = `${prefix}_`
    return name.toLowerCase().startsWith(lead.toLowerCase()) ? name.slice(lead.length) : name
}

function entryDTO(entry: {
    id: string
    name: string
    keys: string[]
    content: string
    constant?: boolean
    enabled?: boolean
}): RecordEntryDTO {
    const content = stripMapSection(entry.content)
    return {
        id: entry.id,
        title: entry.name || '(untitled)',
        keys: Array.isArray(entry.keys) ? entry.keys : [],
        content,
        tokens: estimateTokens(content),
        constant: entry.constant === true,
        enabled: entry.enabled !== false,
        mapped: false,
    }
}

export function createCampaignRecords(deps: CampaignRecordsDeps): CampaignRecords {
    async function loadOwned(chatId: string, userId: string | undefined) {
        const prefix = resolveCampaignPrefix({ chatId, override: await deps.campaignName(chatId, userId) })
        const store = deps.store(userId)
        const allBooks = await store.listBooks()
        const owned = prefix
            ? allBooks.filter((b) => bookBelongsToCampaign(b.name, prefix))
            : []
        const sortedAll = allBooks.map((b) => b.name).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
        return { prefix, store, owned, all: sortedAll }
    }

    async function list(chatId: string, userId: string | undefined): Promise<CampaignRecordsResult> {
        const { prefix, store, owned, all } = await loadOwned(chatId, userId)
        const books: RecordBookDTO[] = []
        for (const book of owned) {
            const entries = (await store.listEntries(book.id)).map(entryDTO)
            books.push({
                id: book.id,
                name: book.name,
                kind: bookKind(book.name, prefix),
                entries,
            })
        }
        return { prefix, books, mapping: false, mapped: [], allBooks: all }
    }

    return {
        list,
        async update(chatId, bookId, entryId, patch, userId) {
            const store = deps.store(userId)
            const entries = await store.listEntries(bookId)
            const current = entries.find((e) => e.id === entryId)
            if (!current) throw new Error('Lorebook entry not found.')

            const nextTitle = patch.title !== undefined ? String(patch.title).trim() || current.name : current.name
            const nextKeys = patch.keys !== undefined
                ? [...new Set(patch.keys.map((k) => String(k ?? '').trim()).filter(Boolean))]
                : current.keys
            const nextContent = patch.content !== undefined ? String(patch.content) : current.content

            await store.updateEntry(bookId, entryId, {
                name: nextTitle,
                keys: nextKeys,
                content: nextContent,
            })
            deps.log.info(`records: updated "${nextTitle}" in chat ${chatId}`)
            return {
                bookId,
                entry: entryDTO({ ...current, name: nextTitle, keys: nextKeys, content: nextContent }),
            }
        },
        async remove(chatId, bookId, entryId, userId) {
            const store = deps.store(userId)
            await store.deleteEntry(bookId, entryId)
            deps.log.info(`records: deleted entry ${entryId} from chat ${chatId}`)
            return list(chatId, userId)
        },
        async pin(chatId, bookId, entryId, constant, userId) {
            const store = deps.store(userId)
            const entries = await store.listEntries(bookId)
            const current = entries.find((e) => e.id === entryId)
            if (!current) throw new Error('Lorebook entry not found.')
            await store.updateEntry(bookId, entryId, { constant })
            deps.log.info(`records: ${constant ? 'pinned' : 'unpinned'} "${current.name}" in chat ${chatId}`)
            return {
                bookId,
                entry: entryDTO({ ...current, constant }),
            }
        },
    }
}
