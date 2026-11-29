import type { Product } from "./types";

export function mainImage(p: Product) {
  return p.media.find((m) => m.role === "main") ?? p.media[0];
}
