import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createContentCloudGraphQLClient } from "../client/content-cloud-graphql-client";
import { ContentCloudRestClient } from "../client/content-cloud-rest-client";
import { ContentCloudSystemRestClient } from "../client/content-cloud-system-rest-client";

const BASE_URL = "https://space-environment.live.cloud.test";
/** The date both schema stubs declare, as a generated schema file does. */
const SCHEMA_DATE = "2025-01-01";

function recordingFetch(body: unknown) {
  const urls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    urls.push(String(input));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return { urls, fetchImpl };
}

async function requestedUrls(compatibilityDate?: string) {
  const rest = recordingFetch({ ok: true });
  await new ContentCloudSystemRestClient({ baseUrl: BASE_URL, compatibilityDate, fetch: rest.fetchImpl } as any).get("/entries");
  const graphql = recordingFetch({ data: { result: {} } });
  await createContentCloudGraphQLClient({ baseUrl: BASE_URL, compatibilityDate, fetch: graphql.fetchImpl }).query(
    "{ result }",
    {},
    "result",
  );
  return [...rest.urls, ...graphql.urls];
}

describe("compatibility date", () => {
  it("sends the compatibility date of the schema file as the first path segment after the base URL", async () => {
    assert.deepEqual(await requestedUrls(), [`${BASE_URL}/${SCHEMA_DATE}/rest/entries`, `${BASE_URL}/${SCHEMA_DATE}/graphql`]);
  });

  it("sends the compatibilityDate option in place of the date of the schema file", async () => {
    assert.deepEqual(await requestedUrls("2026-03-04"), [`${BASE_URL}/2026-03-04/rest/entries`, `${BASE_URL}/2026-03-04/graphql`]);
  });

  it("sends today's UTC date as given", async () => {
    const today = new Date().toISOString().substring(0, 10);
    assert.deepEqual(await requestedUrls(today), [`${BASE_URL}/${today}/rest/entries`, `${BASE_URL}/${today}/graphql`]);
  });

  for (const future of ["2099-01-01", new Date(Date.now() + 2 * 86_400_000).toISOString().substring(0, 10)]) {
    it(`sends the date ${future}, after today's UTC date, as given: the server answers it as of its own date`, async () => {
      assert.deepEqual(await requestedUrls(future), [`${BASE_URL}/${future}/rest/entries`, `${BASE_URL}/${future}/graphql`]);
    });
  }

  it("takes the calendar date 2024-02-29", async () => {
    assert.deepEqual(await requestedUrls("2024-02-29"), [`${BASE_URL}/2024-02-29/rest/entries`, `${BASE_URL}/2024-02-29/graphql`]);
  });

  const PATH_FORM = "https://content-cloud.example.workers.dev/abc123";

  for (const service of ["live", "cdn", "preview", "dev"]) {
    it(`takes a base URL of the path form, which ends in the service ${service}, in every client`, async () => {
      const baseUrl = `${PATH_FORM}/${service}`;
      const rest = recordingFetch({ ok: true });
      await new ContentCloudSystemRestClient({ baseUrl, compatibilityDate: "2026-03-04", fetch: rest.fetchImpl }).get("/entries");
      const graphql = recordingFetch({ data: { result: {} } });
      await createContentCloudGraphQLClient({ baseUrl, compatibilityDate: "2026-03-04", fetch: graphql.fetchImpl }).query(
        "{ result }",
        {},
        "result",
      );
      assert.deepEqual([...rest.urls, ...graphql.urls], [`${baseUrl}/2026-03-04/rest/entries`, `${baseUrl}/2026-03-04/graphql`]);
      assert.equal(new ContentCloudRestClient({ baseUrl }).baseUrl, baseUrl);
    });
  }

  it("sends to the base URL it was created with, whatever the caller does with the options object afterwards", async () => {
    const rest = recordingFetch({ ok: true });
    const restOptions = { baseUrl: BASE_URL, compatibilityDate: "2026-03-04", fetch: rest.fetchImpl };
    const restClient = new ContentCloudSystemRestClient(restOptions);
    restOptions.baseUrl = "https://elsewhere.test/";
    restOptions.compatibilityDate = "not a date";
    await restClient.get("/entries");
    const graphql = recordingFetch({ data: { result: {} } });
    const graphqlOptions = { baseUrl: BASE_URL, compatibilityDate: "2026-03-04", fetch: graphql.fetchImpl };
    const graphqlClient = createContentCloudGraphQLClient(graphqlOptions);
    graphqlOptions.baseUrl = "https://elsewhere.test/";
    await graphqlClient.query("{ result }", {}, "result");
    assert.deepEqual([...rest.urls, ...graphql.urls], [`${BASE_URL}/2026-03-04/rest/entries`, `${BASE_URL}/2026-03-04/graphql`]);
  });

  it("refuses a missing base URL with its own error, not a TypeError", () => {
    for (const create of [
      () => new ContentCloudSystemRestClient({} as any),
      () => createContentCloudGraphQLClient({} as any),
      () => new ContentCloudSystemRestClient({ baseUrl: "" }),
    ]) {
      assert.throws(create, (e: unknown) => !(e instanceof TypeError) && /baseUrl is required/.test((e as Error).message));
    }
  });

  it("keeps the cache ID when the client is generated again for the same date", () => {
    assert.equal(
      new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s", environmentId: "e" }).cacheId,
      `s-e.live@${SCHEMA_DATE}`,
    );
    assert.equal(new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s" }).cacheId, `s.live@${SCHEMA_DATE}`);
    assert.equal(new ContentCloudSystemRestClient({ baseUrl: BASE_URL }).cacheId, `default.live@${SCHEMA_DATE}`);
  });

  it("names the environment in the cache ID when the space is empty, as a scope space: gives it", () => {
    const of = (environmentId: string) => new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "", environmentId }).cacheId;
    assert.equal(of("e1"), `e1.live@${SCHEMA_DATE}`);
    assert.notEqual(of("e1"), of("e2"));
  });

  it("names the date the requests name in the cache ID, so that answers of two dates share no cache", () => {
    const of = (compatibilityDate?: string) =>
      new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s", environmentId: "e", compatibilityDate }).cacheId;
    assert.equal(of("2026-03-04"), "s-e.live@2026-03-04");
    assert.notEqual(of("2026-03-04"), of("2026-03-05"));
    assert.notEqual(of(), of("2026-03-04"));
  });

  it("names the service of the base URL in the cache ID, so that a live and a preview client share no cache", () => {
    const of = (baseUrl: string) => new ContentCloudSystemRestClient({ baseUrl, spaceId: "s", environmentId: "e" }).cacheId;
    assert.equal(of("https://space-environment.live.cloud.test"), `s-e.live@${SCHEMA_DATE}`);
    assert.equal(of("https://space-environment.preview.cloud.test"), `s-e.preview@${SCHEMA_DATE}`);
    assert.equal(of("https://space-environment.cdn.cloud.test"), `s-e.cdn@${SCHEMA_DATE}`);
    assert.equal(of("http://localhost:8787/abc123/preview"), `s-e.preview@${SCHEMA_DATE}`);
    assert.equal(of("http://localhost:8787/abc123/live"), `s-e.live@${SCHEMA_DATE}`);
    assert.equal(of("https://content.example.test"), `s-e.content.example.test@${SCHEMA_DATE}`);
    assert.notEqual(of("https://space-environment.live.cloud.test"), of("https://space-environment.preview.cloud.test"));
  });
});

describe("compatibility date through ContentCloudRestClient", () => {
  async function requestedUrl(compatibilityDate?: string) {
    const { urls, fetchImpl } = recordingFetch({ sys: { type: "Array" }, items: [], total: 0, skip: 0, limit: 100 });
    await new ContentCloudRestClient({ baseUrl: BASE_URL, compatibilityDate, fetch: fetchImpl }).contentCollection();
    assert.equal(urls.length, 1);
    return urls[0]!;
  }

  it("sends the compatibility date of the schema file", async () => {
    assert.ok((await requestedUrl()).startsWith(`${BASE_URL}/${SCHEMA_DATE}/rest/`));
  });

  it("sends the compatibilityDate option in place of it", async () => {
    assert.ok((await requestedUrl("2026-03-04")).startsWith(`${BASE_URL}/2026-03-04/rest/`));
  });
});

describe("ContentCloudRestClient: the token's scopes", () => {
  function tokenWith(payload: Record<string, unknown>) {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${encode({ alg: "none" })}.${encode(payload)}.`;
  }

  it("names no environment for the scope environment:*, which grants every environment of the space", () => {
    const client = new ContentCloudRestClient({ baseUrl: BASE_URL, accessToken: tokenWith({ scope: "space:abc environment:*" }) });
    assert.equal(client.spaceId, "abc");
    assert.equal(client.environmentId, undefined);
  });

  for (const scope of ["space:abc environment:def", ["space:abc", "environment:def"]]) {
    it(`takes the space and the environment from the scope ${JSON.stringify(scope)}`, () => {
      const client = new ContentCloudRestClient({ baseUrl: BASE_URL, accessToken: tokenWith({ scope }) });
      assert.equal(client.spaceId, "abc");
      assert.equal(client.environmentId, "def");
    });
  }
});

/** Every client, created with `options`: each checks its options as the others do. */
const EVERY_CLIENT: [string, (options: { baseUrl: string; compatibilityDate?: string }) => unknown][] = [
  ["ContentCloudSystemRestClient", (options) => new ContentCloudSystemRestClient(options)],
  ["the GraphQL client", (options) => createContentCloudGraphQLClient(options)],
  ["ContentCloudRestClient", (options) => new ContentCloudRestClient(options)],
];
const PATH_FORM_HOST = "https://content-cloud.example.workers.dev";

/** Options every client refuses, and the error each throws. */
const REFUSED: [{ baseUrl: string; compatibilityDate?: string }, RegExp][] = [
  ...[`${BASE_URL}/`, `${PATH_FORM_HOST}/abc123/live/`].map((baseUrl): [{ baseUrl: string }, RegExp] => [
    { baseUrl },
    /baseUrl must not end with a slash/,
  ]),
  ...["?space=abc", "#top", "/?x=1", "?"].map((suffix): [{ baseUrl: string }, RegExp] => [
    { baseUrl: `${BASE_URL}${suffix}` },
    /baseUrl must not carry a query or a fragment/,
  ]),
  ...[`${BASE_URL}/li ve`, `${BASE_URL}/latest/re\tst`, `${BASE_URL}/lat\nest`, `https://space env.live.cloud.test`].map(
    (baseUrl): [{ baseUrl: string }, RegExp] => [{ baseUrl }, /baseUrl must not contain whitespace/],
  ),
  ...[
    "space-environment.live.cloud.test",
    "//space-environment.live.cloud.test",
    "ftp://space-environment.live.cloud.test",
    "/abc123/live",
    "https://",
  ].map((baseUrl): [{ baseUrl: string }, RegExp] => [{ baseUrl }, /baseUrl must start with https:\/\/ or http:\/\/ and a host/]),
  ...[
    ...["/rest", "/graphql", "/latest", "/dev", "/2025-01-01", "/v1", "/latest/rest", "/2025-01-01/graphql"].map(
      (path) => `${BASE_URL}${path}`,
    ),
    ...[
      "/abc123",
      "/abc123/v1",
      "/abc123/live/latest",
      "/abc123/cdn/dev",
      "/abc123/dev/v1",
      "/abc123/preview/rest",
      "/abc123//live",
      "//live",
    ].map((path) => `${PATH_FORM_HOST}${path}`),
  ].map((baseUrl): [{ baseUrl: string }, RegExp] => [
    { baseUrl },
    /baseUrl must be the host of the space's environment, or <host>\/<subdomain>\/<service> .*: the client adds the compatibility date and the API path itself/,
  ]),
  ...["https://[::1", "https://[::1]:x", "http://exa%mple.test", "https://a%zz"].map((baseUrl): [{ baseUrl: string }, RegExp] => [
    { baseUrl },
    /baseUrl must be a URL: https:\/\/ or http:\/\/ and a host/,
  ]),
  ...[
    "https://user:pass@space-environment.live.cloud.test",
    "https://user@space-environment.live.cloud.test",
    "https://:pass@host.test/abc123/live",
  ].map((baseUrl): [{ baseUrl: string }, RegExp] => [{ baseUrl }, /baseUrl must not carry a user or a password/]),
  ...[`${BASE_URL}\\`, `${BASE_URL}\\rest`, "https:\\\\space-environment.live.cloud.test", `${PATH_FORM_HOST}/abc123\\live`].map(
    (baseUrl): [{ baseUrl: string }, RegExp] => [{ baseUrl }, /baseUrl must not contain a backslash/],
  ),
  ...["", ".", "..", "../x", "2026-6-1", "latest", "2026-03-04/x", "20260304", "2026-02-30", "2026-13-01", "2025-02-29"].map(
    (compatibilityDate): [{ baseUrl: string; compatibilityDate: string }, RegExp] => [
      { baseUrl: BASE_URL, compatibilityDate },
      /compatibilityDate must be a calendar date as YYYY-MM-DD/,
    ],
  ),
];

describe("the options every client checks alike", () => {
  for (const [options, error] of REFUSED) {
    it(`refuses ${JSON.stringify(options)} in every client`, () => {
      for (const [name, create] of EVERY_CLIENT) {
        assert.throws(() => create(options), error, name);
      }
    });
  }

  for (const [given, sent] of [
    [` ${BASE_URL}`, BASE_URL],
    [`${BASE_URL}\n`, BASE_URL],
    [`\t${BASE_URL}\r\n`, BASE_URL],
    [`${PATH_FORM_HOST}/abc123/live\n`, `${PATH_FORM_HOST}/abc123/live`],
    ["http://localhost:8787/abc123/dev", "http://localhost:8787/abc123/dev"],
  ]) {
    it(`sends to ${sent} for the base URL ${JSON.stringify(given)}, whose surrounding whitespace it trims`, async () => {
      const rest = recordingFetch({ ok: true });
      await new ContentCloudSystemRestClient({ baseUrl: given!, compatibilityDate: "2026-03-04", fetch: rest.fetchImpl }).get("/entries");
      const graphql = recordingFetch({ data: { result: {} } });
      await createContentCloudGraphQLClient({ baseUrl: given!, compatibilityDate: "2026-03-04", fetch: graphql.fetchImpl }).query(
        "{ result }",
        {},
        "result",
      );
      assert.deepEqual([...rest.urls, ...graphql.urls], [`${sent}/2026-03-04/rest/entries`, `${sent}/2026-03-04/graphql`]);
      assert.equal(new ContentCloudRestClient({ baseUrl: given! }).baseUrl, sent);
    });
  }
});
