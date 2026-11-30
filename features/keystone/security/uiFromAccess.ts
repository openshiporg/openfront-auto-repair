/*
 * The record screens follow the server's access rules (QA r2 finding 3). A list that does not say otherwise
 * hides Create and Delete from a session the API would refuse, and opens its fields read-only for a session
 * that may not update it. The server still decides every write; this only stops offering buttons it refuses.
 */
type Op = 'create' | 'update' | 'delete'
type Args = { session?: unknown; context: any }

function operationRule(access: any, op: Op): ((args: any) => unknown) | null {
  if (typeof access === 'function') return access
  const operation = access?.operation
  if (typeof operation === 'function') return operation
  return typeof operation?.[op] === 'function' ? operation[op] : null
}

async function allows(access: any, op: Op, listKey: string, { session, context }: Args) {
  const rule = operationRule(access, op)
  if (!rule) return true
  return (await rule({ operation: op, session, context, listKey })) === true
}

export function uiFromAccess<T extends Record<string, any>>(models: T): T {
  for (const [listKey, list] of Object.entries(models)) {
    const access = list.access
    if (!access) continue
    const ui = (list.ui ??= {})
    if (ui.hideCreate === undefined) ui.hideCreate = async (args: Args) => !(await allows(access, 'create', listKey, args))
    if (ui.hideDelete === undefined) ui.hideDelete = async (args: Args) => !(await allows(access, 'delete', listKey, args))
    const itemView = (ui.itemView ??= {})
    if (itemView.defaultFieldMode === undefined) {
      itemView.defaultFieldMode = async (args: Args) => ((await allows(access, 'update', listKey, args)) ? 'edit' : 'read')
    }
  }
  return models
}
