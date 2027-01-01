import { pruneShots } from "./db.ts";
import { app } from "./routes.ts";

export default {
  fetch: app.fetch,

  async scheduled(_controller, env) {
    const deleted = await pruneShots(env.DIALIN_DB);
    // The Cache API can only purge the location this runs in, so nothing is purged here.
    // A pruned shot can stay visible elsewhere until the 300 s entry expires.
    console.log(JSON.stringify({ event: "prune", deleted }));
  },
} satisfies ExportedHandler<Env>;
