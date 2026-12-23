import {
  CONTENT_CLOUD_COMPATIBILITY_DATE,
  CONTENT_USER_DATA_ENTRY_TYPES,
  ContentTypes,
  ContentUserDataTypes,
  INDEPENDENT_ENTRY_TYPES,
} from "./graphql-schema";

/**
 * CollectionResponse is used to define the response of a collection of entries in the system.
 * This is a base type to define the metadata provided for pagination.
 *
 * @template Type The type definition for the entries in the collection.
 */
interface CollectionResponse<Type> {
  /**
   * The items in the collection.
   */
  items: Type[];
  /**
   * How many items were returned per page.
   */
  limit: number;
  /**
   * How many items were skipped.
   */
  skip: number;
  /**
   * How many items match the request in total.
   */
  total: number;
}

type GraphQLParams = Record<string, any>;

/**
 * The return type of a request: the data itself under the error policy `none`, `{ data, errors }` under `all`.
 */
export type GraphQLResponseFor<Policy extends GraphQLErrorPolicy, Data> = Policy extends "all" ? GraphQLResult<Data> : Data;

/**
 * Options for configuring the GraphQL client.
 */
export interface GraphQLClientOptions {
  /**
   * The host of the space's environment (`https://<space>-<environment>.live.<domain>`) with no path, or
   * `<host>/<subdomain>/<service>` in the path form. Requests go to `<baseUrl>/<compatibility date>/graphql`. Whitespace
   * around it is trimmed; any other path, whitespace inside, no `https://` or `http://` scheme, a trailing slash, a
   * query or a fragment throws.
   */
  baseUrl: string;
  /**
   * The compatibility date every request names, a calendar date as `YYYY-MM-DD`; anything else throws. Defaults to the date the client was generated with
   * ({@link CONTENT_CLOUD_COMPATIBILITY_DATE}).
   */
  compatibilityDate?: string;
  /**
   * The access token to use for authentication.
   */
  accessToken?: string;
  /**
   * The ID of the space to use for the GraphQL requests.
   */
  spaceId?: string;
  /**
   * The ID of the environment to use for the GraphQL requests.
   */
  environmentId?: string;
  /**
   * Optional fetch function to use for making requests.
   * If not provided, the native fetch will be used.
   */
  fetch?: typeof fetch;
  /**
   * How errors in a GraphQL response are handled.
   *
   * - `none` (default): a response with a non-empty `errors` array throws a {@link ContentCloudGraphQLError}, even when it carries partial data.
   * - `all`: a 2xx response returns `{ data, errors }` instead of throwing, so partial data and errors can be read together.
   *
   * A non-2xx response always throws. Can be overridden per request.
   */
  errorPolicy?: GraphQLErrorPolicy;
}

/**
 * The error policy of the GraphQL client, named like the option of the common GraphQL clients.
 */
export type GraphQLErrorPolicy = "none" | "all";

/**
 * Options for a single GraphQL request.
 */
export interface GraphQLRequestOptions<Policy extends GraphQLErrorPolicy = GraphQLErrorPolicy> {
  /**
   * Overrides the error policy of the client for this request.
   */
  errorPolicy?: Policy;
}

/**
 * A single entry of the `errors` array of a GraphQL response.
 * Content Cloud follows Contentful: the error code, request ID and details are found under `extensions.contentful`.
 */
export interface GraphQLResponseError {
  message: string;
  path?: Array<string | number>;
  locations?: Array<{ line: number; column: number }>;
  extensions?: {
    code?: string;
    contentful?: {
      code?: string;
      requestId?: string;
      details?: unknown;
    };
    [key: string]: unknown;
  };
}

/**
 * The result of a request under the error policy `all`.
 *
 * @template Data The type of the data. It is `null` when the response carries no data for the request.
 */
export interface GraphQLResult<Data> {
  data: Data | null;
  errors?: GraphQLResponseError[];
}

/** The services of the path form, `<host>/<subdomain>/<service>`. */
const SERVICE_SEGMENT = /^(live|cdn|preview|dev)$/;

/** Whether the value is a calendar date as `YYYY-MM-DD`: `2026-02-30` is none. */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Throws for options no request could be sent with, and trims the base URL: a base URL that is missing, has
 * whitespace inside, no `https://` or `http://` scheme, a host no URL can hold, a user or password, a query, a
 * fragment or a trailing slash, or a path other than none (the host form) or `<subdomain>/<service>` (the path form);
 * and a compatibility date that is no calendar date as `YYYY-MM-DD` or is after today's UTC date.
 */
function checkClientOptions<Options extends { baseUrl?: unknown; compatibilityDate?: unknown }>(
  options: Options,
): asserts options is Options & { baseUrl: string } {
  if (typeof options.baseUrl !== "string" || !options.baseUrl.trim()) {
    throw new Error("baseUrl is required: the host of the space's environment.");
  }
  // A value read from a file or a variable often ends in a line break; requests are built from the trimmed base URL.
  const baseUrl = options.baseUrl.trim();
  if (/\s/.test(baseUrl)) {
    throw new Error("baseUrl must not contain whitespace.");
  }
  if (!/^https?:\/\/[^/]/i.test(baseUrl)) {
    throw new Error("baseUrl must start with https:// or http:// and a host.");
  }
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("baseUrl must be a URL: https:// or http:// and a host.");
  }
  if (url.username || url.password) {
    throw new Error("baseUrl must not carry a user or a password: the client sends the access token.");
  }
  if (url.search || url.hash || /[?#]/.test(baseUrl)) {
    throw new Error("baseUrl must not carry a query or a fragment.");
  }
  if (baseUrl.endsWith("/")) {
    throw new Error("baseUrl must not end with a slash.");
  }
  // The host form has no path; the path form is exactly `<subdomain>/<service>`.
  const segments = url.pathname === "/" ? [] : url.pathname.substring(1).split("/");
  if (segments.length !== 0 && !(segments.length === 2 && segments[0] && SERVICE_SEGMENT.test(segments[1]!))) {
    throw new Error(
      `baseUrl must be the host of the space's environment, or <host>/<subdomain>/<service> with the service live, cdn, preview or dev, not one with the path "${url.pathname}": the client adds the compatibility date and the API path itself.`,
    );
  }
  options.baseUrl = baseUrl;
  if (
    options.compatibilityDate !== undefined &&
    (typeof options.compatibilityDate !== "string" || !isCalendarDate(options.compatibilityDate))
  ) {
    throw new Error(`compatibilityDate must be a calendar date as YYYY-MM-DD, got ${JSON.stringify(options.compatibilityDate)}.`);
  }
  // The server answers a date after its UTC date as of its UTC date, so such a date would name no one set of answers.
  if (typeof options.compatibilityDate === "string" && options.compatibilityDate > new Date().toISOString().substring(0, 10)) {
    throw new Error(`compatibilityDate must not be after today's UTC date, got ${JSON.stringify(options.compatibilityDate)}.`);
  }
}

/**
 * Thrown when a GraphQL request fails: a non-2xx status, or a 2xx response with errors under the error policy `none`.
 */
export class ContentCloudGraphQLError extends Error {
  /**
   * The HTTP status of the response.
   */
  readonly status: number;
  /**
   * The `errors` array of the response. Empty when the body has none.
   */
  readonly errors: GraphQLResponseError[];
  /**
   * The partial `data` of the response, when present.
   */
  readonly data?: Record<string, any> | null;
  /**
   * The Contentful error code of the first error, falling back to its `extensions.code`. Undefined when the first
   * error has no `extensions`, as in the answer to a document that does not parse or validate.
   */
  readonly code?: string;
  /**
   * The request ID of the first error.
   */
  readonly requestId?: string;
  /**
   * The details of the first error.
   */
  readonly details?: unknown;
  /**
   * The parsed response body when it is JSON, the raw text otherwise.
   */
  readonly body: unknown;

  constructor(status: number, body: unknown, message?: string) {
    const parsed = body !== null && typeof body === "object" ? (body as Record<string, any>) : undefined;
    const errors: GraphQLResponseError[] = Array.isArray(parsed?.errors) ? parsed.errors : [];
    const first = errors[0];
    const contentful = first?.extensions?.contentful;

    super(
      message ??
        first?.message ??
        (typeof parsed?.message === "string" ? parsed.message : undefined) ??
        (typeof body === "string" && body !== "" ? body : `GraphQL request failed with status ${status}.`),
    );
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "ContentCloudGraphQLError";
    this.status = status;
    this.errors = errors;
    this.data = parsed && "data" in parsed ? parsed.data : undefined;
    this.code = contentful?.code ?? first?.extensions?.code;
    this.requestId = contentful?.requestId;
    this.details = contentful?.details;
    this.body = body;
  }
}

export type GraphQLSelect<Type extends object> = {
  [K in keyof Type]?: NonNullable<Type[K]> extends Array<infer U>
    ? NonNullable<U> extends object
      ? GraphQLSelect<NonNullable<U>>
      : 1
    : NonNullable<Type[K]> extends object
      ? GraphQLSelect<NonNullable<Type[K]>>
      : 1;
};
export type GraphQLSelected<Type extends object, SelectedType extends GraphQLSelect<Type>> = {
  [K in keyof SelectedType]: K extends keyof Type
    ? Type[K] extends Array<infer U>
      ? U extends object
        ? SelectedType[K] extends GraphQLSelect<U>
          ? Array<GraphQLSelected<U, SelectedType[K]>>
          : never
        : Type[K]
      : Type[K] extends object
        ? SelectedType[K] extends GraphQLSelect<Type[K]>
          ? GraphQLSelected<Type[K], SelectedType[K]>
          : never
        : Type[K]
    : never;
};
function getSelectedFields(select: GraphQLSelect<Record<string, any>>): string {
  return Object.entries(select)
    .map(([key, value]) => {
      if (typeof value === "object" && value !== null) {
        return `${key} { ${getSelectedFields(value)} }`;
      }
      return key;
    })
    .join("\n");
}

/**
 * Base class for GraphQL clients that handles the core GraphQL functionality.
 * This class uses native fetch and expects a Proxy on top to handle GraphQL operations.
 * It is designed to be extended for specific content types and user data types.
 *
 * @protected
 */
class ContentCloudGraphQLClient {
  /**
   * The fetch function to use for making requests.
   *
   * @protected
   */
  protected get fetch() {
    return this.options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  }

  /**
   * Create a new instance of the ContentCloudGraphQLClient.
   *
   * @param {GraphQLClientOptions} options The options to configure the client.
   */
  constructor(options: GraphQLClientOptions) {
    // A copy: a change to the caller's object after construction does not reach the requests.
    this.options = { ...options };
    checkClientOptions(this.options);
  }

  private readonly options: GraphQLClientOptions;

  /**
   * Execute a GraphQL query or mutation.
   *
   * @param {string} query The GraphQL query string
   * @param {Record<string, any>} variables The variables for the query
   * @returns {Promise<any>} The response data
   */
  async query<ResponseData extends Record<string, any>>(
    query: string,
    variables?: Record<string, any>,
    queryName?: string,
    requestOptions?: GraphQLRequestOptions<"none">,
  ): Promise<ResponseData>;
  async query<ResponseData extends Record<string, any>>(
    query: string,
    variables: Record<string, any> | undefined,
    queryName: string | undefined,
    requestOptions: GraphQLRequestOptions<"all">,
  ): Promise<GraphQLResult<ResponseData>>;
  async query<ResponseData extends Record<string, any>>(
    query: string,
    variables?: Record<string, any>,
    queryName?: string,
    requestOptions?: GraphQLRequestOptions,
  ): Promise<ResponseData | GraphQLResult<ResponseData>>;
  async query<ResponseData extends Record<string, any>>(
    query: string,
    variables: Record<string, any> = {},
    queryName?: string,
    requestOptions?: GraphQLRequestOptions,
  ): Promise<ResponseData | GraphQLResult<ResponseData>> {
    const errorPolicy = requestOptions?.errorPolicy ?? this.options.errorPolicy ?? "none";
    let url = `${this.options.baseUrl}/${this.options.compatibilityDate ?? CONTENT_CLOUD_COMPATIBILITY_DATE}/graphql`;
    if (variables.userDataTypes) {
      // If userDataTypes are provided, append them to the URL as a query parameter
      url += `?user_data_types=${variables.userDataTypes.join(",")}`;

      // Remove from variables to avoid sending it in the body
      variables = { ...variables };
      delete variables.userDataTypes;
    }
    const response = await this.fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(this.options.accessToken
          ? {
              Authorization: `Bearer ${this.options.accessToken}`,
            }
          : {}),
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    });

    const text = await response.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: the raw text stays the body.
    }

    if (!response.ok) {
      throw new ContentCloudGraphQLError(response.status, body);
    }

    if (body === null || typeof body !== "object") {
      throw new ContentCloudGraphQLError(response.status, body, "GraphQL response is not a JSON object.");
    }

    const result = body as { data?: Record<string, any> | null; errors?: GraphQLResponseError[] };
    const hasErrors = Array.isArray(result.errors) && result.errors.length > 0;

    if (errorPolicy === "all") {
      const data = result.data ? (queryName ? (result.data[queryName] ?? null) : result.data) : null;
      if (!hasErrors && data === null) {
        throw new ContentCloudGraphQLError(
          response.status,
          body,
          queryName ? `GraphQL response does not contain data for query "${queryName}".` : "GraphQL response does not contain data.",
        );
      }
      return { data, ...(hasErrors ? { errors: result.errors } : {}) } as GraphQLResult<ResponseData>;
    }

    if (hasErrors) {
      throw new ContentCloudGraphQLError(response.status, body);
    }

    if (!result.data) {
      throw new ContentCloudGraphQLError(response.status, body, "GraphQL response does not contain data.");
    }

    if (queryName) {
      if (!result.data[queryName]) {
        throw new ContentCloudGraphQLError(response.status, body, `GraphQL response does not contain data for query "${queryName}".`);
      }

      return result.data[queryName] as ResponseData;
    }

    return result.data as ResponseData;
  }

  /**
   * Fetch a collection of entries for a specific content type.
   *
   * @template ResponseData The type of the response data.
   * @template Select The type of the fields to select from the collection.
   *
   * @param {keyof ContentTypes} contentType The content type to fetch the collection for.
   * @param {GraphQLSelect<ResponseData>} select The fields to select from the collection.
   * @param {GraphQLParams} [params] Optional parameters for the query, such as locale, skip, limit, where, search, and order.
   * @param {GraphQLRequestOptions} [requestOptions] Options for this request, such as the error policy.
   * @return {Promise<ResponseData>} A promise that resolves to the collection response data.
   */
  collection<
    ResponseData extends CollectionResponse<Record<string, any>>,
    Select extends GraphQLSelect<ResponseData>,
    Policy extends GraphQLErrorPolicy = "none",
  >(
    contentType: keyof ContentTypes,
    select: Select,
    params?: GraphQLParams,
    requestOptions?: GraphQLRequestOptions<Policy>,
  ): Promise<GraphQLResponseFor<Policy, GraphQLSelected<ResponseData, Select>>> {
    const queryName = contentType.charAt(0).toLowerCase() + contentType.slice(1) + "Collection";
    return this.query<GraphQLSelected<ResponseData, Select>>(
      `
query ${queryName}($locale: String, $skip: Int, $limit: Int, $where: ${contentType}Filter, $search: String, $order: [${contentType}Order!]) {
  ${queryName}(locale: $locale, skip: $skip, limit: $limit, where: $where, search: $search, order: $order) {
${getSelectedFields(select)}
  }
}
`,
      params,
      queryName,
      requestOptions,
    ) as Promise<GraphQLResponseFor<Policy, GraphQLSelected<ResponseData, Select>>>;
  }

  /**
   * Fetch a single entry for a specific content type.
   *
   * @template ResponseData The type of the response data.
   * @template Select The type of the fields to select from the entry.
   *
   * @param {keyof ContentTypes} contentType The content type to fetch the entry for.
   * @param {GraphQLSelect<ResponseData>} select The fields to select from the entry.
   * @param {GraphQLParams} [params] Optional parameters for the query, such as locale, id, revisionId, uuid, customId, and slug.
   *   Must include at least one filter parameter to identify the entry.
   * @param {GraphQLRequestOptions} [requestOptions] Options for this request, such as the error policy.
   * @return {Promise<ResponseData>} A promise that resolves to the entry response data.
   */
  entry<ResponseData extends Record<string, any>, Select extends GraphQLSelect<ResponseData>, Policy extends GraphQLErrorPolicy = "none">(
    contentType: keyof ContentTypes,
    select: Select,
    params?: GraphQLParams,
    requestOptions?: GraphQLRequestOptions<Policy>,
  ): Promise<GraphQLResponseFor<Policy, GraphQLSelected<ResponseData, Select>>> {
    const queryName = contentType.charAt(0).toLowerCase() + contentType.slice(1);
    return this.query<GraphQLSelected<ResponseData, Select>>(
      `
query ${queryName}($locale: String, $id: String, $revisionId: String, $uuid: String, $customId: String, $slug: String) {
  ${queryName}(locale: $locale, id: $id, revisionId: $revisionId, uuid: $uuid, customId: $customId, slug: $slug) {
${getSelectedFields(select)}
  }
}
`,
      params,
      queryName,
      requestOptions,
    ) as Promise<GraphQLResponseFor<Policy, GraphQLSelected<ResponseData, Select>>>;
  }

  /**
   * Set user data for a specific content entry and user data type.
   *
   * @template ContentType The type of the content user data to set.
   * @template Select The type of the fields to select from the user data entry.
   *
   * @param {ContentType} contentType The content type to set the user data for.
   * @param {GraphQLSelect<ContentUserDataTypes[ContentType]["Entry"]>} select The fields to select from the user data entry.
   * @param {Object} variables The variables for the mutation, including contentId and input for the mutation.
   * @param {GraphQLRequestOptions} [requestOptions] Options for this request, such as the error policy.
   * @return {Promise<CollectionResponse<ContentUserDataTypes[ContentType]["Entry"]>>} A promise that resolves to the updated user data entry.
   */
  setContentUserData<
    ContentType extends keyof ContentUserDataTypes,
    Select extends GraphQLSelect<ContentUserDataTypes[ContentType]["Entry"]>,
    Policy extends GraphQLErrorPolicy = "none",
  >(
    contentType: ContentType,
    select: Select,
    variables: {
      contentId: string;
      input: ContentUserDataTypes[ContentType]["Update"];
    },
    requestOptions?: GraphQLRequestOptions<Policy>,
  ): Promise<GraphQLResponseFor<Policy, GraphQLSelected<ContentUserDataTypes[ContentType]["Entry"], Select>>> {
    return this.query<GraphQLSelected<ContentUserDataTypes[ContentType]["Entry"], Select>>(
      `
mutation Set${contentType}($contentId: String!, $input: Set${contentType}Input!) {
  set${contentType}(contentId: $contentId, input: $input) {
${getSelectedFields(select)}
  }
}
`,
      { ...variables, userDataTypes: [contentType] },
      `set${contentType}`,
      requestOptions,
    ) as Promise<GraphQLResponseFor<Policy, GraphQLSelected<ContentUserDataTypes[ContentType]["Entry"], Select>>>;
  }
}

type EntryParams<K extends keyof ContentTypes> = {
  userDataTypes?: (keyof ContentUserDataTypes)[];
  locale?: string;
  id?: string;
  revisionId?: string;
  uuid?: string;
  customId?: string;
  slug?: string;
};

type CollectionParams<K extends keyof ContentTypes> = {
  userDataTypes?: (keyof ContentUserDataTypes)[];
  locale?: string;
  skip?: number;
  limit?: number;
  where?: ContentTypes[K]["Filter"];
  search?: string;
  order?: ContentTypes[K]["Order"][];
};

type QueryMethods<ContentType extends keyof ContentTypes, DefaultPolicy extends GraphQLErrorPolicy> = {
  [K in Uncapitalize<ContentType>]: <
    Select extends GraphQLSelect<ContentTypes[ContentType]["Entry"]>,
    Policy extends GraphQLErrorPolicy = DefaultPolicy,
  >(
    select: Select,
    params: EntryParams<ContentType>,
    requestOptions?: GraphQLRequestOptions<Policy>,
  ) => Promise<GraphQLResponseFor<Policy, GraphQLSelected<ContentTypes[ContentType]["Entry"], Select>>>;
} & {
  [K in `${Uncapitalize<ContentType>}Collection`]: <
    Select extends GraphQLSelect<CollectionResponse<ContentTypes[ContentType]["Entry"]>>,
    Policy extends GraphQLErrorPolicy = DefaultPolicy,
  >(
    select: Select,
    params?: CollectionParams<ContentType>,
    requestOptions?: GraphQLRequestOptions<Policy>,
  ) => Promise<GraphQLResponseFor<Policy, GraphQLSelected<CollectionResponse<ContentTypes[ContentType]["Entry"]>, Select>>>;
};

type MutationMethods<ContentType extends keyof ContentUserDataTypes, DefaultPolicy extends GraphQLErrorPolicy> = {
  [K in `set${ContentType}`]: <
    Select extends GraphQLSelect<ContentUserDataTypes[ContentType]["Entry"]>,
    Policy extends GraphQLErrorPolicy = DefaultPolicy,
  >(
    contentId: string,
    input: ContentUserDataTypes[ContentType]["Update"],
    select: Select,
    requestOptions?: GraphQLRequestOptions<Policy>,
  ) => Promise<GraphQLResponseFor<Policy, GraphQLSelected<ContentUserDataTypes[ContentType]["Entry"], Select>>>;
};

type TypedClient<DefaultPolicy extends GraphQLErrorPolicy> = QueryMethods<keyof ContentTypes, DefaultPolicy> &
  MutationMethods<keyof ContentUserDataTypes, DefaultPolicy>;

/**
 * Creates a GraphQL client for the Content Cloud that can be used to fetch entries and collections.
 * This client uses a Proxy to dynamically create methods for each content type defined by your GraphQL schema.
 *
 * @param {GraphQLClientOptions} options The options to configure the client.
 */
export function createContentCloudGraphQLClient<DefaultPolicy extends GraphQLErrorPolicy = "none">(
  options: GraphQLClientOptions & { errorPolicy?: DefaultPolicy },
): ContentCloudGraphQLClient & TypedClient<DefaultPolicy> {
  const client = new ContentCloudGraphQLClient(options);

  return new Proxy(client, {
    get: (target, prop, receiver) => {
      let type = prop.toString();
      type = type.charAt(0).toUpperCase() + type.slice(1);

      if (INDEPENDENT_ENTRY_TYPES.includes(type as any)) {
        return (select: any, params: GraphQLParams, requestOptions?: GraphQLRequestOptions) => {
          return target.entry(type as keyof ContentTypes, select, params, requestOptions);
        };
      } else if (type.endsWith("Collection")) {
        type = type.slice(0, -"Collection".length);
        if (INDEPENDENT_ENTRY_TYPES.includes(type as any)) {
          return (select: any, params?: GraphQLParams, requestOptions?: GraphQLRequestOptions) => {
            return target.collection(type as keyof ContentTypes, select, params, requestOptions);
          };
        }
      } else if (type.startsWith("Set")) {
        type = type.slice("Set".length);
        if (CONTENT_USER_DATA_ENTRY_TYPES.includes(type as any)) {
          return (contentId: string, input: Record<string, any>, select: any, requestOptions?: GraphQLRequestOptions) => {
            return target.setContentUserData(
              type as keyof ContentUserDataTypes,
              select,
              {
                contentId,
                input: input as any,
              },
              requestOptions,
            );
          };
        }
      }

      return Reflect.get(target, prop, receiver);
    },
  }) as ContentCloudGraphQLClient & TypedClient<DefaultPolicy>;
}
