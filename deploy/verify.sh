#!/usr/bin/env bash
# Checks a running install. Run on the server host as the user who installed it.
#
#   deploy/verify.sh TAILNET_IPV4 PORT
#
# It reaches example.com and 1.1.1.1, and two public test services for the
# redirect and timeout checks. Replace them with your own if you prefer:
#   VERIFY_REDIRECTOR  a URL that redirects to the URL-encoded address appended to it
#   VERIFY_SLOW_URL    a page that takes about ten seconds to answer
set -uo pipefail

[[ $# -eq 2 ]] || {
  echo "usage: verify.sh TAILNET_IPV4 PORT" >&2
  exit 2
}
here=$(cd "$(dirname "$0")" && pwd)
server=research
gateway=research-gateway
proxy=http://research-gateway:3128
redirector=${VERIFY_REDIRECTOR:-https://httpbin.org/redirect-to?url=}
slow_url=${VERIFY_SLOW_URL:-https://httpbin.org/delay/10}
failures=0

pass() { echo "PASS  $1"; }
fail() {
  echo "FAIL  $1"
  failures=$((failures + 1))
}
warn() { echo "WARN  $1"; }
# expect DESCRIPTION WANTED GOT
expect() { if [[ $3 == "$2" ]]; then pass "$1"; else fail "$1 (got '$3', wanted '$2')"; fi; }

in_server() { podman exec "$server" "$@"; }
# The helper talks to the server on loopback, so its own fetch must not use the proxy.
helper() { podman exec -i -e NODE_USE_ENV_PROXY=0 "$server" node --input-type=module - "$@" <"$here/mcp-call.mjs" 2>&1; }
refusals() { podman logs "$gateway" 2>&1 | grep 'Egress refused' | grep -c '"host":"127.0.0.1"'; }
encode() {
  local value=$1
  value=${value//:/%3A}
  printf '%s' "${value//\//%2F}"
}

# A check that something fails would pass against a container that is not there.
for name in "$server" "$gateway"; do
  [[ $(podman inspect -f '{{.State.Running}}' "$name" 2>/dev/null) == true ]] || {
    echo "FAIL  container $name is not running (see: journalctl --user -u $name)"
    exit 1
  }
done

echo "== image"
expect "tini is PID 1" tini "$(in_server cat /proc/1/comm)"
curl_version=$(in_server curl --version | awk 'NR==1 {print $2}')
if [[ -n $curl_version && $(printf '8.4.0\n%s\n' "$curl_version" | sort -V | head -n1) == 8.4.0 ]]; then
  pass "curl $curl_version is 8.4 or later"
else
  fail "curl is older than 8.4 (got '$curl_version')"
fi
version=$(in_server scrapling --version 2>&1)
if [[ $version == *0.5.3* ]]; then pass "scrapling is 0.5.3"; else fail "scrapling --version: $version"; fi
help=$(in_server scrapling extract stealthy-fetch --help 2>&1)
for flag in --solve-cloudflare --proxy --timeout; do
  if [[ $help == *"$flag"* ]]; then pass "stealthy-fetch has $flag"; else fail "stealthy-fetch lacks $flag"; fi
done

echo "== hardening"
for name in "$server" "$gateway"; do
  uid=$(podman exec "$name" id -u 2>/dev/null)
  if [[ $uid =~ ^[0-9]+$ ]] && ((10#$uid != 0)); then
    pass "$name runs as non-root (uid $uid)"
  else
    fail "$name runs as root or uid unreadable (got '$uid')"
  fi

  expect "$name has read-only root" true \
    "$(podman inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$name" 2>/dev/null)"

  proc_status=$(podman exec "$name" cat /proc/1/status 2>/dev/null)
  expect "$name drops all capabilities" 0000000000000000 \
    "$(awk '/^CapEff:/ {print $2}' <<<"$proc_status")"
  expect "$name sets no-new-privileges" 1 \
    "$(awk '/^NoNewPrivs:/ {print $2}' <<<"$proc_status")"

  mem=$(podman inspect -f '{{.HostConfig.Memory}}' "$name" 2>/dev/null)
  if [[ $mem =~ ^[0-9]+$ ]] && ((10#$mem > 0)); then
    pass "$name has a memory limit ($mem bytes)"
  else
    fail "$name has no memory limit (got '$mem')"
  fi

  pids=$(podman inspect -f '{{.HostConfig.PidsLimit}}' "$name" 2>/dev/null)
  if [[ $pids =~ ^[0-9]+$ ]] && ((10#$pids > 0)); then
    pass "$name has a PID limit ($pids)"
  else
    fail "$name has no PID limit (got '$pids')"
  fi
done

gateway_ports=$(podman inspect -f '{{range $k, $v := .NetworkSettings.Ports}}{{range $v}}{{.HostIp}}:{{.HostPort}} {{end}}{{end}}' "$gateway" 2>/dev/null)
expect "gateway publishes only $1:$2" "$1:$2" "${gateway_ports% }"
server_ports=$(podman inspect -f '{{range $k, $v := .NetworkSettings.Ports}}{{range $v}}{{.HostIp}}:{{.HostPort}} {{end}}{{end}}' "$server" 2>/dev/null)
expect "server publishes no ports" "" "${server_ports% }"
server_nets=$(podman inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$server" 2>/dev/null)
expect "server is attached only to research-internal" "research-internal" "${server_nets% }"

echo "== network"
expect "server fetches through the proxy" 200 \
  "$(in_server curl -sS --max-time 30 --proxy "$proxy" -o /dev/null -w '%{http_code}' https://example.com 2>&1)"
for target in https://1.1.1.1 https://example.com; do
  if in_server curl -sS --noproxy '*' --max-time 10 -o /dev/null "$target" >/dev/null 2>&1; then
    fail "server reaches $target without the proxy"
  else
    pass "server cannot reach $target without the proxy"
  fi
done
if in_server getent hosts example.com >/dev/null 2>&1; then
  warn "server resolves public names itself; DNS queries can leave the internal network"
else
  pass "server cannot resolve public names"
fi

# The first IPv4 address the install denied, if it denied any.
denied=$(podman exec "$gateway" printenv EGRESS_DENY_CIDRS | tr ',' '\n' | grep -v ':' | head -n1)
for target in http://127.0.0.1/ http://10.0.0.1/ http://169.254.169.254/ ${denied:+"http://${denied%/*}/"}; do
  expect "proxy refuses $target" 403 \
    "$(in_server curl -sS --max-time 20 --proxy "$proxy" --noproxy '' -o /dev/null -w '%{http_code}' "$target" 2>/dev/null)"
done
expect "proxy refuses a tunnel to loopback" 403 \
  "$(in_server curl -sS --max-time 20 --proxy "$proxy" --noproxy '' -o /dev/null -w '%{http_connect}' https://127.0.0.1/ 2>/dev/null)"
[[ -n $denied ]] || warn "EGRESS_DENY_CIDRS has no IPv4 entry"
expect "published port answers and wants a key" 401 \
  "$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "http://$1:$2/mcp" 2>/dev/null)"

echo "== browser rungs (each call may take over a minute)"
for method in scrapling chrome; do
  # Without these two controls a broken browser would pass the check after them.
  out=$(helper fetch https://example.com "$method")
  if [[ $out == *"Example Domain"* ]]; then pass "$method retrieves a page"; else fail "$method retrieves a page: $out"; fi
  out=$(helper fetch "$redirector$(encode https://example.com)" "$method")
  if [[ $out == *"Example Domain"* ]]; then pass "$method follows the redirector"; else fail "$method follows the redirector: $out"; fi

  before=$(refusals)
  out=$(helper fetch "$redirector$(encode http://127.0.0.1:8080/mcp)" "$method")
  after=$(refusals)
  if [[ $out != TOOL* ]]; then
    fail "$method redirect to loopback: no answer from the server: $out"
  elif [[ $out == *Unauthorised* || $out == *jsonrpc* ]]; then
    fail "$method redirect to loopback returned the server's own content"
  elif ((after > before)); then
    pass "$method redirect to loopback went to the proxy and was refused"
  else
    fail "$method redirect to loopback: the gateway logged no refusal: $out"
  fi
done

echo "== forced Scrapling timeout"
out=$(helper timeout-check "$slow_url")
if [[ $out == *'"timedOut":true'* && $out =~ \"during\":[1-9] ]]; then
  pass "the run was cut off while a browser was up"
else
  fail "could not force a timeout with a browser up: $out"
fi
if [[ $out == *'"after":0'* && $out == *'"zombies":0'* ]]; then
  pass "no browser or unreaped process remains"
else
  fail "processes remain: $out"
fi

echo
echo "$failures check(s) failed"
exit $((failures > 0))
