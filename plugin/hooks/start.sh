#!/bin/sh
# SessionStart: in a project that opts in, turns the gates on in Claude's shell (CLAUDE_ENV_FILE is read before
# each Bash command) and prints the session rules, which Claude Code adds to the context.
cat >/dev/null
source=$(cd "$(dirname "$0")/.." && pwd) || exit 0
. "$source/lib.sh"
dir=${CLAUDE_PROJECT_DIR:-$PWD}
repo=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null)
top=${repo:-$dir}
if ! opted; then
  # A folder above the repositories, where a cloud thread starts: on when one of them opts in (each is still judged by
  # its own file). In the cloud, finding none is said: nobody is there to notice that the gates are missing.
  found=
  for toml in "$dir"/*/harness.toml; do
    top=${toml%/harness.toml}
    [ -e "$top/.git" ] && opted && found="$found $top"
  done
  if [ -z "$found" ]; then
    [ -z "$repo" ] && [ "$CLAUDE_CODE_REMOTE" = true ] && echo "The harness plugin is installed, and its gates are OFF: no repository with version = 2 in its harness.toml at $dir or in a folder of it."
    exit 0
  fi
  echo "The harness holds in:$found. Run its commands from inside."
fi

# The gates run from a read-only copy named after its contents. git tells a hook manager that this is the hooks
# folder: its install would write over the gates of every project. A copy also outlives an update of the plugin.
# (Several sessions may start at once: a copy is whole and read-only before it takes its name, so the first one in
# stays and the others drop theirs.)
place() {
  cache=${XDG_CACHE_HOME:-$HOME/.cache}/harness-plugin
  plugin=$cache/$(sum "$source")
  whole "$plugin" && return 0
  mkdir -p "$cache" && new=$(mktemp -d "$cache/new.XXXXXX") || return 1
  (cd "$source" && cp -R $parts "$new") && chmod -R a+rX "$new" && chmod a+x "$new"/path/* "$new"/githooks/* && chmod -R a-w "$new"
  if [ -d "$plugin" ] && ! whole "$plugin"; then
    chmod u+w "$plugin" && mv "$plugin" "$new.old" && drop "$new.old"
  fi
  [ -d "$plugin" ] || mv "$new" "$plugin"
  drop "$new" "$plugin/${new##*/}" # (the second: mv puts a folder inside one that has just appeared, as root)
  whole "$plugin"
}
drop() { for d; do [ -d "$d" ] && chmod -R u+w "$d" && rm -rf "$d"; done; }

if [ -z "$CLAUDE_ENV_FILE" ]; then
  echo "The harness's gates could NOT be turned on (no CLAUDE_ENV_FILE): run the check yourself before every push."
elif ! place 2>/dev/null; then
  echo "The harness's gates could NOT be turned on (no copy of them could be written in ${XDG_CACHE_HOME:-$HOME/.cache}): run the check yourself before every push."
else
  quoted=$(printf '%s' "$plugin" | sed "s/'/'\\\\''/g")
  # (git would skip a folder that is gone without a word)
  cat >>"$CLAUDE_ENV_FILE" <<EOF
export HARNESS_PLUGIN='$quoted'
if [ -f "\$HARNESS_PLUGIN/env.sh" ]; then . "\$HARNESS_PLUGIN/env.sh"; else echo "harness: \$HARNESS_PLUGIN is gone, the gates are OFF: start a new session" >&2; fi
EOF
fi
cat "$source/rules.md"
