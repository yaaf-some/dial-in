import type { Recipe } from "@dial-in/shared";
import { benchStore, loadRecipe } from "../bench/brew.ts";
import { recipes } from "../lib/resources.ts";
import { formatRatio, METHOD_NAMES, ROAST_NAMES } from "../lib/words.ts";
import { Notice, Skeleton } from "../ui/states.tsx";
import { useStore } from "../ui/use-store.ts";
import { Section } from "../xray/wire.tsx";

function RecipeRow({ recipe, active }: { recipe: Recipe; active: boolean }) {
  const { name, method, roast, doseG, yieldG, timeS, tempC } = recipe;
  return (
    <li>
      <button
        type="button"
        className="recipe"
        aria-pressed={active}
        onClick={() => {
          loadRecipe(recipe);
          document.getElementById("bench")?.scrollIntoView({ block: "nearest" });
        }}
      >
        <span className="recipe-name">{name}</span>
        <span className="recipe-kind">
          {METHOD_NAMES[method]}, {ROAST_NAMES[roast].toLowerCase()} roast
        </span>
        <span className="recipe-numbers">
          {doseG} g in, {yieldG} g {method === "aeropress" ? "water" : "out"}
          <br />
          {formatRatio(yieldG / doseG, method)}, {timeS} s, {tempC} °C
        </span>
        <span className="recipe-notes">{recipe.tastingNotes}</span>
        <span className="recipe-grind">{recipe.grindNote}</span>
      </button>
    </li>
  );
}

export function Recipes() {
  const { data, error, loading } = useStore(recipes);
  const { recipeId } = useStore(benchStore);
  return (
    <Section id="recipes" label="Recipes" className="spread">
      <div className="spread-head">
        <h2>Recipes</h2>
        <p>Six starting points. Pick one and the bench is set to it.</p>
      </div>
      <div>
        {error && <Notice error={error} what="the recipes" retry={recipes.load} />}
        {!data && loading && <Skeleton rows={6} className="recipe-gap" />}
        {data?.recipes.length === 0 && <p className="empty">There are no recipes yet.</p>}
        <ul className="recipes">
          {data?.recipes.map((recipe) => (
            <RecipeRow key={recipe.id} recipe={recipe} active={recipe.id === recipeId} />
          ))}
        </ul>
      </div>
    </Section>
  );
}
