# How to see whether AI actually uses your site (give this link to your AI agent to set it up)

Web analytics was built to count browsers. AI assistants mostly are not browsers, and a growing share of
"browsers" are not people. So the usual dashboard gets both halves wrong: it misses the assistants and counts the bots.

This page shows what we count instead, and a script that produces the same report from an ordinary access log.
It is in use on [TatSeek](https://tatseek.com/), a tattoo catalogue, and the numbers below come from there.

**In a hurry?** Run [the script](#try-it-on-your-own-log) on yesterday's log. It takes a minute.

> **Adapted for AI agents.** Want your own assistant to set this up? Give it the link to this repository, or straight to its
> instructions, [AGENTS.md](AGENTS.md): `https://raw.githubusercontent.com/tatseek-tattoo/measure-ai-traffic/main/AGENTS.md`
>
> It holds the steps, the code, test cases for any language and a done-when list, and tells the agent to ask you before touching a live site.

## The problem with the usual dashboard

One week on our site, 17–23 December 2026, in Google Analytics 4:

| Channel | Sessions | Engaged |
|---|---|---|
| Direct | 18,621 | 7.7 % |
| AI Assistant | 132 | 42 % |
| Organic Social | 95 | 37 % |
| Referral | 91 | 40 % |
| Organic Search | 67 | 63 % |

97 % of the sessions are "Direct", with an average engagement of zero seconds. Most of them look like scripted browsers
on proxy networks in several countries. Our own counter recorded about 1,270 visits in the same week.

What goes wrong, and in which direction:

| What happens | Effect on the report |
|---|---|
| GA4 drops *known* bots by name. A scripted Chrome that calls itself Chrome stays in. | Too many "people" |
| Assistants fetch your page without running JavaScript, so the tag never fires. | AI reads are invisible |
| Visitors who refuse analytics cookies, or block the tag, are missing or only modelled. | Too few people |
| Some apps strip the referrer, so a click from an AI answer looks like "Direct". | AI visits are undercounted |
| A search crawler, a training crawler and a live fetch for a person all look like "a bot". | You can't tell being read from being used |

GA4 is not useless here. Its channel rows are far more believable than its total. But it can't answer
"does ChatGPT use my pages", because that never happens in a browser.

## Count four things, not one

AI companies send different agents for different jobs, and name them. That gives four separate signals:

| Signal | What it means | How you see it |
|---|---|---|
| **Training** | A copy may go into a future model | `GPTBot`, `ClaudeBot`, `CCBot`, `meta-externalagent` |
| **Search indexing** | You can be found by the assistant's search | `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Googlebot`, `bingbot` |
| **Answer fetch** | Someone asked a question, and the assistant opened your page to answer it | `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `DuckAssistBot`, `MistralAI-User` |
| **Person sent** | Someone read the answer and clicked through to you | A normal browser with an AI referrer, or `utm_source=chatgpt.com` in the URL |

They form a ladder: *crawled → indexed → used in answers → sends people*. For each AI system, note the highest step it
has reached in the last 30 days. That one column says more than any traffic graph.

![AI systems by stage: answer fetches, people sent, search index and training counts](images/stats-ladder.jpg)
*TatSeek's own stats page: the 30 days to 24 December 2026.*

## Why the split matters: our 30 days

To 24 December 2026, about 9,600 item pages, a site less than four months old. The counter was paused on 4–7 December, so these are slightly low:

| System | Search indexing | Answer fetches | People sent |
|---|---|---|---|
| Google | 108,475 | not visible | 10 (Gemini) |
| Claude | 62,412 | 19 | 0 |
| Perplexity | 48,287 | 0 | 14 |
| ChatGPT | 26,386 | 3,804 | **1,738** |
| Bing / Copilot | 17,237 | not visible | 0 |

**Being crawled a lot does not mean being used.** Perplexity indexed us almost twice as heavily as ChatGPT and sent 14 people.
With a single "AI traffic" number we would have drawn the opposite conclusion.

"Not visible" is a real limit: Google and Microsoft answer from their own index, so nothing reaches your log. Use their reports:

- Google Search Console → *Generative AI features*: clicks and impressions from AI Overviews and AI Mode.
- Bing Webmaster Tools → *AI Performance*: citations in Copilot.

## Two lists worth more than the totals

- **Pages opened while answering someone.** This is the content that works as a source. A quarter of ours are the
  home page. Our guess: the assistant is checking what the site is, not looking for one item.
- **Pages where people from AI answers landed.** Compare the two. Pages that are fetched often but never clicked
  may be answering the question completely. That can be fine, but know which ones they are.

A third number is worth having if you run a catalogue: **coverage**, the share of your pages an AI or search agent has reached
at least once. One crawler opening 5 pages 500 times and 500 pages once give the same request count.

## Keep people and agents on separate scales

![Two bar charts side by side: people per day and AI agent requests per day](images/stats-people-vs-agents.jpg)
*TatSeek's own stats page: visits and agent requests per day, 24 November to 24 December 2026. The gap on 4–7 December is ours: the counter
was paused during a server incident. The last bar is an unfinished day.*

For us it is roughly 220 visits by people and 25,000 agent requests on a typical day. On a shared axis the people disappear;
in a shared total they are a rounding error.

## Why it is built this way

| Decision | Why | What we gave up |
|---|---|---|
| **Four roles, not "AI traffic"** | Vendors run separate agents for separate jobs. One total hid that the busiest crawler sent us almost nobody | A single simple number |
| **Stage by the highest step reached** | It answers "is this system using us?" at a glance, and a crawler's burst can't inflate it | Detail: one visit and a thousand give the same stage, so keep the counts beside it |
| **Agents counted on the server, people in the page** | Agents mostly don't run JavaScript; people mostly get cached pages the server never sees. Neither place sees both | Two counters to keep in step |
| **Both referrer and `utm_source`** | ChatGPT adds `utm_source` to links, and some apps strip the referrer. Either alone loses visits | A shared link that keeps its `utm_source` is counted too |
| **Five-minute window** | Retries and preloading would look like interest. Five minutes removes them and still counts a real return | It is a judgement call, not a standard |
| **Names first, IP check optional** | Names work on any host. The IP check needs real visitor IPs, which many logs behind a CDN don't have | Impostors, until you switch the check on |
| **Daily totals, no visitor records** | The question is about systems and pages, not individuals. Nothing personal to leak, and the data stays tiny | No journeys, no returning visitors |
| **Rolling full days** | Part of a week compared with a whole one always looks like a fall | Today has to be shown separately |
| **A log script before a dashboard** | You learn whether there is anything to watch before building something to watch it | It isn't live |
| **Test cases in a plain JSON file** | The rules matter more than the language. Anyone, or any agent, can port them and prove the port is right | One more file to keep current |

## Try it on your own log

[`tools/ai_log_report.py`](tools/ai_log_report.py) reads Apache or nginx logs in the common "combined" format.
One file, Python 3.8+, nothing to install. It sends nothing anywhere, and the report contains no IP addresses.

```sh
python3 ai_log_report.py access.log
python3 ai_log_report.py access.log.*.gz access.log --urls urls.txt --verify
```

```
AI system         answers   people   search    train  stage
ChatGPT               412      187    3,020       41  4 sends people
Claude                  6        0    5,118        0  3 used in answers
Perplexity              0        0    2,204        0  2 indexed for search
```

*(Made-up numbers, to show the layout.)*

- `--urls` takes a list of your page URLs and adds coverage.
- `--verify` downloads the IP lists that OpenAI and Perplexity publish and drops requests that only borrow their name.
- `--json` gives output for a cron job or a chart.

What it counts, so you can argue with it: successful `GET` requests for pages; the same visitor on the same page within
five minutes is one event; anything that calls itself a bot is never a person, whatever its referrer says.
The rules are two short tables at the top of the file, and there are [tests](tools/test_ai_log_report.py).

## If you want it live on your site

A log report is enough to start. For a live page you need two counters.

**1. Agents, on the server.** Match the user agent when the page is built and add one to `day | system | role`.
A few hundred bytes per day; no request log needed.

**2. People, from the page.** A few lines of JavaScript, because a cached page never reaches your server code:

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

On the server, compare `ref` and `utm` with a list of assistant domains, add one to a daily number, return an empty image.
Ours sets no cookie and stores no IP address, only daily totals and a short-lived hash to ignore repeats.
**What you can measure depends on what you can reach.** With a log or the site's code you get both halves. On Shopify and most site builders you
get people but not agent reads, because those never reach anything you control. [AGENTS.md](AGENTS.md) has the table. A partial report is still
useful, as long as it says "not measured" instead of zero.

Whether you need consent for that depends on where you are, so check rather than take our word.

A complete small version, with storage and the report, is in [`tools/live_counter.mjs`](tools/live_counter.mjs). To port it, run your
version against [`tools/test-vectors.json`](tools/test-vectors.json): requests with the expected answer for each.

## Mistakes we made

- **Counted crawlers twice.** Some run JavaScript, so they hit both the server counter and the page counter. Exclude them from one.
- **Called visits "people".** One person opening three pages is three visits. Decide which one the label promises.
- **Used "this week" and "this month".** Every Monday looked like a collapse. Rolling 7 and 30 full days, ending yesterday, fixed it.
- **Compared with a broken week.** After an outage the next period looks like a triumph. Mark outages on the chart.
- **Read a crawler's burst as growth.** One crawler made 91,000 requests in a day walking filter combinations. Requests are not reach.
- **Copied outside numbers by hand without a date.** If a figure doesn't update itself, print the day it was taken next to it.

## What this still can't tell you

- **A name is a claim.** Anyone can send `ChatGPT-User`. `--verify` catches that for vendors with published IP lists, and only if your log
  has the visitor's real IP. Behind a CDN, restore it first.
- **Scripted browsers get past us too.** One that hides `webdriver` and copies a real user agent looks like a person. Our count and GA4's
  skip nearly the same named bots, yet differ about fifteen-fold, and we can't fully explain the gap. Treat ours as a better
  estimate, not the truth.
- **Caches hide reads.** A page served by a CDN never reaches your server log. If you cache pages for crawlers, their numbers
  will fall that day without anything having changed. Use the CDN's own report for those.
- **Some assistants don't identify themselves,** and some apps drop the referrer. Zero from a system means "not seen", not "not used".
- **A fetch is not a citation.** The assistant opened the page; whether it quoted you is visible only in the vendor reports above.

## Where to start

1. Run the script on a week of logs. Look at the *stage* column first.
2. Open the list of pages used in answers. Improve those before writing new ones.
3. Pick one number to watch. Ours is people sent by AI answers over the last 7 full days.
4. Check the agent names against the vendors' documentation every few months:
   [OpenAI](https://developers.openai.com/api/docs/bots), [Perplexity](https://docs.perplexity.ai/guides/bots),
   [Google](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers).

## What is in this repository

| File | What it is |
|---|---|
| [AGENTS.md](AGENTS.md) | The same task written for an AI agent: steps, rules, a done-when list |
| [tools/ai_log_report.py](tools/ai_log_report.py) | Report from an access log |
| [tools/live_counter.mjs](tools/live_counter.mjs) | Live counter to use or port |
| [tools/test-vectors.json](tools/test-vectors.json) | Requests with the expected answer, for any language |

Run the tests: `python3 -m unittest tools/test_ai_log_report.py` and `node --test tools/test_live_counter.mjs`.

Found a new agent name, or a rule that miscounts? Open an issue with the user agent string. Please leave IP addresses out.

---

*Written by the TatSeek team with Claude, December 2026. The numbers come from our live site; the code is a clean rewrite for reuse, checked by its own tests. MIT licence.*
