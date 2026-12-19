#!/usr/bin/env bash
# Ежедневный бэкап базы данных: pg_dump в сжатый файл, хранится последних 14 штук.
#
# Запуск вручную:      ./deploy/backup.sh
# По расписанию (cron): ставится автоматически скриптом deploy/setup.sh
#   (crontab: 0 3 * * * /opt/fligel/deploy/backup.sh >> /var/log/fligel-backup.log 2>&1)
#
# Работает как с docker compose (по умолчанию для этого проекта), так и с обычной
# установкой PostgreSQL — во втором случае просто использует DATABASE_URL из .env.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && source .env && set +a

BACKUP_DIR="${FLIGEL_BACKUP_DIR:-$(pwd)/backups}"
KEEP="${FLIGEL_BACKUP_KEEP:-14}"
[[ "$KEEP" =~ ^[1-9][0-9]{0,5}$ ]] || { echo "FLIGEL_BACKUP_KEEP должен быть от 1 до 999999"; exit 1; }
mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.backup.lock"
flock -n 9 || { echo "Копирование уже выполняется"; exit 1; }

STAMP=$(date +%Y-%m-%d_%H-%M-%S)
FILE="$BACKUP_DIR/fligel_$STAMP.sql.gz"
[[ ! -e "$FILE" ]] || { echo "Копия за эту секунду уже есть"; exit 1; }
TMP=$(mktemp "$FILE.tmp.XXXXXXXX")

cleanup() { rm -f "$TMP"; }
trap cleanup EXIT

if [[ -n "$(docker compose ps -q --status running db 2>/dev/null)" ]]; then
  echo "Бэкап через docker compose (сервис db)…"
  docker compose exec -T db pg_dump -U "${POSTGRES_USER:-fligel}" "${POSTGRES_DB:-fligel}" | gzip > "$TMP"
else
  echo "docker compose не запущен — бэкап напрямую через DATABASE_URL…"
  : "${DATABASE_URL:?Не найден DATABASE_URL. Задайте его в .env или запустите docker compose up -d}"
  pg_dump "$DATABASE_URL" | gzip > "$TMP"
fi

mv "$TMP" "$FILE"
trap - EXIT
echo "Бэкап сохранён: $FILE ($(du -h "$FILE" | cut -f1))"

# В именах есть дата и время. Всегда сохраняем только что созданную копию.
shopt -s nullglob
files=("$BACKUP_DIR"/fligel_????-??-??_??-??-??.sql.gz)
remaining=${#files[@]}
for old in "${files[@]}"; do
  (( remaining > KEEP )) || break
  [[ "$old" != "$FILE" ]] || continue
  rm -f -- "$old"
  remaining=$((remaining - 1))
done
