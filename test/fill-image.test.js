/**
 * 回归：fill_image（图片填数字）按 extension.idx 重排标准答案并写入多个输入框。
 * 运行：node test/fill-image.test.js
 */
const { buildPage, makeEnv, loadScript, makeEl } = require('./harness');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '\n      → ' + JSON.stringify(extra) : '')); }
}
const URL = 'https://www.tsinghuaelt.com/course_center/reader/student_course/2106208365615050754?catalogId=11288&contentId=20666';
const jsonResp = body => ({ ok: true, status: 200, json: async () => body });

(async function main() {
  console.log('\n=== 图片填数字题回归测试 ===\n');
  const p = buildPage();
  const old = p.reader.querySelector('.unit-exercise-preview');
  old.offsetWidth = 0; old.offsetHeight = 0;
  old.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
  const item = makeEl('div', 'content-item');
  item.dataset.contentId = '20666'; item.dataset.catalogId = '11288';
  p.reader.appendChild(item);
  const preview = makeEl('div', 'unit-exercise-preview');
  preview.offsetWidth = 960; preview.offsetHeight = 700;
  item.appendChild(preview);
  const list = makeEl('div', 'exercise-list'); preview.appendChild(list);
  const card = makeEl('div', 'exercise-item');
  list.appendChild(card);
  const inputs = [];
  for (let i = 0; i < 6; i++) {
    const inp = makeEl('input', '');
    inp.attrs.type = 'text'; inp.type = 'text'; inp.value = '';
    card.appendChild(inp); inputs.push(inp);
  }
  const w = makeEnv(p, URL, async () => jsonResp({ code: 200, data: {} }));
  w.HTMLTextAreaElement = function () {};
  w.HTMLInputElement = function () {};
  const T = await loadScript(w);
  const ext = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'].map(idx => ({ idx, img: 'x', text: '' }));
  const ans = [
    { idx: 'e3', standardAnswer: '1', val: '1; one; One' },
    { idx: 'e6', standardAnswer: '3', val: '3; three; Three' },
    { idx: 'e1', standardAnswer: '3', val: '3; three; Three' },
    { idx: 'e4', standardAnswer: '2', val: '2; two; Two' },
    { idx: 'e2', standardAnswer: '2', val: '2; two; Two' },
    { idx: 'e5', standardAnswer: '1', val: '1; one; One' }
  ];
  T.__setCurrentResp({
    questionVOList: [{ id: 20485, type: 'fill_image', obSub: 'ob', children: [], extension: JSON.stringify(ext) }],
    questionAnswerItemVOList: [{ questionId: 20485, answer: JSON.stringify(ans), userAnswer: '', answerStatus: 2 }]
  });
  const filled = await T.fillByAnswerMap();
  ok('乱序返回的 fill_image 答案按 ext.idx 重排后填入六个输入框',
     filled.filled === 1 && inputs.map(i => i.value).join(',') === '3,2,1,2,1,3',
     { filled, values: inputs.map(i => i.value) });
  console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===\n');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
