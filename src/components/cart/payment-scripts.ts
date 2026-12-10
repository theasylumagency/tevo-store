const loads = new Map<string,Promise<void>>();
export function loadPaymentScript(src:string, integrity?:string) {
  const previous = loads.get(src);
  if (previous) return previous;
  const pending = new Promise<void>((resolve,reject) => {
    const tag = document.createElement("script");
    tag.src = src;
    tag.async = true;
    if (integrity) {tag.integrity = integrity; tag.crossOrigin = "anonymous";}
    tag.onload = () => resolve();
    tag.onerror = () => {loads.delete(src); tag.remove(); reject(new Error("Payment SDK unavailable"));};
    document.head.append(tag);
  });
  loads.set(src,pending);
  return pending;
}
