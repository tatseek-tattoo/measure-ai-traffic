// node --test tools/test_live_counter.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { classifyAgent, classifyPerson, cleanPath, createCounter, isPageRead } from './live_counter.mjs';

const { cases } = JSON.parse(readFileSync(new URL('./test-vectors.json', import.meta.url)));
for (const { name, request: r, expect } of cases) {
  test(name, () => {
    const url = new URL(r.url, 'https://example.com');
    const hosts = [r.referrer && new URL(r.referrer).hostname, url.searchParams.get('utm_source')];
    const got = isPageRead(r) ? classifyAgent(r.user_agent) || classifyPerson(r.user_agent, hosts) : null;
    assert.deepEqual(got, expect);
  });
}

test('counts, ignores repeats, survives a restart, reports full days only', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ai-')), 'counts.json');
  let t = Date.UTC(2026, 11, 20, 12);
  const open = () => createCounter({ file, now: () => t });
  const fetchPage = { method: 'GET', url: '/a/?x=1', status: 200, userAgent: 'ChatGPT-User/1.0', ip: '192.0.2.1' };
  const click = { query: 'p=/b/&ref=chatgpt.com&utm=', userAgent: 'Safari/604.1', ip: '192.0.2.2' };
  let c = open();
  assert.equal(c.page(fetchPage), true);
  t += 299_000; assert.equal(c.page(fetchPage), false);
  t += 1_000; assert.equal(c.page(fetchPage), true);
  assert.equal(c.beacon(click), true);
  assert.deepEqual(c.report().systems, {}); // today is not a full day yet
  c.flush();
  t += 86_400_000; c = open();
  assert.deepEqual(c.report().systems, { ChatGPT: { answer: 2, people: 1, search: 0, train: 0, stage: 4 } });
  assert.deepEqual([c.report().answerPages, c.report().landingPages], [[['/a/', 2]], [['/b/', 1]]]);
  assert.ok(!readFileSync(file, 'utf8').includes('192.0.2'));
});

test('paths from outside are cleaned', () => {
  assert.equal(cleanPath('/a/<script>"?q=1'), '/a/script');
  assert.equal(cleanPath('x'.repeat(999)).length, 200);
});

const temp = () => join(mkdtempSync(join(tmpdir(), 'ai-')), 'counts.json');
const hit = (n) => ({ method: 'GET', url: `/p${n}/`, status: 200, userAgent: 'ChatGPT-User/1.0', ip: '192.0.2.1' });

test('several processes write one file without losing a count', async () => {
  const file = temp(), lib = new URL('./live_counter.mjs', import.meta.url).href;
  const worker = `import { createCounter } from ${JSON.stringify(lib)};
    const c = createCounter({ file: ${JSON.stringify(file)}, flushMs: 0 });
    for (let i = 0; i < 200; i++) { c.page({ method: 'GET', url: '/' + process.pid + '/' + i, status: 200, userAgent: 'GPTBot/1', ip: 'x' }); c.flush(); }
    while (!c.flush()) await new Promise((r) => setTimeout(r, 2));`;
  const codes = await Promise.all(Array.from({ length: 6 }, () => new Promise((done) => {
    spawn(process.execPath, ['--input-type=module', '-e', worker], { stdio: 'inherit' }).on('exit', done);
  })));
  assert.deepEqual(codes, [0, 0, 0, 0, 0, 0]);
  const [counts] = Object.values(JSON.parse(readFileSync(file, 'utf8')).days);
  assert.equal(counts['ChatGPT|train'], 1200);
  assert.equal(existsSync(file + '.lock'), false);
});

test('while another process holds the lock, nothing is lost', () => {
  const file = temp(), c = createCounter({ file, flushMs: 0 });
  c.page(hit(1)); mkdirSync(file + '.lock');
  assert.equal(c.flush(), false);
  c.page(hit(2)); rmdirSync(file + '.lock');
  assert.equal(c.flush(), true);
  assert.equal(Object.values(JSON.parse(readFileSync(file, 'utf8')).days)[0]['ChatGPT|answer'], 2);
});

test('memory for repeats has a ceiling', () => {
  const c = createCounter({ file: temp(), flushMs: 0, maxRecent: 3 });
  for (const n of [1, 2, 3, 4]) assert.equal(c.page(hit(n)), true);
  assert.equal(c.page(hit(4)), false); // still remembered
  assert.equal(c.page(hit(1)), true); // the oldest was dropped to make room
});

test('days follow the chosen time zone', () => {
  const at = Date.UTC(2026, 11, 20, 23, 30); // already 21 December in Berlin
  for (const [timeZone, to] of [['UTC', '2026-12-19'], ['Europe/Berlin', '2026-12-20']]) {
    assert.equal(createCounter({ file: temp(), flushMs: 0, now: () => at, timeZone }).report(7).to, to);
  }
});
