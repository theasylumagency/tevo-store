"use client";

import { useEquipment } from "../badges/EquipmentSelection";
import { useCatalogPanel } from "./CatalogPanelProvider";
import ui from "../storefront/foundation.module.css";

export function EquipmentPartsButton({ id }: { id: string }) {
  const equipment = useEquipment();
  const panel = useCatalogPanel();
  if (!panel) return null;
  return (
    <button
      type="button"
      className={ui.secondaryAction}
      onClick={() => {
        equipment.select(id);
        panel.openPanel("equipment", undefined, undefined, id);
      }}
    >
      ამ მოდელის ნაწილები
    </button>
  );
}
