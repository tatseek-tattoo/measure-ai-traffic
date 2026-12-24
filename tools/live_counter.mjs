// Live counter: AI agents (server side) + people sent by AI answers (page beacon). Node 18+, no dependencies.
// A reference to read and port. One process, one JSON file; with several processes use a database increment instead.
//
//   const counter = createCounter({ file: './ai-counts.json' });
//   counter.page({ method, url, status, userAgent, ip });     // after each response your server builds
//   counter.beacon({ query, userAgent, ip });                 // GET /count, sent by the page; reply 204
//   counter.report(30);                                       // last 30 full days, ending yesterday (UTC)
//
// MIT licence.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export const AGENTS = [ // first match wins
  ['ChatGPT-User', 'ChatGPT', 'answer'], ['OAI-SearchBot', 'ChatGPT', 'search'], ['GPTBot', 'ChatGPT', 'train'],
  ['Claude-User', 'Claude', 'answer'], ['Claude-SearchBot', 'Claude', 'search'], ['ClaudeBot', 'Claude', 'train'],
  ['Perplexity-User', 'Perplexity', 'answer'], ['PerplexityBot', 'Perplexity', 'search'],
  ['MistralAI-User', 'Mistral', 'answer'], ['DuckAssistBot', 'DuckDuckGo', 'answer'], ['DuckDuckBot', 'DuckDuckGo', 'search'],
  ['meta-externalfetcher', 'Meta AI', 'answer'], ['meta-externalagent', 'Meta AI', 'train'],
  ['Googlebot', 'Google', 'search'], ['bingbot', 'Bing / Copilot', 'search'], ['Applebot', 'Apple', 'search'],
  ['Amazonbot', 'Amazon', 'search'], ['CCBot', 'Common Crawl', 'train'], ['Bytespider', 'ByteDance', 'train'],
];
export const REFERRERS = {
  'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT', 'claude.ai': 'Claude', 'perplexity.ai': 'Perplexity',
  'gemini.google.com': 'Google', 'copilot.microsoft.com': 'Bing / Copilot', 'chat.mistral.ai': 'Mistral',
  'meta.ai': 'Meta AI', 'chat.deepseek.com': 'DeepSeek', 'grok.com': 'Grok', 'kimi.com': 'Kimi',
  'chat.qwen.ai': 'Qwen', 'doubao.com': 'ByteDance', 'you.com': 'You.com',
};
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|python|curl\/|wget|go-http|node-fetch|okhttp|java\/|axios|facebookexternalhit|meta-external|meta-webindexer|(?:chatgpt|claude|perplexity|mistralai)-user/i;
const STATIC = /\.(?:css|js|mjs|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|mp4|webm|pdf|zip)$/i;

export function classifyAgent(userAgent = '') {
  const low = userAgent.toLowerCase();
  const hit = AGENTS.find(([token]) => low.includes(token.toLowerCase()));
  return hit ? { system: hit[1], role: hit[2] } : null;
}

/** hosts: referrer host and utm_source value. Whole host or its subdomain, never a substring. */
export function classifyPerson(userAgent, hosts) {
  if (!userAgent || BOT.test(userAgent)) return null;
  for (const host of hosts.filter(Boolean).map((h) => h.toLowerCase())) {
    for (const [known, system] of Object.entries(REFERRERS)) {
      if (host === known || host.endsWith('.' + known)) return { system, role: 'people' };
    }
  }
  return null;
}

/** Is this response a page that was actually read? */
export function isPageRead({ method, url, status }) {
  return method === 'GET' && ((status >= 200 && status < 300) || status === 304) && !STATIC.test(url.split(/[?#]/)[0]);
}

/** Paths arrive from outside: keep harmless characters, cap the length. */
export const cleanPath = (p) => ('/' + String(p || '').split(/[?#]/)[0].replace(/[^A-Za-z0-9/_.%-]/g, '').replace(/^\/+/, '')).slice(0, 200);

export function createCounter({ file, now = () => Date.now(), keepDays = 400, maxPages = 300 }) {
  const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { days: {}, answerPages: {}, landingPages: {} };
  const salt = randomBytes(16); // lives in memory only, so the hashes below mean nothing after a restart
  const recent = new Map();
  const day = (t) => new Date(t).toISOString().slice(0, 10);

  function add({ system, role }, path, ip, userAgent) {
    const t = now();
    const key = createHash('sha256').update(salt).update([ip, userAgent, path, role].join('|')).digest('base64');
    for (const [k, seen] of recent) { if (t - seen >= 300_000) recent.delete(k); else break; }
    if (recent.has(key)) return false; // same visitor, same page, within 5 minutes
    recent.set(key, t);

    const today = (data.days[day(t)] ??= {});
    today[`${system}|${role}`] = (today[`${system}|${role}`] || 0) + 1;
    for (const old of Object.keys(data.days).sort().slice(0, -keepDays)) delete data.days[old];
    const field = { answer: 'answerPages', people: 'landingPages' }[role];
    if (field) {
      data[field][path] = (data[field][path] || 0) + 1;
      const rows = Object.entries(data[field]);
      if (rows.length > maxPages * 2) data[field] = Object.fromEntries(rows.sort((a, b) => b[1] - a[1]).slice(0, maxPages));
    }
    writeFileSync(file + '.tmp', JSON.stringify(data)); // write aside, then swap: a crash never leaves half a file
    renameSync(file + '.tmp', file);
    return true;
  }

  return {
    page({ method, url, status, userAgent, ip }) {
      const agent = classifyAgent(userAgent);
      return agent && isPageRead({ method, url, status }) ? add(agent, cleanPath(url), ip, userAgent) : false;
    },
    beacon({ query, userAgent, ip }) {
      const q = new URLSearchParams(query);
      const person = classifyPerson(userAgent, [q.get('ref'), q.get('utm')]);
      return person ? add(person, cleanPath(q.get('p')), ip, userAgent) : false;
    },
    report(days = 30) {
      const to = day(now() - 86_400_000), from = day(now() - days * 86_400_000), systems = {};
      for (const [d, counts] of Object.entries(data.days)) {
        if (d < from || d > to) continue;
        for (const [key, n] of Object.entries(counts)) {
          const [system, role] = key.split('|');
          (systems[system] ??= { answer: 0, people: 0, search: 0, train: 0 })[role] += n;
        }
      }
      for (const s of Object.values(systems)) s.stage = s.people ? 4 : s.answer ? 3 : s.search ? 2 : 1;
      const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 15);
      return { from, to, systems, answerPages: top(data.answerPages), landingPages: top(data.landingPages) };
    },
  };
}
