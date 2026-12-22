// The shape of the rest-schema.ts the server generates, with one content type and one user data type.
export const CONTENT_CLOUD_COMPATIBILITY_DATE = "2025-01-01";

export type Entry = {
  sys: { id: string; type: string };
};

export type EntryLink = {
  sys: {
    type: "Link";
    id: string;
    linkType: string;
  };
};

export type Page = Entry & {
  sys: { id: string; type: "Entry"; contentType: { sys: { id: "Page" } } };
  fields: { title: string; related?: Page[] | null };
};

export type Rating = Entry & {
  sys: { id: string; type: "Entry" };
  fields: { value: number };
};

export type AnyIndependentEntry = Page;

export interface ContentTypeDefinition<
  Entry extends object,
  FilterType extends object,
  OrderType extends string,
  UpdateType extends object = object,
> {
  Entry: Entry;
  Filter: FilterType;
  Order: OrderType;
  Update: UpdateType;
}
export interface ContentTypes {
  Page: ContentTypeDefinition<Page, { title?: { eq?: string } }, "title" | "-title">;
}
export const INDEPENDENT_ENTRY_TYPES = ["Page"] as const;
export interface ContentUserDataTypes {
  Rating: ContentTypeDefinition<Rating, { value?: { eq?: number } }, "value" | "-value", { value: number }>;
}
export const CONTENT_USER_DATA_ENTRY_TYPES = ["Rating"] as const;
