import { searchReport } from "@/lib/analytics/search-report";
import { intentLabel } from "@/lib/catalog/search-intent";

const methods: Record<string,string> = { "empty/skipped": "AI გამოძახება გამოტოვებულია", "empty/unknown": "AI-მ სამუშაო ვერ ამოიცნო",
  "empty/unavailable": "AI-ს პასუხი ვერ მივიღეთ", "named-type": "ტიპი და სავარაუდო სახელი", recognized: "ამოცნობილი ტიპი/ბრენდი", "model/recognized": "ამოცნობილი ტიპი/ბრენდი", direct: "კატალოგი", corrected: "შესწორებული", empty: "ვერ მოიძებნა", suggestion: "შეთავაზება" };
const outcomes: Record<string,string> = { yes: "დაეხმარა", partly: "ნაწილობრივ დაეხმარა", no: "ვერ დაეხმარა" };
const origins: Record<string,string> = { home: "მთავარი", search: "ძიება", catalog: "კატალოგი", product: "პროდუქტი", compare: "შედარება", task: "სამუშაო", other: "სხვა" };
export async function SearchReport({ days, review }: { days: number; review: boolean }) {
  const { recent, groups } = await searchReport(days, review);
  return <section className="space-y-3 rounded-card border border-line bg-surface p-4">
    <h2 className="text-lg font-semibold">ძიების კალიბრება</h2>
    {recent.length === 0 ? <p>ამ პერიოდში საძიებო ფრაზები ჯერ არ დაგროვებულა.</p> : <>
      <a className="inline-flex min-h-11 items-center text-accent underline" href={"/api/admin/search-calibration?days=" + days + "&mode=" + (review ? "review" : "public")}>სატესტო ფრაზების ჩამოტვირთვა</a>
      <h3 className="font-semibold">გადასახედი ფრაზები</h3>
      <ul className="space-y-1">{groups.map(g => <li key={g.phrase}>{g.phrase} · {g.volume} ძიება · {g.misses} უშედეგო, ხელახლა ფორმულირებული ან უარყოფითად შეფასებული</li>)}</ul>
      <h3 className="font-semibold">ბოლო {recent.length} ძიება</h3>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
        {["ფრაზა", "საიდან", "როგორ გავიგეთ", "შედეგი", "შემდეგი მოქმედება"].map(t => <th key={t} className="p-2">{t}</th>)}
      </tr></thead><tbody>{recent.map(s => <tr key={s.id} className="border-t border-line align-top">
        <td className="p-2">{s.phrase}{s.dictated && <p>კარნახი შესწორებამდე · {s.dictated}</p>}</td>
        <td className="p-2">{s.source === "voice" ? "ხმით" : "ტექსტით"} · {origins[s.origin]}<p>{s.context.slice(0, 8).join(", ")}{s.context.length > 8 ? " …" : ""}</p></td>
        <td className="p-2">{s.method.startsWith("model/") && "AI · "}{methods[s.method] || intentLabel(s.method.replace("model/", ""))} · {s.version}</td>
        <td className="p-2">{s.count} შედეგი · {s.elapsed} მწმ<p>{s.shown.join(", ")}</p></td>
        <td className="p-2">{s.opened && <p>გახსნა · {s.opened === "category" ? "კატეგორია" : s.opened}</p>}
          {s.reformulation && <p>თავიდან მოძებნა · {s.reformulation}</p>}{s.feedback && <p>{outcomes[s.feedback]}</p>}
          {!s.opened && !s.reformulation && !s.feedback && "—"}</td>
      </tr>)}</tbody></table></div>
    </>}
  </section>;
}
