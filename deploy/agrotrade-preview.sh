#!/usr/bin/env bash
# Run on the AgroTrade VPS as root: bash agrotrade-preview.sh <full git commit>
# Only the isolated preview project and this exact nginx virtual host are managed here.
set -euo pipefail
release=${1:?Pass the full storefront commit SHA}
[[ $EUID == 0 && $release =~ ^[a-f0-9]{40}$ ]] || { echo "Run as root with a full commit SHA." >&2; exit 1; }

root=/srv/agrotrade-store
domain=new.agro-trade.ge
project=agrotrade-preview
site_url="https://$domain"
repo="https://github.com/theasylumagency/tevo-store.git"
mkdir -p "$root"/{releases,catalog,media/originals}
exec 9>"$root/.deploy.lock"
flock -n 9 || { echo "Another preview deployment is running." >&2; exit 1; }
source_dir="$root/releases/$release"
if [[ ! -d "$source_dir" ]]; then
  checkout=$(mktemp -d "$root/releases/.checkout.XXXXXX")
  git -C "$checkout" init -q
  git -C "$checkout" fetch --quiet --depth=1 "$repo" "$release"
  git -C "$checkout" checkout --quiet --detach FETCH_HEAD
  [[ $(git -C "$checkout" rev-parse HEAD) == "$release" ]]
  mv "$checkout" "$source_dir"
fi
[[ $(git -C "$source_dir" rev-parse HEAD) == "$release" ]]
cd "$root"
envfile="$root/.env.production"
if [[ ! -e "$envfile" ]]; then
  port=3215
  while ss -ltnH "( sport = :$port )" | grep -q .; do port=$((port + 1)); done
  private=$(mktemp "$root/.env.XXXXXX")
  cat >"$private" <<ENV
STORE_ID=agrotrade
STOREFRONT_PRESENTATION=agrotrade
PUBLIC_BASE_URL=$site_url
REVIEW_MODE=1
COMPOSE_PROJECT_NAME=$project
APP_PORT=$port
POSTGRES_USER=agrotrade
POSTGRES_DB=agrotrade
POSTGRES_PASSWORD=$(openssl rand -hex 32)
ADMIN_PASSWORD=$(openssl rand -hex 18)
SESSION_SECRET=$(openssl rand -hex 32)
KHIDI_PAIRING_SECRET=$(openssl rand -hex 32)
CRON_TOKEN=$(openssl rand -hex 32)
OUTBOX_TOKEN=$(openssl rand -hex 32)
CATALOG_SOURCE=file
CATALOG_PATH=catalog/catalog.json
PAYMENTS_MODE=test
ALLOW_TEST_PAYMENTS=1
EMAIL_TRANSPORT=off
SMS_PROVIDER=off
ENV
  mv "$private" "$envfile"
fi

# These variables are generated on this host. Never copy a merchant's production secrets.
set -a
. "$envfile"
set +a
[[ "$STORE_ID" == agrotrade && "$STOREFRONT_PRESENTATION" == agrotrade && "$REVIEW_MODE" == 1 ]]
[[ "$PUBLIC_BASE_URL" == "$site_url" && "$COMPOSE_PROJECT_NAME" == "$project" ]]
[[ "$APP_PORT" =~ ^[0-9]+$ ]]
if [[ ! -f catalog/catalog.json ]]; then
  install -m 644 "$source_dir/data/catalog.json" catalog/catalog.json
fi
if [[ -d /srv/rodo/media/originals ]]; then
  rsync -a --ignore-existing /srv/rodo/media/originals/ media/originals/
fi

# Build this exact release with the preview origin baked into Next's static metadata.
# A preview image built in CI avoids building on the shared VPS.
export APP_IMAGE="ghcr.io/theasylumagency/tevo-store:agrotrade-${release:0:12}"
if ! docker image inspect "$APP_IMAGE" >/dev/null 2>&1 && ! docker pull "$APP_IMAGE"; then
  export APP_IMAGE="agrotrade-preview:$release"
  docker build --build-arg STORE_ID --build-arg STOREFRONT_PRESENTATION --build-arg PUBLIC_BASE_URL \
    --build-arg REVIEW_MODE --build-arg "BUILD_SHA=$release" -t "$APP_IMAGE" "$source_dir"
fi
compose=(docker compose -p "$project" --project-directory "$root" --env-file "$envfile" -f "$source_dir/docker-compose.yml")
previous=$("${compose[@]}" ps -q app)
previous_image=""
if [[ -n "$previous" ]]; then
  previous_image=$(docker inspect -f '{{.Config.Image}}' "$previous")
  if [[ "$previous_image" != "$APP_IMAGE" ]]; then
    install -m 700 -d "$root/backups"
    backup=$(mktemp "$root/backups/.snapshot.XXXXXX")
    "${compose[@]}" exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip >"$backup"
    mv "$backup" "$root/backups/pre-${release:0:12}-$(date +%Y%m%d-%H%M%S).sql.gz"
  fi
fi
restore_previous_app() {
  if [[ -n "$previous_image" && "$previous_image" != "$APP_IMAGE" ]]; then
    echo "Preview verification failed; restarting the previous preview image." >&2
    APP_IMAGE="$previous_image" "${compose[@]}" up -d --no-build --wait --wait-timeout 180 app
  fi
}
origin="http://127.0.0.1:$APP_PORT"
check_health() {
  curl -fsS --max-time 20 "$1/api/health" | python3 -c '
import json,sys
r=json.load(sys.stdin)
assert r["ok"] and r["version"] == sys.argv[1] and r["presentation"] == "agrotrade", r
print(json.dumps(r))
' "$release"
}
if ! "${compose[@]}" up -d --no-build --wait --wait-timeout 180 db app notifier ||
   ! curl -fsS -X POST -H "Authorization: Bearer $CRON_TOKEN" "$origin/api/revalidate" >/dev/null ||
   ! check_health "$origin"; then
  restore_previous_app
  exit 1
fi

# Use the existing host nginx. The staging hostname has a dedicated public certificate.
conf="/etc/nginx/sites-available/$domain"
enabled="/etc/nginx/sites-enabled/$domain"
marker="# Managed by agrotrade-preview.sh"
if [[ -e "$conf" ]] && [[ $(head -n 1 "$conf") != "$marker" ]]; then
  echo "Existing unmanaged $conf. The preview app is healthy on $origin." >&2
  exit 1
fi
if [[ -e "$enabled" || -L "$enabled" ]] && [[ $(readlink -f "$enabled") != "$conf" ]]; then
  echo "Existing unmanaged $enabled. Preview app is healthy on $origin." >&2
  exit 1
fi
webroot="$root/acme"
install -d -m 755 "$webroot/.well-known/acme-challenge"
cert="/etc/letsencrypt/live/$domain"
write_vhost() {
  local generated http2=""
  # Preserve HTTP/2 when the managed host already has it enabled and tested.
  # Leave older nginx installations and new hosts on their existing default.
  if [[ -f "$conf" ]] && grep -Eq '^[[:space:]]*http2[[:space:]]+on;' "$conf"; then
    http2="http2 on;"
  fi
  generated=$(mktemp)
  cat >"$generated" <<NGINX
$marker
server {
    listen 80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root $webroot; }
    location / { return 301 https://$domain\$request_uri; }
}
NGINX
  if [[ -s "$cert/fullchain.pem" && -s "$cert/privkey.pem" ]]; then
    cat >>"$generated" <<NGINX
server {
    listen 443 ssl;
$http2
    server_name $domain;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    client_max_body_size 10m;
    add_header X-Robots-Tag "noindex, nofollow" always;
    location / {
        proxy_pass $origin;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 90s;
    }
}
NGINX
  fi
  install -m 644 "$generated" "$conf"
  rm "$generated"
  [[ -L "$enabled" ]] || ln -s "$conf" "$enabled"
  nginx -t
  systemctl reload nginx
}
if [[ ! -s "$cert/fullchain.pem" || ! -s "$cert/privkey.pem" ]]; then
  command -v certbot >/dev/null || { apt-get update -qq && apt-get install -y certbot; }
  write_vhost
  certbot certonly --webroot -w "$webroot" -d "$domain" --non-interactive --agree-tos \
    --register-unsafely-without-email --deploy-hook "systemctl reload nginx"
fi
write_vhost
check_health "$site_url"
curl -fsS "$site_url/robots.txt" | grep -Fx 'Disallow: /' >/dev/null
ln -sfn "$source_dir" "$root/current"
echo "AGROTRADE_PREVIEW_LIVE_OK $release $site_url"
