/**
 * 回归：多选题（choice_multiple）复选框幂等回填。
 * 真实 antd checkbox：点 label 会激活一次 input，再 input.click() 又激活一次 →
 * 旧实现把每个选项恰好“勾上又取消”，最终只剩原状态，提交永远错。
 *
 * 运行：node test/multiple-choice.test.js
 */
const { buildPage, makeEnv, loadScript, makeEl } = require('./harness');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '\n      → ' + JSON.stringify(extra) : '')); }
}

const READER_URL = 'https://www.tsinghuaelt.com/course_center/reader/student_course/2106208365615050754?catalogId=11013&contentId=20308';
const jsonResp = body => ({ ok: true, status: 200, json: async () => body });

(async function main() {
  console.log('\n=== 多选题回填回归测试 ===\n');
  const p = buildPage();
  const w = makeEnv(p, READER_URL, async () => jsonResp({ code: 200, data: {} }));
  const T = await loadScript(w);

  const card = makeEl('div', 'exercise-item');
  const inputs = [];
  for (const v of ['v0', 'v1', 'v2']) {
    const label = makeEl('label', 'ant-checkbox-wrapper');
    const input = makeEl('input', '');
    input.type = 'checkbox';
    input.attrs.type = 'checkbox';
    input.value = v;
    input.attrs.value = v;
    input.checked = false;
    input.click = function () {
      this.checked = !this.checked;
      this.events.push({ type: 'click' });
    };
    label.appendChild(input);
    // 模拟浏览器 label 激活行为：label 的 click 会再切一次内部 checkbox
    label.dispatchEvent = function (e) {
      this.events.push(e);
      if (e && e.type === 'click') input.checked = !input.checked;
      return true;
    };
    card.appendChild(label);
    inputs.push(input);
  }

  const first = await T.applyAnswer(card, 'choice_multiple', ['v0', 'v2']);
  ok('applyAnswer 返回成功', first === true);
  ok('选中的 A/C 为 checked，未选的 B 为 unchecked（不被双重点击反选）',
     inputs.map(i => i.checked).join(',') === 'true,false,true', inputs.map(i => i.checked));
  ok('每个被选选项只点击一次', inputs.map(i => i.events.length).join(',') === '1,0,1',
     inputs.map(i => i.events.length));

  const again = await T.applyAnswer(card, 'choice_multiple', ['v0', 'v2']);
  ok('重复回填幂等：不会把已选选项反选掉',
     again === true && inputs.map(i => i.checked).join(',') === 'true,false,true', inputs.map(i => i.checked));

  const changed = await T.applyAnswer(card, 'choice_multiple', ['v1']);
  ok('换答案时会取消多余项、只保留 B',
     changed === true && inputs.map(i => i.checked).join(',') === 'false,true,false', inputs.map(i => i.checked));

  // 隐藏预览里的旧按钮不能劫持当前页的 Retry/Submit
  {
    const p2 = buildPage();
    const oldPreview = p2.reader.querySelector('.unit-exercise-preview');
    oldPreview.offsetWidth = 0;
    oldPreview.offsetHeight = 0;
    oldPreview.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
    const oldRetry = makeEl('button', 'ant-btn'); oldRetry.textContent = 'Retry';
    oldPreview.appendChild(oldRetry);

    const activeItem = makeEl('div', 'content-item');
    activeItem.dataset.contentId = '20308'; activeItem.dataset.catalogId = '11013';
    p2.reader.appendChild(activeItem);
    const activePreview = makeEl('div', 'unit-exercise-preview');
    activePreview.offsetWidth = 960; activePreview.offsetHeight = 700;
    activeItem.appendChild(activePreview);
    activePreview.appendChild(makeEl('label', 'ant-checkbox-wrapper'));
    const activeRetry = makeEl('button', 'ant-btn'); activeRetry.textContent = 'Retry';
    activePreview.appendChild(activeRetry);

    const T2 = await loadScript(makeEnv(p2, READER_URL, async () => jsonResp({ code: 200, data: {} })));
    const editable = await T2.ensureEditableState();
    ok('查看态只在当前可见预览点击 Retry，不点隐藏旧预览的按钮',
       editable === true && activeRetry.events.some(e => e && e.type === 'click') &&
       oldRetry.events.length === 0, { editable, active: activeRetry.events.length, old: oldRetry.events.length });
  }

  // 多小题判断（judge_advanced）首次无答案：必须先能填占位，否则整题被跳过
  {
    const judgeCard = makeEl('div', 'exercise-item');
    const rows = [], firstInputs = [], secondInputs = [];
    for (let i = 0; i < 3; i++) {
      const row = makeEl('div', 'judge-option-item');
      judgeCard.appendChild(row); rows.push(row);
      for (let j = 0; j < 2; j++) {
        const label = makeEl('label', 'ant-radio-wrapper');
        const input = makeEl('input', '');
        input.type = 'radio'; input.attrs.type = 'radio'; input.checked = false;
        input.click = function () { this.checked = true; this.events.push({ type: 'click' }); };
        label.appendChild(input);
        row.appendChild(label);
        (j === 0 ? firstInputs : secondInputs).push(input);
      }
    }
    const placed = T.fillPlaceholder(judgeCard, 'judge_advanced');
    ok('judge_advanced 占位：七行/多行判断每一行都选中第一个选项',
       placed === true && firstInputs.every(i => i.checked) && secondInputs.every(i => !i.checked),
       { placed, first: firstInputs.map(i => i.checked), second: secondInputs.map(i => i.checked) });
  }

  // judge_advanced 服务端回显的 userAnswer 是 [{answer, answerStatus, idx}]；
  // 直接接口重提时必须还原成纯答案 idx 数组，不能把回显元数据发回服务端。
  {
    const p3 = buildPage();
    const oldPreview = p3.reader.querySelector('.unit-exercise-preview');
    oldPreview.offsetWidth = 0; oldPreview.offsetHeight = 0;
    oldPreview.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
    const item = makeEl('div', 'content-item');
    item.dataset.contentId = '20312'; item.dataset.catalogId = '11013';
    p3.reader.appendChild(item);
    const preview = makeEl('div', 'unit-exercise-preview');
    preview.offsetWidth = 960; preview.offsetHeight = 700;
    item.appendChild(preview);
    const posts = [];
    const T3 = await loadScript(makeEnv(p3, READER_URL, async (url, init) => {
      if (String(url).includes('/question/submit/answer')) {
        posts.push(JSON.parse(init.body));
        return jsonResp({ code: 200, data: [] });
      }
      return jsonResp({ code: 200, data: {} });
    }));
    T3.__setCurrentResp({
      questionVOList: [{ id: 20460, type: 'judge_advanced', obSub: 'ob', children: [],
        extension: JSON.stringify({ option: [{ idx: 'A1' }, { idx: 'D2' }],
          topic: [{ idx: 'topic1' }, { idx: 'topic2' }] }),
        doRecord: JSON.stringify([
          { answer: 'D2', answerStatus: 0, idx: 'topic2' },
          { answer: 'A1', answerStatus: 1, idx: 'topic1' }
        ]) }],
      questionAnswerItemVOList: []
    });
    const sent = await T3.submitAnswers();
    const ua = posts[0] && posts[0].questionItemList[0] && posts[0].questionItemList[0].userAnswer;
    const expected = JSON.stringify([{ idx: 'topic1', answer: 'A1' }, { idx: 'topic2', answer: 'D2' }]);
    ok('judge_advanced 直接接口提交：按 topic.idx 对齐并剥离 answerStatus',
       sent === true && ua === expected, { sent, ua, expected });
  }

  console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===\n');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
