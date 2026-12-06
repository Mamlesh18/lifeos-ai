"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { ASSETS, classify, KIND_LABEL, KINDS, type Asset, type Holding, type Kind } from "@/lib/finance/invest";

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** Add a manual holding, or edit one (name, place, type, invested amount, current value). */
export default function HoldingDialog({
  holding,
  platforms,
  onSave,
  onDelete,
  onClose,
}: {
  holding: Holding | null;
  platforms: string[];
  onSave: (h: Holding) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(holding?.name ?? "");
  const [platform, setPlatform] = useState(holding?.platform ?? "");
  const [kind, setKind] = useState<Kind>(holding?.kind ?? "other");
  const [asset, setAsset] = useState<Asset | "">(holding?.asset ?? "");
  const [invested, setInvested] = useState<number | null>(holding?.invested ?? null);
  const [value, setValue] = useState<number | null>(holding?.value ?? null);
  const [confirm, setConfirm] = useState(false);
  const priced = holding != null && holding.source !== "manual"; // value comes from Upstox / NAV
  const ok = name.trim() && platform.trim() && (value ?? invested) != null;

  const submit = () => {
    if (!ok) return;
    const finalValue = priced ? holding!.value : (value ?? invested ?? 0);
    onSave({
      ...(holding ?? { id: crypto.randomUUID().replace(/-/g, "").slice(0, 16), source: "manual" as const, priceSource: "manual" as const }),
      name: name.trim(),
      platform: platform.trim(),
      kind,
      asset: asset || classify(name, kind),
      invested,
      value: finalValue,
      asOf: priced ? holding!.asOf : today(),
    });
  };

  return (
    <Modal title={holding ? "Edit holding" : "Add investment"} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block text-sm">
          <span className="text-muted">Name</span>
          <input autoFocus={!holding} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Digital gold" className="input mt-1" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">Where it&apos;s held</span>
          <input list="inv-platforms" value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="Paytm Gold, smallcase, Mudrex…" className="input mt-1" />
          <datalist id="inv-platforms">
            {[...new Set([...platforms, "Paytm Gold", "smallcase", "Mudrex"])].map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="text-muted">Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="input mt-1">
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-muted">Asset class</span>
            <select value={asset} onChange={(e) => setAsset(e.target.value as Asset)} className="input mt-1">
              <option value="">Auto ({classify(name, kind)})</option>
              {ASSETS.map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="text-muted">Invested (₹)</span>
            <NumberInput value={invested} placeholder="Unknown" className="mt-1 w-full" aria-label="Invested amount" onChange={setInvested} />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Current value (₹)</span>
            {priced ? (
              <div className="num mt-1 rounded-lg bg-track px-3 py-2 text-muted">{Math.round(holding!.value).toLocaleString("en-IN")} · auto</div>
            ) : (
              <NumberInput value={value} placeholder="Same as invested" className="mt-1 w-full" aria-label="Current value" onChange={setValue} />
            )}
          </label>
        </div>
        {!priced && <p className="text-xs text-faint">Update the current value now and then from the app (Paytm, smallcase, Mudrex).</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          {holding ? (
            confirm ? (
              <button type="button" className="btn-primary bg-danger" onClick={() => onDelete(holding.id)}>Confirm remove</button>
            ) : (
              <button type="button" className="btn-ghost -ml-2 text-danger" onClick={() => setConfirm(true)}>Remove</button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!ok}>Save</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
