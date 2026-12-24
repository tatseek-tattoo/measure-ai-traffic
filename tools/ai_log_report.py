#!/usr/bin/env python3
"""Who reads your site for AI, and who sends you people. Reads an ordinary access log.

    python3 ai_log_report.py access.log
    python3 ai_log_report.py access.log.1.gz access.log --urls urls.txt --verify
    zcat *.gz | python3 ai_log_report.py -

Input:  Apache / nginx "combined" log lines (the default on most hosts).
Output: per AI system - pages fetched while answering someone, people sent, search indexing, training;
        then the pages used in answers, the pages people landed on and, with --urls, crawl coverage.

--urls FILE   one URL or path per line (for example, taken from your sitemap): how many were reached at least once
--verify      download the IP lists OpenAI and Perplexity publish and drop requests that only claim to be them.
              Needs the visitor's real IP in the log, not your CDN's.
--json        machine-readable output

Python 3.8+, standard library only. Nothing is sent anywhere; --verify only downloads the lists.
The report contains no IP addresses. MIT licence.
"""
import argparse, collections, datetime, gzip, ipaddress, json, re, sys, urllib.request
from urllib.parse import parse_qs, urlsplit

# (token in the user agent, system, role). First match wins. Check the vendors' docs now and then: names change.
AGENTS = [
    ("ChatGPT-User", "ChatGPT", "answer"), ("OAI-SearchBot", "ChatGPT", "search"), ("GPTBot", "ChatGPT", "train"),
    ("Claude-User", "Claude", "answer"), ("Claude-SearchBot", "Claude", "search"), ("ClaudeBot", "Claude", "train"),
    ("Perplexity-User", "Perplexity", "answer"), ("PerplexityBot", "Perplexity", "search"),
    ("MistralAI-User", "Mistral", "answer"),
    ("DuckAssistBot", "DuckDuckGo", "answer"), ("DuckDuckBot", "DuckDuckGo", "search"),
    ("meta-externalfetcher", "Meta AI", "answer"), ("meta-externalagent", "Meta AI", "train"),
    ("Googlebot", "Google", "search"), ("bingbot", "Bing / Copilot", "search"),
    ("Applebot", "Apple", "search"), ("Amazonbot", "Amazon", "search"),
    ("CCBot", "Common Crawl", "train"), ("Bytespider", "ByteDance", "train"),
]
# Host of the referrer (or of utm_source) -> system. Matched as a whole host or its subdomain, never as a substring:
# "you.com" as a substring would also match "thankyou.com".
REFERRERS = {
    "chatgpt.com": "ChatGPT", "chat.openai.com": "ChatGPT", "claude.ai": "Claude", "perplexity.ai": "Perplexity",
    "gemini.google.com": "Google", "copilot.microsoft.com": "Bing / Copilot", "chat.mistral.ai": "Mistral",
    "meta.ai": "Meta AI", "chat.deepseek.com": "DeepSeek", "grok.com": "Grok", "kimi.com": "Kimi",
    "chat.qwen.ai": "Qwen", "doubao.com": "ByteDance", "you.com": "You.com",
}
# Anything here is not a person, whichever page it opens.
BOT = re.compile(r"bot|crawl|spider|slurp|headless|lighthouse|python|curl/|wget|go-http|node-fetch|okhttp|java/|axios|"
                 r"facebookexternalhit|meta-external|meta-webindexer|(?:chatgpt|claude|perplexity|mistralai)-user", re.I)
STATIC = re.compile(r"\.(?:css|js|mjs|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|mp4|webm|pdf|zip)$", re.I)
LINE = re.compile(r'(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) \S+ "((?:[^"\\]|\\.)*)" "((?:[^"\\]|\\.)*)"')
IP_LISTS = {
    "ChatGPT-User": "https://openai.com/chatgpt-user.json", "OAI-SearchBot": "https://openai.com/searchbot.json",
    "GPTBot": "https://openai.com/gptbot.json",
    "Perplexity-User": "https://www.perplexity.com/perplexity-user.json",
    "PerplexityBot": "https://www.perplexity.com/perplexitybot.json",
}
ROLES = ("answer", "people", "search", "train")
STAGE = {"people": "4 sends people", "answer": "3 used in answers", "search": "2 indexed for search", "train": "1 crawled"}
WINDOW = 300  # the same visitor on the same page within 5 minutes is one event


def classify_agent(ua):
    low = ua.lower()
    for token, system, role in AGENTS:
        if token.lower() in low:
            return token, system, role
    return None


def referrer_system(referrer, url):
    """The assistant that sent this person, from the referrer or from utm_source in the landing URL."""
    hosts = [urlsplit(referrer).hostname or ""] if "://" in referrer else []
    hosts += [v.lower() for v in parse_qs(urlsplit(url).query).get("utm_source", [])]
    for host in hosts:
        for known, system in REFERRERS.items():
            if host == known or host.endswith("." + known):
                return system
    return None


def path_of(url):
    return urlsplit(url).path or "/"


def load_ip_lists():
    lists = {}
    for token, url in IP_LISTS.items():
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ai-log-report)"})
        with urllib.request.urlopen(request, timeout=20) as r:
            rows = json.load(r)["prefixes"]
        lists[token] = [ipaddress.ip_network(p.get("ipv4Prefix") or p.get("ipv6Prefix"), strict=False) for p in rows]
    return lists


def ip_ok(ip, networks):
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(address.version == n.version and address in n for n in networks)


def lines_of(files):
    for name in files:
        if name == "-":
            yield from sys.stdin
            continue
        opener = gzip.open if name.endswith(".gz") else open
        with opener(name, "rt", encoding="utf-8", errors="replace") as f:
            yield from f


def analyse(lines, ip_lists=None):
    count = collections.defaultdict(collections.Counter)
    answer_pages, landing_pages = collections.Counter(), collections.Counter()
    reached, last, days = set(), {}, set()
    skipped = fake = 0
    for line in lines:
        m = LINE.search(line)
        if not m:
            skipped += bool(line.strip())
            continue
        ip, when, method, url, status, referrer, ua = m.groups()
        path = path_of(url)
        # Errors are not reads; images and scripts are not pages.
        if method != "GET" or not (status[0] == "2" or status == "304") or STATIC.search(path):
            continue
        t = datetime.datetime.strptime(when, "%d/%b/%Y:%H:%M:%S %z")
        days.add(t.date())
        agent = classify_agent(ua)
        if agent:
            token, system, role = agent
            if ip_lists and token in ip_lists and not ip_ok(ip, ip_lists[token]):
                fake += 1
                continue
            reached.add(path)
        elif BOT.search(ua) or ua in ("", "-"):
            continue
        else:
            system, role = referrer_system(referrer, url), "people"
            if not system:
                continue
        key, stamp = (ip, ua, path, role), t.timestamp()
        if key in last and stamp - last[key] < WINDOW:
            continue
        last[key] = stamp
        count[system][role] += 1
        if role == "answer":
            answer_pages[path] += 1
        elif role == "people":
            landing_pages[path] += 1
    return {"days": len(days), "from": str(min(days)) if days else None, "to": str(max(days)) if days else None,
            "systems": {s: {r: c[r] for r in ROLES} for s, c in count.items()},
            "answer_pages": answer_pages.most_common(15), "landing_pages": landing_pages.most_common(15),
            "reached": reached, "unreadable_lines": skipped, "failed_ip_check": fake}


def stage(roles):
    return next(STAGE[r] for r in ("people", "answer", "search", "train") if roles[r])


def show(report):
    print(f"{report['from']} to {report['to']} ({report['days']} days with traffic)\n")
    print(f"{'AI system':<16}{'answers':>9}{'people':>9}{'search':>9}{'train':>9}  stage")
    order = sorted(report["systems"].items(), key=lambda x: [-x[1][r] for r in ("people", "answer", "search", "train")])
    for name, roles in order:
        print(f"{name:<16}" + "".join(f"{roles[r]:>9,}" for r in ROLES) + f"  {stage(roles)}")
    for title, key in (("Pages opened while answering someone", "answer_pages"),
                       ("Where people from AI answers landed", "landing_pages")):
        if report[key]:
            print(f"\n{title}")
            for path, n in report[key]:
                print(f"{n:>7,}  {path}")
    if "coverage" in report:
        c = report["coverage"]
        print(f"\nReached by a named AI or search agent at least once: {c['reached']:,} of {c['total']:,} URLs")
    if report["failed_ip_check"]:
        print(f"\nDropped, name did not match the published IP list: {report['failed_ip_check']:,}")
    if report["unreadable_lines"]:
        print(f"\nLines not in combined format, skipped: {report['unreadable_lines']:,}")


def main():
    p = argparse.ArgumentParser(description="AI systems in your access log: who reads, who uses, who sends people.")
    p.add_argument("logs", nargs="+", help="log files, .gz is fine, - for stdin")
    p.add_argument("--urls"), p.add_argument("--verify", action="store_true"), p.add_argument("--json", action="store_true")
    a = p.parse_args()
    report = analyse(lines_of(a.logs), load_ip_lists() if a.verify else None)
    if a.urls:
        with open(a.urls, encoding="utf-8") as f:
            wanted = {path_of(x.strip()) for x in f if x.strip()}
        report["coverage"] = {"reached": len(wanted & report["reached"]), "total": len(wanted)}
    del report["reached"]
    print(json.dumps(report, indent=2)) if a.json else show(report)


if __name__ == "__main__":
    main()
