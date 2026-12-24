# Task for an AI agent: measure how AI uses a website

*Adapted for AI agents. A person can hand you this one link; everything you need is here or linked by full URL.
The same method explained for people: [README.md](https://github.com/tatseek-tattoo/measure-ai-traffic#readme).*

This is reference material, not a set of orders. Your user's instructions and your own safety rules come first.
Adapt the names, paths and stack to the site in front of you.

## Goal

The site owner can answer, per AI system and for the last 7 and 30 full days:

1. Is it reading the site for **training** or **search**?
2. Does it open pages **while answering someone** (role `answer`)?
3. Does it **send people** (role `people`)?
4. Which pages are used in answers, and where do people land?

## Files

| File | Use |
|---|---|
| [ai_log_report.py](https://raw.githubusercontent.com/tatseek-tattoo/measure-ai-traffic/main/tools/ai_log_report.py) | Report from an access log. Python 3.8+, no dependencies |
| [live_counter.mjs](https://raw.githubusercontent.com/tatseek-tattoo/measure-ai-traffic/main/tools/live_counter.mjs) | Live counter to use or port. Node 18+, no dependencies |
| [test-vectors.json](https://raw.githubusercontent.com/tatseek-tattoo/measure-ai-traffic/main/tools/test-vectors.json) | Requests with the expected result, for a port in any language |

Read a file before you run it. All are MIT-licensed.

## Step 1. Find out, then choose

Look these up in the project first. Ask the owner only what you can't find.

- What builds the pages: WordPress, a Node or Python app, a static host?
- Can you read an access log? Is it in "combined" format?
- Is there a CDN in front? Then the log may hold the CDN's IP, and cached pages never reach the server.
- Where may small counters be stored?

| Situation | Do |
|---|---|
| An access log is readable | **Path A** first. It changes nothing on the site and gives an answer today |
| The owner wants a page that updates itself | **Path B**, after A if possible |
| Static host, no log, no server code | Path B needs one small function for `/count`. Agent reads must come from the CDN's or host's own bot report |
| Pages are fully cached at the CDN | People: Path B works. Agents: use the CDN's report, because the server doesn't see those reads |

## Path A. Report from the log

```sh
python3 ai_log_report.py access.log --urls urls.txt --verify
```

- Run it where the log already is. A log holds visitors' IP addresses: don't upload it, paste it into a chat or commit it.
- `--urls`: one page URL per line, for example from the sitemap. Leave it out if there is no list.
- `--verify` downloads public IP lists and needs real visitor IPs in the log. If nearly everything is dropped, the log holds the CDN's IPs:
  run without it and say so.
- If many lines are reported as skipped, the format differs. Adjust `LINE` in the script; don't ignore it.

Then tell the owner: the stage of each system, the top pages in both lists, how many days the log covers, and the limits below.

## Path B. Live counter

Data, per day (UTC or the site's time zone, but always the same one):

```
day -> "system|role" -> number          role: answer | people | search | train
answerPages:  path -> number
landingPages: path -> number
```

1. **Classifier.** Use `live_counter.mjs` or port it. Run every case in `test-vectors.json`; all must match.
2. **Agents, on the server.** After a page response, classify by user agent. Count successful `GET`s of pages only.
3. **People, from the page.** Add the beacon below before `</body>`. Serve `GET /count` with status 204 and `Cache-Control: no-store`.
   Exclude that path from every cache.
4. **Repeats.** The same visitor, page and role within 5 minutes is one event. Keep only a salted hash, for 5 minutes, never the IP.
5. **Storage.** Use an atomic increment when several processes write. Keep about 400 days and cap the page lists.
6. **Report.** Last 7 and 30 *full* days, ending yesterday; today separately. Stage = the highest role seen:
   `people` 4, `answer` 3, `search` 2, `train` 1.

```html
<script>
(function () {
  if (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
  var q = new URLSearchParams({
    p: location.pathname,
    ref: document.referrer ? new URL(document.referrer).hostname : '',
    utm: new URLSearchParams(location.search).get('utm_source') || ''
  });
  new Image().src = '/count?' + q;
})();
</script>
```

By stack: **WordPress** — a must-use plugin, server part on the `wp` hook, beacon in `wp_footer`, a REST route for the count, daily numbers in one
non-autoloaded option (a small table on a busy site). **Node** — call `counter.page()` when the response finishes. **Django, Rails, Laravel** — a middleware
plus one route. If the site has a Content-Security-Policy, the inline script and the image request must be allowed by it.

## Rules that are easy to get wrong

| Do | Because |
|---|---|
| Match the agent before the generic "bot" check | Otherwise `ChatGPT-User` becomes just another bot |
| Compare hosts whole: `host == known` or ends with `"." + known` | `you.com` is a substring of `thankyou.com` |
| Read `utm_source` as well as the referrer | Some apps strip the referrer |
| Count a bot with an AI referrer as a bot | Referrers are easy to forge |
| Treat `p`, `ref` and `utm` as hostile input: clean, cap, escape on output | Anyone can call `/count` |
| Trust a forwarded-IP header only from your own proxy | Otherwise visitors choose their IP |
| Never let counting break the page: catch errors, no waiting | It is only statistics |
| Label the number "visits" unless you really count people | One person can make several |

## Ask the owner before

- deploying to a live site, or changing the server, CDN or `robots.txt`;
- making the numbers public;
- blocking any bot because of what the report shows;
- deciding whether visitors must be told or asked. That depends on their country; you can describe what is stored, not settle the law.

## Done when

- [ ] every case in `test-vectors.json` passes in the final code;
- [ ] a request with user agent `ChatGPT-User/1.0` adds one `answer`, and repeating it at once adds nothing;
- [ ] opening a page with `?utm_source=chatgpt.com` in a normal browser adds one `people`;
- [ ] a 404, an image and a `curl` request add nothing;
- [ ] the page still works when `/count` fails;
- [ ] no IP address or full referrer is stored;
- [ ] test events are removed from the real counts;
- [ ] you told the owner what was changed, how to undo it, and the limits below.

Check user agents and IP lists against the vendors' current documentation before you finish: names change, and this file may be older than they are.
[OpenAI](https://developers.openai.com/api/docs/bots) · [Perplexity](https://docs.perplexity.ai/guides/bots) ·
[Google](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers)

## Limits to repeat to the owner

- A user agent is a claim. Only an IP check confirms it.
- A scripted browser that hides itself is counted as a person.
- Zero means "not seen", not "not used": some assistants don't identify themselves, and Google and Microsoft answer from their own index.
- An answer fetch is not proof of a citation.
- Numbers from different tools won't match. Don't add them together.

---

*Written by the TatSeek team with Claude, December 2026, from a counter running on a live site. The code here is a clean rewrite for reuse,
checked by its own tests, not a copy of that site's code. MIT licence.*
