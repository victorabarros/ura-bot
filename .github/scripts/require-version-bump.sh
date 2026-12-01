#!/usr/bin/env bash
# Fail unless package.json "version" is MAJOR.MINOR.PATCH and strictly
# greater than the same field on the given git ref.
# Usage: require-version-bump.sh <base-ref>
set -euo pipefail

if [[ $# -ne 1 || -z "${1}" ]]; then
  echo "usage: require-version-bump.sh <base-ref>" >&2
  exit 2
fi

base_ref="$1"
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "${repo_root}"

if ! git rev-parse --verify --quiet "${base_ref}^{commit}" >/dev/null; then
  echo "Cannot resolve base ref '${base_ref}'. Fetch it before running this check." >&2
  exit 1
fi

base_version="$(git show "${base_ref}:package.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])')"
head_version="$(python3 -c 'import json; print(json.load(open("package.json", encoding="utf-8"))["version"])')"

semver_parts() {
  local version="$1"
  local label="$2"
  if [[ ! "${version}" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
    echo "Version must be MAJOR.MINOR.PATCH, got '${version}' (${label})." >&2
    return 1
  fi
  printf '%s %s %s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
}

base_parts="$(semver_parts "${base_version}" "${base_ref}")" || exit 1
head_parts="$(semver_parts "${head_version}" "package.json")" || exit 1
read -r base_major base_minor base_patch <<<"${base_parts}"
read -r head_major head_minor head_patch <<<"${head_parts}"

bumped=0
if (( 10#${head_major} > 10#${base_major} )); then
  bumped=1
elif (( 10#${head_major} == 10#${base_major} && 10#${head_minor} > 10#${base_minor} )); then
  bumped=1
elif (( 10#${head_major} == 10#${base_major} && 10#${head_minor} == 10#${base_minor} && 10#${head_patch} > 10#${base_patch} )); then
  bumped=1
fi

if (( bumped == 0 )); then
  echo "package.json version ${head_version} must be greater than ${base_version} on ${base_ref}." >&2
  echo "Bump patch for fixes and prompt tweaks, minor for features, major for a breaking API." >&2
  exit 1
fi

echo "Version bump ok: ${base_version} -> ${head_version}"
