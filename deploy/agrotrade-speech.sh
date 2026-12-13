#!/usr/bin/env bash
# Run after agrotrade-preview.sh. Credentials never appear in command arguments.
set +x
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo "Use sudo."; exit 1; }
cd /srv/agrotrade-store
exec 9>.deploy.lock
flock -n 9 || { echo "Another deployment is running."; exit 1; }
envfile="$PWD/.env.production"
[[ -f "$envfile" && ! -L "$envfile" ]]
source "$envfile"
[[ "$STORE_ID" == agrotrade && "$STOREFRONT_PRESENTATION" == agrotrade && "$REVIEW_MODE" == 1 ]]
[[ "$PUBLIC_BASE_URL" == https://new.agro-trade.ge && "$COMPOSE_PROJECT_NAME" == agrotrade-preview && "$APP_PORT" =~ ^[0-9]+$ ]]
release=$(basename "$(readlink -f current)")
[[ "$release" =~ ^[0-9a-f]{40}$ ]]
model=${1:-${ELEVENLABS_STT_MODEL:-scribe_v3}}
[[ "$model" == scribe_v3 || "$model" == scribe_v2 ]] || { echo "Expected scribe_v3 or scribe_v2."; exit 1; }
compose=(docker compose -p agrotrade-preview --project-directory "$PWD" --env-file "$envfile" -f "$PWD/current/docker-compose.yml")
container=$("${compose[@]}" ps -q app)
[[ -n "$container" ]]
APP_IMAGE=$(docker inspect -f '{{.Config.Image}}' "$container")
export APP_IMAGE
origin=http://127.0.0.1:$APP_PORT
check() {
  curl --max-time 15 -fsS "$origin/api/health" | python3 -c '
import json,sys
h=json.load(sys.stdin)
assert h["ok"] and h["presentation"]=="agrotrade" and h["version"]==sys.argv[1]
cfg=h.get("speech",{})
assert cfg.get("provider")=="elevenlabs"
if sys.argv[2]: assert cfg.get("configured") and cfg.get("model")==sys.argv[2]
' "$release" "$1"
}
check ""
if [[ -z ${ELEVENLABS_API_KEY:-} || ${2:-} == --replace ]]; then
  IFS= read -r -s -p "ElevenLabs Speech to Text API key (hidden): " ELEVENLABS_API_KEY </dev/tty
  printf '\n'
fi
[[ "$ELEVENLABS_API_KEY" =~ ^[a-zA-Z0-9_-]{16,256}$ ]] || { echo "Check the key format."; exit 1; }
# Check speech access with one second of generated silence before changing the app.
ELEVENLABS_API_KEY="$ELEVENLABS_API_KEY" python3 - "$model" <<'PY'
import http.client,io,os,sys,uuid,wave
buf=io.BytesIO()
with wave.open(buf,"wb") as w:
    w.setparams((1,2,16000,0,"NONE","NONE"))
    w.writeframes(bytes(32000))
boundary=uuid.uuid4().hex
fields={"model_id":sys.argv[1],"language_code":"kat","tag_audio_events":"false","diarize":"false","timestamps_granularity":"none"}
if sys.argv[1]=="scribe_v3": fields["numbers_format"]="digits"
data=b"".join(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k,v in fields.items())
data+=f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="probe.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode()
data+=buf.getvalue()+f'\r\n--{boundary}--\r\n'.encode()
connection=http.client.HTTPSConnection("api.elevenlabs.io",timeout=30)
connection.request("POST","/v1/speech-to-text",data,{"xi-api-key":os.environ["ELEVENLABS_API_KEY"],"Content-Type":"multipart/form-data; boundary="+boundary})
status=connection.getresponse().status
connection.close()
if status!=200: sys.exit(f"ELEVENLABS_CHECK_FAILED HTTP {status}. Configuration unchanged.")
print("ELEVENLABS_SPEECH_OK",sys.argv[1])
PY
tmp=$(mktemp .speech-env.XXXXXX)
old=$(mktemp .speech-old.XXXXXX)
trap 'rm -f "$tmp" "$old"' EXIT
cat "$envfile" > "$old"
awk '!/^[[:space:]]*(export[[:space:]]+)?ELEVENLABS_(API_KEY|STT_MODEL)[[:space:]]*=/' "$envfile" > "$tmp"
printf 'ELEVENLABS_API_KEY=%s\nELEVENLABS_STT_MODEL=%s\n' "$ELEVENLABS_API_KEY" "$model" >> "$tmp"
unset ELEVENLABS_API_KEY
mv "$tmp" "$envfile"
activate() {
  "${compose[@]}" up -d --no-deps --no-build --wait --wait-timeout 150 app
}
if ! activate || ! check "$model"; then
  echo "Restoring previous configuration."
  mv "$old" "$envfile"
  activate
  exit 1
fi
echo "AGROTRADE_SPEECH_LIVE_OK $release $model"
