import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import jsonwebtoken from "jsonwebtoken";
import { ContentCloudPermission, ContentCloudService, generateAccessToken } from "../client/content-cloud-authentication";
import { ContentCloudRestClient } from "../client/content-cloud-rest-client";

const BASE_URL = "https://space-environment.live.cloud.test";
const VARIABLES = [
  "CC_SATELLITE_BASE_URL",
  "CC_BASE_URL",
  "CC_ACCESS_TOKEN",
  "CC_CLIENT_SECRET",
  "CC_SPACE_ID",
  "CC_ENVIRONMENT_ID",
] as const;
const SECRET = Buffer.from("a symmetric signing secret of the test").toString("base64");
const CLIENT_SECRET = `client1:${Buffer.from("https://issuer.test").toString("base64")}:${SECRET}`;

let saved: Partial<Record<(typeof VARIABLES)[number], string>>;

beforeEach(() => {
  saved = {};
  for (const name of VARIABLES) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
});

afterEach(() => {
  for (const name of VARIABLES) {
    if (saved[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = saved[name];
    }
  }
});

function verified(token: string) {
  return jsonwebtoken.verify(token, Buffer.from(SECRET, "base64"), { algorithms: ["HS256"] }) as jsonwebtoken.JwtPayload;
}

describe("ContentCloudRestClient: the environment variables", () => {
  it("reads the base URL from CC_SATELLITE_BASE_URL when the baseUrl option is not given", async () => {
    process.env.CC_SATELLITE_BASE_URL = BASE_URL;
    const urls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ sys: { type: "Array" }, items: [], total: 0, skip: 0, limit: 100 }), { status: 200 });
    }) as typeof fetch;
    const client = new ContentCloudRestClient({ compatibilityDate: "2026-03-04", fetch: fetchImpl });
    assert.equal(client.baseUrl, BASE_URL);
    await client.contentCollection();
    assert.ok(urls[0]!.startsWith(`${BASE_URL}/2026-03-04/rest/`));
  });

  it("takes the baseUrl option over CC_SATELLITE_BASE_URL", () => {
    process.env.CC_SATELLITE_BASE_URL = "https://other-environment.live.cloud.test";
    assert.equal(new ContentCloudRestClient({ baseUrl: BASE_URL }).baseUrl, BASE_URL);
  });

  it("reads no base URL from CC_BASE_URL, the variable of the CLI", () => {
    process.env.CC_BASE_URL = BASE_URL;
    assert.throws(() => new ContentCloudRestClient(), /baseUrl is required: .*the environment variable CC_SATELLITE_BASE_URL/);
  });

  it("names CC_SATELLITE_BASE_URL when neither gives a base URL", () => {
    assert.throws(() => new ContentCloudRestClient(), /baseUrl is required: .*the environment variable CC_SATELLITE_BASE_URL/);
  });

  it("checks a base URL from CC_SATELLITE_BASE_URL as it checks the option, and trims it", () => {
    process.env.CC_SATELLITE_BASE_URL = `${BASE_URL}/latest/rest`;
    assert.throws(() => new ContentCloudRestClient(), /baseUrl must be the host of the space's environment/);
    process.env.CC_SATELLITE_BASE_URL = `${BASE_URL}\n`;
    assert.equal(new ContentCloudRestClient().baseUrl, BASE_URL);
  });

  it("reads the access token from CC_ACCESS_TOKEN and the space and the environment from its scope", () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    process.env.CC_ACCESS_TOKEN = `${encode({ alg: "none" })}.${encode({ scope: "space:abc environment:def" })}.`;
    const client = new ContentCloudRestClient({ baseUrl: BASE_URL });
    assert.equal(client.spaceId, "abc");
    assert.equal(client.environmentId, "def");
  });
});

describe("generateAccessToken", () => {
  const payload = { services: [ContentCloudService.LIVE], permissions: [ContentCloudPermission.CONTENT_READ], spaceId: "abc" };

  it("signs a token for the host of the base URL with the scopes it is given", () => {
    const token = verified(
      generateAccessToken({ ...payload, baseUrl: BASE_URL, environmentIds: ["def"], userId: "auth0:1" }, 60, CLIENT_SECRET),
    );
    assert.equal(token.aud, "https://space-environment.live.cloud.test");
    assert.equal(token.iss, "https://issuer.test");
    assert.equal(token.sub, "auth0:1");
    assert.deepEqual(token.scope, ["permission:content:read", "service:live", "space:abc", "environment:def"]);
    assert.equal(token.exp! - token.iat!, 60);
  });

  it("names the host alone as the audience of a base URL of the path form", () => {
    const token = verified(
      generateAccessToken({ ...payload, baseUrl: "https://content-cloud.example.workers.dev/abc123/dev" }, 60, CLIENT_SECRET),
    );
    assert.equal(token.aud, "https://content-cloud.example.workers.dev");
  });

  it("reads the base URL, the client secret, the space and the environment from the environment variables", () => {
    process.env.CC_SATELLITE_BASE_URL = BASE_URL;
    process.env.CC_CLIENT_SECRET = CLIENT_SECRET;
    process.env.CC_SPACE_ID = "xyz";
    process.env.CC_ENVIRONMENT_ID = "uvw";
    const token = verified(generateAccessToken({ services: [], permissions: [] }));
    assert.equal(token.aud, "https://space-environment.live.cloud.test");
    assert.deepEqual(token.scope, ["space:xyz", "environment:uvw"]);
  });

  it("grants every environment of the space when none is named", () => {
    const token = verified(generateAccessToken({ ...payload, baseUrl: BASE_URL }, 60, CLIENT_SECRET));
    assert.deepEqual(token.scope.slice(-1), ["environment:*"]);
  });

  it("throws without a client secret, with a client secret of another format, and without a base URL", () => {
    assert.throws(() => generateAccessToken({ ...payload, baseUrl: BASE_URL }), /Missing clientSecret/);
    assert.throws(() => generateAccessToken({ ...payload, baseUrl: BASE_URL }, 60, "no-colons"), /unsupported format/);
    assert.throws(() => generateAccessToken(payload, 60, CLIENT_SECRET), /baseUrl is missing/);
  });

  it("reads no base URL from CC_BASE_URL, the variable of the CLI", () => {
    process.env.CC_BASE_URL = BASE_URL;
    assert.throws(() => generateAccessToken(payload, 60, CLIENT_SECRET), /baseUrl is missing/);
  });
});
