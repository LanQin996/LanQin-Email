#!/usr/bin/env bash
# No registry, network or real credentials. Run each scenario in a fresh shell.
set -euo pipefail

export GITHUB_REPOSITORY_ID=1269382738 GITHUB_REPOSITORY=lanqintech/lanqin-email
export GITHUB_REF_NAME=v1.2.3 RELEASE_VERSION=1.2.3 GITHUB_SHA=0123456789012345678901234567890123456789
export GITHUB_ACTOR=test GHCR_TOKEN=fixture LEGACY_GHCR_TOKEN=legacy-fixture
export log
log=$(mktemp)
trap 'rm -f "$log"' EXIT

skopeo() {
	local ref=${!#}
	case "$1" in
	inspect)
		[[ $2 == --no-creds ]] || return 1
		if [[ $ref == "${MISMATCH:-}" ]]; then
			printf 'sha256:%064d\n' 2
		else
			printf 'sha256:%064d\n' 1
		fi
		;;
	login)
		[[ -f $3 && $6 == --password-stdin ]] || return 1
		;;
	copy)
		[[ $2 == --all && $3 == --preserve-digests && $6 == --src-no-creds ]] || return 1
		[[ ${9} == "docker://ghcr.io/lanqintech/"*@sha256:* ]] || return 1
		case "$ref" in
		docker://ghcr.io/lanqin996/*) [[ $8 == */legacy.json ]] || return 1 ;;
		docker://ghcr.io/lanqintech/*) [[ $8 == */current.json ]] || return 1 ;;
		*) return 1 ;;
		esac
		printf '%s\n' "$ref" >>"$log"
		;;
	*) return 1 ;;
	esac
}
export -f skopeo

script="$(dirname "$0")/sync-ghcr.sh"
bash "$script"
mapfile -t copied <"$log"
[[ ${#copied[@]} == 30 ]]
for ((i = 0; i < 18; i++)); do
	[[ ${copied[i]} == docker://ghcr.io/lanqin996/* && ${copied[i]} != *:latest ]]
done
for ((i = 18; i < 30; i++)); do
	[[ ${copied[i]} == *:latest ]]
done

: >"$log"
if GITHUB_REPOSITORY_ID=123 bash "$script"; then exit 1; fi
if MISMATCH=docker://ghcr.io/lanqintech/lanqin-email-api:1.2.3 bash "$script" >/dev/null; then exit 1; fi
[[ ! -s $log ]]
if MISMATCH=docker://ghcr.io/lanqin996/lanqin-email-rspamd:1.2.3 bash "$script" >/dev/null; then exit 1; fi
[[ -s $log && $(<"$log") != *:latest* ]]
printf 'GHCR compatibility tests passed\n'
