import type { ProductType } from "./types";
import { tasksForType } from "@/lib/decisions/tasks";

export interface CatalogIntroModel {
  kind: "category" | "type";
  title: string;
  lead: string;
  count: number;
  links: { id: string; href: string; label: string; count?: number }[];
}

/** Both public categories and the private visual preview use exactly the same labels and links. */
export function categoryIntroModel(category: {
  name: string; slug: string;
  types: { id: string; slug: string; name: string; count: number }[];
}, count: number): CatalogIntroModel {
  return {
    kind: "category", title: category.name, count,
    lead: "აირჩიე პროდუქტის ტიპი ან შეადარე პროდუქტები ფასითა და მახასიათებლებით.",
    links: category.types.map(ty => ({ id: ty.id, href: `/catalog/${category.slug}/${ty.slug}`, label: ty.name, count: ty.count })),
  };
}

export function typeIntroModel(type: Pick<ProductType, "id" | "name_plural">, count: number): CatalogIntroModel {
  return {
    kind: "type", title: type.name_plural, count,
    lead: "შეადარე ფასი და ძირითადი მახასიათებლები. დეტალებისთვის გახსენი პროდუქტი.",
    links: tasksForType(type.id).filter(task => task.id !== "parts").map(task => ({
      id: task.id, href: "/choose/" + task.id, label: task.title + " — არჩევამდე რა გავარკვიო?",
    })),
  };
}
