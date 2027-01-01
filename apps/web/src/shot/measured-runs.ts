import { parseRuns } from "@dial-in/model";
import brewsUrl from "../../../../packages/model/measured/brews.csv?url";
import { createResource } from "../lib/resource.ts";

/** A file of its own, fetched when the section appears, with its licence beside it. */
export const measuredRuns = createResource(async () => {
  const response = await fetch(brewsUrl);
  if (!response.ok) throw new Error(`measured shots: ${response.status}`);
  return parseRuns(await response.text());
});
