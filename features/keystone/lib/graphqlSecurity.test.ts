import { describe, expect, it, afterEach } from 'vitest'
import { buildSchema, parse, validate, specifiedRules } from 'graphql'
import { boundedGraphqlDepthRule, rejectIntrospectionInProduction, MAX_GRAPHQL_DEPTH } from './graphqlSecurity'

const schema = buildSchema('type N { n: N id: ID } type Query { n: N }')
const run = (q: string) => validate(schema, parse(q), [...specifiedRules, boundedGraphqlDepthRule, rejectIntrospectionInProduction]).map(e => e.message)
const env = process.env.NODE_ENV
afterEach(() => { (process.env as any).NODE_ENV = env })

describe('graphqlSecurity', () => {
  it('rejects introspection in production only', () => {
    (process.env as any).NODE_ENV = 'production'
    expect(run('{ __schema { types { name } } }')).toContain('GraphQL introspection is disabled in production')
    ;(process.env as any).NODE_ENV = 'development'
    expect(run('{ __schema { types { name } } }')).toEqual([])
  })
  it('bounds query depth', () => {
    const deep = '{ ' + 'n { '.repeat(MAX_GRAPHQL_DEPTH + 1) + 'id' + ' }'.repeat(MAX_GRAPHQL_DEPTH + 1) + ' }'
    expect(run(deep).join()).toMatch(/depth exceeds/)
    expect(run('{ n { n { id } } }')).toEqual([])
  })
})
