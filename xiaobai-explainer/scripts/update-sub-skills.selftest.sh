#!/bin/bash
# Self-test for update-sub-skills.mjs. Run it after changing that script.
#
# It builds a throwaway git repository and a throwaway skill folder under the system
# temporary directory, copies the script there, and walks through every path the script
# can take: first check, first update, no-op update, a locally edited file, --force, a
# user's own file, an unreachable repository, and an unknown name. Each step prints what
# the local folder looks like afterwards, so read the output rather than only the exit
# codes. Nothing in the real skill is touched.
#
# Usage: bash scripts/update-sub-skills.selftest.sh
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
F="$(mktemp -d "${TMPDIR:-/tmp}/xiaobai-selftest.XXXXXX")"
trap 'rm -rf "$F"' EXIT
mkdir -p "$F/repo/skills/demo/scripts" "$F/skill/scripts" "$F/skill/sub-skills/demo" || exit 1
cp "$HERE/update-sub-skills.mjs" "$F/skill/scripts/" || { echo "SETUP FAILED: script copy"; exit 1; }
G() { git -C "$F/repo" -c user.name=t -c user.email=t@example.com "$@"; }
cd "$F/repo" || exit 1
git init -q -b main && echo MIT > LICENSE && printf '# demo\n\nversion 1\n' > skills/demo/SKILL.md && printf '#!/bin/sh\necho v1\n' > skills/demo/scripts/run.sh && chmod +x skills/demo/scripts/run.sh && git add -A && git commit -q -m v1 || { echo "SETUP FAILED: repo"; exit 1; }
cd "$F/skill" || exit 1
printf '{"demo": {"repo": "file://%s/repo", "ref": "main", "path": "skills/demo"}}\n' "$F" > sub-skills/sources.json
printf '# demo\n\nversion 0 (older)\n' > sub-skills/demo/SKILL.md; echo "my own notes" > sub-skills/demo/NOTES.md
U="node $F/skill/scripts/update-sub-skills.mjs"
show() { echo "   local now: [$(sed -n '3p' sub-skills/demo/SKILL.md 2>/dev/null)] files=[$(cd sub-skills/demo 2>/dev/null && find . -type f | sort | tr '\n' ' ')] run.sh executable: $(test -x sub-skills/demo/scripts/run.sh && echo yes || echo no)"; }
step() { echo; echo "##### $1 #####"; }
expect() { # expect <exit code> <actual>
  [ "$1" = "$2" ] && echo "   exit $2 (as expected)" || echo "   exit $2 (EXPECTED $1)  <-- look here"; }
step "1. first --check: offers an update, changes nothing (expect exit 1)"; $U --check; expect 1 $?
step "2. first real run: updates and records (expect exit 0, version 1, run.sh executable, NOTES.md kept)"; $U; expect 0 $?; show
step "3. run again: up to date without downloading (expect exit 0)"; $U; expect 0 $?
step "4a. local edit to a synced file, then a new upstream commit: skipped (expect exit 1, version 1 kept)"
echo "local edit" >> sub-skills/demo/SKILL.md
printf '# demo\n\nversion 2\n' > "$F/repo/skills/demo/SKILL.md"; rm "$F/repo/skills/demo/scripts/run.sh"; echo docs > "$F/repo/skills/demo/docs.md"; git -C "$F/repo" add -A; G commit -q -m v2
$U; expect 1 $?; show
step "4b. --force: overwrites the local edit and mirrors upstream (expect exit 0, version 2, run.sh gone, docs.md present)"; $U --force; expect 0 $?; show
step "5. an edit to the user's own file survives later updates (expect exit 0, NOTES.md still says: edited notes)"
echo "edited notes" > sub-skills/demo/NOTES.md; echo "more docs" >> "$F/repo/skills/demo/docs.md"; G commit -q -am v3
$U; expect 0 $?; show; echo "   NOTES.md: [$(cat sub-skills/demo/NOTES.md)]"
step "6. an unreachable repository: reported, nothing changed (expect exit 1)"
node -e 'const f=process.argv[1], j=JSON.parse(require("fs").readFileSync(f)); j.demo.repo="file:///nonexistent/nowhere.git"; require("fs").writeFileSync(f, JSON.stringify(j));' "$F/skill/sub-skills/sources.json"
$U; expect 1 $?; show
step "7. unknown name with --only (expect exit 2)"; $U --only nosuch; expect 2 $?
step "8. leftovers in sub-skills/ (expect: demo sources.json sources.lock.json)"; ls -A sub-skills | tr '\n' ' '; echo
step "9. a skill that is a whole repository (path \".\"): files land at the top, .git/ is not copied (expect exit 0)"
printf '{"demo": %s, "whole": {"repo": "file://%s/repo", "ref": "main", "path": "."}}\n' "$(node -e 'console.log(JSON.stringify(require(process.argv[1]).demo))' "$F/skill/sub-skills/sources.json")" "$F" > sub-skills/sources.json
$U --only whole; expect 0 $?
echo "   top of sub-skills/whole: $(ls -A sub-skills/whole | tr '\n' ' ')"
[ -e sub-skills/whole/.git ] && echo "   .git WAS COPIED  <-- look here" || echo "   no .git directory (as expected)"
[ -f sub-skills/whole/skills/demo/SKILL.md ] && echo "   skills/demo/SKILL.md present (as expected)" || echo "   skills/demo/SKILL.md MISSING  <-- look here"
