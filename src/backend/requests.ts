/**
 * RPC request router for Chronicle's frontend-to-backend bridge.
 * Handles only the active Chronicle subsystems: Settings/Cartridge, Prefs,
 * Connections, Status, State Tracker, Wizard, Lorebook Agent, Campaign Records,
 * Terminal, and World Progression.
 */

import type { SettingsStore } from './settings-store.js'
import type { MemoStore } from './memo-store.js'
import type { MemoHistoryStore } from './memo-history.js'
import type { QuestArchiveStore } from './quest-archive.js'
import type { ReportHistoryStore } from './report-history.js'
import type { PrefsStore } from './prefs-store.js'
import type { Maintenance } from './maintenance.js'
import type { InFlightPasses } from './in-flight.js'
import type { Terminal } from './terminal.js'
import type { CampaignRecords } from './campaign-records.js'
import type { WorldProgression } from './world-pass.js'
import type { Wizard } from './wizard.js'
import type { createLoreLoad } from './lore-load.js'
type LoreLoad = ReturnType<typeof createLoreLoad>
import type { CampaignBooks } from './campaign-books.js'
import type { CampaignNamer } from './campaign-name.js'
import type { FullAudit } from './agent-audit.js'
import type { CardAiEdit } from './card-ai-edit.js'
import type { TrackerPassOutcome } from './tracker-pass.js'
import type {
    AgentRedoResult,
    AgentRunResult,
    AgentUndoResult,
    ConnectionChoice,
    RequestMessage,
    ResponseMessage,
    StatusResult,
    WorldBooksResult,
} from '../protocol.js'
import { CHANNEL } from '../protocol.js'

export interface RequestDeps {
    store: SettingsStore
    memos: MemoStore
    memoHistory: MemoHistoryStore
    questArchive: QuestArchiveStore
    reportHistory: ReportHistoryStore
    prefs: PrefsStore
    maintenance: Maintenance
    inFlight: InFlightPasses
    terminal: Terminal
    records: CampaignRecords
    world: WorldProgression
    wizard: Wizard
    loreLoad: LoreLoad
    campaignBooks: CampaignBooks
    campaignNamer: CampaignNamer
    fullAudit: FullAudit
    cardAiEdit: CardAiEdit
    listConnections: (userId?: string) => Promise<{ connections: ConnectionChoice[]; unavailable?: string }>
    listWorldBooks: (userId?: string) => Promise<WorldBooksResult>
    readStatus: (userId?: string) => Promise<StatusResult>
    runTracker: (chatId: string, userId?: string, instruction?: string) => Promise<TrackerPassOutcome>
    runAgent: (chatId: string, userId?: string, instruction?: string) => Promise<AgentRunResult>
    undoAgent: (chatId: string, userId?: string) => Promise<AgentUndoResult>
    redoAgent: (chatId: string, userId?: string) => Promise<AgentRedoResult>
    cleanupAgent: (chatId: string, userId?: string) => Promise<AgentRunResult>
    emit: (name: string, data: unknown, userId?: string) => void
}

function asObj(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function reqStr(obj: Record<string, unknown>, key: string): string {
    const v = obj[key]
    if (typeof v !== 'string' || !v.trim()) throw new Error(`Missing required parameter: ${key}`)
    return v
}

export async function handleRequest(
    request: RequestMessage,
    deps: RequestDeps,
    userId?: string,
): Promise<ResponseMessage> {
    const payload = asObj(request.payload)
    try {
        const data = await dispatch(request.op, payload, deps, userId)
        return { channel: CHANNEL, kind: 'response', id: request.id, ok: true, data }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { channel: CHANNEL, kind: 'response', id: request.id, ok: false, error: message }
    }
}

async function dispatch(
    op: string,
    payload: Record<string, unknown>,
    deps: RequestDeps,
    userId?: string,
): Promise<unknown> {
    switch (op) {
        case 'status.get':
            return deps.readStatus(userId)

        case 'connections.list':
            return deps.listConnections(userId)

        // ── Settings & Cartridges ──
        case 'settings.get':
            return { settings: await deps.store.load(userId) }

        case 'settings.patch': {
            const patch = asObj(payload.patch)
            const settings = await deps.store.patch(patch, userId)
            deps.emit('settings.changed', { settings }, userId)
            return { settings }
        }

        case 'settings.factory':
            return { settings: deps.store.factory() }

        case 'settings.reset': {
            const group = typeof payload.group === 'string' ? payload.group : undefined
            const settings = await deps.store.reset(group, userId)
            deps.emit('settings.changed', { settings }, userId)
            return { settings }
        }

        case 'cartridge.export': {
            const groups = Array.isArray(payload.groups) ? (payload.groups as string[]) : undefined
            return deps.store.exportCartridge(groups, userId)
        }

        case 'cartridge.import': {
            const groups = Array.isArray(payload.groups) ? (payload.groups as string[]) : undefined
            const settings = await deps.store.importCartridge(payload.cartridge, groups, userId)
            deps.emit('settings.changed', { settings }, userId)
            return { settings }
        }

        case 'maintenance.wipe':
            return deps.maintenance.wipe(payload, userId)

        // ── Preferences & Per-Chat Switch ──
        case 'prefs.get':
            return { prefs: await deps.prefs.load(userId) }

        case 'prefs.patch': {
            const patch = asObj(payload.patch)
            const next = await deps.prefs.patch(patch, userId)
            deps.emit('prefs.changed', { prefs: next }, userId)
            return { prefs: next }
        }

        case 'chat.enable': {
            const chatId = reqStr(payload, 'chatId')
            const enabled = payload.enabled !== false
            const current = await deps.prefs.load(userId)
            const disabledChats = { ...(current.disabledChats ?? {}) }
            if (enabled) delete disabledChats[chatId]
            else disabledChats[chatId] = true
            const next = await deps.prefs.patch({ disabledChats }, userId)
            deps.emit('prefs.changed', { prefs: next }, userId)
            return { prefs: next }
        }

        // ── State Tracker ──
        case 'tracker.get': {
            const chatId = reqStr(payload, 'chatId')
            const [record, archive] = await Promise.all([
                deps.memos.load(chatId, userId),
                deps.questArchive.load(chatId, userId),
            ])
            return {
                chatId,
                memo: record.memo,
                updatedAt: record.updatedAt,
                lastPass: record.lastPass,
                archivedQuests: archive.quests,
            }
        }

        case 'tracker.setMemo': {
            const chatId = reqStr(payload, 'chatId')
            const memo = typeof payload.memo === 'string' ? payload.memo : ''
            const record = await deps.memos.save(chatId, memo, userId)
            deps.emit('tracker.changed', { chatId, memo: record.memo }, userId)
            return { chatId, memo: record.memo, updatedAt: record.updatedAt }
        }

        case 'tracker.run': {
            const chatId = reqStr(payload, 'chatId')
            return deps.runTracker(chatId, userId)
        }

        case 'tracker.instruct': {
            const chatId = reqStr(payload, 'chatId')
            const instruction = reqStr(payload, 'instruction')
            return deps.runTracker(chatId, userId, instruction)
        }

        case 'tracker.cancel': {
            const chatId = reqStr(payload, 'chatId')
            return { cancelled: deps.inFlight.cancel('tracker', chatId) }
        }

        case 'tracker.history': {
            const chatId = reqStr(payload, 'chatId')
            const history = await deps.memoHistory.load(chatId, userId)
            return { chatId, entries: history.entries }
        }

        case 'tracker.restore': {
            const chatId = reqStr(payload, 'chatId')
            const memo = typeof payload.memo === 'string' ? payload.memo : ''
            const record = await deps.memos.save(chatId, memo, userId)
            deps.emit('tracker.changed', { chatId, memo: record.memo }, userId)
            return { chatId, memo: record.memo, updatedAt: record.updatedAt }
        }

        case 'tracker.clearArchive': {
            const chatId = reqStr(payload, 'chatId')
            await deps.questArchive.clear(chatId, userId)
            return { chatId, archivedQuests: [] }
        }

        case 'card.aiEdit': {
            const chatId = reqStr(payload, 'chatId')
            const tag = reqStr(payload, 'tag')
            const instruction = reqStr(payload, 'instruction')
            return deps.cardAiEdit.run({ chatId, tag, instruction, userId })
        }

        case 'reports.history': {
            const chatId = reqStr(payload, 'chatId')
            return deps.reportHistory.load(chatId, userId)
        }

        // ── Wizard (Game System & Custom Module Wizard) ──
        case 'wizard.draft': {
            return deps.wizard.draft({
                chatId: typeof payload.chatId === 'string' ? payload.chatId : undefined,
                description: reqStr(payload, 'description'),
                effectOwner: payload.effectOwner === 'gm' ? 'gm' : 'tracker',
                userId,
            })
        }

        case 'wizard.revise': {
            return deps.wizard.revise({
                chatId: typeof payload.chatId === 'string' ? payload.chatId : undefined,
                draft: payload.draft as never,
                mode: (typeof payload.mode === 'string' ? payload.mode : 'revise') as never,
                feedback: typeof payload.feedback === 'string' ? payload.feedback : undefined,
                userId,
            })
        }

        // ── Lorebook Agent & Campaign Records ──
        case 'agent.run': {
            const chatId = reqStr(payload, 'chatId')
            return deps.runAgent(chatId, userId)
        }

        case 'agent.instruct': {
            const chatId = reqStr(payload, 'chatId')
            const instruction = reqStr(payload, 'instruction')
            return deps.runAgent(chatId, userId, instruction)
        }

        case 'agent.cancel': {
            const chatId = reqStr(payload, 'chatId')
            return { cancelled: deps.inFlight.cancel('agent', chatId) }
        }

        case 'agent.undo': {
            const chatId = reqStr(payload, 'chatId')
            return deps.undoAgent(chatId, userId)
        }

        case 'agent.redo': {
            const chatId = reqStr(payload, 'chatId')
            return deps.redoAgent(chatId, userId)
        }

        case 'agent.cleanup': {
            const chatId = reqStr(payload, 'chatId')
            return deps.cleanupAgent(chatId, userId)
        }

        case 'agent.audit': {
            const chatId = reqStr(payload, 'chatId')
            return deps.fullAudit.run(chatId, userId)
        }

        case 'agent.audit.stop': {
            const chatId = reqStr(payload, 'chatId')
            return { stopped: deps.fullAudit.stop(chatId) }
        }

        case 'campaign.name': {
            const chatId = reqStr(payload, 'chatId')
            if (typeof payload.name === 'string') {
                return deps.campaignNamer.set(chatId, payload.name, userId)
            }
            return deps.campaignNamer.get(chatId, userId)
        }

        case 'campaign.books': {
            const chatId = reqStr(payload, 'chatId')
            return deps.campaignBooks.list(chatId, userId)
        }

        case 'campaign.attach': {
            const chatId = reqStr(payload, 'chatId')
            const bookId = reqStr(payload, 'bookId')
            return deps.campaignBooks.attach(chatId, bookId, userId)
        }

        case 'records.list': {
            const chatId = reqStr(payload, 'chatId')
            return deps.records.list(chatId, userId)
        }

        case 'records.update': {
            const chatId = reqStr(payload, 'chatId')
            const bookId = reqStr(payload, 'bookId')
            const entryId = reqStr(payload, 'entryId')
            const patch = asObj(payload.patch)
            return deps.records.update(chatId, bookId, entryId, patch as never, userId)
        }

        case 'records.remove': {
            const chatId = reqStr(payload, 'chatId')
            const bookId = reqStr(payload, 'bookId')
            const entryId = reqStr(payload, 'entryId')
            return deps.records.remove(chatId, bookId, entryId, userId)
        }

        case 'records.pin': {
            const chatId = reqStr(payload, 'chatId')
            const bookId = reqStr(payload, 'bookId')
            const entryId = reqStr(payload, 'entryId')
            return deps.records.pin(chatId, bookId, entryId, payload.constant === true, userId)
        }

        case 'lore.load': {
            const chatId = reqStr(payload, 'chatId')
            return deps.loreLoad.inspect(chatId, userId)
        }

        case 'lore.activated': {
            const chatId = reqStr(payload, 'chatId')
            return deps.loreLoad.activated(chatId, userId)
        }

        case 'terminal.get': {
            const chatId = reqStr(payload, 'chatId')
            return { chatId, entries: deps.terminal.read(chatId) }
        }

        case 'terminal.clear': {
            const chatId = reqStr(payload, 'chatId')
            deps.terminal.clear(chatId)
            return { chatId, entries: [] }
        }

        // ── World Progression ──
        case 'world.books':
            return deps.listWorldBooks(userId)

        case 'world.get': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.status(chatId, userId)
        }

        case 'world.run': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.run(chatId, userId, { manual: true })
        }

        case 'world.reset': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.reset(chatId, userId)
        }

        case 'world.skeleton': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.generateSkeleton(chatId, payload as never, userId)
        }

        case 'world.purge': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.purgeSkeleton(chatId, userId)
        }

        case 'world.skeletonSource': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.skeletonSource(chatId, userId)
        }

        case 'world.consolidate': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.consolidate(chatId, userId)
        }

        case 'world.overrideNext': {
            const chatId = reqStr(payload, 'chatId')
            return deps.world.overrideNext(chatId, String(payload.time ?? ''), userId)
        }

        default:
            throw new Error(`Unknown Chronicle request: ${op}`)
    }
}
