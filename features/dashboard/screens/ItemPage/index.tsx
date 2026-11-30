/**
 * ItemPage - Server Component
 * Based on Keystone's ItemPage but adapted for server-side rendering
 */

import { getItemAction } from '../../actions/getItemAction'
import { getListByPath } from '../../actions/getListByPath'
import { getAdminMetaAction, getItemValidationAction } from '../../actions'
import { notFound } from 'next/navigation'
import { ItemPageClient } from './ItemPageClient'

interface ItemPageParams {
  params: Promise<{
    listKey: string
    id: string
  }>
}

export async function ItemPage({ params }: ItemPageParams) {
  const resolvedParams = await params
  const listKey = resolvedParams.listKey
  const itemId = resolvedParams.id

  const list = await getListByPath(listKey)

  if (!list) {
    notFound()
  }

  // Fetch item data with cache options
  const cacheOptions = {
    next: {
      tags: [`item-${list.key}-${itemId}`],
      revalidate: 3600,
    },
  }

  // Use the working dashboard action for item data
  const response = await getItemAction(list, itemId, {}, cacheOptions)

  // An unreadable or missing item is a 404, never a 500.
  if (!response.success || !response.data?.item) {
    notFound()
  }
  const fetchedItem = response.data.item as Record<string, unknown>

  // Get adminMeta for the list structure
  const adminMetaResponse = await getAdminMetaAction(list.key)
  
  // Get item-specific validation data (including isRequired)
  const validationResponse = await getItemValidationAction(list.key, itemId)
  
  // Extract the list with proper field metadata if successful
  const adminMetaList = adminMetaResponse.success ? adminMetaResponse.data.list : null
  
  // Copy the list and its fields: the admin meta is cached and shared with the layout for this request,
  // so changing it in place would leak this record's modes and would not reach the page (already streamed).
  const baseList = adminMetaList || list
  const enhancedList = {
    ...baseList,
    fields: Object.fromEntries(Object.entries(baseList.fields || {}).map(([k, f]: [string, any]) => [k, { ...f, itemView: { ...f.itemView } }])),
  }
  
  // Add validation data to the enhanced list
  if (validationResponse.success && enhancedList.fields) {
    Object.keys(enhancedList.fields).forEach(fieldPath => {
      const validation = validationResponse.data?.[fieldPath]
      if (validation && enhancedList.fields[fieldPath]) {
        enhancedList.fields[fieldPath].itemView = {
          ...enhancedList.fields[fieldPath].itemView,
          ...validation
        }
      }
    })
  }

  // The per-item field modes (ui.itemView.defaultFieldMode for this session and record) decide what is editable.
  const itemModes: { path: string; itemView: { fieldMode: string | null } | null }[] = (response.data as any)?.keystone?.adminMeta?.list?.fields ?? []
  for (const f of itemModes) {
    const field = enhancedList.fields?.[f.path]
    if (field && f.itemView?.fieldMode) field.itemView = { ...field.itemView, fieldMode: f.itemView.fieldMode }
  }

  return (
    <ItemPageClient
      list={enhancedList}
      item={fetchedItem}
      itemId={itemId}
    />
  )
}

export default ItemPage