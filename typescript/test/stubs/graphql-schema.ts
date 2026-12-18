export const INDEPENDENT_ENTRY_TYPES = ["Page"] as const;
export const CONTENT_USER_DATA_ENTRY_TYPES = ["Rating"] as const;

export interface ContentTypes {
  Page: { Entry: { title: string }; Filter: Record<string, unknown>; Order: string };
}

export interface ContentUserDataTypes {
  Rating: { Entry: { value: number }; Update: { value: number } };
}
