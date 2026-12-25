# Shared by the hooks and path/harness. The caller sets `top`, the repository's top folder.

# A top-level key of harness.toml (a string, a number or a boolean); nothing when it is not there.
cfg() {
  [ -f "$top/harness.toml" ] || return 0
  awk -v key="$1" '
    { sub(/\r$/, "") }
    /^[ \t]*\[/ { exit }
    {
      sub(/^[ \t]+/, "")
      if (!match($0, "^" key "[ \t]*=[ \t]*")) next
      v = substr($0, RLENGTH + 1); q = substr(v, 1, 1)
      if (q == "\047") { v = substr(v, 2); sub(/\047.*/, "", v) }
      else if (q == "\"") {
        out = ""
        for (i = 2; i <= length(v); i++) {
          c = substr(v, i, 1)
          if (c == "\"") break
          if (c == "\\") c = substr(v, ++i, 1)
          out = out c
        }
        v = out
      }
      else sub(/[ \t]*(#.*)?$/, "", v)
      print v
      exit
    }' "$top/harness.toml"
}

opted() { [ "$(cfg version)" = 2 ]; }

# The project's own hooks folder: the one harness.toml names (hooks = ".husky"), which is there in a fresh clone or a
# new worktree before any install, else the one git would use without the plugin (husky's, a global one, .git/hooks).
own_hooks() {
  if named_hooks; then echo "$top/$(cfg hooks)"; else GIT_CONFIG_COUNT=0 git rev-parse --path-format=absolute --git-path hooks; fi
}
named_hooks() { opted && [ -n "$(cfg hooks)" ]; }

# Where a passing check is recorded, shared by the repository's worktrees.
stamps() { echo "$(git rev-parse --path-format=absolute --git-common-dir)/harness"; }

# What the gates are made of, and the name of a copy of them: its contents' sum, so that a changed copy shows.
parts='env.sh lib.sh githooks path .claude-plugin'
sum() { (LC_ALL=C && export LC_ALL && cd "$1" && cksum env.sh lib.sh githooks/* path/* .claude-plugin/plugin.json | cksum | tr ' ' -); }
whole() { [ -x "$1/githooks/pre-push" ] && [ -x "$1/githooks/commit-msg" ] && [ "$(sum "$1")" = "${1##*/}" ]; }
