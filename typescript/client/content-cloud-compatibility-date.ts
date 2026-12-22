/**
 * The compatibility date of the client: the API version every request of the REST, system REST and GraphQL clients
 * names as the first segment of its path after the base URL (`<baseUrl>/<date>/rest`, `<baseUrl>/<date>/graphql`), so
 * the API answers as it did on that date. `content-cloud generate` writes the date the client is generated on, or the
 * date given with `--compatibility-date`. A client's `compatibilityDate` option overrides it.
 */
export const CONTENT_CLOUD_COMPATIBILITY_DATE = "2025-01-01";
