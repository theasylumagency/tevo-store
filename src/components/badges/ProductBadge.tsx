"use client";
import { badgeLabels, personalizedBadge, type ProductBadges } from "@/lib/badges/model";
import { useEquipment } from "./EquipmentSelection";
import css from "./badges.module.css";

export function ProductBadge({ data, detailed = false }: { data: ProductBadges; detailed?: boolean }) {
  const { active, saved } = useEquipment();
  const badge = personalizedBadge(data, active, saved);
  if (!badge) return null;
  return <span className={css.badgeGroup} data-badge={badge.kind}>
    <span className={css.label} title={detailed ? undefined : badge.detail}>{badgeLabels[badge.kind]}</span>
    {detailed && <span className={css.detail}>{badge.detail}</span>}
  </span>;
}
