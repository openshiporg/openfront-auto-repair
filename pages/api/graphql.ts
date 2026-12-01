import { keystoneContext } from '../../features/keystone/context'
import { useMcpScopeGuard as mcpScopeGuardPlugin } from '../../features/keystone/mcp-oauth/guard'
import { queryLimitsPlugin } from '../../features/keystone/security/queryLimits'
import { boundedGraphqlDepthRule, rejectIntrospectionInProduction } from '../../features/keystone/lib/graphqlSecurity'
import { createYoga } from "graphql-yoga";
// @ts-ignore
import processRequest from "graphql-upload/processRequest.js";
import { type NextApiRequest, type NextApiResponse } from 'next'

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const contentType = req.headers["content-type"];
  if (contentType?.startsWith("multipart/form-data")) {
    req.body = await processRequest(req, res);
  }

  return createYoga({
    graphiql: false,
    graphqlEndpoint: "/api/graphql",
    schema: keystoneContext.graphql.schema,
    context: ({ req, res }: { req: any; res: any }) => {
      return keystoneContext.withRequest(req, res);
    },
    multipart: false,
    // MCP OAuth scopes only narrow: read-only tokens can't mutate, no token can manage credentials.
    // Security audit R2: no introspection in production and a hard depth bound, as in Grocery, on top of the field/alias limits.
    plugins: [{
      onValidate({ addValidationRule }: any) {
        addValidationRule(boundedGraphqlDepthRule);
        addValidationRule(rejectIntrospectionInProduction);
      },
    }, queryLimitsPlugin(), mcpScopeGuardPlugin()],
  })(req, res);
}