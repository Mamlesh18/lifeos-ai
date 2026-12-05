"use client";

import { useState } from "react";

/** Numeric text field that keeps partial input like "12." while typing. Empty = null. */
export default function NumberInput({
  value,
  onChange,
  decimals = true,
  className = "",
  ...rest
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  decimals?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value?.toString() ?? "");
  const [last, setLast] = useState(value);

  // Follow outside changes (e.g. another set copied in) without clobbering typing.
  if (value !== last) {
    setLast(value);
    if ((text === "" ? null : Number(text)) !== value) setText(value?.toString() ?? "");
  }

  return (
    <input
      {...rest}
      inputMode={decimals ? "decimal" : "numeric"}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(",", ".");
        if (!(decimals ? /^\d*\.?\d*$/ : /^\d*$/).test(t)) return;
        setText(t);
        const v = t === "" || t === "." ? null : Number(t);
        setLast(v);
        onChange(v);
      }}
      className={`rounded-md border border-line bg-card px-2 py-1 text-right tabular-nums outline-none focus:border-accent ${className}`}
    />
  );
}
