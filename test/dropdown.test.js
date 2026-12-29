/**
 * 回归：matching_imagedropdown 下拉匹配题占位与标准答案回填。
 * 运行：node test/dropdown.test.js
 */
const { buildPage, makeEnv, loadScript, makeEl } = require('./harness');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '\n      → ' + JSON.stringify(extra) : '')); }
}
const URL = 'https://www.tsinghuaelt.com/course_center/reader/student_course/2106208365615050754?catalogId=11162&contentId=20568';
const jsonResp = body => ({ ok: true, status: 200, json: async () => body });

(async function main() {
  console.log('\n=== 下拉匹配题回归测试 ===\n');
  const p = buildPage();
  const old = p.reader.querySelector('.unit-exercise-preview');
  old.offsetWidth = 0; old.offsetHeight = 0;
  old.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
  const item = makeEl('div', 'content-item');
  item.dataset.contentId = '20568'; item.dataset.catalogId = '11162';
  p.reader.appendChild(item);
  const preview = makeEl('div', 'unit-exercise-preview');
  preview.offsetWidth = 960; preview.offsetHeight = 700;
  item.appendChild(preview);
  const list = makeEl('div', 'exercise-list'); preview.appendChild(list);
  const card = makeEl('div', 'exercise-item');
  list.appendChild(card);

  const options = [{ idx: 'o0', text: 'soft' }, { idx: 'o1', text: 'old' }, { idx: 'o2', text: 'sound' }, { idx: 'o3', text: 'taste' }];
  const topics = ['t0', 't1', 't2', 't3'].map(idx => ({ idx, text: '' }));
  const picked = [];
  const selects = [];
  for (let i = 0; i < 4; i++) {
    const sel = makeEl('div', 'ant-select');
    const selector = makeEl('div', 'ant-select-selector');
    sel.appendChild(selector);
    card.appendChild(sel);
    selects.push(sel);
    selector.dispatchEvent = function (e) {
      this.events.push(e);
      if (e && e.type === 'mousedown') {
        for (const d of Array.from(p.doc.querySelectorAll('.ant-select-dropdown'))) d.remove();
        const dd = makeEl('div', 'ant-select-dropdown');
        options.forEach((o, oi) => {
          const opt = makeEl('div', 'ant-select-item-option');
          opt.textContent = o.text;
          opt.click = function () { picked.push({ sel: i, opt: oi }); };
          dd.appendChild(opt);
        });
        p.doc.body.appendChild(dd);
      }
      return true;
    };
  }

  const w = makeEnv(p, URL, async () => jsonResp({ code: 200, data: {} }));
  const T = await loadScript(w);
  const q = { id: 20647, type: 'matching_imagedropdown', obSub: 'ob', children: [],
    extension: JSON.stringify({ option: options, topic: topics }) };
  T.__setCurrentResp({ questionVOList: [q], questionAnswerItemVOList: [] });

  const ans = [
    { idx: 't2', answer: 'o2' },
    { idx: 't0', answer: 'o0' },
    { idx: 't3', answer: 'o3' },
    { idx: 't1', answer: 'o1' }
  ];
  const okAns = await T.applyAnswer(card, 'matching_imagedropdown', ans);
  ok('按 topic.idx 对齐，逐个下拉选到对应 option 顺序',
     okAns === true && picked.map(x => x.sel + ':' + x.opt).join(',') === '0:0,1:1,2:2,3:3', picked);

  picked.length = 0;
  const ph = await T.fillDropdownPlaceholder(card, q);
  ok('无标准答案时可生成并选择占位项',
     Array.isArray(ph) && ph.length === 4 && ph.every(x => x.answer === 'o0') &&
     picked.length === 4 && picked.every(x => x.opt === 0), { ph, picked });

  console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===\n');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
