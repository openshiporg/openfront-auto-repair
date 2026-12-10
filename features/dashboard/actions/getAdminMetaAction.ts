/**
 * Get AdminMeta data - following Keystone's exact adminMetaQuery pattern
 */

'use server'

import { PUBLIC_REQUEST_ERROR, safeErrorSummary } from '@/features/dashboard/lib/security';
import { cache } from 'react'
import { keystoneClient, type KeystoneResponse } from '../lib/keystoneClient'
import { getGraphQLNames } from '../lib/getGqlNames'

// Cache the admin meta fetching to avoid repeated GraphQL calls
// This is per-request caching using React's cache()
const getCachedAdminMeta = cache(async (): Promise<KeystoneResponse<any>> => {
  // Keystone's adminMetaQuery, limited to the fields @keystone-6/core 6.5.1 exposes (this repo's pinned version).
  const query = `
      query KsFetchAdminMeta {
        keystone {
          adminMeta {
            lists {
              key
              itemQueryName
              listQueryName
              initialSort {
                field
                direction
              }
              path
              label
              singular
              plural
              description
              initialColumns
              initialSearchFields
              pageSize
              labelField
              isSingleton
              isHidden
              hideCreate
              hideDelete

              fields {
                path
                label
                description
                fieldMeta
                isOrderable
                isFilterable

                viewsIndex
                customViewsIndex

                search
                isNonNull
                createView {
                  fieldMode
                }
                itemView {
                  fieldMode
                  fieldPosition
                }
                listView {
                  fieldMode
                }
              }

              groups {
                label
                description
                fields {
                  path
                }
              }
            }
          }
        }
      }
    `

  const response = await keystoneClient(query)

  if (!response.success) {
    console.error('Failed to fetch admin meta:', PUBLIC_REQUEST_ERROR)
    return response
  }

  const adminMeta = response.data?.keystone?.adminMeta

  if (!adminMeta) {
    return {
      success: false,
      error: 'Admin meta not found in response'
    }
  }

  // Enhance all lists with gqlNames before returning
  const enhancedLists = adminMeta.lists.map((list: any) => {
    const gqlNames = getGraphQLNames(list.key, { plural: list.plural, listQueryName: list.listQueryName })

    return {
      ...list,
      gqlNames,
      graphql: {
        names: gqlNames
      }
    }
  })

  // Return enhanced admin meta
  return {
    success: true,
    data: {
      ...adminMeta,
      lists: enhancedLists
    }
  }
})

/**
 * The lists only (name, path, whether this session may see them), without their fields: all the menu needs.
 * The full admin meta is about 1 MB for this schema, and it used to be fetched and embedded in every dashboard
 * page; shop pages now carry this instead, and the record ("Models") pages load the full one in their own layout.
 */
const getCachedAdminMetaNav = cache(async (): Promise<KeystoneResponse<any>> => {
  const response = await keystoneClient(`query KsFetchAdminMetaNav { keystone { adminMeta { lists { key path label singular plural description isHidden } } } }`)
  if (!response.success) {
    console.error('Failed to fetch admin meta:', PUBLIC_REQUEST_ERROR)
    return response
  }
  const adminMeta = response.data?.keystone?.adminMeta
  if (!adminMeta) return { success: false, error: 'Admin meta not found in response' }
  return { success: true, data: adminMeta }
})

export async function getAdminMetaNavAction(): Promise<KeystoneResponse<any>> {
  try {
    return await getCachedAdminMetaNav()
  } catch (error) {
    console.error('Error in getAdminMetaNavAction:', safeErrorSummary(error))
    return { success: false, error: PUBLIC_REQUEST_ERROR }
  }
}

export async function getAdminMetaAction(listKey?: string): Promise<KeystoneResponse<any>> {
  try {
    // Use cached admin meta
    const response = await getCachedAdminMeta()

    if (!response.success) {
      return response
    }

    const adminMeta = response.data

    // If listKey is provided, filter to that specific list
    if (listKey) {
      const list = adminMeta.lists.find((l: any) => l.key === listKey)
      if (!list) {
        return {
          success: false,
          error: `List ${listKey} not found in admin meta`
        }
      }

      // Transform fields into a record for easier access
      const fields: Record<string, any> = {}
      list.fields.forEach((field: any) => {
        fields[field.path] = field
      })

      return {
        success: true,
        data: {
          list: {
            ...list,
            fields, // Return fields as a record
          }
        }
      }
    }

    // Return full admin meta
    return response
  } catch (error) {
    console.error('Error in getAdminMetaAction:', safeErrorSummary(error))
    return {
      success: false,
      error: PUBLIC_REQUEST_ERROR
    }
  }
}