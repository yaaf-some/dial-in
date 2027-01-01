import type { Method, Roast, Taste } from "@dial-in/shared";
import type { ApiError } from "./api.ts";

export const METHOD_NAMES: Record<Method, string> = {
  espresso_51: "51 mm",
  espresso_58: "58 mm",
  aeropress: "AeroPress",
};
export const ROAST_NAMES: Record<Roast, string> = {
  light: "Light",
  medium: "Medium",
  medium_dark: "Medium dark",
  dark: "Dark",
};
export const TASTE_NAMES: Record<Taste, string> = {
  sour: "Sour",
  balanced: "Balanced",
  bitter: "Bitter",
  hollow: "Hollow",
  astringent: "Drying",
};

export const formatRatio = (ratio: number, method: Method) =>
  `1:${ratio.toFixed(method === "aeropress" ? 1 : 2)}`;

export function explain({ code, message, retryAfterS }: ApiError): string {
  if (code === "rate_limited") {
    return `That was a lot of requests. The server takes more in ${retryAfterS ?? 60} seconds.`;
  }
  if (code === "writes_disabled") {
    return "Logging is switched off right now. The bench still works.";
  }
  return message;
}
