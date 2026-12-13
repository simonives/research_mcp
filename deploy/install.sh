#!/usr/bin/env bash
# Builds the image and installs the rootless Quadlet units for the current user.
# Run on the server host from a clean clone; run again after a pull, or when the
# host's public addresses change.
#
#   deploy/install.sh TAILNET_IPV4 PORT SECRETS_FILE [HOME_PUBLIC_IPV4]
#
# SECRETS_FILE holds KEY=value lines (no quotes), mode 600, outside the clone.
# Set EGRESS_ALLOW_HOSTS (comma-separated; `host` for ports 80 and 443, `host:port` for one port) in the environment to let the server
# reach services you run. Entries skip the private-address and refused-address checks.
set -euo pipefail

die() {
  echo "install.sh: $*" >&2
  exit 1
}

is_ipv4() {
  local part
  [[ $1 =~ ^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$ ]] || return 1
  for part in ${1//./ }; do
    ((10#$part <= 255)) || return 1
  done
}

[[ $# -eq 3 || $# -eq 4 ]] || die "usage: install.sh TAILNET_IPV4 PORT SECRETS_FILE [HOME_PUBLIC_IPV4]"
tailnet_ip=$1
port=$2
secrets=$3
home_ip=${4:-}
allow_hosts=${EGRESS_ALLOW_HOSTS:-}

# Tailscale addresses are in the carrier-grade NAT range; anything else would
# publish the server somewhere it should not be.
is_ipv4 "$tailnet_ip" || die "not an IPv4 address: $tailnet_ip"
IFS=. read -r first second _ _ <<<"$tailnet_ip"
((10#$first == 100 && 10#$second >= 64 && 10#$second <= 127)) || die "$tailnet_ip is not a Tailscale address"
[[ $port =~ ^[0-9]{1,5}$ ]] && ((10#$port >= 1024 && 10#$port <= 65535)) || die "PORT must be 1024 to 65535"
[[ -z $home_ip ]] || is_ipv4 "$home_ip" || die "not an IPv4 address: $home_ip"
case $allow_hosts in *[!A-Za-z0-9._:,-]*) die "EGRESS_ALLOW_HOSTS must be host names or addresses separated by commas" ;; esac

[[ -f $secrets ]] || die "no secrets file at $secrets"
secrets=$(cd "$(dirname "$secrets")" && pwd)/$(basename "$secrets")
case $secrets in *[!A-Za-z0-9._/-]*) die "the secrets file path may hold only letters, digits and . _ / -" ;; esac
case $(ls -ld "$secrets") in
  ?????????+*) die "the secrets file has an access control list; remove it (setfacl -b) so only the owner can read it" ;;
  ????------*) ;;
  *) die "the secrets file must not be readable by others (chmod 600)" ;;
esac
api_key=$(sed -n 's/^RESEARCH_MCP_API_KEY=//p' "$secrets" | head -n 1)
[[ -n $api_key ]] || die "the secrets file does not set RESEARCH_MCP_API_KEY"
((${#api_key} >= 32)) || die "RESEARCH_MCP_API_KEY must be at least 32 characters; try: openssl rand -hex 32"
unset api_key

# The gateway refuses private addresses already. These are the public ones that
# lead back here: the host's own, and for IPv6 its whole /64, which also covers
# neighbours on the same link and rotating temporary addresses.
deny=()
[[ -z $home_ip ]] || deny+=("$home_ip/32")
addresses=$(ip -o addr show scope global) || die "cannot list the host's addresses with ip"
while read -r _ _ family cidr _; do
  address=${cidr%%/*}
  case $family in
    inet)
      case $address in
        10.* | 127.* | 169.254.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].*) ;;
        100.6[4-9].* | 100.[7-9][0-9].* | 100.1[01][0-9].* | 100.12[0-7].*) ;;
        *) deny+=("$address/32") ;;
      esac
      ;;
    inet6)
      case $address in
        [Ff][CcDd]* | [Ff][Ee]80:*) ;;
        *) deny+=("$address/64") ;;
      esac
      ;;
  esac
done <<<"$addresses"
deny_cidrs=$(IFS=,; echo "${deny[*]-}")

if [[ -z $home_ip && ${EGRESS_NO_HOME_IP:-} != yes ]]; then
  die "no home public IPv4 given. Behind NAT the server could reach this network through it. Pass it as the fourth argument, or set EGRESS_NO_HOME_IP=yes if the host has a public address of its own"
fi
[[ -n $deny_cidrs ]] || echo "warning: no public address found on this host; EGRESS_DENY_CIDRS is empty" >&2

repo=$(cd "$(dirname "$0")/.." && pwd)
unit_dir=${XDG_CONFIG_HOME:-$HOME/.config}/containers/systemd

podman build -t localhost/research-mcp:latest -f "$repo/deploy/Containerfile" "$repo"
podman build --target gateway -t localhost/research-mcp-gateway:latest -f "$repo/deploy/Containerfile" "$repo"

mkdir -p "$unit_dir"
for template in "$repo"/deploy/quadlet/*.in; do
  unit=$unit_dir/$(basename "$template" .in)
  (
    umask 077
    sed -e "s|@TAILNET_IP@|$tailnet_ip|g" \
      -e "s|@PORT@|$port|g" \
      -e "s|@ENV_FILE@|$secrets|g" \
      -e "s|@EGRESS_ALLOW_HOSTS@|$allow_hosts|g" \
      -e "s|@EGRESS_DENY_CIDRS@|$deny_cidrs|g" \
      "$template" >"$unit"
  )
done

systemctl --user daemon-reload
if ! systemctl --user restart research-gateway.service research.service; then
  die "failed to start services; check logs with: journalctl --user -u research-gateway.service -u research.service"
fi

linger=$(loginctl show-user "${USER:-$(id -un)}" -p Linger --value 2>/dev/null || true)
if [[ $linger != yes ]]; then
  echo "warning: user lingering is off (or could not be checked); services will not start at boot without a login. Run: loginctl enable-linger" >&2
fi

echo "Installed."
echo "Check it: $repo/deploy/verify.sh $tailnet_ip $port"
