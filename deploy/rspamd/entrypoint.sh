#!/bin/sh
set -eu

mkdir -p /run/rspamd /var/lib/rspamd/dkim
if id _rspamd >/dev/null 2>&1; then
  install -d -m 2750 -g _rspamd /data/lanqin-spam
  chown -R _rspamd:_rspamd /run/rspamd /var/lib/rspamd 2>/dev/null || true
elif id rspamd >/dev/null 2>&1; then
  install -d -m 2750 -g rspamd /data/lanqin-spam
  chown -R rspamd:rspamd /run/rspamd /var/lib/rspamd 2>/dev/null || true
fi

/usr/local/bin/lanqin-rspamd-sync-dkim --once || true
/usr/local/bin/lanqin-rspamd-sync-dkim &
if id _rspamd >/dev/null 2>&1; then
  exec rspamd -f -u _rspamd -g _rspamd
elif id rspamd >/dev/null 2>&1; then
  exec rspamd -f -u rspamd -g rspamd
fi
exec rspamd -f --insecure
