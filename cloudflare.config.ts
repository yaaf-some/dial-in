import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./apps/worker/src/index.ts" with { type: "cf-worker" };

/** Names the local simulation only. The justfile passes the same id to `cf d1 --local`. */
const LOCAL_D1_ID = "00000000-0000-4000-8000-0000000d1a11";
const LOCAL_KV_ID = "0000000000000000000000000000d1a1";

export default defineConfig(({ mode, isPreview }) => {
  const isDeployed = mode === "production";
  // Left undefined when missing, so a deploy with --no-provision fails instead of
  // quietly creating a second database that OpenTofu does not know about.
  const d1Id = isPreview ? process.env.DIALIN_PREVIEW_D1_ID : process.env.DIALIN_D1_ID;
  const kvId = isPreview ? process.env.DIALIN_PREVIEW_KV_ID : process.env.DIALIN_KV_ID;

  return {
    worker: {
      name: "dial-in",
      entrypoint,
      // The newest date the installed local runtime accepts.
      compatibilityDate: "2026-12-31",
      domains: isPreview ? [] : ["dialin.yaafsome.fyi"],
      // For the pipeline, which the public hostname's bot protection turns away.
      workersDev: true,
      previewUrls: true,
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      observability: { enabled: true, traces: { enabled: true } },
      // A preview cannot have a cron; deploying one with it fails.
      triggers: isPreview ? [] : [triggers.scheduled({ schedule: "0 4 * * *" })],
      env: {
        DIALIN_DB: bindings.d1({ id: isDeployed ? d1Id : LOCAL_D1_ID }),
        DIALIN_CONFIG: bindings.kv({ id: isDeployed ? kvId : LOCAL_KV_ID }),
        // Per visitor session. POST /api/evaluate costs 1, POST /api/shots costs 5.
        // A namespace's counters are shared by everything on the account that names it,
        // so previews get their own and cannot use up the live allowance.
        SESSION_LIMITER: bindings.rateLimit({
          namespace: isPreview ? "7303" : "7301",
          simple: { limit: 60, period: 60 },
        }),
        // Per network address, and looser. Catches a client that drops its session cookie.
        NETWORK_LIMITER: bindings.rateLimit({
          namespace: isPreview ? "7304" : "7302",
          simple: { limit: 300, period: 60 },
        }),
        APP_MODE: bindings.text(mode ?? "production"),
        GIT_SHA: bindings.text(process.env.GIT_SHA ?? "local"),
      },
    },
  };
});
