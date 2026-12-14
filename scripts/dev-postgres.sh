#!/usr/bin/env bash
# Levanta Postgres portable (binarios @embedded-postgres) sin docker ni root.
# Uso: bash scripts/dev-postgres.sh start|stop|status
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$DIR/node_modules/@embedded-postgres/linux-x64/native/bin"
PGDATA="$DIR/.pgdata"
export LD_LIBRARY_PATH="$BIN/../lib:${LD_LIBRARY_PATH:-}"
PORT=5433
SELF="$DIR/scripts/dev-postgres.sh"

case "${1:-start}" in
  init)
    if [ ! -s "$PGDATA/PG_VERSION" ]; then
      "$BIN/initdb" -D "$PGDATA" -U andinex --pwfile=<(echo andinex) -A md5 -E UTF8 >/dev/null
      echo "port = $PORT" >> "$PGDATA/postgresql.conf"
      echo "listen_addresses = '127.0.0.1'" >> "$PGDATA/postgresql.conf"
      echo "unix_socket_directories = '/tmp'" >> "$PGDATA/postgresql.conf"
      echo "✓ cluster inicializado en $PGDATA (usuario andinex)"
    else
      echo "✓ cluster ya existe"
    fi
    ;;
  start)
    bash "$SELF" init
    "$BIN/pg_ctl" -D "$PGDATA" -l "$DIR/.pgdata.log" -o "-p $PORT -k /tmp" start >/dev/null 2>&1 || true
    for i in $(seq 1 30); do
      if (echo > /dev/tcp/127.0.0.1/$PORT) >/dev/null 2>&1; then
        echo "✓ postgres arriba en 127.0.0.1:$PORT"; exit 0
      fi
      PGPASSWORD=andinex "$BIN/createdb" -h 127.0.0.1 -p $PORT -U andinex andinex >/dev/null 2>&1 || true
      sleep 1
    done
    echo "✗ postgres no respondió"; exit 1
    ;;
  stop)
    "$BIN/pg_ctl" -D "$PGDATA" stop -m fast >/dev/null 2>&1 || true
    echo "✓ postgres detenido"
    ;;
  status)
    "$BIN/pg_ctl" -D "$PGDATA" status || true
    ;;
esac
