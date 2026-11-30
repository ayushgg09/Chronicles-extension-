/**
 * What Chronicle needs from the Lumiverse Spindle host, and whether it has it.
 * Kept in strict sync with `spindle.json`.
 */

export interface PermissionsApi {
    has(permission: string): boolean
    onDenied?(handler: (detail: { permission?: string; operation?: string }) => void): () => void
}

export interface LogApi {
    info(message: string): void
    warn(message: string): void
    error(message: string): void
}

export interface RequiredPermission {
    name: string
    needs: string
}

export const REQUIRED_PERMISSIONS: RequiredPermission[] = [
    { name: 'generation', needs: 'running background State Tracker, Lorebook Agent, World Progression, and Wizard passes' },
    { name: 'interceptor', needs: 'injecting neutral background state and world reports into the prompt' },
    { name: 'chat_mutation', needs: 'reading recent chat messages for background state and lore extraction' },
    { name: 'world_books', needs: 'reading and updating campaign lorebooks and World Progression books' },
    { name: 'characters', needs: 'attaching campaign lorebooks to the active character card when configured' },
    { name: 'chats', needs: 'identifying which character a chat belongs to for automatic campaign naming' },
    { name: 'ui_panels', needs: 'displaying the floating State Tracker and Lore & World widgets' },
]

export interface PermissionAudit {
    granted: string[]
    missing: RequiredPermission[]
    checked: boolean
}

export function checkPermissions(
    permissions: PermissionsApi | undefined,
    required: RequiredPermission[] = REQUIRED_PERMISSIONS,
): PermissionAudit {
    if (!permissions || typeof permissions.has !== 'function') {
        return { granted: [], missing: [], checked: false }
    }
    const granted: string[] = []
    const missing: RequiredPermission[] = []
    for (const item of required) {
        if (permissions.has(item.name)) granted.push(item.name)
        else missing.push(item)
    }
    return { granted, missing, checked: true }
}

export function auditPermissions(
    permissions: PermissionsApi | undefined,
    log: LogApi,
    required: RequiredPermission[] = REQUIRED_PERMISSIONS,
): PermissionAudit {
    const audit = checkPermissions(permissions, required)
    if (!audit.checked) {
        log.warn('permissions: host did not expose permissions.has; skipping startup audit')
        return audit
    }
    if (audit.missing.length === 0) {
        log.info(`permissions: all ${audit.granted.length} declared permissions granted`)
    } else {
        const list = audit.missing.map((item) => `${item.name} (${item.needs})`).join('; ')
        log.warn(`permissions: ${audit.missing.length} missing — ${list}`)
    }
    return audit
}

export function reportDeniedPermissions(
    permissions: PermissionsApi | undefined,
    log: LogApi,
): () => void {
    if (!permissions || typeof permissions.onDenied !== 'function') return () => undefined
    return permissions.onDenied((detail) => {
        const name = detail?.permission || 'unknown'
        const op = detail?.operation ? ` (${detail.operation})` : ''
        log.warn(`permissions: host blocked "${name}"${op}`)
    })
}
