import type { StorefrontPresentation } from "@/config/presentation";
import type { StoreConfig } from "@/config/store";
import type { badgeView } from "@/lib/badges/public";
import type { CatalogIndex, getNavigation } from "@/lib/catalog";
import { menuRoots } from "@/lib/catalog/category-navigation";
import { categoryIdsInTree } from "@/lib/catalog/category-tree";
import { mainImage } from "@/lib/catalog/product-media";
import { availableTasks, tasksForType } from "@/lib/decisions/tasks";
import { contactPresentation } from "@/lib/contact-presentation";
import { machineTypes } from "@/lib/decisions/mega-panel";
import { featuredCategories, homeSelection, resolveHomeTarget } from "./selection";
import type { HomeDocument, ServiceItem } from "./model";
import { selectRodoClosingGroups, selectRodoGroups } from "./rodo-groups";

interface HomePresentationSources {
  index: CatalogIndex;
  nav: Awaited<ReturnType<typeof getNavigation>>;
  media: string[];
  sales: string[];
  store: StoreConfig;
  badges: Pick<Awaited<ReturnType<typeof badgeView>>, "byId" | "dayProduct" | "seasonOpen">;
  review: boolean;
  presentation?: StorefrontPresentation;
}

/** Pure editorial decisions, independent of database, clock and renderer. The caller supplies a normalized document and resolved sources. */
export function buildHomePresentation(doc: HomeDocument, offerOpen: boolean, sources: HomePresentationSources) {
  const { index, nav, media, sales, store, badges, review } = sources;
  const active = doc.layouts[doc.preset];
  const { offer, picks, seasonal, popular, sections } = homeSelection(doc, index.visible, sales, offerOpen);
  const available = new Set(media);
  const introPhoto = available.has(doc.intro.photo) ? doc.intro.photo :
    available.has(doc.intro.mobilePhoto) ? doc.intro.mobilePhoto : "";
  const roots = menuRoots(nav);
  const chosenCategories = doc.categoryIds.length ? featuredCategories(doc.categoryIds, nav) : roots;
  const rodo = sources.presentation === "rodo";
  const categories = rodo && doc.categoryIds.length
    ? [...chosenCategories, ...roots.filter(c => !doc.categoryIds.includes(c.id))]
    : chosenCategories.length ? chosenCategories : roots;
  // Retain a dedicated home cover before using the menu photo or an available product image.
  const categoryPhotos: Record<string, { file: string; editorial: boolean }> = {};
  for (const category of categories) {
    const cover = rodo && doc.rodoCategoryPhotos[category.id];
    const chosen = cover && available.has(cover) ? cover : category.photo;
    if (chosen && available.has(chosen)) { categoryPhotos[category.id] = { file: chosen, editorial: true }; continue; }
    const ids = categoryIdsInTree(index.catalog.categories, category.id);
    const candidates = index.visible.filter(p => ids.has(p.category));
    const ranked = [...candidates.filter(p => p.availability.status === "in_stock"), ...candidates.filter(p => p.availability.status !== "in_stock")];
    const file = ranked.map(p => mainImage(p)?.file).find(file => !!file && available.has(file));
    if (file) categoryPhotos[category.id] = { file, editorial: false };
  }
  const introTarget = resolveHomeTarget(doc.intro.target, index.catalog, rodo ? "#catalog" : "/search");
  const hasIntroAction = !!introTarget && !!doc.intro.target.label.trim();
  const contact=contactPresentation(store.contact);
  const services: Record<ServiceItem, { title: string; text: string; href: string } | null> = {
    delivery: store.deliveryMethods.length ? { title: "მიწოდება და მიღება",
      text: store.deliveryMethods.includes("delivery") ? "მიწოდების საფასური კალათაში ავტომატურად ითვლება." : "გაეცანი თვითგატანის პირობებს.", href: "/info/delivery" } : null,
    warranty: { title: "საგარანტიო პირობები", text: "შეამოწმე პროდუქტის გარანტიისა და სერვისის პირობები.", href: "/info/warranty" },
    payment: { title: "გადახდის პირობები", text: "ხელმისაწვდომი გადახდის გზები ჩანს შეკვეთის გაფორმებისას.", href: "/info/delivery" },
    contact: contact.phone || contact.email ? { title: "დახმარება არჩევაში",
      text: [contact.phone?.label, contact.email?.label].filter(Boolean).join(" · "), href: contact.phone?.href ?? contact.email!.href } : null,
  };
  const equipmentTypes=machineTypes();
  const brandCounts=new Map<string,number>();
  for(const p of index.visible) if(p.brand && p.model?.trim() && equipmentTypes.has(p.product_type)) brandCounts.set(p.brand,(brandCounts.get(p.brand)??0)+1);
  const entryBrands=[...brandCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,3).map(([id])=>({id,name:index.brands.get(id)??id}));
  const availableWork=availableTasks(index.catalog).filter(({task})=>task.id!=="parts");
  // Existing editorial task order is retained as entry shortcuts, never as a second block.
  const editorial=active.includes("guide")?doc.guide.tasks.flatMap(item=>tasksForType(item.type).filter(task=>availableWork.some(a=>a.task.id===task.id)).map(task=>({id:task.id,title:item.title.trim()||task.title}))) : [];
  const shortcuts=[...editorial,...availableWork.map(({task})=>({id:task.id,title:task.title}))];
  const entryTasks=shortcuts.filter((task,i)=>shortcuts.findIndex(t=>t.id===task.id)===i).slice(0,3);
  const primaryOffer = doc.preset === "offer" && !!offer;
  const primaryGuide = doc.preset === "guide";
  const candidate = offer ? (available.has(doc.offer.photo) ? doc.offer.photo : mainImage(offer)?.file) : undefined;
  const offerPhoto = candidate && available.has(candidate) ? candidate : available.has(doc.offer.mobilePhoto) ? doc.offer.mobilePhoto : "";
  const adviceHref = resolveHomeTarget(doc.advice.target, index.catalog, rodo ? "#catalog" : "/search");
  const selectedServices = doc.service.items.flatMap(id => services[id] ? [{ id, ...services[id]! }] : []);
  const rodoGroups = selectRodoGroups(doc, index.catalog, sales);
  return {
    doc, offer, picks, seasonal, popular, sections, available, review, introPhoto, categories, categoryPhotos,
    hasProducts: index.visible.length > 0,
    childCategories: Object.fromEntries(categories.map(c => [c.id, nav.filter(child => child.parent_id === c.id)])) as Record<string, typeof nav>,
    rodoGroups, rodoClosingGroups: selectRodoClosingGroups(doc, index.catalog, rodoGroups),
    introTarget, hasIntroAction, badges, brands: index.brands, contact, entryBrands, entryTasks,
    primaryOffer, primaryGuide, offerPhoto, adviceHref, selectedServices,
  };
}
