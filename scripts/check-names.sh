#!/usr/bin/env bash
# Naming check: no links to EteSync's hosted services (etesync.com, etebase.com and their
# subdomains). EteSync may appear only as attribution (copyright, the README fork notice, links to
# github.com/etesync/..., changelog history). Deliberate exceptions: `.names-allow` (path:regex).
cd "$(git rev-parse --show-toplevel)" || exit 2
pattern='(^|[^a-z0-9.-])([a-z0-9-]+\.)*(etesync|etebase)\.com'
hits=$(git ls-files -z -s | awk -v RS='\0' -v ORS='\0' '$1 != "160000" { sub(/^[^\t]*\t/, ""); print }' |
  while IFS= read -r -d '' f; do
    case "$f" in
      scripts/check-names.sh|ChangeLog*|*/ChangeLog*|CHANGELOG*|*/CHANGELOG*|LICENSE*|*/LICENSE*|*.lock|package-lock.json|*/package-lock.json|changelogs/*|*/changelogs/*) continue ;;
    esac
    [ -f "$f" ] && grep -nIiEH "$pattern" -- "$f"
  done)
if [ -f .names-allow ] && [ -n "$hits" ]; then
  while IFS= read -r rule; do
    case "$rule" in ''|'#'*) continue ;; esac
    p=${rule%%:*}; r=${rule#*:}
    hits=$(printf '%s\n' "$hits" | awk -v p="$p" -v r="$r" '{ f=$0; sub(/:.*/, "", f); t=$0; sub(/^[^:]*:[^:]*:/, "", t); if (f == p && t ~ r) next; print }')
  done < .names-allow
fi
if [ -n "$hits" ]; then
  printf '%s\n' "$hits" | sed 's/^\([^:]*:[0-9]*\):/\1: /'
  echo "Naming check failed: no links to EteSync's hosted services (etesync.com, etebase.com); EteSync only as attribution. Exceptions go in .names-allow (path:regex)."
  exit 1
fi
echo "Naming check passed"
