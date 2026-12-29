/**
 * 回归：填空题候选答案选择 + AI 模型连接测试/协议回退。
 * 运行：node test/ai-fill.test.js
 */
const { buildPage, makeEnv, loadScript } = require('./harness');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '\n      → ' + JSON.stringify(extra) : '')); }
}
const READER_URL = 'https://www.tsinghuaelt.com/course_center/reader/student_course/2106208365615050754?catalogId=11027';

(async function main() {
  console.log('\n=== 填空题候选答案 + AI 连接测试回归 ===\n');
  const calls = [];
  const w = makeEnv(buildPage(), READER_URL, async (url, init) => {
    calls.push({ url: String(url), body: init && init.body, headers: init && init.headers });
    if (String(url).endsWith('/chat/completions')) {
      return { ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Model must be called via /v1/messages (Anthropic Messages shape)' } }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ content: [{ type: 'text', text: '正常' }] }) };
  });
  const T = await loadScript(w);

  const raw = JSON.stringify([
    { idx: 'g1', standardAnswer: 'go to the movies', val: 'go to the movies' },
    { idx: 'g2', standardAnswer: "isn't studying/is playing basketball", val: "isn't studying; is playing basketball" },
    { idx: 'g3', standardAnswer: 'is shopping for clothes', val: 'is shopping for clothes; is shopping' }
  ]);
  const vals = T.normalizeFillAnswer(raw);
  ok('有多个可接受答案时取 val 第一个候选，而不是把 standardAnswer 的 "/" 展示串填回',
     vals.join('|') === "go to the movies|isn't studying|is shopping for clothes", vals);

  const r = await T.testAiConnection({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', format: 'auto' });
  ok('OpenAI 协议不兼容时自动回退 Anthropic Messages',
     r.ok === true && r.format === 'anthropic', r);
  ok('先请求 /v1/chat/completions，再请求 /v1/messages',
     calls.length === 2 && calls[0].url === 'http://x/v1/chat/completions' && calls[1].url === 'http://x/v1/messages',
     calls.map(c => c.url));
  ok('Anthropic 请求同时带 x-api-key 与 anthropic-version',
     calls.length === 2 && calls[1].headers && calls[1].headers['x-api-key'] === 'k' &&
     calls[1].headers['anthropic-version'] === '2023-06-01' && JSON.parse(calls[1].body).messages,
     calls[1]);

  console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===\n');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
