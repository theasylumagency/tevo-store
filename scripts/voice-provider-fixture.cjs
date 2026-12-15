// Loaded only in the disposable browser-test server. Never contact a paid provider.
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  const url = typeof resource === "string" ? resource : resource.url ?? String(resource);
  if (url === "https://api.elevenlabs.io/v1/speech-to-text") {
    const form = options?.body instanceof FormData ? options.body : await new Response(options.body,{headers:options.headers}).formData();
    if (new Headers(options.headers).get("xi-api-key")!=="offline-scribe" ||
      form.get("model_id")!=="scribe_v3" || form.get("language_code")!=="kat" || form.get("numbers_format")!=="digits" || !form.get("file")?.size)
      return new Response(null,{status:400});
    return Response.json({text:"სახნავი ტექნიკა მინდა"});
  }
  if (url === "https://api.openai.com/v1/audio/transcriptions") return Response.json({text:"სახნავი ტექნიკა მინდა"});
  if (url !== "https://api.openai.com/v1/responses") return original(resource, options);
  const raw = options?.body != null ? await new Response(options.body).text() : await resource.text();
  const body = JSON.parse(raw);
  if (body.text?.format?.name === "valiko") {
    const data = JSON.parse(body.input);
    const answer = data.visitor === "რატომ მეკითხები?" && data.history.some(t => t.user.includes("ვენახი"))
      ? "რიგის ბოლოს მოსაბრუნებელი ადგილიც მნიშვნელოვანია." : "ვენახში ბორბლების სიგანესაც შევამოწმებდი.";
    return Response.json({status:"completed", output:[{type:"message", content:[{type:"output_text",
      text:JSON.stringify({answer,category:"MOTOBLOCK",product:-1})}]}]});
  }
  if (body.text?.format?.name === "search_meaning") return Response.json({ status:"completed",
    output:[{ type:"message", content:[{ type:"output_text", text:JSON.stringify({ task:"water", type:"none", brand:"none" }) }] }] });
  const { products } = JSON.parse(body.input);
  const result = products.map(p => ({ sku: p.sku, paragraphs: [{ text: p.facts[0].value + " · სატესტო ჯგუფის აღწერა.", sources: [p.facts[0].id] }] }));
  return Response.json({ status: "completed", output: [{ type: "message", content: [
    { type: "output_text", text: JSON.stringify({ products: result }) },
  ] }] });
};
