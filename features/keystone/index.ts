import { createAuth } from "@keystone-6/auth";
import { config } from "@keystone-6/core";
import "dotenv/config";
import { models } from "./models";
import { statelessSessions } from "@keystone-6/core/session";
import { extendGraphqlSchema } from "./mutations";
import { sendPasswordResetEmail } from "./lib/mail";
import { withMcpBearerSessions } from "./mcp-oauth/session";
import { isSignedIn, permissionNames, type Session } from "./access";
import { addDatabaseConstraints } from "./prismaConstraints";
import { throwKeystonePrismaErrors } from "./lib/keystonePrismaErrors";
import { boundedGraphqlDepthRule, rejectIntrospectionInProduction } from "./lib/graphqlSecurity";

/** The pool is bounded explicitly: Prisma's default (2 x CPUs + 1) per instance left ~50 idle connections at rest. */
function withConnectionLimit(url: string) {
  if (!/^postgres(ql)?:\/\//.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("connection_limit")) parsed.searchParams.set("connection_limit", process.env.DATABASE_CONNECTION_LIMIT || "10");
    if (!parsed.searchParams.has("pool_timeout")) parsed.searchParams.set("pool_timeout", "20");
    return parsed.toString();
  } catch { return url; }
}
const databaseURL = withConnectionLimit(process.env.DATABASE_URL || "file:./keystone.db");

const production = process.env.NODE_ENV === "production";
// Never sign login cookies with a public fallback in production (security audit R2): refuse to start instead.
const sessionSecret = process.env.SESSION_SECRET || (production ? "" : "development-only-session-secret-change-me-now");
if (production && sessionSecret.length < 32) throw new Error("SESSION_SECRET of at least 32 characters is required in production.");

if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is required in production");
const sessionConfig = {
  maxAge: 60 * 60 * 24 * 360, // How long they stay signed in?
  secret: sessionSecret,
};

const {
  S3_BUCKET_NAME: bucketName = "keystone-test",
  S3_REGION: region = "ap-southeast-2",
  S3_ACCESS_KEY_ID: accessKeyId = "keystone",
  S3_SECRET_ACCESS_KEY: secretAccessKey = "keystone",
  S3_ENDPOINT: endpoint = "https://sfo3.digitaloceanspaces.com",
} = process.env;

const { withAuth } = createAuth({
  listKey: "User",
  identityField: "email",
  secretField: "password",
  initFirstItem: {
    fields: ["name", "email", "password"],
    itemData: {
      role: {
        create: {
          name: "Owner / Admin",
          // Every permission except break-glass, which is never granted by default.
          ...Object.fromEntries(permissionNames.filter((name) => name !== "canBreakGlass").map((name) => [name, true])),
        },
      },
    },
  },
  passwordResetLink: {
    async sendToken(args) {
      // send the email
      await sendPasswordResetEmail(args.token, args.identity);
    },
  },
  sessionData: `
    name
    email
    kind
    accessExpiresAt
    role {
      id
      name
      ${permissionNames.join("\n      ")}
    }
    memberships(where: { status: { equals: "active" } }) {
      status
      shop { id }
    }
  `,
});

export default withAuth(
  config({
    db: {
      provider: "postgresql",
      url: databaseURL,
      extendPrismaSchema: addDatabaseConstraints,
      extendPrismaClient: throwKeystonePrismaErrors,
    },
    lists: models,
    storage: {
      my_images: {
        kind: "s3",
        type: "image",
        bucketName,
        region,
        accessKeyId,
        secretAccessKey,
        endpoint,
        signed: { expiry: 5000 },
        forcePathStyle: true,
      },
    },
    ui: {
      isAccessAllowed: ({ session }) =>
        isSignedIn({ session: session as Session | undefined }) && (session as Session | undefined)?.data.role?.canAccessDashboard === true,
    },
    // MCP OAuth bearer tokens resolve to the approving user; everything else is unchanged.
    session: withMcpBearerSessions(statelessSessions(sessionConfig)),
    graphql: {
      extendGraphqlSchema,
      playground: !production,
      apolloConfig: {
        validationRules: [boundedGraphqlDepthRule, rejectIntrospectionInProduction],
      },
    },
  })
);