/**
 * Declarative settings schema for Chronicle.
 *
 * Includes only the four active domains: State Tracker, Wizard & Custom Fields,
 * Lorebook Agent (with NPC [CORE] sections), and World Progression.
 * Zero narrator rulebooks, dice/RNG, CYOA, portraits, or persistent maps.
 */

import { CARTRIDGE_PAYLOAD_GROUPS } from '../state/payload-groups.js'
import {
    readCustomFields,
    readFlagTable,
    readGameSystems,
    readBlockOrder,
    readStockPrompts,
    readRouterCustomTags,
    readRouterModules,
    readSyspromptLibrary,
    validateCoreSections,
    validateSectionPresets,
} from './managed-values.js'

export type SettingsBag = Record<string, unknown>

export type FieldType =
    | 'boolean'
    | 'number'
    | 'text'
    | 'textarea'
    | 'select'
    | 'derived'
    | 'managed'

export interface SelectOption {
    value: string
    label: string
}

export interface FieldDef {
    key: string
    type: FieldType
    label: string
    help?: string
    min?: number
    max?: number
    step?: number
    options?: SelectOption[]
    keys?: string[]
    read?: (settings: SettingsBag) => string
    hidden?: boolean
    fold?: string
    write?: (value: string) => SettingsBag
    validate?: (value: unknown) => unknown
    visibleWhen?: (settings: SettingsBag) => boolean
}

export type SettingsCategoryId = 'general' | 'connections' | 'systems' | 'tracker' | 'agent' | 'world'

export interface SettingsCategory {
    id: SettingsCategoryId
    title: string
    description: string
    icon: string
}

export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
    { id: 'general', icon: '⚙️', title: 'General & appearance', description: 'Per-chat toggle, widget layout, themes, display groups, and configuration export/import.' },
    { id: 'connections', icon: '🔌', title: 'Connections & models', description: 'Choose which Lumiverse text connections run Chronicle’s background passes.' },
    { id: 'systems', icon: '🎩', title: 'Wizard & custom systems', description: 'Custom tracking module wizard (with advanced context options), game systems, and custom fields.' },
    { id: 'tracker', icon: '🧠', title: 'State Tracker', description: 'Background state extraction prompt, time formats, modules, card order, and cadence.' },
    { id: 'agent', icon: '🧭', title: 'Lorebook Agent', description: 'Long-term memory extraction prompts, NPC [CORE] sections, modules, custom tags, and cleanup.' },
    { id: 'world', icon: '🌐', title: 'World Progression', description: 'Off-screen world simulation prompt, World Skeleton, location rotation, and report schedule.' },
]

export interface SectionDef {
    id: string
    group?: string
    title: string
    description?: string
    warning?: string
    resetConfirm?: string
    resetDone?: string
    category: SettingsCategoryId
    icon: string
    editor?: string
    fields: FieldDef[]
}

function prompt(key: string, label: string, help?: string): FieldDef {
    return { key, type: 'textarea', label, help }
}

function managed(
    key: string,
    label: string,
    help: string,
    validate?: (value: unknown) => unknown,
): FieldDef {
    return { key, type: 'managed', label, help, validate }
}

export const SETTINGS_SCHEMA: SectionDef[] = [
    {
        id: 'stateTracker',
        icon: '🧠',
        category: 'tracker',
        title: 'State Tracker',
        description: 'The background extractor prompt, time formats, tracked modules, and card order.',
        fields: [
            prompt(
                'systemPromptTemplate',
                'Tracker system prompt',
                'The system prompt for every background state tracker pass. While Full Review Mode is on, a built-in prompt is used in its place.',
            ),
            {
                key: 'use24hTime',
                type: 'boolean',
                label: 'Use 24-hour time',
                help: 'When on, the in-world clock is written in 24-hour time. Default: off.',
            },
            {
                key: 'useDdMmYyFormat',
                type: 'boolean',
                label: 'Use DD/MM/YYYY dates',
                help: 'When on, in-world dates are written as calendar dates (DD/MM/YYYY) instead of a day count. Default: off.',
            },
            managed(
                'modules',
                'Tracker modules',
                'Built-in state blocks tracked in the background. Toggle each module on or off, edit its extraction instructions, or reorder how cards appear.',
                readFlagTable('modules'),
            ),
            { ...managed('blockOrder', 'Section order', 'Card display order in the Tracker widget and under messages.', readBlockOrder), hidden: true },
            { ...managed('stockPrompts', 'Stock prompts', 'Per-module stock prompt overrides.', readStockPrompts), hidden: true },
        ],
    },
    {
        id: 'gameSystems',
        icon: '🎩',
        category: 'systems',
        title: 'Custom systems & fields',
        description: 'Custom state blocks drafted by the Wizard or created manually. Chronicle tracks these in the background without injecting narrator rulebooks.',
        fields: [
            managed(
                'gameSystems',
                'Saved custom systems',
                'Custom tracking modules created with the Wizard or imported from file. Toggle tracking in Custom fields below.',
                readGameSystems,
            ),
            managed(
                'customFields',
                'Custom tracker fields',
                'Extra state blocks kept by the State Tracker beyond the built-in modules. Each field’s instruction tells the background tracker what to record.',
                readCustomFields,
            ),
            {
                ...managed(
                    'customSyspromptLibrary',
                    'Saved system notes',
                    'Stored alongside imported systems for compatibility. Chronicle never injects narrator directives into your active preset.',
                    readSyspromptLibrary,
                ),
                hidden: true,
            },
        ],
    },
    {
        id: 'lorebookAgent',
        icon: '🧭',
        category: 'agent',
        title: 'Lorebook Agent',
        description: 'Prompt templates, modules, custom tags, and NPC [CORE] sections for long-term memory extraction.',
        fields: [
            prompt('routerSystemPromptTemplate', 'Agent system prompt', 'The system prompt sent first on every Lorebook Agent pass.'),
            prompt('routerAgentSharedContextTemplate', 'Shared context template', 'Shared context template filled with campaign lorebooks and module instructions on each pass.'),
            prompt('routerCombatProfileGuidanceAgentTemplate', 'Combat profile guidance', 'Optional guidance inserted when the memo contains [COMBAT] or [PARTY].'),
            prompt('routerAutoPassRestrictionTemplate', 'Automatic-pass restriction', 'Restricts which [CORE] fields automatic passes may edit.'),
            prompt('routerManualPassRestrictionTemplate', 'Manual-pass restriction', 'Fields eligible when running an instructed/manual pass.'),
            prompt('routerExistingNpcNudgeTemplate', 'Existing-character nudge', 'Reminder to update existing entries instead of creating duplicates.'),
            managed('routerModules', 'Agent modules', 'Categories the Lorebook Agent extracts into campaign World Books.', readRouterModules),
            managed('routerCustomTags', 'Custom tags', 'Your own custom categories, each writing to its own campaign World Book.', readRouterCustomTags),
            managed('npcCoreSections', 'Character [CORE] sections', 'Identity sections recorded inside character lorebook entries.', validateCoreSections),
            { ...managed('npcSectionPresets', 'Character section presets', 'Saved sets of character [CORE] sections.', validateSectionPresets), hidden: true },
        ],
    },
    {
        id: 'worldProgression',
        icon: '🌐',
        category: 'world',
        title: 'Report prompt',
        description: 'The system prompt used when generating off-screen World Progression reports.',
        fields: [
            prompt('worldProgressionSystemPrompt', 'World Progression prompt'),
        ],
    },
]

export function schemaKeys(schema: SectionDef[] = SETTINGS_SCHEMA): string[] {
    const keys: string[] = []
    for (const section of schema) {
        for (const field of section.fields) {
            if (field.type === 'derived') keys.push(...(field.keys ?? []))
            else keys.push(field.key)
        }
    }
    return keys
}

export function fieldForKey(key: string, schema: SectionDef[] = SETTINGS_SCHEMA): FieldDef | undefined {
    for (const section of schema) {
        for (const field of section.fields) {
            if (field.type === 'derived' ? (field.keys ?? []).includes(key) : field.key === key) return field
        }
    }
    return undefined
}

export function coerce(field: FieldDef, raw: unknown): unknown {
    switch (field.type) {
        case 'boolean':
            return !!raw
        case 'number': {
            const parsed = Number.parseFloat(String(raw))
            if (!Number.isFinite(parsed)) return 0
            const lo = field.min ?? Number.NEGATIVE_INFINITY
            const hi = field.max ?? Number.POSITIVE_INFINITY
            return Math.min(hi, Math.max(lo, parsed))
        }
        case 'select': {
            const value = String(raw ?? '')
            const allowed = field.options ?? []
            if (allowed.length && !allowed.some((o) => o.value === value)) return allowed[0]!.value
            return value
        }
        case 'text':
        case 'textarea':
            return String(raw ?? '')
        default:
            return raw
    }
}

export function derivedAllowedValues(field: FieldDef, key: string): unknown[] {
    if (field.type !== 'derived' || !field.write) return []
    return (field.options ?? []).map((option) => field.write!(option.value)[key])
}

export function unknownSchemaKeys(schema: SectionDef[] = SETTINGS_SCHEMA): string[] {
    const payloadKeys = new Set(CARTRIDGE_PAYLOAD_GROUPS.flatMap((g) => g.keys))
    return schemaKeys(schema).filter((key) => !payloadKeys.has(key))
}
