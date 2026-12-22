# Content Cloud TypeScript clients

## Base URL and compatibility date

The base URL of every client is the host of the space's environment, `https://<space>-<environment>.live.<domain>` (`cdn` or `preview` in place of `live` for those APIs), without a version or an API path. In the path form it is `https://<host>/<subdomain>/<service>`, where the service is `live`, `cdn`, `preview` or `dev`. A client throws when there is none, on a trailing slash, a query or a fragment, and on a base URL that ends in `/rest`, `/graphql` or a version: a date, or `latest` or `dev` directly after the host or after the service. The REST client reads it from the environment variable `CC_SATELLITE_BASE_URL` when the `baseUrl` option is not given. Each request names the compatibility date as the first path segment after it: the REST clients send `<baseUrl>/<date>/rest/…`, the GraphQL client `<baseUrl>/<date>/graphql`. The server resolves the date of each request and records it.

The date is `CONTENT_CLOUD_COMPATIBILITY_DATE` in the schema file the server generates with the client, `rest-schema.ts` or `graphql-schema.ts`: the date given with `content-cloud generate --compatibility-date`, or else the server's UTC date of generation, which it also writes for a date that is no calendar date up to that day. The `compatibilityDate` option of a client overrides it. It takes a calendar date as `YYYY-MM-DD`, and the client throws on anything else, `2026-02-30` included:

```ts
const client = createContentCloudGraphQLClient({ baseUrl, accessToken, compatibilityDate: "2026-03-04" });
```

## Upgrading

A client of this version throws on the base URLs that integrations passed before. To upgrade one:

- Pass the host of the space's environment as the base URL: `https://<space>-<environment>.live.<domain>`, not `https://<space>-<environment>.live.<domain>/latest/rest` for the REST clients or `https://<space>-<environment>.live.<domain>/<date>` for the GraphQL client. The client adds the compatibility date and the API path to each request. To have the answers of a fixed date, pass it as the `compatibilityDate` option, which replaces the `apiVersion` option of the REST client.
- Set `CC_SATELLITE_BASE_URL` to that host where `CC_BASE_URL` was set. The REST client and `generateAccessToken` read only `CC_SATELLITE_BASE_URL`.

## Client files

`client/manifest.json` lists the files of each API that `content-cloud generate` downloads from `main`: `client` with the client code, `auth` with the code that signs JWTs. The CLI reads it, so a file added, split or renamed here reaches the CLI, and the manifest changes with the files.

## Error handling

The clients follow Contentful's error behaviour. Failures are thrown as typed errors you can catch and inspect.

### GraphQL client

`createContentCloudGraphQLClient` throws a `ContentCloudGraphQLError` when

- the response has a non-2xx status, or
- the response has a non-empty `errors` array, even when it also carries partial `data`.

The error carries `status`, `errors`, the partial `data` when present, `body` (the parsed JSON, or the raw text when the body is not JSON), and, from the first error, the Contentful `code`, `requestId` and `details`. Its `message` is the message of the first error.

```ts
import { ContentCloudGraphQLError, createContentCloudGraphQLClient } from "./client/content-cloud-graphql-client";

const client = createContentCloudGraphQLClient({ baseUrl, accessToken });

try {
  await client.page({ title: 1 }, { slug: "home" });
} catch (error) {
  if (error instanceof ContentCloudGraphQLError && error.code === "RESOURCES_EXHAUSTED") {
    console.warn(error.requestId, error.details, error.data);
  }
}
```

#### Error policy

The option `errorPolicy` takes `none` (the default) or `all`, on the client and on each request (the last argument of every query and mutation method). Under `all`, a 2xx response with errors returns `{ data, errors }` instead of throwing; `data` is `null` when the response has none. A non-2xx status throws under both policies.

```ts
const result = await client.page({ title: 1 }, { slug: "home" }, { errorPolicy: "all" });
if (result.errors) {
  // handle the errors; result.data holds what the server could resolve
}
```

### REST client

`ContentCloudSystemRestClient` throws a `ContentCloudRestError` for a non-2xx status. It carries `status`, `body` (the parsed JSON, or the raw text), and, when the body has Contentful's error shape (`{ sys: { type: "Error", id }, message, details, requestId }`), `id` (`sys.id`, for example `NotFound`), `details` and `requestId`. Its `message` is the server's message, or the raw text when the body is not JSON.

## Development

```sh
npm install
npm run typecheck
npm test
```

The tests stub the generated GraphQL schema module and `fetch`; they need no server.
