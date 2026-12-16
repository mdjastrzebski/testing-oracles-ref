#!/bin/bash
# Posts a report as a comment on a pull request, or updates the one it posted
# before, so a pull request has one such comment.
#
#   pr-comment.sh report.md <pull request number> <commit> <url of the run>
#
# Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

report=$1 pr=$2 commit=$3 run=$4
marker='<!-- e2e-report -->'
body=$(mktemp)

# GitHub takes 65,536 characters. A longer report loses its folded parts first.
{
  echo "$marker"
  if [ "$(wc -c < "$report")" -gt 60000 ]; then
    awk '/^<details>/ { folded = 1 } !folded { size += length($0) + 1; if (size > 60000) exit; print } /^<\/details>/ { folded = 0 }' "$report"
    printf '\n**This report is cut short.** The [summary of the run](%s) has all of it.\n' "$run"
  else
    cat "$report"
  fi
  printf '\n<sub>Commit %s · [run](%s)</sub>\n' "$commit" "$run"
} > "$body"

comments="repos/$GITHUB_REPOSITORY/issues/$pr/comments"
# --paginate runs the filter on each page, so there can be a line for each.
ids=$(gh api --paginate "$comments" --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id")
id=${ids%%$'\n'*}
if [ -n "$id" ]; then
  gh api --method PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -F "body=@$body" --jq .html_url
else
  gh api --method POST "$comments" -F "body=@$body" --jq .html_url
fi
