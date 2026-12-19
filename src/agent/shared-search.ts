import { WebSearchService } from "./web-search";

/** One search service for the whole app, so its cache and circuit breakers carry across requests. */
export const sharedWebSearch = new WebSearchService();
