"use client";

import { useState } from "react";
import NumberInput from "@/components/NumberInput";
import type { Nutrition } from "@/lib/diet";

export type FoodFormValue = { name: string; serving: string; servings: number; per: Nutrition };

/** Name, serving size, servings and nutrition per serving. */
export default function FoodForm({
  initial,
  submitLabel,
  showRemember,
  rememberLabel = "Remember this food for next time",
  onSubmit,
  onCancel,
}: {
  initial?: Partial<FoodFormValue>;
  submitLabel: string;
  showRemember?: boolean;
  rememberLabel?: string;
  onSubmit: (v: FoodFormValue, remember: boolean) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [serving, setServing] = useState(initial?.serving ?? "1 serving");
  const [servings, setServings] = useState<number | null>(initial?.servings ?? 1);
  const [kcal, setKcal] = useState<number | null>(initial?.per?.kcal ?? null);
  const [protein, setProtein] = useState<number | null>(initial?.per?.protein ?? null);
  const [carbs, setCarbs] = useState<number | null>(initial?.per?.carbs ?? null);
  const [fat, setFat] = useState<number | null>(initial?.per?.fat ?? null);
  const [remember, setRemember] = useState(true);

  const valid = name.trim() && kcal !== null && servings;

  const field = (label: string, el: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      {el}
    </label>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSubmit(
          {
            name: name.trim(),
            serving: serving.trim() || "1 serving",
            servings: servings!,
            per: { kcal: kcal!, protein: protein ?? 0, carbs, fat },
          },
          remember,
        );
      }}
      className="space-y-3"
    >
      {field("Food", <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken biryani" className="input" />)}
      <div className="grid grid-cols-2 gap-3">
        {field("Serving size", <input value={serving} onChange={(e) => setServing(e.target.value)} placeholder="1 plate, 100 g…" className="input" />)}
        {field("Servings eaten", <NumberInput value={servings} onChange={setServings} className="w-full py-2 text-left" />)}
      </div>
      <div className="text-xs font-semibold tracking-wide text-muted">PER SERVING</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {field("Calories*", <NumberInput value={kcal} onChange={setKcal} placeholder="kcal" className="w-full py-2 text-left" />)}
        {field("Protein (g)", <NumberInput value={protein} onChange={setProtein} placeholder="0" className="w-full py-2 text-left" />)}
        {field("Carbs (g)", <NumberInput value={carbs} onChange={setCarbs} placeholder="optional" className="w-full py-2 text-left" />)}
        {field("Fat (g)", <NumberInput value={fat} onChange={setFat} placeholder="optional" className="w-full py-2 text-left" />)}
      </div>
      {showRemember && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[#3a8f5c]" />
          {rememberLabel}
        </label>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={!valid}>{submitLabel}</button>
      </div>
    </form>
  );
}
