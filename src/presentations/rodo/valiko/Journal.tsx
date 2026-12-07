import Link from "next/link";
import { RODO_CATALOG_HREF } from "@/config/presentation";
import { HeroFilm, SharePage, StoryDetails } from "./JournalControls";
import { ValikoVideos } from "@/components/homepage/ValikoVideos";
import { rodoFilmTitleDefaults, valikoDefaults } from "@/lib/homepage/model";
import css from "./journal.module.css";

const media = "/valiko/journal-v1/";
const sections = [
  ["about", "ჩემ შესახებ"], ["work", "ჩემი საქმე"], ["notes", "ჩანაწერები"],
  ["people", "შეხვედრები"], ["georgia", "ფოტოები"], ["rodo-photos", "მე და RODO"],
];
const notes = [
  ["ტექნიკის შერჩევა", "ვენახში ჯერ რიგებს ვზომავ", "მოტობლოკის შერჩევისას პირველი კითხვა რიგებს შორის მანძილია. შემდეგ ვუყურებ, სად უნდა მოვაბრუნო ტექნიკა. ვიწრო გასასვლელში რამდენიმე სანტიმეტრი ზოგჯერ უფრო მნიშვნელოვანია, ვიდრე სხვაობა ძრავის სიმძლავრეში."],
  ["სათადარიგო ნაწილები", "რას გადავუღებდი ფოტოს ნაწილის ძებნამდე", "ერთ კადრში მოვაქცევდი ტექნიკის ფირფიტას, მეორეში კი თვითონ ნაწილს და მის სამაგრს. ასე მოდელის სახელიც ჩანს და ისიც, კონკრეტულად რა უნდა მოვარგოთ. მხოლოდ გარეგნული მსგავსებით გადაწყვეტილების მიღება გამიჭირდებოდა."],
  ["მეურნეობის მოწყობა", "წყლის გზა ნაკვეთამდე", "ტუმბოზე საუბარს წყლის სათავესთან დავიწყებდი. საიდან მოგვაქვს წყალი, რამდენად მაღლა უნდა ავიტანოთ და რამხელა მანძილია გასავლელი? ამ სამი პასუხით უკვე აზრი აქვს მოდელების შედარებას."],
];
const meetings = [
  { file: "kakheti", region: "კახეთი", title: "ვაზის რიგებს შორის", text: "ვენახის პატრონი ვალიკოს სვეტთან აჩერებს. რიგის სიგანე და ბოლოში მოსაბრუნებელი ადგილი აქვე ჩანს.", alt: "ვალიკო ვენახის პატრონთან ერთად ვაზის რიგში დგას" },
  { file: "imereti", region: "იმერეთი", title: "საუბარი მარანში", text: "ახალგაზრდა მეღვინე სტუმარს თავის მარანში მასპინძლობს. საუბარი დაბალ მაგიდასთან გრძელდება.", alt: "ახალგაზრდა მეღვინე და ვალიკო იმერულ მარანში საუბრობენ" },
  { file: "adjara", region: "აჭარა", title: "მდინარის გაღმა", text: "ფერმერი ქალი მოპირდაპირე ფერდობზე თავის ნაკვეთს აჩვენებს. რელიეფის ახსნას ერთი ხელის მოძრაობაც ჰყოფნის.", alt: "აჭარელი ფერმერი ხელით უჩვენებს ვალიკოს ნაკვეთს მდინარის გაღმა" },
  { file: "samtskhe", region: "სამცხე-ჯავახეთი", title: "ერთი კარტოფილის გული", text: "საცავში ფერმერი კარტოფილს შუაზე ჭრის და გულში პატარა ლაქას აჩვენებს. ვალიკო უფრო ახლოს იხრება.", alt: "ფერმერი და ვალიკო შუაზე გაჭრილ კარტოფილს აკვირდებიან" },
];
const gallery = [
  { file: "winter", title: "ზამთრის ვენახი", region: "იმერეთი", alt: "ზამთრის ვენახი ნისლიან ფერდობზე" },
  { file: "guria", title: "სახელოსნოში", region: "გურია", alt: "ხელოსანი ლითონის ჩარჩოს კუთხეს ამოწმებს" },
  { file: "marneuli", title: "წყალი ნაკვეთთან", region: "მარნეული", alt: "ფერმერი სარწყავ ტუმბოსთან დგას" },
];
const campaignPhotos = [
  { src: "/valiko/rodo-campaign/kakheti-sunset.webp", srcSet: "/valiko/rodo-campaign/kakheti-sunset-600.webp 600w, /valiko/rodo-campaign/kakheti-sunset.webp 1448w", width: 1448, height: 1086, caption: "კახეთი · საღამო ვენახში", alt: "ვალიკო მზის ჩასვლისას ვაზის რიგებს შორის მოტობლოკით მიწას ამუშავებს.", sizes: "(max-width: 660px) 90vw, (max-width: 1300px) 57vw, 790px" },
  { src: "/valiko/rodo-campaign/racha-forest.webp", srcSet: "/valiko/rodo-campaign/racha-forest-600.webp 600w, /valiko/rodo-campaign/racha-forest.webp 1536w", width: 1536, height: 1024, caption: "რაჭა · ტყის გზაზე", alt: "ვალიკო კვადროციკლით მიუყვება შემოდგომის ტყის ტალახიან გზას.", sizes: "(max-width: 660px) 90vw, (max-width: 1300px) 31vw, 440px" },
  { src: "/valiko/rodo-campaign/guria-workshop.webp", srcSet: "/valiko/rodo-campaign/guria-workshop-600.webp 600w, /valiko/rodo-campaign/guria-workshop.webp 1536w", width: 1536, height: 1024, caption: "გურია · სახელოსნოში", alt: "ვალიკო სახელოსნოში ლითონის ჩარჩოს ადუღებს, მეორე ხელოსანი კი ჩარჩოს ამაგრებს.", sizes: "(max-width: 660px) 90vw, (max-width: 1300px) 31vw, 440px" },
];

export function ValikoJournal({ shareUrl }: { shareUrl: string }) {
  return <article className={css.journal}>
    <div className={css.topline}><span>RODO <i aria-hidden="true">/</i> ვალიკოს გვერდი</span><details className={css.shareMenu}>
      <summary>გაზიარება</summary>
      <SharePage url={shareUrl}/>
    </details></div>
    <header className={css.hero}>
      <div className={css.intro}><p className={css.eyebrow}>ფერმერი · აგროტექნიკის ექსპერტი</p>
        <h1>გაიცანით<br/><em>ვალიკო</em></h1>
        <p className={css.deck}>ტექნიკაზე, მიწაზე და იმ ადამიანებზე, ვისგანაც საქმეს ვსწავლობ.</p>
        <a className={css.primary} href="#about">ჩემი ამბავი</a>
      </div>
      <HeroFilm/>
    </header>
    <nav className={css.sections} aria-label="ვალიკოს გვერდის სარჩევი">{sections.map(([id, name]) => <a key={id} href={"#" + id}>{name}</a>)}</nav>
    <section id="about" className={css.about}>
      <div className={css.aboutCopy}><p className={css.eyebrow}>ჩემ შესახებ</p>
        <h2>ვალიკოს ისტორია</h2>
        <p>ვალიკოს ფერმაში, ორ მინდორს შორის, მსხლის ძველი ხე დგას. ერთხელ სტუმარმა ჰკითხა, შუა მინდორში ეგ ხე როგორ დაგრჩაო. ვალიკოს გაეცინა.</p>
        <p>— შუაში ახლაა. მე რომ ეს მიწა ვიყიდე, ჩემი ნაკვეთი მაგ ხესთან მთავრდებოდა.</p>
        <StoryDetails>
          <p>ფერმერობამდე ფილოსოფიის ფაკულტეტზე სწავლობდა. იქაურობიდან ყველაზე კარგად ლექციის მერე დერეფანში გაგრძელებული კამათი ახსოვს. ზოგჯერ საღამომდე რჩებოდნენ და შინ სულ სხვა აზრით მიდიოდა, ვიდრე დილით მივიდა. მესამე კურსზე უკვე იცოდა, რომ საკუთარი მეურნეობა უნდოდა ჰქონოდა. აგრარულ უნივერსიტეტში გადავიდა. ფილოსოფიის წიგნებიც თან გაჰყვა. ზოგს ახლაც გადაშლის ხოლმე და აინტერესებს, ოცი წლისას ამა თუ იმ წინადადების ქვეშ ხაზი რატომ გაუსვამს.</p>
          <p>პირველი მიწა პატარა იყო. ერთ ბოლოში რომ დამდგარიყავი, იქიდანაც გაარჩევდი, მსხალს ნაყოფი ესხა თუ არა. იმ ნაკვეთზე ვალიკომ რამდენიმე წელი იმუშავა. იცოდა, სად დგებოდა წყალი წვიმის მერე, რომელი ადგილი შრებოდა ყველაზე გვიან და სად უჭირდა მის პირველ მოტობლოკს მოხვევა. როცა მეზობლად მიწა იყიდებოდა, უკვე შეეძლო დაეთვალა, გასწვდებოდა თუ არა კიდევ ერთი ნაკვეთის მოვლას. ასე იზრდებოდა მეურნეობა. დღეს ვალიკოს დიდი ფერმა აქვს და რამდენიმე კაცი მასთან ერთად წლებია მუშაობს.</p>
          <p>ტექნიკის თაობაზე პირველად მეზობელი დაეკითხა. ორი მოტობლოკის სურათი ჰქონდა ტელეფონში და უნდოდა, ვალიკოს ეთქვა, რომელი ეყიდა. ვალიკომ ორივეს დახედა და ჰკითხა, ძირითადად სად უნდა ამუშაოო. ვენახშიო, მეზობელმა. ვენახი იქვე იყო და ერთად გადაიარეს. ერთგან ბოძები ერთმანეთთან ისე ახლოს იდგა, რომ მეზობელს თავისი მოწონებული მოტობლოკი იმ რიგში ძლივს შეუვიდოდა. უკან რომ მოდიოდნენ, კაცმა ტელეფონი ისევ ამოიღო. ამჯერად თვითონ ეძებდა, სად ეწერა მანქანის სიგანე.</p>
          <p>მას შემდეგ ვალიკოს ხან მეზობელი ურეკავს, ხანაც კაცი, რომელსაც მისი ნომერი ვიღაცამ მისცა. თუ ახლოსაა, ადგილზე მისვლა ურჩევნია. შორიდან რომ დაურეკავენ, ზოგჯერ ფოტოს გამოგზავნას სთხოვს. როცა რაღაც თვითონაც გასარკვევი აქვს, პირდაპირ ამბობს — „ეგ ზუსტად არ ვიცი, გავიგებ და დაგირეკავ“.</p>
          <p>და ვინც ვალიკოს იცნობს, იცის, რომ დაურეკავს.</p>
        </StoryDetails>
        <p className={css.disclosure}>ვალიკო AI ვირტუალური პერსონაჟია. ბიოგრაფია და ფოტომოთხრობები მისი მხატვრული სამყაროს ნაწილია.</p>
      </div>
      <figure className={css.portrait}><img width="800" height="1000" loading="lazy" src={media + "portrait.webp"} alt="ვალიკოს პორტრეტი, მუქი ნაცრისფერი პერანგით"/></figure>
    </section>
    <section id="work" className={css.work}>
      <p className={css.eyebrow}>ჩემი საქმე</p><h2>რა უნდა გააკეთოს ტექნიკამ?</h2>
      <p>ვენახში რიგის სიგანეს ვკითხულობ, ფერდობზე — მისასვლელ გზას. ძველი მანქანისთვის ნაწილს თუ ვეძებთ, ჯერ ფირფიტის წარწერას ვუყურებ. ამ პატარა დეტალებიდან იწყება ჩემი საქმე.</p>
      <ValikoVideos content={{ ...valikoDefaults, shelfTitle: "საუბრები ფერმერებთან", filmTitles: rodoFilmTitleDefaults }}
        covers={{ valiko: "/rodo/v3/valiko-cover.webp", goga: "/rodo/v3/goga-cover.webp", nino: "/rodo/v3/nino-cover.webp" }}/>
    </section>
    <section id="notes" className={css.notes}><div className={css.notesHeading}><p className={css.eyebrow}>სამუშაო რვეული</p><h2>ჩემი ჩანაწერები</h2></div>
      <div>{notes.map(([topic, title, body]) => <details key={title}><summary><span><small>{topic}</small>{title}</span><b aria-hidden="true"/></summary><p>{body}</p></details>)}</div>
    </section>
    <section id="people" className={css.people}><p className={css.eyebrow}>გზაში</p><h2>ადამიანები, რომლებსაც ვხვდები</h2>
      <div className={css.meetings}>{meetings.map(item => <figure key={item.file}><img src={media + item.file + ".webp"} width="1152" height="864" alt={item.alt} loading="lazy"/>
        <figcaption><small>{item.region}</small><h3>{item.title}</h3><p>{item.text}</p></figcaption></figure>)}</div>
    </section>
    <section id="georgia" className={css.georgia}><p className={css.eyebrow}>ფოტორვეული</p><h2>საქართველო ჩემი თვალით</h2>
      <div className={css.gallery}>{gallery.map(item => <figure key={item.file}><img loading="lazy" width="900" height="600" src={media + item.file + ".webp"} alt={item.alt}/><figcaption>{item.title}<small>{item.region}</small></figcaption></figure>)}</div>
    </section>
    <footer id="rodo-photos" className={css.closing}><div><p className={css.eyebrow}>როდოს ფოტოსესია</p><h2>მე და RODO</h2><p>RODO-სთან ერთად აგროტექნიკაზე ვმუშაობ. ჩემი როლია ავხსნა, რა განსხვავებაა ორ მოდელს შორის და როდის აქვს ამ განსხვავებას მნიშვნელობა შენს საქმეში.</p>
      <div data-rodo-campaign="photos">
        {campaignPhotos.map(photo => <figure key={photo.src}>
          <a href={photo.src} aria-label={photo.caption + " — ფოტოს გადიდება"}>
            <img src={photo.src} srcSet={photo.srcSet} sizes={photo.sizes} alt={photo.alt}
              width={photo.width} height={photo.height} loading="lazy" decoding="async"/>
          </a>
          <figcaption>{photo.caption}</figcaption>
        </figure>)}
      </div>
      <Link className={css.textLink} href={RODO_CATALOG_HREF}>RODO-ს კატალოგი</Link></div>
      <div><p className={css.eyebrow}>სოციალური ქსელები</p><h3>სად მნახავთ</h3><p>ჩემი Facebook და TikTok გვერდები მზადდება. მანამდე ჩემს ჩანაწერებს აქ წაიკითხავთ.</p></div>
      <div><h3>გააზიარე ვალიკოს გვერდი</h3><SharePage url={shareUrl}/></div>
    </footer>
  </article>;
}
