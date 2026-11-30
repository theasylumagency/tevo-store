# Rodo — სერვერზე გაშვება (OVH VPS)

Docker-ში ეშვება: აპი, Postgres, შეტყობინებების რიგის დამმუშავებელი და (თუ 80/443 თავისუფალია) Caddy ავტომატური HTTPS-ით.
ყველაფერი ცალკე Docker-პროექტშია (`rodo`) — იმავე სერვერზე მყოფ ხიდს არ ეხება: საკუთარი ბაზა, ქსელი და პორტი.

**GitHub Actions** ყოველ push-ზე `main`-ში: ამოწმებს კოდს (TypeScript, lint, build), **image-ს თავად აწყობს** (სერვერის მეხსიერება ხიდს რჩება), ინახავს ghcr.io-ზე, მერე SSH-ით სერვერს ეუბნება ახალ ვერსიაზე გადასვლას.
სერვერზე ხელით მხოლოდ ერთხელ, დასაწყისში შედიხართ.

**რა არის სად:** მაღაზიის მისამართი, პრეზენტაცია და რევიუს რეჟიმი — რეპოში, `deploy/site.env` (ცვლილება = push). პაროლები და გასაღებები — მხოლოდ სერვერზე, `/srv/rodo/.env.production`.

> **გადახდები:** `PAYMENTS_MODE=off` — საიტზე მხოლოდ „ადგილზე გადახდაა“, სანამ ბანკთან ხელშეკრულება არ გვაქვს.
> **SMS:** სანამ `SMSOFFICE_API_KEY` ცარიელია, SMS არ იგზავნება (შეკვეთაზე ადმინში ჩანს „გამოტოვდა — SMS not configured“). ელფოსტაც ასევე, სანამ პაროლი არ არის.

## 1. სერვერის მომზადება (ერთხელ, ≈10 წუთი)

```bash
ssh ubuntu@SERVER_IP
curl -fsSL https://raw.githubusercontent.com/theasylumagency/tevo-store/main/deploy/bootstrap.sh -o bootstrap.sh
bash bootstrap.sh
```

სკრიპტი:
1. აყენებს Docker-ს (თუ არ არის);
2. ქმნის `/srv/rodo`-ს და `.env.production`-ს შემთხვევითი პაროლებით. გკითხავთ მხოლოდ `orders@rodo.ge`-ის პაროლს და Telegram ბოტის ტოკენს (ორივე შეიძლება გამოტოვოთ);
3. თავისუფალ პორტს არჩევს (თუ 3000 დაკავებულია, მაგ. ხიდით — 3001 და ა.შ.) და ამოწმებს, ვინ იყენებს 80/443-ს;
4. **ერთხელ აჩვენებს ადმინის პაროლს** — შეინახეთ;
5. ქმნის deploy-გასაღებს GitHub-ისთვის (მხოლოდ ბრძანებების გაშვება შეუძლია, ტერმინალის გახსნა — არა) და ბეჭდავს იმ ოთხ მნიშვნელობას, რომელიც GitHub-ში უნდა ჩაწეროთ;
6. firewall-ს თავისით არ რთავს (არასწორი წესი SSH-ს ჩაგიკეტავდათ) — თუ უკვე ჩართულია, მხოლოდ 80/443-ს ხსნის.

ხიდის სერვერზე 80/443 დიდი ალბათობით უკვე დაკავებულია — მაშინ ჩვენი Caddy არ ჩაირთვება და rodo.ge-ს არსებულ ვებ-სერვერს ვუმატებთ (ნაწილი 5). bootstrap-ის ბოლოს ეწერება, რომელი პროგრამა უსმენს ამ პორტებს.

## 2. GitHub-ის საიდუმლოებები

GitHub → `theasylumagency/tevo-store` → **Settings → Secrets and variables → Actions → New repository secret** — ოთხივე მნიშვნელობა bootstrap-ის ბოლოს არის დაბეჭდილი:

| სახელი | რა |
|---|---|
| `DEPLOY_HOST` | სერვერის IP |
| `DEPLOY_USER` | მომხმარებელი (მაგ. `ubuntu`) |
| `DEPLOY_SSH_KEY` | პირადი გასაღები, `BEGIN`-დან `END`-მდე ჩათვლით |
| `DEPLOY_KNOWN_HOSTS` | სერვერის „თითის ანაბეჭდი“ — GitHub სხვა სერვერს ვერ შეერევა |

შემდეგ: GitHub → **Actions → check-and-deploy → Run workflow**. 5–8 წუთში საიტი გაეშვება. შემოწმება: `https://rodo.ge/api/health` (`version` = commit-ის ნომერი).

## 3. ფოტოები

```bash
# Windows PowerShell:
scp -r "C:\...\AgroTrade_Legacy_Media\originals\*" ubuntu@SERVER_IP:/srv/rodo/media/originals/
# შემდეგ სერვერზე, ქეშის განახლება:
cd /srv/rodo && set -a && . ./.env.production && set +a
curl -X POST -H "Authorization: Bearer $CRON_TOKEN" "http://127.0.0.1:3000/api/revalidate?tag=media"
```

კატალოგი პირველ ჯერზე ავტომატურად იწერება `catalog/catalog.json`-ში; განახლებისას ჩაანაცვლეთ ფაილი და იგივე ბრძანება `?tag=catalog`-ით.

მთავარი გვერდის ადმინისტრაციული რედაქტორი ახალ ფოტოებს პირდაპირაც ტვირთავს. ისინი `.data/home-media`-ში ინახება და Docker-ის `home_media` volume-ით image-ის შეცვლას უძლებს. `media/originals` კვლავ მხოლოდ წაკითხვადია. Docker-ის ამ კონფიგურაციაში `HOMEPAGE_MEDIA_DIR` არ შეცვალოთ შესაბამისი mount-ისა და სარეზერვო ასლის გზის შეცვლის გარეშე. ლოკალურ გაშვებაში ამ ცვლადით სხვა მუდმივი საცავის არჩევა შეიძლება.

განახლება ამატებს `0006_homepage_history.sql` მიგრაციას. არსებული მთავარი გვერდის მონახაზი და გამოქვეყნებული ვერსია თავსებადია; ახალი ოფციები ნაგულისხმევად ავსებს ძველ დოკუმენტებს. `DB_MIGRATE_ON_START=1` მიგრაციას აპის სტარტზე ასრულებს. პირველი სერვერული შემოწმება მოიცავს ფოტოს ატვირთვას, ხელახალ ჩატვირთვას, მონახაზის წინასწარ ნახვას და ისტორიის გახსნას.

## 4. ადმინში (პირველ დღეს)

`https://rodo.ge/admin` → **პარამეტრები**:
- **გამყიდველი და კონტაქტი** — ჩანს იურიდიულ გვერდებზე, საიტის ქვედა ნაწილში და მყიდველის წერილებში. ყოველი შენახვა ისტორიაში იწერება.
- **თანამშრომლების ელფოსტები** ახალი შეკვეთისთვის.
- **Telegram** — „ბოტის ჩართვა ამ საიტზე“, მერე „დაკავშირების ბმულის შექმნა“: თანამშრომელი ხსნის ბმულს და აჭერს Start-ს (ან ბოტს ჯგუფში ამატებს). ბმული ერთჯერადია, 30 წუთი მოქმედებს. „სატესტო შეტყობინება“ ამოწმებს, რომ ყველაფერი მუშაობს.

Telegram ბოტის შექმნა: Telegram-ში @BotFather → `/newbot` → სახელი (მაგ. „Rodo შეკვეთები“) და username (მაგ. `rodo_orders_bot`) → ტოკენი ჩაწერეთ სერვერზე `.env.production`-ში (`TELEGRAM_BOT_TOKEN='…'`) და გაუშვით `cd /srv/rodo && ./deploy/update.sh` (გადატვირთვა იმავე ვერსიით).

## 5. rodo.ge არსებულ ვებ-სერვერზე (ხიდის გვერდით)

პორტი იხილეთ `/srv/rodo/.env.production`-ში (`APP_PORT`, მაგ. 3001).

**nginx:**

```bash
PORT=$(grep ^APP_PORT= /srv/rodo/.env.production | cut -d= -f2)
sudo cp /srv/rodo/deploy/nginx.conf.example /etc/nginx/sites-available/rodo.ge
sudo sed -i "s/127.0.0.1:3000/127.0.0.1:$PORT/" /etc/nginx/sites-available/rodo.ge
sudo ln -s /etc/nginx/sites-available/rodo.ge /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d rodo.ge -d www.rodo.ge --redirect     # HTTPS + გადამისამართება
```

**Caddy** (თუ ხიდს Caddy ემსახურება) — მის Caddyfile-ში დაამატეთ და გადატვირთეთ:

```
www.rodo.ge {
	redir https://rodo.ge{uri} permanent
}
rodo.ge {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000; includeSubDomains"
	reverse_proxy 127.0.0.1:3001 {
		header_up X-Real-IP {remote_host}
	}
}
```

(თუ ის Caddy თავად Docker-შია, `127.0.0.1`-ის ნაცვლად `host.docker.internal` ან ჰოსტის IP დაგჭირდებათ.)

აპი მხოლოდ `127.0.0.1:APP_PORT`-ზე უსმენს — გარედან მხოლოდ ვებ-სერვერის გავლით მიიღწევა. `X-Real-IP` აუცილებელია: ადმინის პაროლის შეზღუდვა მასზეა დამოკიდებული.

## 6. ბექაპი

```bash
crontab -e
# ყოველდღე 03:15-ზე:
15 3 * * * cd /srv/rodo && ./deploy/backup.sh >> backups/backup.log 2>&1
```

ბექაპები `backups/`-შია, 14 დღე ინახება. ყოველი წარმატებული გაშვება ქმნის ერთნაირი დროის ორ ფაილს: ბაზის `*.sql.gz` და პანელიდან ატვირთული ფოტოების `home-media-*.tar.gz`. ორივე გადაიტანეთ და აღადგინეთ ერთად. `media/originals`-ის საწყისი ფოტოები ცალკე უნდა ინახებოდეს — ეს სკრიპტი მხოლოდ ადმინისტრაციულ ატვირთვებს ამატებს ბაზის ასლს. **ასლი სერვერის გარეთაც გადაიტანეთ** (OVH Object Storage ან სხვა კომპიუტერი) — სერვერის დაკარგვისას იმავე დისკზე არსებული ბექაპი არ გადარჩება.

აღდგენა:

```bash
gunzip -c backups/ფაილი.sql.gz | docker compose --env-file .env.production exec -T db psql -U rodo -d rodo
docker compose --env-file .env.production exec -T app tar -xzf - -C /app/.data/home-media < backups/home-media-იგივე-დრო.tar.gz
```

აღდგენის შემდეგ გადატვირთეთ აპი ან განაახლეთ `homepage` და `media` ქეში ავტორიზებული `/api/revalidate` მოთხოვნით. სამუშაო volume-ის წაშლა (`docker compose down -v`) ატვირთულ ფოტოებსაც წაშლის; ჩვეულებრივი image-ის განახლება volume-ს ინარჩუნებს.

## 7. ყოველდღიური საქმეები

| რა | როგორ |
|---|---|
| კოდის განახლება | ავტომატურად: ყოველი push `main`-ზე → GitHub Actions (შემოწმება → ატვირთვა → build → restart). ხელით: GitHub → Actions → check-and-deploy → Run workflow |
| ახალი ფოტოები | ფოტოები `media/originals/`-ში, შემდეგ:<br>`curl -X POST -H "Authorization: Bearer $CRON_TOKEN" "http://127.0.0.1:3000/api/revalidate?tag=media"` |
| ახალი კატალოგი | `catalog/catalog.json`-ის ჩანაცვლება, შემდეგ იგივე ბრძანება `?tag=catalog`-ით |
| ლოგები | `docker compose --env-file .env.production logs app -f` |
| რევიუს რეჟიმის გამორთვა (საჯარო გაშვება) | `deploy/site.env`-ში `REVIEW_MODE=0` → push |
| `.env.production`-ის შეცვლის შემდეგ | `cd /srv/rodo && ./deploy/update.sh` |
| რომელი ვერსიაა საიტზე | `https://rodo.ge/api/health` → `version` (commit-ის ნომერი) |
| SMS/ელფოსტის რიგი | `notifier` სერვისი ყოველ წუთს ცდის ვერგაგზავნილს — ცალკე cron არ სჭირდება |

## 8. ბანკების შემდეგ (შემდეგი ეტაპი)

ხელშეკრულების და sandbox-ის მიღების შემდეგ: `.env.production`-ში `BOG_…_RODO` / `TBC_…_RODO`, `PAYMENTS_MODE=live` და `./deploy/update.sh`. checkout-ში ავტომატურად გამოჩნდება მხოლოდ ის მეთოდები, რომელთა credentials-იც მითითებულია.
Callback მისამართები ბანკისთვის: `https://rodo.ge/api/payments/bog/callback` და `https://rodo.ge/api/payments/tbc/callback`.

### თანამშრომლების პირად ანგარიშებზე გადასვლა

0013 მიგრაციის შემდეგ შედი არსებული ადმინისტრატორის პაროლით და გახსენი **მართვა → თანამშრომლები**. შექმენი შენი პირადი ანგარიში. ამ მომენტიდან საერთო ადმინისტრატორისა და რედაქტორის პაროლები და ამ პაროლებით გახსნილი სესიები გაუქმდება. შემდეგ შესასვლელად გამოიყენე პირადი ელფოსტა და პაროლი.

იმავე გვერდიდან მოიწვიე თითოეული თანამშრომელი შესაბამისი როლით. დააკოპირე ერთჯერადი ბმული და პირადად გაუზიარე ადრესატს. ბმული 48 საათი მოქმედებს. თანამშრომელი პაროლს თავად ირჩევს. ახალი მოწვევის გაცემა აუქმებს წინა ბმულს. როლის შეცვლა, წვდომის გაუქმება და პაროლის განულება წყვეტს თანამშრომლის ძველ სესიებს. ახალი ადმინისტრატორის მოწვევისას მის გააქტიურებამდე მოქმედი ადმინისტრატორი შეინარჩუნე.

## ვიზუალური ვარიანტი — სამუშაო storefront
`deploy/site.env`-ში `STOREFRONT_PRESENTATION=asylum-lab` მიმდინარე rodo.ge სამუშაო გარემოს ვიზუალს განსაზღვრავს. `STORE_ID=rodo` და მონაცემთა ბაზა უცვლელია. დაბრუნება: შეცვალე მხოლოდ `STOREFRONT_PRESENTATION=standard`, გაუშვი ჩვეულებრივი image build/deploy. ეს build-time არჩევანია; `.env.production`-ში დამატებით ნუ მიუთითებ. `/api/health` აბრუნებს `presentation`-ს, ხოლო `deploy/update.sh` ამოწმებს შესაბამისობას. ძველი image-ის rollback-ისას გაითვალისწინე, რომ pre-presentation image-ს ეს ველი არ აქვს; გამოიყენე შესაბამისი ძველი deploy სკრიპტი ან ახალი standard image.
`REVIEW_MODE=1` შენარჩუნებულია. ეს არის საჯაროდ ხელმისაწვდომი სამუშაო გარემო, არა ცალკე იზოლირებული demo ან კომერციული გაშვების ნებართვა. წვდომას ახალი პაროლი არ ემატება; საძიებო ინდექსაცია კვლავ გამორთულია. შეკვეთების, გადახდების, ადმინისტრირების და ხიდის ოპერაციული კონფიგურაცია ამ ვიზუალური ცვლილებით არ იცვლება.
