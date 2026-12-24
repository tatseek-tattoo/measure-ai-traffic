// node --test tools/test_live_counter.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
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
  t += 86_400_000; c = open();
  assert.deepEqual(c.report().systems, { ChatGPT: { answer: 2, people: 1, search: 0, train: 0, stage: 4 } });
  assert.deepEqual([c.report().answerPages, c.report().landingPages], [[['/a/', 2]], [['/b/', 1]]]);
  assert.ok(!readFileSync(file, 'utf8').includes('192.0.2'));
});

test('paths from outside are cleaned', () => {
  assert.equal(cleanPath('/a/<script>"?q=1'), '/a/script');
  assert.equal(cleanPath('x'.repeat(999)).length, 200);
});
