"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { NUTRIENTS, type Goals } from "@/lib/diet";

export default function GoalsDialog({
  goals,
  onSave,
  onClose,
}: {
  goals: Goals;
  onSave: (g: Goals) => void;
  onClose: () => void;
}) {
  const [g, setG] = useState<Goals>(goals);
  return (
    <Modal title="Daily goals" onClose={onClose}>
      <p className="text-sm text-muted">Leave a field empty for no goal.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {NUTRIENTS.map((n) => (
          <label key={n.key} className="flex flex-col gap-1 text-sm">
            <span className="text-muted">
              {n.label} ({n.unit})
            </span>
            <NumberInput value={g[n.key]} onChange={(v) => setG({ ...g, [n.key]: v })} className="w-full py-2 text-left" />
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button
          className="btn-primary"
          onClick={() => {
            onSave(g);
            onClose();
          }}
        >
          Save goals
        </button>
      </div>
    </Modal>
  );
}
