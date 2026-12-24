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

## Before you start: access

This link gives you a method, not access. You need the site's code, its log, its CDN panel or a connected tool.
Without them, prepare the change and the steps for the owner, and say clearly that nothing has been installed.

## Step 1. Find out, then choose

Look these up in the project first. Ask the owner only what you can't find.

- What builds the pages: WordPress, a Node or Python app, a static host?
- Can you read an access log? Is it in "combined" format?
- Is there a CDN in front? Then the log may hold the CDN's IP, and cached pages never reach the server.
- Where may small counters be stored?

The kind of business doesn't matter: a shop, a blog and a catalogue are measured the same way. What you can reach does.

| What you can reach | People sent | Agent reads | How |
|---|---|---|---|
| **Server with its access log** | Yes, except pages served from a cache | Yes, except pages served from a cache | Path A today, Path B for a live page |
| **Application code** (WordPress and WooCommerce, OpenCart, Magento, Laravel, Django, Rails, Node) | Yes | Yes, except pages served from a cache | Path B |
| **CDN or edge functions only** (a Worker in front of a static site) | Yes, with a small store for the numbers | Yes, cached pages too, if the function runs before the cache | Path B inside the function |
| **Theme or custom-code box only** (Shopify and most site builders) | Yes, if the page may call a small `/count` endpoint you host elsewhere | **No.** Only from the platform's or CDN's own bot report, if there is one | Beacon only |
| **Analytics account only** | Roughly: its AI channel or referrers | **No** | Read that report, build nothing |

Then:

- **Say what is missing.** If a column is "No", the owner gets a partial report. Call it partial, in the report itself. Show "not measured", never 0.
- Do Path A first whenever a log is readable. It changes nothing on the site and answers today.
- Cache in front of the site? Path B's beacon still counts people. For agents, add the CDN's own bot report beside your numbers.
- Platforms change what they allow. Check the current documentation before promising anything on a hosted platform.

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

Data, per day. Pick one time zone and name it in the report; `live_counter.mjs` takes `timeZone`, UTC by default. The log script uses the log's own zone, so don't compare the two day by day:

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
5. **Storage.** Several processes must not overwrite each other. `live_counter.mjs` collects in memory and adds to its file under a lock, which is
   enough for one machine. PHP, serverless and several machines: use a database increment (`n = n + 1`), never read, add and write back.
   Keep about 400 days, cap the page lists, and cap the memory for repeats.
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
plus one route. If the site has a Content-Security-Policy, give the script the
page's nonce or move it to a file, and allow the `/count` host in `img-src`. Then look in the browser console: a blocked beacon fails silently.

## Rules that are easy to get wrong

| Do | Because |
|---|---|
| Match the agent before the generic "bot" check | Otherwise `ChatGPT-User` becomes just another bot |
| Compare hosts whole: `host == known` or ends with `"." + known` | `you.com` is a substring of `thankyou.com` |
| Read `utm_source` as well as the referrer | Some apps strip the referrer |
| Count a bot with an AI referrer as a bot | Referrers are easy to forge |
| Treat `p`, `ref` and `utm` as hostile input: clean, cap, escape on output | Anyone can call `/count` |
| Rate-limit `/count`, and expect junk in it | A script can invent visits and paths |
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
- [ ] two requests at the same moment both count;
- [ ] no IP address or full referrer is stored;
- [ ] test events are removed from the real counts;
- [ ] you told the owner what is measured and what is not on their platform, what was changed, how to undo it, and the limits below.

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
