import "server-only";
import { availableTasks, tasksForType } from "@/lib/decisions/tasks";
import { contactPresentation } from "@/lib/contact-presentation";
import { machineTypes } from "@/lib/decisions/mega-panel";
import { badgeView } from "@/lib/badges/public";
import { getIndex, getNavigation, mainImage } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { getStore } from "@/config/store";
import { getStoreProfile } from "@/lib/settings";
import { getTopSellers } from "@/lib/homepage/cache";
import { featuredCategories, homeSelection, resolveHomeTarget } from "@/lib/homepage/selection";
import { normalizeHome, type HomeDocument, type ServiceItem } from "@/lib/homepage/model";
import { formatPrice } from "@/lib/format";

export type HomeScreen = "desktop" | "mobile";
export interface HomeContentInput {
  doc: HomeDocument;
  offerOpen: boolean;
  previewScreen?: HomeScreen;
  previewAt?: number;
}

/** Both public and draft-preview renderers consume the same server-side editorial decisions. */
export async function prepareHome({ doc: input, offerOpen, previewScreen, previewAt }: HomeContentInput) {
  const doc = normalizeHome(input);
  const active = doc.layouts[doc.preset];
  const [index, nav, media, sales, store, badges] = await Promise.all([getIndex(), getNavigation(), getAvailableMedia(),
    active.includes("popular") ? getTopSellers() : [], getStoreProfile(), previewScreen ? badgeView(doc, previewAt) : badgeView()]);
  const { offer, picks, seasonal, popular, sections } = homeSelection(doc, index.visible, sales, offerOpen);
  const available = new Set(media);
  const review = getStore().showReview;
  const introPhoto = available.has(doc.intro.photo) ? doc.intro.photo :
    available.has(doc.intro.mobilePhoto) ? doc.intro.mobilePhoto : "";
  const chosenCategories = featuredCategories(doc.categoryIds, nav);
  const categories = chosenCategories.length ? chosenCategories : nav;
  const introTarget = resolveHomeTarget(doc.intro.target, index.catalog);
  const hasIntroAction = !!introTarget && !!doc.intro.target.label.trim();
  const contact=contactPresentation(store.contact);
  const services: Record<ServiceItem, { title: string; text: string; href: string } | null> = {
    delivery: store.deliveryMethods.length ? { title: "მიწოდება და მიღება",
      text: store.deliveryMethods.includes("delivery") ? (store.deliveryFee === null ? "მიწოდების ღირებულება და ვადა შეკვეთისთვის დაზუსტდება." :
        `მიწოდების ღირებულება ${formatPrice(store.deliveryFee / 100)}.`) : "გაეცანი თვითგატანის პირობებს.", href: "/info/delivery" } : null,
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
  const adviceHref = resolveHomeTarget(doc.advice.target, index.catalog);
  const selectedServices = doc.service.items.flatMap(id => services[id] ? [{ id, ...services[id]! }] : []);
  return {
    doc, offer, picks, seasonal, popular, sections, available, review, introPhoto, categories,
    introTarget, hasIntroAction, badges, brands: index.brands, contact, entryBrands, entryTasks,
    primaryOffer, primaryGuide, previewScreen, offerPhoto, adviceHref, selectedServices,
  };
}

export type HomePresentationModel = Awaited<ReturnType<typeof prepareHome>>;
