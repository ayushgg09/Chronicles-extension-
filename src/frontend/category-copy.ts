/**
 * Category descriptions and Quick Start Guides for Chronicle.
 */

import { setCardIcon } from './icons.js'
import type { SettingsCategoryId } from '../settings/schema.js'

export interface QuickStartGuide {
    lead: string
    steps: Array<{ title: string; text: string }>
    misc: string[]
}

export interface CategoryCopy {
    intro: string
    guide: QuickStartGuide
}

export const CATEGORY_COPY: Record<SettingsCategoryId, CategoryCopy> = {
    general: {
        intro: 'Controls Chronicle’s floating widgets, visual theme, display groups, and portable configuration export/import.',
        guide: {
            lead: 'Chronicle runs quietly in the background alongside any Lumiverse preset — supplying factual state, lorebook memories, and world progression without overriding your preset.',
            steps: [
                { title: 'Toggle per chat', text: 'Use the switch at the top of this tab to enable or pause Chronicle for the current chat.' },
                { title: 'Arrange widgets', text: 'Chronicle provides a State Tracker widget and a Lore & World widget. Turn on One window to combine them.' },
                { title: 'Export configuration', text: 'Export your prompts, custom tracking modules, and agent settings as a JSON file before experimenting.' },
            ],
            misc: [
                'Chronicle never injects narrator rulebooks, dice rules, or CYOA prompts into your main generation.',
            ],
        },
    },
    connections: {
        intro: 'Choose which Lumiverse text connections run Chronicle’s background passes. Leave a row blank to follow the chat’s active connection.',
        guide: {
            lead: 'Use a fast, reliable model for State Tracker passes (which run after each reply) and a careful model for the Lorebook Agent and World Progression.',
            steps: [
                { title: 'Set one connection for both', text: 'Pick a connection under Apply to all connections if you want one model handling all background passes.' },
                { title: 'Set output length', text: 'Leave Pass output length blank to use the provider default, or raise it if long JSON/state responses are truncated.' },
            ],
            misc: [
                'Background passes run quietly after replies finish and do not block your main preset’s streaming.',
            ],
        },
    },
    systems: {
        intro: 'Draft custom tracking modules with the Wizard (including full advanced context options), or manage custom tracker fields directly.',
        guide: {
            lead: 'Describe any custom mechanic or state block in plain language. The Wizard drafts a tracker module you can preview live, revise, and save.',
            steps: [
                { title: 'Configure advanced context', text: 'Choose how many messages the Wizard reads, or toggle Read every message, Include tracker state, Include active lore, and existing module format examples.' },
                { title: 'Draft and revise', text: 'Press Draft system, inspect the live card preview, and request targeted revisions before saving.' },
                { title: 'Save to Custom fields', text: 'Saved tracker modules run automatically in the background and appear in your State Tracker cards without interfering with your active preset.' },
            ],
            misc: [
                'Chronicle keeps your active preset in full control of prose style, POV, and formatting.',
            ],
        },
    },
    tracker: {
        intro: 'The State Tracker reads each reply in the background, updates your state cards, and injects a neutral reference summary into the next turn.',
        guide: {
            lead: 'Preset meta-blocks (<think>, <scene_plan>, <ooc>, <choices>, etc.) are stripped automatically before extraction so only actual story prose is tracked.',
            steps: [
                { title: 'Toggle and order modules', text: 'Enable only the state blocks you want under Tracker modules, edit any module’s instructions, and use the arrows to reorder cards.' },
                { title: 'Tune cadence', text: 'Use Advanced tracker to adjust lookback, pass cadence, Full Review Mode, or swipe rollback.' },
            ],
            misc: [
                'Use Run tracker now or the instruction bar inside the Tracker widget to update or correct state on demand.',
            ],
        },
    },
    agent: {
        intro: 'The Lorebook Agent reads recent story turns in the background and maintains long-term memories in campaign Lumiverse World Books.',
        guide: {
            lead: 'Entries are filed into standard Lumiverse World Books so Lumiverse’s native keyword activation brings old memories back whenever relevant.',
            steps: [
                { title: 'Configure modules & custom tags', text: 'Toggle built-in memory categories or add custom tags, each writing to its own campaign World Book.' },
                { title: 'Review & clean up', text: 'Use the Lore & World widget to run passes manually, undo/redo changes, run bloat cleanup, or browse Campaign Records.' },
            ],
            misc: [
                'Keep "Attach new lorebooks automatically" on so newly created memory books are immediately active in your chat.',
            ],
        },
    },
    world: {
        intro: 'World Progression simulates off-screen location developments on an in-world clock (read from the State Tracker’s [TIME] block) and injects neutral background reports.',
        guide: {
            lead: 'Create an optional Day 0 World Skeleton to seed wider factions, locations, and conflicts, then let World Progression advance off-screen places over time.',
            steps: [
                { title: 'Enable reports', text: 'Turn on Write World Progression reports under Timing & narrative input and set the in-world interval.' },
                { title: 'Generate or edit a World Skeleton', text: 'Open the World Progression tab in the Lore & World widget to generate baseline premises or trigger a report manually.' },
            ],
            misc: [
                'Reports focus on locations and wider currents rather than controlling named characters.',
            ],
        },
    },
}

export const CARDS_CSS = `
.lh-quick-start { margin: 6px 0 8px; padding: 6px 8px; border: 1px solid var(--lumiverse-border, rgba(127,127,127,0.22)); border-radius: var(--lumiverse-radius, 6px); font-size: 0.8em; }
.lh-quick-start > summary { cursor: pointer; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.lh-quick-start-body { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; opacity: 0.92; }
.lh-quick-start ol { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.lh-quick-start ul { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; opacity: 0.85; }
`

export function createQuickStart(
    el: (tag: string, attrs?: Record<string, string>) => HTMLElement,
    guide: QuickStartGuide,
): HTMLElement {
    const details = el('details', { class: 'lh-quick-start' })
    const summary = el('summary')
    const icon = el('span', { class: 'lh-card-icon', 'aria-hidden': 'true' })
    setCardIcon(icon, 'Quick start', '📖')
    const title = el('span')
    title.textContent = 'Quick start guide'
    summary.append(icon, title)

    const body = el('div', { class: 'lh-quick-start-body' })
    const lead = el('div')
    lead.textContent = guide.lead
    body.append(lead)

    if (guide.steps.length) {
        const list = el('ol')
        for (const step of guide.steps) {
            const li = el('li')
            const strong = el('strong')
            strong.textContent = `${step.title}: `
            li.append(strong, document.createTextNode(step.text))
            list.append(li)
        }
        body.append(list)
    }

    if (guide.misc.length) {
        const ul = el('ul')
        for (const line of guide.misc) {
            const li = el('li')
            li.textContent = line
            ul.append(li)
        }
        body.append(ul)
    }

    details.append(summary, body)
    return details
}
