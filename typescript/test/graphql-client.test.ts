import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ContentCloudGraphQLError, createContentCloudGraphQLClient } from "../client/content-cloud-graphql-client";

const contentfulError = {
  message: "Too many requests",
  path: ["page"],
  extensions: {
    code: "RESOURCES_EXHAUSTED",
    contentful: { code: "RESOURCES_EXHAUSTED", requestId: "req-1", details: { limit: 10 } },
  },
};

function respond(status: number, body: unknown): typeof fetch {
  return async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": typeof body === "string" ? "text/plain" : "application/json" },
    });
}

function clientFor(fetchImpl: typeof fetch, errorPolicy?: "none" | "all") {
  return createContentCloudGraphQLClient({ baseUrl: "https://cloud.test", fetch: fetchImpl, errorPolicy });
}

const select = { title: 1 } as const;

describe("GraphQL client errors", () => {
  it("returns the data of a 200 without errors", async () => {
    const client = clientFor(respond(200, { data: { page: { title: "Hello" } } }));
    assert.deepEqual(await client.page(select, { id: "1" }), { title: "Hello" });
  });

  it("throws on a 200 with partial data and errors by default", async () => {
    const client = clientFor(respond(200, { data: { page: { title: "Partial" } }, errors: [contentfulError] }));
    await assert.rejects(client.page(select, { id: "1" }), (error: unknown) => {
      assert.ok(error instanceof ContentCloudGraphQLError);
      assert.equal(error.status, 200);
      assert.equal(error.message, "Too many requests");
      assert.deepEqual(error.errors, [contentfulError]);
      assert.deepEqual(error.data, { page: { title: "Partial" } });
      assert.equal(error.code, "RESOURCES_EXHAUSTED");
      assert.equal(error.requestId, "req-1");
      assert.deepEqual(error.details, { limit: 10 });
      return true;
    });
  });

  it("throws on a 200 with errors and no data", async () => {
    const client = clientFor(respond(200, { errors: [contentfulError] }));
    await assert.rejects(client.page(select, { id: "1" }), ContentCloudGraphQLError);
  });

  it("returns data and errors under the client's error policy all", async () => {
    const client = clientFor(respond(200, { data: { page: { title: "Partial" } }, errors: [contentfulError] }), "all");
    const result = await client.page(select, { id: "1" });
    assert.deepEqual(result, { data: { title: "Partial" }, errors: [contentfulError] });
  });

  it("returns data and errors under the per-request error policy all", async () => {
    const client = clientFor(respond(200, { data: { page: { title: "Partial" } }, errors: [contentfulError] }));
    const result = await client.page(select, { id: "1" }, { errorPolicy: "all" });
    assert.deepEqual(result, { data: { title: "Partial" }, errors: [contentfulError] });
  });

  it("lets the per-request policy none override the client's policy all", async () => {
    const client = clientFor(respond(200, { data: { page: null }, errors: [contentfulError] }), "all");
    await assert.rejects(client.page(select, { id: "1" }, { errorPolicy: "none" }), ContentCloudGraphQLError);
  });

  it("returns null data with the errors under all when the query has no data", async () => {
    const client = clientFor(respond(200, { data: null, errors: [contentfulError] }), "all");
    assert.deepEqual(await client.page(select, { id: "1" }), { data: null, errors: [contentfulError] });
  });

  it("returns a 200 without errors as { data } under all", async () => {
    const client = clientFor(respond(200, { data: { page: { title: "Hello" } } }), "all");
    assert.deepEqual(await client.page(select, { id: "1" }), { data: { title: "Hello" } });
  });

  for (const status of [400, 401, 404, 500]) {
    it(`throws on ${status} with an errors body, whatever the policy`, async () => {
      const body = { errors: [{ ...contentfulError, message: `Failure ${status}` }] };
      for (const errorPolicy of ["none", "all"] as const) {
        const client = clientFor(respond(status, body), errorPolicy);
        await assert.rejects(client.page(select, { id: "1" }), (error: unknown) => {
          assert.ok(error instanceof ContentCloudGraphQLError);
          assert.equal(error.status, status);
          assert.equal(error.message, `Failure ${status}`);
          assert.equal(error.requestId, "req-1");
          assert.deepEqual(error.body, body);
          return true;
        });
      }
    });
  }

  it("throws on a non-JSON error body with the raw text", async () => {
    const client = clientFor(respond(502, "Bad Gateway"));
    await assert.rejects(client.page(select, { id: "1" }), (error: unknown) => {
      assert.ok(error instanceof ContentCloudGraphQLError);
      assert.equal(error.status, 502);
      assert.equal(error.message, "Bad Gateway");
      assert.equal(error.body, "Bad Gateway");
      assert.deepEqual(error.errors, []);
      return true;
    });
  });

  it("throws on a 2xx body that is not JSON", async () => {
    const client = clientFor(respond(200, "<html></html>"));
    await assert.rejects(client.page(select, { id: "1" }), ContentCloudGraphQLError);
  });

  it("passes the request options through the mutation methods", async () => {
    const client = clientFor(respond(200, { data: { setRating: { value: 1 } }, errors: [contentfulError] }));
    const result = await client.setRating("1", { value: 1 }, { value: 1 }, { errorPolicy: "all" });
    assert.deepEqual(result, { data: { value: 1 }, errors: [contentfulError] });
  });

  it("does not write to the console", async () => {
    const calls: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void calls.push(args);
    try {
      const client = clientFor(respond(200, { data: { page: { title: "x" } }, errors: [contentfulError] }));
      await assert.rejects(client.page(select, { id: "1" }));
    } finally {
      console.error = original;
    }
    assert.deepEqual(calls, []);
  });
});
