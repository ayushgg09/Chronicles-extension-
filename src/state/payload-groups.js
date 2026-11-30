/**
 * CARTRIDGE_PAYLOAD_GROUPS — the portable configuration surface for Chronicle.
 * Contains only the four active domains: State Tracker, Custom Systems & Fields,
 * Lorebook Agent (including NPC [CORE] sections), and World Progression.
 */

/**
 * @typedef {object} CartridgePayloadGroup
 * @property {string} id           Stable group id.
 * @property {string} label        User-visible group name.
 * @property {string} description  User-visible one-line summary.
 * @property {string[]} keys       Payload keys belonging to this group.
 */

/** @type {CartridgePayloadGroup[]} */
export const CARTRIDGE_PAYLOAD_GROUPS = [
    {
        id: 'stateTracker',
        label: 'State Tracker',
        description: 'Extractor prompt, module toggles, card order, stock prompts, and time-format flags',
        keys: [
            'systemPromptTemplate', 'modules', 'blockOrder', 'stockPrompts',
            'use24hTime', 'useDdMmYyFormat',
        ],
    },
    {
        id: 'gameSystems',
        label: 'Wizard & Custom Fields',
        description: 'Custom systems, custom tracker fields, and optional saved system notes',
        keys: ['gameSystems', 'customFields', 'customSyspromptLibrary'],
    },
    {
        id: 'lorebookAgent',
        label: 'Lorebook Agent',
        description: 'Agent prompts, module definitions, custom tags, and NPC [CORE] sheet sections',
        keys: [
            'routerSystemPromptTemplate', 'routerModularPromptTemplate',
            'routerBasicSystemPromptTemplate', 'routerAgentSharedContextTemplate',
            'routerCombatProfileGuidanceBasicTemplate', 'routerCombatProfileGuidanceAgentTemplate',
            'routerAutoPassRestrictionTemplate', 'routerManualPassRestrictionTemplate',
            'routerExistingNpcNudgeTemplate', 'routerRelSectionBasicTemplate', 'routerRelSectionAgentTemplate',
            'routerModules', 'routerCustomTags',
            'npcCoreSections', 'npcSectionPresets',
        ],
    },
    {
        id: 'worldProgression',
        label: 'World Progression',
        description: 'Report Generation Prompt used by the World Progression engine',
        keys: ['worldProgressionSystemPrompt'],
    },
];

/** Every payload key, in group order. */
export const CARTRIDGE_PAYLOAD_KEYS = CARTRIDGE_PAYLOAD_GROUPS.flatMap((g) => g.keys);
