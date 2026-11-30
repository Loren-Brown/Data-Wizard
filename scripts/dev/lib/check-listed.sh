#!/usr/bin/env bash
# Shared check for the root setup.sh and start.sh: every script of a given
# name under scripts/dev must be listed, and every listed script must exist.
# Source this file (ROOT_DIR must be set), then call:
#   check_listed <file name> <list name> <owning script> <listed path>...

# Fails if any scripts/dev/**/<file name> is not among the listed paths, or
# if a listed path does not exist.
#   $1  file name to look for (setup.sh or run.sh)
#   $2  list name for the error message (e.g. STEPS)
#   $3  script that owns the list (e.g. setup.sh)
#   $@  listed paths, relative to the repo root
check_listed() {
  local name="$1" list="$2" owner="$3" found listed path missing=()
  shift 3
  while IFS= read -r found; do
    listed=false
    for path in "$@"; do
      [[ "$path" == "$found" ]] && listed=true
    done
    [[ "$listed" == true ]] || missing+=("$found")
  done < <(cd "$ROOT_DIR" && find scripts/dev -name "$name" -type f | sort)

  if ((${#missing[@]} > 0)); then
    echo "Error: these scripts are not listed in $list in $owner:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "Add each one to $list in dependency order, then re-run." >&2
    exit 1
  fi
  for path in "$@"; do
    if [[ ! -f "$ROOT_DIR/$path" ]]; then
      echo "Error: $owner lists $path, but that file does not exist." >&2
      exit 1
    fi
  done
}
