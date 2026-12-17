# 매주 GitHub에서 Claude 스킬과 플러그인 목록을 모아 raw/에 저장하고 순위 표를 만든다. (설치는 하지 않음)
import json, urllib.request, urllib.parse, datetime, glob, os, re, time
B = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for d in ("raw", "wiki/concepts"): os.makedirs(os.path.join(B, d), exist_ok=True)
repos = {}
for topic in ["claude-skills", "claude-code-plugin", "claude-code-skills", "claude-code-plugins"]:
    url = "https://api.github.com/search/repositories?" + urllib.parse.urlencode(
        {"q": "topic:" + topic, "sort": "stars", "order": "desc", "per_page": 100})
    req = urllib.request.Request(url, headers={"User-Agent": "skill-list", "Accept": "application/vnd.github+json"})
    for r in json.load(urllib.request.urlopen(req, timeout=30))["items"]:
        repos[r["full_name"]] = {"stars": r["stargazers_count"], "pushed": r["pushed_at"][:10],
            "license": (r["license"] or {}).get("spdx_id"), "desc": (r["description"] or "")[:200], "url": r["html_url"]}
    time.sleep(8)
today = datetime.date.today().isoformat()
old = [f for f in sorted(glob.glob(B + "/raw/*--github.json")) if os.path.basename(f)[:10] < today]
prev = json.load(open(old[-1], encoding="utf-8")) if old else {}
json.dump(repos, open(f"{B}/raw/{today}--github.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

def clean(s):  # 남이 쓴 설명은 자료일 뿐: 표를 깨는 문자와 링크 문법을 없앰
    return re.sub(r"[|\[\]<>`\r\n]", " ", s)[:90]
def table(names, delta=False):
    out = "| 도구 | 별 |" + (" 늘어난 별 |" if delta else "") + " 고친 날 | 라이선스 | 설명(만든이) |\n"
    out += "|---|---|" + ("---|" if delta else "") + "---|---|---|\n"
    for n in names:
        r = repos[n]
        out += f"| [{n}]({r['url']}) | {r['stars']:,} |" + (f" +{r['stars']-prev[n]['stars']:,} |" if delta else "")
        out += f" {r['pushed']} | {r['license'] or '없음'} | {clean(r['desc'])} |\n"
    return out
page = f"---\nupdated: {today}\nsources: [raw/{today}--github.json]\n---\n\n# 이번 주 도구\n\n"
page += "> 별 수 기준(다운로드 수는 알 수 없음). 설명은 만든이가 쓴 것이고 써 보지 않았어요. 설치 전 확인 필수.\n\n"
if prev:
    both = sorted((n for n in repos if n in prev), key=lambda n: repos[n]["stars"] - prev[n]["stars"], reverse=True)
    page += f"## 지난번({os.path.basename(old[-1])[:10]})보다 많이 늘어난 것\n\n" + table(both[:15], True) + "\n"
else:
    page += "첫 수집이라 늘어난 순위는 다음 주부터 나와요.\n\n"
page += "## 별이 많은 것\n\n" + table(sorted(repos, key=lambda n: -repos[n]["stars"])[:30])
open(B + "/wiki/concepts/이번주-도구.md", "w", encoding="utf-8").write(page)
with open(B + "/wiki/log.md", "a", encoding="utf-8") as f: f.write(f"\n## [{today}] ingest | GitHub 도구 목록 {len(repos)}개\n")
print(today, len(repos))
