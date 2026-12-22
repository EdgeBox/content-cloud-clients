import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createContentCloudGraphQLClient } from "../client/content-cloud-graphql-client";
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
  await createContentCloudGraphQLClient({ baseUrl: BASE_URL, compatibilityDate, fetch: graphql.fetchImpl }).query("{ result }", {}, "result");
  return [...rest.urls, ...graphql.urls];
}

describe("compatibility date", () => {
  it("sends the compatibility date of the schema file as the first path segment after the base URL", async () => {
    assert.deepEqual(await requestedUrls(), [`${BASE_URL}/${SCHEMA_DATE}/rest/entries`, `${BASE_URL}/${SCHEMA_DATE}/graphql`]);
  });

  it("sends the compatibilityDate option in place of the date of the schema file", async () => {
    assert.deepEqual(await requestedUrls("2026-03-04"), [`${BASE_URL}/2026-03-04/rest/entries`, `${BASE_URL}/2026-03-04/graphql`]);
  });
});
