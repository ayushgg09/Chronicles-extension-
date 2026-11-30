/**
 * Neutral background state injection.
 *
 * Injects the State Tracker's current memo as factual background reference only,
 * with zero narrator, style, POV, or game-rule directives that could conflict
 * with the user's active Lumiverse preset.
 */

import { memoForNarrativeContext } from '../tracker/prompt.js'
import type { Injection, InjectionProvider, LogApi } from './interceptor.js'
import type { MemoStore } from './memo-store.js'

export interface MemoInjectionDeps {
    memos: MemoStore
    log: LogApi
    heading?: string
    label?: string
}

export const DEFAULT_INJECTION_HEADING =
    '[BACKGROUND STATE — REFERENCE ONLY]\n' +
    'Factual continuity state tracked automatically in the background. Use solely as reference for current facts; follow your active preset for style, voice, POV, and formatting.'

export const DEFAULT_INJECTION_LABEL = 'Chronicle — background state'

export function createMemoInjection(deps: MemoInjectionDeps): InjectionProvider {
    const heading = deps.heading ?? DEFAULT_INJECTION_HEADING
    const label = deps.label ?? DEFAULT_INJECTION_LABEL

    return (context): Injection | null => {
        const { chatId, userId } = context
        if (!chatId) return null

        const record = deps.memos.snapshot(chatId, userId)
        if (!record) {
            void deps.memos.load(chatId, userId).catch(() => undefined)
            return null
        }

        const text = memoForNarrativeContext(record.memo)
        if (!text.trim()) return null

        return {
            messages: [{ role: 'system', content: `${heading}\n\n${text}` }],
            label,
        }
    }
}
