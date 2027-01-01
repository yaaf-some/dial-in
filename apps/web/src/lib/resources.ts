import {
  configResponseSchema,
  recipesResponseSchema,
  shotsResponseSchema,
} from "@dial-in/shared";
import { apiFetch } from "./api.ts";
import { createResource } from "./resource.ts";

export const recipes = createResource(() =>
  apiFetch("/api/recipes", { schema: recipesResponseSchema }),
);
export const shots = createResource(() =>
  apiFetch("/api/shots", { schema: shotsResponseSchema }),
);
export const config = createResource(() =>
  apiFetch("/api/config", { schema: configResponseSchema }),
);
