/**
 * 回归测试：停止竞态 + 听说题分流 + 当前可见内容项定位。
 *
 * 运行：node test/listening-stop.test.js
 */
const { buildPage, makeEnv, loadScript, makeEl } = require('./harness');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '\n      → ' + JSON.stringify(extra) : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jsonResp = body => ({ ok: true, status: 200, json: async () => body });

const COURSE_ID = '2106208365615050754';
const READER_URL = 'https://www.tsinghuaelt.com/course_center/reader/student_course/' + COURSE_ID + '?catalogId=11121&contentId=20496';

// 构造“旧预览隐藏 + 新预览可见”的阅读器页面，模拟站内翻页后 URL 未更新。
function buildShiftedPage() {
  const p = buildPage();
  const oldPreview = p.reader.querySelector('.unit-exercise-preview');
  oldPreview.offsetWidth = 0;
  oldPreview.offsetHeight = 0;
  oldPreview.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });

  const activeItem = makeEl('div', 'content-item');
  activeItem.dataset.contentId = '20500';
  activeItem.dataset.catalogId = '11123';
  p.reader.appendChild(activeItem);

  const activePreview = makeEl('div', 'unit-exercise-preview');
  activePreview.offsetWidth = 960;
  activePreview.offsetHeight = 780;
  activeItem.appendChild(activePreview);

  const list = makeEl('div', 'exercise-list');
  activePreview.appendChild(list);

  // 听力客观题：DOM 上有音频 + listen 相关类名，但接口题型是客观题。
  const listening = makeEl('div', 'exercise-item listen-repeat-view');
  list.appendChild(listening);
  listening.appendChild(makeEl('audio', ''));
  const group = makeEl('div', 'ant-radio-group');
  listening.appendChild(group);
  for (let i = 0; i < 2; i++) {
    const label = makeEl('label', 'ant-radio-wrapper');
    const input = makeEl('input', '');
    input.attrs.type = 'radio';
    input.value = 'v' + i;
    label.appendChild(input);
    group.appendChild(label);
  }

  p.activePreview = activePreview;
  p.activeItem = activeItem;
  p.listening = listening;
  return p;
}

(async function main() {
  console.log('\n=== 停止竞态 + 听说题分流回归测试 ===\n');

  // ---------- 1. 可见内容项定位 ----------
  {
    const p = buildShiftedPage();
    const calls = [];
    const echo = { code: 200, message: 'ok', data: {
      questionVOList: [{ id: 20594, type: 'judge_advanced', obSub: 'ob', children: [] }],
      questionAnswerItemVOList: [], answerCount: 0, rightRate: 0
    } };
    const win = makeEnv(p, READER_URL, async (url) => {
      const u = String(url); calls.push(u);
      if (u.includes('/question/echo/content/20500/')) return jsonResp(echo);
      return jsonResp({ code: 200, data: {} });
    });
    const T = await loadScript(win);
    ok('可见预览反查到真实 contentId=20500',
       T.resolveActiveReaderRoute().contentId === 20500, T.resolveActiveReaderRoute());
    ok('真实 catalogId 同步为 11123',
       T.resolveActiveReaderRoute().catalogId === 11123, T.resolveActiveReaderRoute());
    ok('getExerciseItems 只取当前可见预览（不含旧隐藏预览的 5 张卡）',
       T.getExerciseItems().length === 1 && T.getExerciseItems()[0] === p.listening, T.getExerciseItems().length);
    await T.loadCurrentExercise();
    ok('取题请求使用当前可见 contentId，而不是 URL 旧值',
       calls.some(u => u.includes('/question/echo/content/20500/')) &&
       !calls.some(u => u.includes('/question/echo/content/20496/')), calls);
  }

  // ---------- 2. 听说题逐题分流 ----------
  {
    const w = makeEnv(buildPage(), READER_URL, async () => jsonResp({ code: 200, data: {} }));
    const T = await loadScript(w);
    ok('oral_simple_speak（无客观证据）→ 必须真人录音',
       T.isMicOnlyQuestion({ id: 1, type: 'oral_simple_speak' }) === true);
    ok('oral_follow_along（obSub=sub）→ 必须真人录音',
       T.isMicOnlyQuestion({ id: 2, type: 'oral_follow_along', obSub: 'sub' }) === true);
    ok('oral_* 但服务端已判 objective → 当客观题作答',
       T.isMicOnlyQuestion({ id: 3, type: 'oral_simple_speak', answerStatus: 2 }) === false);
    ok('oral_* 但 obSub=ob → 当客观题作答',
       T.isMicOnlyQuestion({ id: 4, type: 'oral_simple_speak', obSub: 'ob' }) === false);
    ok('听力判断题 judge_advanced / ob → 客观题',
       T.isMicOnlyQuestion({ id: 20594, type: 'judge_advanced', obSub: 'ob', children: [] }) === false);
    ok('听力填空题 combined_basic / ob → 组合容器不跳过',
       T.isMicOnlyQuestion({ id: 20595, type: 'combined_basic', obSub: 'ob', children: [{ id: 20596 }] }) === false);
    ok('组合题按叶子展开，子题 fill_base 仍为客观题',
       T.flattenQuestions([{ id: 20595, type: 'combined_basic', children: [
         { id: 20596, type: 'fill_base', obSub: 'ob' },
         { id: 20597, type: 'fill_base', obSub: 'ob' }
       ] }]).every(q => T.isMicOnlyQuestion(q) === false));
  }

  // ---------- 2b. 混排同页：跳过 oral_* 但照常提交听力客观题 ----------
  {
    const p = buildShiftedPage();
    const list = p.activePreview.querySelector('.exercise-list');
    const oral = makeEl('div', 'exercise-item');
    const oralView = makeEl('div', 'exercise-view');
    oral.appendChild(oralView);
    oralView.appendChild(makeEl('div', 'oral-brief-course-do'));
    list.appendChild(oral);

    const posts = [];
    const records = [];
    const urls = [];
    const w = makeEnv(p, READER_URL, async (url, init) => {
      const u = String(url);
      urls.push(u);
      if (u.includes('/course/' + COURSE_ID + '/detail')) {
        return jsonResp({ code: 200, data: { learnMode: 1, freeShowAnswer: 1, errorNumShow: 3 } });
      }
      if (u.includes('/question/echo/content/20500/')) {
        return jsonResp({ code: 200, data: {
          questionVOList: [
            { id: 9002, type: 'choice_single', obSub: 'ob', children: [],
              extension: JSON.stringify([{ idx: 'v0', val: 'A' }, { idx: 'v1', val: 'B' }]) },
            { id: 9001, type: 'oral_simple_speak', obSub: 'sub', children: [] }
          ],
          questionAnswerItemVOList: [
            { questionId: 9002, answer: 'v1', userAnswer: '', overWriteUserAnswer: '', answerStatus: 0 }
          ],
          answerCount: 0, rightRate: 0
        } });
      }
      if (u.includes('/question/submit/answer')) {
        posts.push(JSON.parse(init.body));
        return jsonResp({ code: 200, data: [] });
      }
      if (u.includes('/user/study/course/content/record')) {
        records.push(JSON.parse(init.body));
        return jsonResp({ code: 200, data: {} });
      }
      return jsonResp({ code: 200, data: {} });
    });
    const T = await loadScript(w);
    const outcome = await T.doOneRound();
    ok('提交后返回 submitted（下一轮留在当前 SPA 页确认，不整页刷新）',
       outcome === 'submitted', outcome);
    ok('混排页没有整页跳过，听力客观题被选中', p.listening.querySelectorAll('input')
       .some(i => i.events.some(e => e && e.type === 'click')), p.listening.querySelectorAll('input').map(i => i.events.length));
    ok('混排页提交只带客观叶子题（oral_* 被排除）',
       posts.length === 1 && posts[0].questionItemList.length === 1 &&
       posts[0].questionItemList[0].questionId === 9002 &&
       posts[0].questionItemList[0].userAnswer === 'v1', posts);
    ok('混排页含 oral_* 未完成时只提交客观题，不把整节标记完成（避免侧栏误打勾）',
       records.length === 0, records);

    // 自动模式：一轮提交完成后应留在当前 SPA 页等待下一轮确认，不能马上下发跨目录跳转。
    const epoch = T.__beginTestAuto(COURSE_ID);
    await T.loop(epoch);
    ok('submitted 后 loop 不调用 autoAdvance（不请求目录、不整页刷新）',
       T.getAutoRun() && T.getAutoRun().active === true &&
       !urls.some(u => u.includes('/catalog/list/with/progress')), urls);
    T.stopRun('测试结束');
  }

  // ---------- 2c. 拖拽题可构造占位配对（否则拿不到服务端标准答案/永远不提交） ----------
  {
    const p = buildPage();
    const w = makeEnv(p, READER_URL, async () => jsonResp({ code: 200, data: {} }));
    const T = await loadScript(w);
    T.__setCurrentResp({ questionVOList: [
      { id: 9100, type: 'choice_single', obSub: 'ob', children: [] },
      { id: 9102, type: 'fill_base', obSub: 'ob', children: [] },
      { id: 9103, type: 'judge_basic', obSub: 'ob', children: [] },
      { id: 9101, type: 'matching_onetoonedrag', obSub: 'ob', children: [],
        extension: JSON.stringify({
          drag: [{ idx: 'z0' }, { idx: 'z1' }],
          dragged: [{ idx: 'd0' }, { idx: 'd1' }]
        }) }
    ], questionAnswerItemVOList: [] });
    const dragCard = T.getExerciseItems()[3];
    const placed = T.fillPlaceholder(dragCard, 'matching_onetoonedrag');
    ok('拖拽题占位成功生成并派发 drop 事件',
       placed === true && p.zones4.some(z => z.events.some(e => e && e.type === 'drop')),
       { placed, events: p.zones4.map(z => z.events.map(e => e.type)) });
  }

  // ---------- 2d. 整页都是 oral_*：只跳过，绝不调用内容完成接口（否则侧栏误打勾） ----------
  {
    const p = buildPage();
    const oldPreview = p.reader.querySelector('.unit-exercise-preview');
    oldPreview.offsetWidth = 0; oldPreview.offsetHeight = 0;
    oldPreview.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
    p.pgRight.disabled = true;
    const item = makeEl('div', 'content-item');
    item.dataset.contentId = '20501'; item.dataset.catalogId = '11123';
    p.reader.appendChild(item);
    const preview = makeEl('div', 'unit-exercise-preview');
    preview.offsetWidth = 960; preview.offsetHeight = 700;
    item.appendChild(preview);
    const list = makeEl('div', 'exercise-list'); preview.appendChild(list);
    const oral = makeEl('div', 'exercise-item');
    const ov = makeEl('div', 'exercise-view'); oral.appendChild(ov);
    ov.appendChild(makeEl('div', 'oral-brief-course-do'));
    list.appendChild(oral);

    const urls = [];
    const T = await loadScript(makeEnv(p, READER_URL, async (url) => {
      const u = String(url); urls.push(u);
      if (u.includes('/course/' + COURSE_ID + '/detail')) {
        return jsonResp({ code: 200, data: { learnMode: 1, errorNumShow: 3 } });
      }
      if (u.includes('/question/echo/content/20501/')) {
        return jsonResp({ code: 200, data: {
          questionVOList: [{ id: 30001, type: 'oral_simple_speak', obSub: 'sub', children: [] }],
          questionAnswerItemVOList: [], answerCount: 0, rightRate: 0
        } });
      }
      return jsonResp({ code: 200, data: {} });
    }));
    await T.doOneRound();
    ok('整页都是 oral_* 时只跳过，不调用内容完成接口',
       !urls.some(u => u.includes('/user/study/course/content/record')), urls);
  }

  // ---------- 3. 停止后，2.2s 的延迟恢复不得把 running 设回 true ----------
  {
    const calls = [];
    const w = makeEnv(buildPage(), READER_URL, async (url) => {
      calls.push(String(url));
      return jsonResp({ code: 200, data: {} });
    });
    w.localStorage.setItem('tsh_auto_run', JSON.stringify({ active: true, courseId: COURSE_ID, done: [], stuck: 0 }));
    const T = await loadScript(w);
    ok('加载时处于待恢复状态', T.getAutoRun() && T.getAutoRun().active === true);
    T.stopRun('已停止');
    await sleep(2500);
    ok('停止后延迟恢复不复活（autoRun 仍为空、running=false）',
       T.getAutoRun() === null && T.__getRunning() === false, { auto: T.getAutoRun(), running: T.__getRunning() });
    ok('停止后不会发出任何恢复请求', calls.length === 0, calls);
  }

  // ---------- 4. 停止时正在 await 的轮次不得继续标记完成/翻页 ----------
  {
    const p = buildPage();
    const calls = [];
    let releaseEcho;
    let echoStarted;
    const started = new Promise(r => { echoStarted = r; });
    const w = makeEnv(p, READER_URL, async (url) => {
      const u = String(url);
      calls.push(u);
      if (u.includes('/course/' + COURSE_ID + '/detail')) {
        return jsonResp({ code: 200, data: { learnMode: 1, freeShowAnswer: 1, errorNumShow: 3 } });
      }
      if (u.includes('/question/echo/content/')) {
        echoStarted(u);
        return new Promise(resolve => {
          releaseEcho = () => resolve(jsonResp({ code: 200, data: {
            questionVOList: [], questionAnswerItemVOList: [], answerCount: 0, rightRate: 0
          } }));
        });
      }
      return jsonResp({ code: 200, data: {} });
    });
    const T = await loadScript(w);
    const round = T.doOneRound();
    await started;
    T.stopRun('已停止');
    releaseEcho();
    await round;
    ok('停止后旧轮次不再调用内容完成接口',
       !calls.some(u => u.includes('/user/study/course/content/record')), calls);
    ok('停止后旧轮次不再翻页', p.pgCounter.textContent === '1/10', p.pgCounter.textContent);
  }

  // ---------- 5. 停止时正在查询下一节的 autoAdvance 不得写回状态/导航 ----------
  {
    const w = makeEnv(buildPage(), READER_URL, async (url) => {
      const u = String(url);
      if (u.includes('/catalog/list/with/progress')) {
        return new Promise(resolve => {
          globalThis.__releaseNextTarget = () => resolve(jsonResp({
            code: 200, data: [{ id: 11123, title: 'Listening', progress: 0, children: [] }]
          }));
        });
      }
      return jsonResp({ code: 200, data: [] });
    });
    const T = await loadScript(w);
    T.setAutoRun({ active: true, courseId: COURSE_ID, done: [], stuck: 0 });
    const beforeHref = w.location.href;
    const adv = T.autoAdvance();
    await sleep(300);
    T.stopRun('已停止');
    if (globalThis.__releaseNextTarget) globalThis.__releaseNextTarget();
    const moved = await adv;
    ok('停止后 autoAdvance 返回 false 且不复活状态',
       moved === false && T.getAutoRun() === null, { moved, auto: T.getAutoRun() });
    ok('停止后 autoAdvance 不再执行跳转', w.location.href === beforeHref, w.location.href);
  }

  console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===\n');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('\n异常:', e && e.stack || e); process.exit(1); });
