import { startTransition, useEffect, useState, ViewTransition } from "react";
import { Bench } from "./bench/bench.tsx";
import { config } from "./lib/resources.ts";
import { Ledger } from "./log/ledger.tsx";
import { Recipes } from "./log/recipes.tsx";
import { MeasuredShot } from "./shot/measured-shot.tsx";
import { useStore } from "./ui/use-store.ts";
import { Hud } from "./xray/hud.tsx";
import { XRayContext } from "./xray/wire.tsx";

const readXray = () => new URLSearchParams(location.search).get("xray") === "1";

function writeXray(on: boolean) {
  const url = new URL(location.href);
  if (on) url.searchParams.set("xray", "1");
  else url.searchParams.delete("xray");
  history.replaceState(null, "", url);
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches("textarea, select, input:not([type=range], [type=radio])"));

function Masthead({ xray, onToggle }: { xray: boolean; onToggle: () => void }) {
  const banner = useStore(config).data?.bannerNotice;
  return (
    <header className="masthead">
      <h1>Dial-In</h1>
      <p>{banner ?? "A bench for dialling in espresso and AeroPress"}</p>
      <button
        type="button"
        className="xray-toggle"
        aria-pressed={xray}
        aria-keyshortcuts="x"
        title="Show the requests behind this page. Shortcut: x"
        onClick={onToggle}
      >
        [ X-RAY ]
      </button>
    </header>
  );
}

function Footer() {
  return (
    <footer className="colophon">
      <p>
        Scores come from a rule-based brew engine that runs on a Cloudflare Worker. It
        knows ratios, time and temperature. It does not know your beans, so trust your
        tongue.
      </p>
      <p>
        No account and no names. One session cookie counts requests, so nobody can flood
        the log.
      </p>
    </footer>
  );
}

export function App() {
  const [xray, setXray] = useState(readXray);

  // A transition and not a plain update: that is what makes React animate it.
  const show = (on: boolean) => {
    writeXray(on);
    startTransition(() => setXray(on));
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { key, metaKey, ctrlKey, altKey, repeat, target } = event;
      if (key.toLowerCase() !== "x" || metaKey || ctrlKey || altKey || repeat) return;
      if (isTyping(target)) return;
      const on = !readXray();
      writeXray(on);
      startTransition(() => setXray(on));
    };
    const onPop = () => startTransition(() => setXray(readXray()));
    addEventListener("keydown", onKey);
    addEventListener("popstate", onPop);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("popstate", onPop);
    };
  }, []);

  return (
    <XRayContext value={xray}>
      <div className="page" data-xray={xray || undefined}>
        <ViewTransition default="none" update="paper">
          <main className="sheet">
            <Masthead xray={xray} onToggle={() => show(!xray)} />
            <Bench />
            <MeasuredShot />
            <Recipes />
            <Ledger />
            <Footer />
          </main>
        </ViewTransition>
        {xray && (
          <ViewTransition default="none" enter="hud-in" exit="hud-out">
            <Hud onClose={() => show(false)} />
          </ViewTransition>
        )}
      </div>
    </XRayContext>
  );
}
