// Loaded only in the disposable browser-test server. Never contact a paid provider.
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  const url = typeof resource === "string" ? resource : resource.url ?? String(resource);
  if (url === "https://api.openai.com/v1/audio/transcriptions") return Response.json({text:"სახნავი ტექნიკა მინდა"});
  if (url !== "https://api.openai.com/v1/responses") return original(resource, options);
  const raw = options?.body != null ? await new Response(options.body).text() : await resource.text();
  const body = JSON.parse(raw);
  if (body.text?.format?.name === "search_meaning") return Response.json({ status:"completed",
    output:[{ type:"message", content:[{ type:"output_text", text:JSON.stringify({ task:"water", type:"none", brand:"none" }) }] }] });
  const { products } = JSON.parse(body.input);
  const result = products.map(p => ({ sku: p.sku, paragraphs: [{ text: p.facts[0].value + " · სატესტო ჯგუფის აღწერა.", sources: [p.facts[0].id] }] }));
  return Response.json({ status: "completed", output: [{ type: "message", content: [
    { type: "output_text", text: JSON.stringify({ products: result }) },
  ] }] });
};
