/**
 * Chronicle backend entry point — runs in Lumiverse's isolated Spindle Bun runtime.
 *
 * Strictly preset-neutral:
 *   - Injects ONLY factual background state (State Tracker memo) and optional
 *     off-screen World Progression reports, both wrapped as reference-only context.
 *   - Never injects narrator rulebooks, dice queues, dice tools, CYOA menus,
 *     player cards, relationship bars, or persistent maps.
 *   - Runs State Tracker, World Progression, and Lorebook Agent passes quietly
 *     on GENERATION_ENDED without blocking main generation.
 */

import type { SpindleAPI } from 'lumiverse-spindle-types'

import { CHANNEL, isRequest, type ResponseMessage, type StatusResult, type AgentRunResult } from './protocol.js'
import { SettingsStore } from './backend/settings-store.js'
import { MemoStore } from './backend/memo-store.js'
import { MemoHistoryStore } from './backend/memo-history.js'
import { QuestArchiveStore } from './backend/quest-archive.js'
import { ReportHistoryStore } from './backend/report-history.js'
import { PrefsStore } from './backend/prefs-store.js'
import { WorldStore } from './backend/world-store.js'
import { createGeneration } from './backend/generation.js'
import { createNarratorConnection } from './backend/narrator-connection.js'
import { composeInjectionProviders, registerStateInterceptor } from './backend/interceptor.js'
import { createMemoInjection } from './backend/injection.js'
import { createWorldInjection } from './backend/world-injection.js'
import { createTrackerPass } from './backend/tracker-pass.js'
import { maybeRunTrackerPass } from './backend/tracker-cadence.js'
import { createWorldProgression } from './backend/world-pass.js'
import { createWorldLoreReader } from './backend/world-lore.js'
import { createWizard } from './backend/wizard.js'
import { createCardAiEdit } from './backend/card-ai-edit.js'
import { createCampaignNamer } from './backend/campaign-name.js'
import { createCampaignBooks } from './backend/campaign-books.js'
import { createCampaignRecords } from './backend/campaign-records.js'
import { createBookMaker } from './backend/book-maker.js'
import { createLoreLoad } from './backend/lore-load.js'
import { createTerminal } from './backend/terminal.js'
import { createMaintenance } from './backend/maintenance.js'
import { createAutoCleanup, runCleanupPass } from './backend/agent-cleanup.js'
import { createFullAudit } from './backend/agent-audit.js'
import { InFlightPasses } from './backend/in-flight.js'
import { frameworkOff } from './backend/chat-switch.js'
import { autoPassLookback, decideAutoPass, watermarkAfterRollback } from './backend/auto-pass.js'
import { dropLatestLorePass, latestLorePass, recordLorePass } from './backend/lore-history.js'
import {
    agentPassOptions,
    connectionField,
    runAgentPass,
    redoAgentPass,
    undoAgentPass,
    undoAgentPassForMessage,
    type AgentPassDeps,
} from './backend/agent-pass.js'
import { createRedoStack } from './agent/redo.js'
import { resolveCampaignPrefix } from './agent/campaign.js'
import type { LoreStore } from './agent/writer.js'
import { auditPermissions, checkPermissions, reportDeniedPermissions } from './backend/permissions.js'
import { handleRequest } from './backend/requests.js'

declare const spindle: SpindleAPI

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
}

function emit(name: string, data: unknown, userId?: string): void {
    spindle.sendToFrontend({ channel: CHANNEL, kind: 'event', name, data }, userId)
}

// ── Startup permission audit ──────────────────────────────────────────────
auditPermissions(spindle.permissions, spindle.log)
const disposeDeniedLog = reportDeniedPermissions(spindle.permissions, spindle.log)

// ── Persistent per-user stores ────────────────────────────────────────────
const store = new SettingsStore(spindle.userStorage)
const memos = new MemoStore(spindle.userStorage)
const memoHistory = new MemoHistoryStore(spindle.userStorage)
const questArchive = new QuestArchiveStore(spindle.userStorage)
const reportHistory = new ReportHistoryStore(spindle.userStorage)
const worldState = new WorldStore(spindle.userStorage)
const prefs = new PrefsStore(spindle.userStorage)

const inFlight = new InFlightPasses()
const redoStack = createRedoStack()
const terminal = createTerminal({
    send: (chatId, userId, step) => emit('terminal.step', { chatId, step }, userId),
})

// ── Connections & macro-resolving generation wrapper ──────────────────────
const narratorConnection = createNarratorConnection({
    listConnections: async (userId) => (await spindle.connections.list(userId)).map((p) => ({
        id: p.id,
        name: p.name,
        provider: p.provider,
        model: p.model,
        isDefault: p.isDefault,
    })),
    getChat: async (chatId, userId) => {
        const chat = await spindle.chats.get(chatId, userId)
        return { connectionId: chat?.connectionId }
    },
    log: spindle.log,
})

const generation = createGeneration({
    generate: spindle.generate,
    macros: spindle.macros,
    log: spindle.log,
    connection: (chatId, userId) => narratorConnection.resolve(chatId, userId),
    maxTokens: (userId) => prefs.load(userId).then((p) => p.passMaxTokens),
})

// ── Lorebook adapter over Spindle world_books ─────────────────────────────
function loreStoreFor(userId?: string): LoreStore {
    const books = spindle.world_books
    return {
        listBooks: async () => (await books.list({ limit: 200, userId })).data.map((b) => ({ id: b.id, name: b.name })),
        createBook: async (name) => {
            const made = await books.create({ name }, userId)
            return { id: made.id, name: made.name }
        },
        listEntries: async (bookId) => (await books.listEntries(bookId, { limit: 500, userId })).data.map((e) => ({
            id: e.id,
            name: e.name ?? '',
            keys: Array.isArray(e.keys) ? e.keys : [],
            secondaryKeys: Array.isArray(e.secondaryKeys) ? e.secondaryKeys : [],
            content: String(e.content ?? ''),
            constant: e.constant === true,
            enabled: e.enabled !== false,
            extensions: (e.extensions ?? {}) as Record<string, unknown>,
        })),
        createEntry: async (bookId, entry) => {
            const created = await books.createEntry(bookId, entry as never, userId)
            return { id: created.id }
        },
        updateEntry: async (bookId, entryId, patch) => {
            await books.updateEntry(bookId, entryId, patch as never, userId)
        },
        deleteEntry: async (bookId, entryId) => {
            await books.deleteEntry(bookId, entryId, userId)
        },
    }
}

const bookMaker = createBookMaker({
    list: async (userId) => (await spindle.world_books.list({ limit: 200, userId })).data.map((b) => ({ id: b.id, name: b.name })),
    create: async (name, userId) => {
        const made = await spindle.world_books.create({ name }, userId)
        return { id: made.id, name: made.name }
    },
    log: spindle.log,
})

const campaignNamer = createCampaignNamer({
    storage: spindle.userStorage,
    chats: spindle.chats,
    characters: spindle.characters,
    log: spindle.log,
})

const campaignBooks = createCampaignBooks({
    worldBooks: spindle.world_books,
    chats: spindle.chats,
    characters: spindle.characters,
    campaignName: (chatId, userId) => campaignNamer.get(chatId, userId).then((r) => r.name),
    prefs: (userId) => prefs.load(userId),
    log: spindle.log,
})

const records = createCampaignRecords({
    store: (userId) => loreStoreFor(userId),
    campaignName: (chatId, userId) => campaignNamer.get(chatId, userId).then((r) => r.name),
    log: spindle.log,
})

const loreLoad = createLoreLoad({
    worldBooks: spindle.world_books,
    chats: spindle.chats,
    characters: spindle.characters,
    log: spindle.log,
})

const worldLore = createWorldLoreReader({
    worldBooks: spindle.world_books,
    chats: spindle.chats,
    characters: spindle.characters,
    prefs: (userId) => prefs.load(userId),
    log: spindle.log,
})

// ── Preset-neutral prompt interceptor (background state + world only) ─────
const stateInjection = composeInjectionProviders(
    [
        createMemoInjection({ memos, log: spindle.log }),
        createWorldInjection({
            state: (chatId, userId) => worldState.snapshot(chatId, userId),
            enabled: (userId) => prefs.snapshot(userId)?.worldProgressionEnabled === true,
        }),
    ],
    spindle.log,
)

const disposeInterceptor = registerStateInterceptor({
    host: spindle,
    log: spindle.log,
    getInjection: (context) => {
        narratorConnection.seen(context as never)
        const off = frameworkOff(prefs.snapshot(context.userId), context.chatId)
        if (off) {
            if (!context.isDryRun) {
                spindle.log.info(
                    off === 'chat'
                        ? `chronicle: paused for chat ${context.chatId}; nothing injected`
                        : 'chronicle: paused globally; nothing injected',
                )
            }
            return null
        }
        return stateInjection(context)
    },
    resolveMacros: async (text, context) => {
        const { text: resolved } = await spindle.macros.resolve(text, {
            userId: context.userId,
            chatId: context.chatId,
        })
        return resolved
    },
})

// ── State Tracker pass ────────────────────────────────────────────────────
const trackerPass = createTrackerPass({
    steps: (chatId, userId) => terminal.bind('state_tracker', chatId, userId),
    chat: spindle.chat,
    settings: store,
    memos,
    archive: questArchive,
    history: memoHistory,
    reports: reportHistory,
    generate: generation,
    signal: (chatId) => inFlight.current('tracker', chatId),
    historyStates: async (userId) => (await prefs.load(userId)).trackerHistoryStates,
    outputSuffix: async (userId) => (await prefs.load(userId)).trackerUserPromptSuffix,
    fullReview: async (userId) => (await prefs.load(userId)).trackerFullReviewMode,
    worldLore: (chatId, userId) => worldLore.read(chatId, userId),
    swipeRollback: async (userId) => (await prefs.load(userId)).trackerSwipeRollback,
    connectionId: async (userId) => connectionField(await prefs.load(userId), 'trackerConnectionId'),
    lookback: async (userId) => {
        const p = await prefs.load(userId)
        return { mode: p.trackerLookbackMode, count: p.trackerLookbackCount }
    },
    log: spindle.log,
    onStarted: (started) => emit('tracker.started', started, started.userId),
    onFinished: (done) => {
        emit('tracker.changed', {
            chatId: done.chatId,
            memo: done.memo,
            report: done.report,
            messageId: done.messageId,
            archivedQuests: done.archivedQuests,
        }, done.userId)
    },
})

// ── World Progression engine ──────────────────────────────────────────────
const world = createWorldProgression({
    store: worldState,
    lore: (userId) => loreStoreFor(userId) as never,
    settings: store,
    prefs,
    chat: spindle.chat,
    memos,
    generate: generation,
    campaignName: (chatId, userId) => campaignNamer.get(chatId, userId).then((r) => r.name),
    ensureBook: (name, userId) => bookMaker.ensure(name, userId),
    attachBook: (chatId, bookId, userId) => campaignBooks.attachIfWanted(chatId, bookId, userId),
    connectionId: async (userId) => connectionField(await prefs.load(userId), 'agentConnectionId'),
    log: spindle.log,
    onChanged: (chatId, userId) => emit('world.changed', { chatId }, userId),
})

// ── Lorebook Agent helpers ────────────────────────────────────────────────
function keepAgentResult(chatId: string, result: AgentRunResult, userId?: string): void {
    reportHistory.recordAgent(chatId, result, userId).catch((err: unknown) => {
        spindle.log.warn(`chronicle: could not record agent report: ${describeError(err)}`)
    })
}

function agentDepsFor(chatId: string, userId?: string): AgentPassDeps {
    return {
        steps: terminal.bind('lorebook_agent', chatId, userId),
        chat: spindle.chat,
        settings: store,
        prefs,
        memos,
        lore: loreStoreFor(userId),
        generate: generation,
        signal: () => inFlight.current('agent', chatId),
        campaignName: () => campaignNamer.get(chatId, userId).then((r) => r.name),
        ensureBook: (name) => bookMaker.ensure(name, userId),
        attachBook: (bookId) => campaignBooks.attachIfWanted(chatId, bookId, userId),
        connectionId: async () => connectionField(await prefs.load(userId), 'agentConnectionId'),
        log: spindle.log,
        recordPass: (record) => recordLorePass(spindle.userStorage, chatId, record, userId),
        redoStack,
    }
}

const autoCleanup = createAutoCleanup({
    prefs,
    run: (chatId, userId) => runCleanupPass(agentDepsFor(chatId, userId), chatId, userId),
    log: spindle.log,
})

const fullAudit = createFullAudit({
    chat: spindle.chat,
    prefs,
    runChunk: (chatId, userId, options) => runAgentPass(agentDepsFor(chatId, userId), chatId, userId, options),
    emit: (event, data, userId) => emit(event, data, userId),
    log: spindle.log,
})

// ── Game System / Custom Module Wizard & Card AI Edit ─────────────────────
const wizard = createWizard({
    chat: spindle.chat,
    settings: store,
    prefs,
    memos,
    loreLoad,
    generate: generation,
    connectionId: async (userId) => connectionField(await prefs.load(userId), 'trackerConnectionId'),
    log: spindle.log,
})

const cardAiEdit = createCardAiEdit({
    memos,
    settings: store,
    generate: generation,
    connectionId: async (userId) => connectionField(await prefs.load(userId), 'trackerConnectionId'),
    log: spindle.log,
    onSaved: (chatId, memo, userId) => emit('tracker.changed', { chatId, memo }, userId),
})

const maintenance = createMaintenance({
    store,
    memos,
    memoHistory,
    questArchive,
    reportHistory,
    worldState,
    prefs,
    log: spindle.log,
})

// ── Background pass orchestration on GENERATION_ENDED ─────────────────────
const disposeGenEnded = spindle.on('GENERATION_ENDED', (payload) => {
    const chatId = payload?.chatId
    const userId = payload?.userId
    if (!chatId) return

    void (async () => {
        const userPrefs = await prefs.load(userId).catch(() => null)
        if (frameworkOff(userPrefs, chatId)) return

        // 1. State Tracker pass (with cadence & swipe rollback)
        const outcome = await maybeRunTrackerPass({
            chatId,
            userId,
            messageId: payload.messageId,
            isSwipe: payload.isSwipe,
            prefs: userPrefs,
            run: () => inFlight.run('tracker', chatId, () => trackerPass.run({
                chatId,
                userId,
                trigger: 'reply',
                messageId: payload.messageId,
                isSwipe: payload.isSwipe,
            })),
            log: spindle.log,
        })

        // 2. World Progression check (driven by updated [TIME] block)
        if (userPrefs?.worldProgressionEnabled && outcome?.memo) {
            await world.maybeRunAfterTracker(chatId, outcome.memo, userId).catch((err: unknown) => {
                spindle.log.warn(`world: background pass failed: ${describeError(err)}`)
            })
        }

        // 3. Lorebook Agent auto-pass
        if (userPrefs?.agentEnabled !== false) {
            if (payload.isSwipe && userPrefs?.agentSwipeRollback !== false && payload.messageId) {
                const last = await latestLorePass(spindle.userStorage, chatId, userId).catch(() => null)
                if (last && last.messageId === payload.messageId) {
                    await undoAgentPassForMessage(agentDepsFor(chatId, userId), chatId, payload.messageId, userId).catch(() => undefined)
                    await dropLatestLorePass(spindle.userStorage, chatId, userId).catch(() => undefined)
                    await watermarkAfterRollback(spindle.userStorage, chatId, userId).catch(() => undefined)
                }
            }
            const decision = await decideAutoPass({
                storage: spindle.userStorage,
                chat: spindle.chat,
                chatId,
                userId,
                runEvery: userPrefs?.agentRunEvery ?? 3,
            }).catch(() => ({ shouldRun: false, sinceIndex: 0 }))

            if (decision.shouldRun) {
                const lookback = autoPassLookback(userPrefs, decision.sinceIndex)
                const opts = agentPassOptions(userPrefs, { ...lookback, messageId: payload.messageId })
                const result = await inFlight.run('agent', chatId, () => runAgentPass(agentDepsFor(chatId, userId), chatId, userId, opts))
                if (result) {
                    keepAgentResult(chatId, result, userId)
                    emit('agent.changed', { chatId, result }, userId)
                    await autoCleanup.maybeRun(chatId, result, userId).catch(() => undefined)
                }
            }
        }
    })().catch((error: unknown) => {
        spindle.log.error(`chronicle: background cycle error: ${describeError(error)}`)
    })
})

// ── Status reader ─────────────────────────────────────────────────────────
async function readStatus(userId?: string): Promise<StatusResult> {
    const audit = checkPermissions(spindle.permissions)
    let host: string | undefined
    try {
        host = await spindle.version?.getBackend()
    } catch {
        host = undefined
    }
    const maxTokens = (await prefs.load(userId).catch(() => null))?.passMaxTokens ?? 0
    const resolved = await narratorConnection.resolve(undefined, userId).catch(() => null)
    const passes: StatusResult['passes'] = resolved
        ? { id: resolved.id ?? null, name: resolved.name, provider: resolved.provider, model: resolved.model, why: resolved.why, listed: resolved.listed, maxTokens }
        : undefined
    return {
        version: spindle.manifest?.version ?? '1.0.0',
        ...(passes ? { passes } : {}),
        ...(host ? { host } : {}),
        granted: audit.granted,
        missing: audit.missing.map(({ name, needs }) => ({ name, needs })),
        checked: audit.checked,
    }
}

// ── Frontend <-> Backend message bridge ───────────────────────────────────
const disposeMessages = spindle.onFrontendMessage((message, meta) => {
    if (!isRequest(message)) return
    const userId = meta?.userId

    void handleRequest(
        message,
        {
            store,
            memos,
            memoHistory,
            questArchive,
            reportHistory,
            prefs,
            maintenance,
            inFlight,
            terminal,
            records,
            world,
            wizard,
            loreLoad,
            campaignBooks,
            campaignNamer,
            fullAudit,
            cardAiEdit,
            listConnections: async (uid) => {
                try {
                    const list = await spindle.connections.list(uid)
                    return {
                        connections: list.map((c) => ({
                            id: c.id,
                            name: c.name,
                            provider: c.provider,
                            model: c.model,
                            isDefault: c.isDefault,
                        })),
                    }
                } catch (err) {
                    return { connections: [], unavailable: describeError(err) }
                }
            },
            listWorldBooks: async (uid) => {
                const list = (await spindle.world_books.list({ limit: 200, userId: uid })).data
                return { books: list.map((b) => ({ id: b.id, name: b.name })) }
            },
            readStatus,
            runTracker: (chatId, uid, instruction) =>
                inFlight.run('tracker', chatId, () =>
                    trackerPass.run({
                        chatId,
                        userId: uid,
                        trigger: instruction ? 'direct' : 'manual',
                        ...(instruction ? { instruction } : {}),
                    }),
                ),
            runAgent: async (chatId, uid, instruction) => {
                const p = await prefs.load(uid)
                const opts = instruction
                    ? agentPassOptions(p, { instruction, lookback: p.agentDirectLookback })
                    : agentPassOptions(p, {})
                const result = await inFlight.run('agent', chatId, () => runAgentPass(agentDepsFor(chatId, uid), chatId, uid, opts))
                keepAgentResult(chatId, result, uid)
                emit('agent.changed', { chatId, result }, uid)
                return result
            },
            undoAgent: (chatId, uid) => undoAgentPass(agentDepsFor(chatId, uid), chatId, uid),
            redoAgent: (chatId, uid) => redoAgentPass(agentDepsFor(chatId, uid), chatId, uid),
            cleanupAgent: async (chatId, uid) => {
                const result = await inFlight.run('agent', chatId, () => runCleanupPass(agentDepsFor(chatId, uid), chatId, uid))
                keepAgentResult(chatId, result, uid)
                emit('agent.changed', { chatId, result }, uid)
                return result
            },
            emit,
        },
        userId,
    ).then((response: ResponseMessage) => {
        spindle.sendToFrontend(response, userId)
    })
})

spindle.onShutdown?.(() => {
    disposeMessages?.()
    disposeGenEnded?.()
    disposeInterceptor?.()
    disposeDeniedLog?.()
})

// Keep resolveCampaignPrefix referenced for diagnostics if needed
void resolveCampaignPrefix
