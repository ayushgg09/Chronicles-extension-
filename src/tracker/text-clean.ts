/**
 * Preset-neutral text cleaning utilities.
 *
 * Strips non-prose preset meta-blocks (reasoning, OOC, scene plans, choice menus,
 * inline status/tracker overlays) before background State Tracker and Lorebook Agent
 * passes read assistant messages, and unwraps `<prose>...</prose>` wrappers so
 * Chronicle works cleanly alongside any Lumiverse preset.
 */

const PRESET_META_TAGS = [
    'think',
    'thinking',
    'reasoning',
    'ooc',
    'scene_plan',
    'scratchpad',
    'choices',
    'cyoa',
    'status',
    'tracker',
    'threads',
    'plotlines',
    'diary',
    'meanwhile',
    'truths',
    'psych',
    'momentum',
    'undercurrents',
    'conflict',
    'companions',
    'relationships',
    'face',
    'extra',
    'system_warning',
]

const META_BLOCK_RE = new RegExp(
    `<(${PRESET_META_TAGS.join('|')})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
    'gi',
)

/**
 * Strip preset meta-blocks and unwrap `<prose>...</prose>` from assistant messages
 * so background passes extract only actual story prose.
 */
export function stripPresetMetaBlocks(text: string): string {
    let cleaned = String(text ?? '')
    cleaned = cleaned.replace(META_BLOCK_RE, '')
    cleaned = cleaned.replace(/<\/?prose\b[^>]*>/gi, '')
    cleaned = cleaned.replace(/<true_thoughts\b[^>]*>[\s\S]*?<\/true_thoughts\s*>/gi, '')
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n')
    return cleaned.trim()
}

/**
 * Strip any legacy `[MAP]...[/MAP]` section from a lorebook entry when counting
 * tokens or showing prose to the Lorebook Agent, so imported lorebooks stay intact.
 */
export function stripMapSection(content: string): string {
    return String(content ?? '')
        .replace(/\n?\[MAP\][\s\S]*?\[\/MAP\]\n?/gi, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}
