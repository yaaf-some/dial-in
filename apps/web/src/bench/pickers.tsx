import {
  METHOD_TARGETS,
  METHODS,
  type Method,
  ROASTS,
  type Roast,
} from "@dial-in/shared";
import { METHOD_NAMES, ROAST_NAMES } from "../lib/words.ts";
import { chooseMethod, chooseRoast } from "./brew.ts";

const METHOD_NOTES: Record<Method, string> = {
  espresso_51: "home basket",
  espresso_58: "café basket",
  aeropress: "steep and press",
};

export function MethodPicker({ value }: { value: Method }) {
  return (
    <fieldset className="methods">
      <legend className="sr-only">Brew method</legend>
      {METHODS.map((method) => {
        const [lo, hi] = METHOD_TARGETS[method].doseG;
        return (
          <label key={method}>
            <input
              type="radio"
              name="method"
              aria-label={METHOD_NAMES[method]}
              checked={method === value}
              onChange={() => chooseMethod(method)}
            />
            <span className="method-name">{METHOD_NAMES[method]}</span>
            <span className="method-note">
              {METHOD_NOTES[method]}, {lo} to {hi} g
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

function Bean({ roast }: { roast: Roast }) {
  return (
    <svg viewBox="0 0 30 20" className="bean" data-roast={roast} aria-hidden="true">
      <ellipse cx="15" cy="10" rx="13.5" ry="8.5" />
      <path d="M2.5 12C9 15.5 11 5 17 6.5S24 11 27.5 7.5" />
    </svg>
  );
}

export function RoastPicker({ value }: { value: Roast }) {
  return (
    <fieldset className="roasts">
      <legend>Roast</legend>
      {ROASTS.map((roast) => (
        <label key={roast}>
          <input
            type="radio"
            name="roast"
            checked={roast === value}
            onChange={() => chooseRoast(roast)}
          />
          <Bean roast={roast} />
          <span>{ROAST_NAMES[roast]}</span>
        </label>
      ))}
    </fieldset>
  );
}
