import type { Spec } from "../../../lib/catalog/types";

// The published feed can include the unit in the value instead of a separate field.
// Do not infer it from the key or discard qualifiers such as engine speed.
export function readingOf(spec: Spec, unit: string) {
  const declared = spec.unit?.trim();
  if (spec.num_max != null || (declared && declared !== unit)) return null;
  let text = spec.value.trim();
  let rpm: string | undefined;
  if (spec.key === "power_hp" && unit === "ცხ.ძ.") {
    const speed = /,\s*([1-9]\d{2,4})\s*ბრ\/წთ$/u.exec(text);
    if (speed) {
      rpm = speed[1];
      text = text.slice(0, speed.index).trim();
      if (!text.endsWith(unit)) return null;
    }
  }
  if (text.endsWith(unit)) text = text.slice(0, -unit.length).trim();
  else if (!declared) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const value = Number(text.replace(",", "."));
  if (!Number.isFinite(value) || value <= 0 || (spec.num != null && spec.num !== value)) return null;
  return { value, rpm };
}
