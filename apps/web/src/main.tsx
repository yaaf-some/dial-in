import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { startEvaluating } from "./bench/evaluator.ts";
import { config, recipes, shots } from "./lib/resources.ts";
import "./styles.css";

// Asked for before React renders, so the data is not waiting behind the first paint.
startEvaluating();
void config.load();
void recipes.load();
void shots.load();

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
