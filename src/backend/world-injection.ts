/**
 * Neutral background World Progression injection.
 *
 * Injects off-screen world developments as factual background context only,
 * deferring all style, pacing, and formatting to the user's active preset.
 */

import { renderWorldReports } from '../tracker/world.js'
import type { Injection, InjectionProvider } from './interceptor.js'
import type { WorldRecord } from './world-store.js'

export interface WorldInjectionDeps {
    state: (chatId: string, userId: string) => WorldRecord | undefined
    enabled: (userId: string) => boolean
    label?: string
}

export const WORLD_INJECTION_LABEL = 'Chronicle — world progression'

export function createWorldInjection(deps: WorldInjectionDeps): InjectionProvider {
    const label = deps.label ?? WORLD_INJECTION_LABEL
    return (context): Injection | null => {
        let record: WorldRecord | undefined
        let on = false
        try {
            on = deps.enabled(context.userId)
            record = on ? deps.state(context.chatId, context.userId) : undefined
        } catch {
            return null
        }
        if (!record || record.activeReports.length === 0) return null
        const text = renderWorldReports(record.activeReports)
        if (!text) return null
        return {
            messages: [
                {
                    role: 'system',
                    content:
                        '[BACKGROUND WORLD STATE — REFERENCE ONLY]\n' +
                        'Off-screen world developments tracked automatically in the background for continuity. Reference naturally only when relevant; follow your active preset for style and formatting.\n\n' +
                        text,
                },
            ],
            label,
        }
    }
}
