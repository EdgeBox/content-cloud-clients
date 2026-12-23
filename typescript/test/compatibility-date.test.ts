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

  for (const given of ["", ".", "..", "../x", "2026-6-1", "latest", "2026-03-04/x", "20260304", "2026-02-30", "2026-13-01", "2025-02-29"]) {
    it(`refuses the compatibilityDate option "${given}", which is no calendar date as YYYY-MM-DD`, () => {
      assert.throws(
        () => new ContentCloudSystemRestClient({ baseUrl: BASE_URL, compatibilityDate: given }),
        /compatibilityDate must be a calendar date as YYYY-MM-DD/,
      );
      assert.throws(
        () => createContentCloudGraphQLClient({ baseUrl: BASE_URL, compatibilityDate: given }),
        /compatibilityDate must be a calendar date as YYYY-MM-DD/,
      );
    });
  }

  it("sends a date after today as given, which the server answers as of its own date", async () => {
    assert.deepEqual(await requestedUrls("2099-01-01"), [`${BASE_URL}/2099-01-01/rest/entries`, `${BASE_URL}/2099-01-01/graphql`]);
  });

  it("refuses a base URL with a trailing slash in every client", () => {
    for (const create of [
      () => new ContentCloudSystemRestClient({ baseUrl: `${BASE_URL}/` }),
      () => createContentCloudGraphQLClient({ baseUrl: `${BASE_URL}/` }),
      () => new ContentCloudRestClient({ baseUrl: `${BASE_URL}/` }),
    ]) {
      assert.throws(create, /baseUrl must not end with a slash/);
    }
  });

  it("takes the calendar date 2024-02-29", async () => {
    assert.deepEqual(await requestedUrls("2024-02-29"), [`${BASE_URL}/2024-02-29/rest/entries`, `${BASE_URL}/2024-02-29/graphql`]);
  });

  const PATH_FORM = "https://content-cloud.example.workers.dev/abc123";
  for (const baseUrl of [
    ...["/rest", "/graphql", "/latest", "/dev", "/2025-01-01", "/latest/rest", "/2025-01-01/graphql"].map(
      (ending) => `${BASE_URL}${ending}`,
    ),
    ...["/live/latest", "/cdn/dev", "/dev/latest", "/dev/dev", "/live/2025-01-01", "/preview/rest", "/dev/graphql"].map(
      (ending) => `${PATH_FORM}${ending}`,
    ),
  ]) {
    it(`refuses the base URL ${baseUrl}, which ends in the API or a version, in every client, naming the segment`, () => {
      const last = baseUrl.substring(baseUrl.lastIndexOf("/"));
      for (const create of [
        () => new ContentCloudSystemRestClient({ baseUrl }),
        () => createContentCloudGraphQLClient({ baseUrl }),
        () => new ContentCloudRestClient({ baseUrl }),
      ]) {
        assert.throws(
          create,
          new RegExp(`baseUrl must not end in "${last}": the client adds the compatibility date and the API path itself`),
        );
      }
    });
  }

  for (const baseUrl of [
    ` ${BASE_URL}`,
    `${BASE_URL} `,
    `${BASE_URL}\n`,
    `${BASE_URL}/live\t`,
    `${BASE_URL}/latest/rest\n`,
    ` ${BASE_URL}/latest/rest `,
    `${BASE_URL}/latest/re\tst`,
    `${BASE_URL}/lat\nest`,
  ]) {
    it(`refuses the base URL ${JSON.stringify(baseUrl)}, which contains whitespace, in every client`, () => {
      for (const create of [
        () => new ContentCloudSystemRestClient({ baseUrl }),
        () => createContentCloudGraphQLClient({ baseUrl }),
        () => new ContentCloudRestClient({ baseUrl }),
      ]) {
        assert.throws(create, /baseUrl must not contain whitespace/);
      }
    });
  }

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

  for (const suffix of ["?space=abc", "#top", "/?x=1", "?"]) {
    it(`refuses a base URL with a query or a fragment, ${JSON.stringify(suffix)}, in every client`, () => {
      for (const create of [
        () => new ContentCloudSystemRestClient({ baseUrl: `${BASE_URL}${suffix}` }),
        () => createContentCloudGraphQLClient({ baseUrl: `${BASE_URL}${suffix}` }),
        () => new ContentCloudRestClient({ baseUrl: `${BASE_URL}${suffix}` }),
      ]) {
        assert.throws(create, /baseUrl must not carry a query or a fragment/);
      }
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

  it("keeps the cache ID of the space and the environment when the client is generated again", () => {
    assert.equal(new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s", environmentId: "e" }).cacheId, "s-e");
    assert.equal(new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s" }).cacheId, "s");
    assert.equal(new ContentCloudSystemRestClient({ baseUrl: BASE_URL }).cacheId, "default");
  });

  it("names the compatibilityDate option in the cache ID", () => {
    assert.equal(
      new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s", environmentId: "e", compatibilityDate: "2026-03-04" }).cacheId,
      "s-e@2026-03-04",
    );
    assert.equal(
      new ContentCloudSystemRestClient({ baseUrl: BASE_URL, spaceId: "s", compatibilityDate: "2026-03-04" }).cacheId,
      "s@2026-03-04",
    );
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

  for (const given of ["", "2026-6-1", "latest", "2026-02-30"]) {
    it(`refuses the compatibilityDate option "${given}"`, () => {
      assert.throws(
        () => new ContentCloudRestClient({ baseUrl: BASE_URL, compatibilityDate: given }),
        /compatibilityDate must be a calendar date as YYYY-MM-DD/,
      );
    });
  }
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
