#!/usr/bin/env bash
# Read-only check of the public edge for getqrave.in (docs/runbook.md section 10). Changes nothing.
#   bash scripts/ops/edge-check.sh                       # report only
#   EXPECT=cloudflare bash scripts/ops/edge-check.sh     # fail unless every host is proxied by Cloudflare
#   EXPECT=firebase   bash scripts/ops/edge-check.sh     # fail unless every host answers straight from Firebase
#   HOSTS="order.getqrave.in" bash scripts/ops/edge-check.sh   # one host at a time while switching
# For every host it checks: who answers (Cloudflare or Google), HTTPS works, the security headers from
# firebase.json survive the proxy, index.html and sw.js stay no-cache (so deploys show at once), and the
# order site's /api/status still reaches the catalogue function.
set -u

DOMAIN=${DOMAIN:-getqrave.in}
HOSTS=${HOSTS:-"getqrave.in order.getqrave.in vendor.getqrave.in master.getqrave.in admin.getqrave.in"}
EXPECT=${EXPECT:-any}
fail=0

ok()   { printf '  \033[32mok\033[0m   %s\n' "$1"; }
bad()  { printf '  \033[31mFAIL\033[0m %s\n' "$1"; fail=1; }
info() { printf '  ..   %s\n' "$1"; }

ns=$(dig +short NS "$DOMAIN" | tr '\n' ' ')
echo "Nameservers for $DOMAIN: ${ns:-none}"
case "$ns" in *cloudflare.com*) echo "  DNS is served by Cloudflare";; *) echo "  DNS is NOT on Cloudflare yet";; esac
echo

header() { printf '%s\n' "$1" | grep -i "^$2:" | head -1 | cut -d' ' -f2- | tr -d '\r'; }

for h in $HOSTS; do
  echo "== $h"
  resp=$(curl -sS -o /dev/null -D - --max-time 20 "https://$h/" 2>&1) || { bad "HTTPS request failed: $resp"; echo; continue; }
  status=$(printf '%s\n' "$resp" | head -1 | tr -d '\r')
  server=$(header "$resp" server)
  ray=$(header "$resp" cf-ray)
  case "$status" in *" 200"*) ok "$status";; *) bad "status: $status";; esac

  if [ -n "$ray" ]; then edge=cloudflare; else edge=firebase; fi
  info "answered by: $edge (server: ${server:-?})"
  if [ "$EXPECT" != any ] && [ "$EXPECT" != "$edge" ]; then bad "expected $EXPECT"; fi

  hsts=$(header "$resp" strict-transport-security); csp=$(header "$resp" content-security-policy)
  xfo=$(header "$resp" x-frame-options); cc=$(header "$resp" cache-control)
  [ -n "$hsts" ] && ok "HSTS present" || bad "HSTS missing"
  case "$csp" in *frame-ancestors*) ok "CSP frame-ancestors kept ($xfo)";; *) bad "CSP frame-ancestors missing";; esac
  case "$cc" in *no-cache*) ok "index is no-cache";; *) bad "index cache-control is '${cc:-none}' (stale pages after deploy)";; esac

  if [ "$h" != "$DOMAIN" ]; then
    sw=$(curl -sS -o /dev/null -D - --max-time 20 "https://$h/sw.js" 2>/dev/null)
    swcc=$(header "$sw" cache-control); swcf=$(header "$sw" cf-cache-status)
    case "$swcc" in *no-cache*) ok "sw.js no-cache${swcf:+ (cf-cache-status $swcf)}";; *) info "sw.js cache-control: ${swcc:-none}";; esac
  fi

  issuer=$(echo | openssl s_client -servername "$h" -connect "$h:443" 2>/dev/null | openssl x509 -noout -issuer -enddate 2>/dev/null | tr '\n' ' ')
  [ -n "$issuer" ] && info "certificate: $issuer" || bad "could not read certificate"
  echo
done

echo "== order.$DOMAIN/api/status (catalogue function through the edge)"
api=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "https://order.$DOMAIN/api/status" 2>&1)
[ "$api" = 200 ] && ok "HTTP $api" || bad "HTTP $api"

exit $fail
