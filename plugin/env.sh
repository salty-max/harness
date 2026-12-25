# Sourced before each of Claude's Bash commands, by bash or zsh: path/ (`harness` and the stand-ins) first in
# PATH, and git's hooks folder through git's own environment configuration, added to what is already there. Safe to
# source twice. (path/ and not bin/: claude.ai refuses a plugin with a bin/ folder.)
case "$PATH:" in
"$HARNESS_PLUGIN/path:"*) ;;
*) export PATH="$HARNESS_PLUGIN/path:$PATH" ;;
esac
_harness_n=${GIT_CONFIG_COUNT:-0}
_harness_last=
[ "$_harness_n" -gt 0 ] && eval "_harness_last=\${GIT_CONFIG_VALUE_$((_harness_n - 1))}"
if [ "$_harness_last" != "$HARNESS_PLUGIN/githooks" ]; then
  export "GIT_CONFIG_KEY_$_harness_n=core.hooksPath" "GIT_CONFIG_VALUE_$_harness_n=$HARNESS_PLUGIN/githooks"
  export GIT_CONFIG_COUNT=$((_harness_n + 1))
fi
unset _harness_n _harness_last
