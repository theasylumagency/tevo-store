// Loaded only in the disposable browser-test server. Never contact a paid provider.
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  const url = typeof resource === "string" ? resource : resource.url ?? String(resource);
  if (url === "https://api.elevenlabs.io/v1/speech-to-text") {
    const form = options?.body instanceof FormData ? options.body : await new Response(options.body,{headers:options.headers}).formData();
    if (new Headers(options.headers).get("xi-api-key")!=="offline-scribe" ||
      form.get("model_id")!=="scribe_v3" || form.get("language_code")!=="kat" || form.get("numbers_format")!=="digits" || !form.get("file")?.size)
      return new Response(null,{status:400});
    const plot = form.get("file").name.startsWith("plot.");
    return Response.json({text:plot ? "ვენახში რიგებს შორის 90 სანტიმეტრია, თითო მხარეს 10 სანტიმეტრს ვტოვებ. სიღრმე 20 სანტიმეტრი. 1500 ლარამდე მაქვს." : process.env.STOREFRONT_PRESENTATION==="agrotrade" ? "მოტობლოკი" : "სახნავი ტექნიკა მინდა"});
  }
  if (url === "https://api.openai.com/v1/audio/transcriptions") return Response.json({text:"სახნავი ტექნიკა მინდა"});
  if (url !== "https://api.openai.com/v1/responses") return original(resource, options);
  const raw = options?.body != null ? await new Response(options.body).text() : await resource.text();
  const body = JSON.parse(raw);
  if (body.text?.format?.name === "plot_turn") {
    const input=JSON.parse(body.input);
    if(body.store!==false || body.text.format.strict!==true || body.model!=="agro-runtime-model") return new Response(null,{status:400});
    const output=Object.fromEntries(body.text.format.schema.required.map(k=>[k,null]));
    if(input.text.includes("ჭიდან ამოქაჩვა")) output.task="water";
    if(input.text.includes("სატესტო უარი")) return new Response(null,{status:503});
    return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(output)}]}]});
  }
  if (body.text?.format?.name === "search_meaning") return Response.json({ status:"completed",
    output:[{ type:"message", content:[{ type:"output_text", text:JSON.stringify({ task:"water", type:"none", brand:"none" }) }] }] });
  const { products } = JSON.parse(body.input);
  const result = products.map(p => ({ sku: p.sku, paragraphs: [{ text: p.facts[0].value + " · სატესტო ჯგუფის აღწერა.", sources: [p.facts[0].id] }] }));
  return Response.json({ status: "completed", output: [{ type: "message", content: [
    { type: "output_text", text: JSON.stringify({ products: result }) },
  ] }] });
};
