#!/usr/bin/env bash
# Promote the six public multi-platform images only after both sets of version tags work.
set -euo pipefail

[[ $GITHUB_REPOSITORY_ID == 1269382738 && ${GITHUB_REPOSITORY,,} == lanqintech/lanqin-email ]] || exit 1
[[ $GITHUB_REF_NAME =~ ^v[.-]?[0-9][a-zA-Z0-9._-]{0,125}$ && $GITHUB_SHA =~ ^[0-9a-f]{40}$ ]] || exit 1
[[ $GITHUB_REF_NAME == "v$RELEASE_VERSION" || $GITHUB_REF_NAME == "v.$RELEASE_VERSION" || $GITHUB_REF_NAME == "v-$RELEASE_VERSION" ]] || exit 1
[[ $RELEASE_VERSION =~ ^[0-9] ]] || exit 1

primary="ghcr.io/lanqintech"
legacy="ghcr.io/lanqin996"
images=(lanqin-email lanqin-email-{api,web,postfix,dovecot,rspamd})
tags=("$GITHUB_REF_NAME" "$RELEASE_VERSION" "sha-${GITHUB_SHA:0:7}")
declare -A digests

public_digest() {
	skopeo inspect --no-creds --retry-times 3 --no-tags --format '{{.Digest}}' "docker://$1"
}

for image in "${images[@]}"; do
	digest=$(public_digest "$primary/$image:$GITHUB_REF_NAME")
	[[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
	for tag in "${tags[@]:1}"; do
		[[ $(public_digest "$primary/$image:$tag") == "$digest" ]] || {
			echo "::error::Tag mismatch for $primary/$image:$tag"
			exit 1
		}
	done
	digests[$image]=$digest
done

auth=$(mktemp -d)
trap 'rm -f "$auth/current.json" "$auth/legacy.json"; rmdir "$auth"' EXIT
printf '{}\n' >"$auth/current.json"
printf '{}\n' >"$auth/legacy.json"
printf '%s' "$GHCR_TOKEN" | skopeo login --authfile "$auth/current.json" --username "$GITHUB_ACTOR" --password-stdin ghcr.io
if [[ -n ${LEGACY_GHCR_TOKEN:-} ]]; then
	printf '%s' "$LEGACY_GHCR_TOKEN" | skopeo login --authfile "$auth/legacy.json" --username LanQin996 --password-stdin ghcr.io
else
	# Works only if the transferred workflow has write access to the old packages.
	cp "$auth/current.json" "$auth/legacy.json"
fi
unset GHCR_TOKEN LEGACY_GHCR_TOKEN

publish() {
	local image=$1 target="$2/$1:$3"
	skopeo copy --all --preserve-digests --retry-times 3 --src-no-creds --dest-authfile "$auth/$4.json" \
		"docker://$primary/$image@${digests[$image]}" "docker://$target"
	[[ $(public_digest "$target") == "${digests[$image]}" ]] || {
		echo "::error::Public digest mismatch for $target"
		exit 1
	}
}

for image in "${images[@]}"; do
	for tag in "${tags[@]}"; do
		publish "$image" "$legacy" "$tag" legacy
	done
done

for image in "${images[@]}"; do
	publish "$image" "$primary" latest current
	publish "$image" "$legacy" latest legacy
done
