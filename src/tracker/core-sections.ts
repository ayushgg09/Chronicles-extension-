/**
 * Core [CORE] section definitions and safe patching helpers for the Lorebook Agent.
 * Self-contained replacement for the legacy creator/npc-creator helpers so Chronicle
 * carries zero Character/NPC Creator code.
 */

export interface CoreSection {
    id: string
    name: string
    description: string
    icon: string
    color: string
    hiddenUntilSet?: boolean
}

export const DEFAULT_NPC_SECTIONS: ReadonlyArray<CoreSection> = [
    {
        id: 'sec_species',
        name: 'Species',
        description: 'Species/type and gender — static identity that essentially never changes after the character is first recorded.',
        icon: '🧬',
        color: '#0ea5e9',
    },
    {
        id: 'sec_body',
        name: 'Body',
        description: 'Signature physical look: build, age, face, hair, eyes, skin, scars, and natural body language. Not a transient outfit-of-the-scene or pose.',
        icon: '👁️',
        color: '#d4a940',
    },
    {
        id: 'sec_equipment',
        name: 'Worn Equipment',
        description: 'Currently worn or carried gear visible on the character — clothing, accessories, tools, or weapons. Updates whenever visible gear changes.',
        icon: '🎽',
        color: '#f59e0b',
    },
    {
        id: 'sec_personality',
        name: 'Personality',
        description: 'Stable temperament, values, and drives — not a temporary mood.',
        icon: '🧠',
        color: '#8b5cf6',
    },
    {
        id: 'sec_background',
        name: 'Background',
        description: 'History, origin, occupation, affiliations, and defining past events.',
        icon: '📜',
        color: '#10b981',
    },
    {
        id: 'sec_abilities',
        name: 'Combat Profile',
        description: 'Notable skills, capabilities, fighting style, or special traits relevant to conflict or action.',
        icon: '⚔️',
        color: '#ef4444',
        hiddenUntilSet: true,
    },
]

export const DEFAULT_PC_SECTIONS: ReadonlyArray<CoreSection> = DEFAULT_NPC_SECTIONS

const DEFAULT_NPC_SECTION_NAMES = DEFAULT_NPC_SECTIONS.map((s) => s.name)

export function npcSectionNames(sections: unknown): string[] {
    if (Array.isArray(sections) && sections.length > 0) {
        const names = sections
            .map((section) => (section && typeof section === 'object' ? String((section as { name?: unknown }).name ?? '').trim() : ''))
            .filter(Boolean)
        if (names.length) return names
    }
    return [...DEFAULT_NPC_SECTION_NAMES]
}

export function isCardTarget(id: unknown, pcName = ''): boolean {
    if (!id || typeof id !== 'string') return false
    const norm = id.trim().toLowerCase()
    if (!norm) return false
    if (norm === '{{user}}' || norm === 'player' || norm === 'pc' || norm === 'user') return true
    if (pcName && norm === String(pcName).trim().toLowerCase()) return true
    return false
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Replace or append a named section inside an entry's `[CORE]` block.
 */
export function patchCoreSection(
    body: string,
    field: string,
    content: string,
    extraHeaders: readonly string[] = [],
): { ok: true; body: string } | { ok: false; reason: string } {
    const cleanField = String(field ?? '').trim()
    const cleanContent = String(content ?? '').trim()
    if (!cleanField) return { ok: false, reason: 'No field name provided' }
    if (!cleanContent) return { ok: false, reason: `Empty content for ${cleanField}` }

    const allHeaders = Array.from(
        new Set([...DEFAULT_NPC_SECTION_NAMES, ...extraHeaders, cleanField].map((h) => String(h).trim()).filter(Boolean)),
    )
    const headerPattern = allHeaders.map(escapeRegExp).join('|')
    const targetRe = new RegExp(`(^|\\n)(${escapeRegExp(cleanField)}\\s*:\\s*)([\\s\\S]*?)(?=\\n(?:${headerPattern})\\s*:|\\n\\[|$)`, 'i')

    const text = String(body ?? '')
    const coreMatch = text.match(/\[CORE\]([\s\S]*?)(?=\n\[[A-Z_]+\]|$)/i)
    if (!coreMatch) {
        const appended = `${text.trimEnd()}\n\n[CORE]\n${cleanField}: ${cleanContent}`.trim()
        return { ok: true, body: appended }
    }

    const coreBody = coreMatch[1] ?? ''
    const nextCore = targetRe.test(coreBody)
        ? coreBody.replace(targetRe, `$1${cleanField}: ${cleanContent}`)
        : `${coreBody.trimEnd()}\n${cleanField}: ${cleanContent}\n`

    const replaced = text.replace(coreMatch[0], `[CORE]${nextCore.startsWith('\n') ? '' : '\n'}${nextCore}`)
    return { ok: true, body: replaced }
}
