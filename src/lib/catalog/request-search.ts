import "server-only";
import { cache } from "react";
import { getIndex } from "./index";
import { createSearchIndex } from "./search";

// The navigation and the homepage dialogue share a single serialized index.
// React's request cache never carries prices or visibility into the next request.
export const getRequestSearch = cache(async () => {
  const { catalog, visible } = await getIndex();
  return createSearchIndex(catalog, visible);
});
