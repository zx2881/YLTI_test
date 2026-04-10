const STORAGE_KEY = "ylti-drink-personality-progress-v1";

const COLOR_MAP = {
  COFF: "#6F4E37",
  MILK: "#F2E4D5",
  SPRT: "#7FBCC5",
  COLA: "#D13B3B",
  TEA: "#A3C9A8",
  WINE: "#722F37",
  ENRG: "#C0E862",
  HOTW: "#D8D8D8",
  JUCE: "#F9A03F",
  MOJT: "#B2D8C6",
  SHOT: "#D48C4A",
  BOBA: "#D4B89A",
};

const CODE_ORDER = Object.keys(COLOR_MAP);
const EMBEDDED_DATA = window.__YLTI_DATA__ || null;
const app = document.querySelector("#app");

const state = {
  view: "loading",
  questions: [],
  profiles: [],
  profileMap: new Map(),
  answers: [],
  currentIndex: 0,
  savedProgressMode: null,
  selectionLock: false,
  notice: "",
  error: "",
};

let noticeTimer = null;
let transitionTimer = null;

void init();

async function init() {
  render();

  try {
    const { questions, profiles } = await loadInitialData();
    state.questions = questions;
    state.profiles = profiles;
    state.profileMap = new Map(profiles.map((profile) => [profile.code, profile]));
    restoreProgress();
    state.view = "home";
    render();
  } catch (error) {
    state.view = "error";
    state.error = error instanceof Error ? error.message : "页面初始化失败。";
    render();
  }
}

async function loadInitialData() {
  const embeddedQuestions = normalizeCollection(EMBEDDED_DATA?.questions);
  const embeddedProfiles = normalizeCollection(EMBEDDED_DATA?.profiles);

  if (embeddedQuestions.length && embeddedProfiles.length) {
    return {
      questions: embeddedQuestions,
      profiles: embeddedProfiles,
    };
  }

  if (window.location.protocol === "file:") {
    throw new Error("本地直接打开时没有拿到内嵌题库数据。请确认 data.js 已生成并与 index.html 放在同一目录。");
  }

  const [questions, profiles] = await Promise.all([loadQuestions(), loadProfiles()]);
  return { questions, profiles };
}

async function loadQuestions() {
  const response = await fetch("./prompt.md");
  if (!response.ok) {
    throw new Error("无法读取题库数据。请确认 prompt.md 或 data.js 存在于项目根目录。");
  }

  const markdown = await response.text();
  const questions = extractQuestionsFromPrompt(markdown);
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("题库数据为空或格式不正确。");
  }

  return questions;
}

async function loadProfiles() {
  const response = await fetch("./人格解读.json");
  if (!response.ok) {
    throw new Error("无法读取人格结果数据。请确认 人格解读.json 或 data.js 存在于项目根目录。");
  }

  const profiles = await response.json();
  if (!Array.isArray(profiles) || profiles.length === 0) {
    throw new Error("人格解读数据为空或格式不正确。");
  }

  return profiles;
}

function extractQuestionsFromPrompt(markdown) {
  const sections = String(markdown).split("```json");
  if (sections.length < 2) {
    throw new Error("未能从 prompt.md 中解析出题库 JSON 代码块。");
  }

  const jsonBlock = sections[1].split("```", 1)[0].trim();

  try {
    return JSON.parse(jsonBlock);
  } catch {
    throw new Error("prompt.md 里的题库 JSON 格式有误，页面无法完成解析。");
  }
}

function normalizeCollection(input) {
  if (Array.isArray(input)) {
    return input;
  }

  if (Array.isArray(input?.value)) {
    return input.value;
  }

  if (Array.isArray(input?.Value)) {
    return input.Value;
  }

  return [];
}

function restoreProgress() {
  const saved = readStorage();
  if (!saved || !Array.isArray(saved.answers)) {
    return;
  }

  const validated = saved.answers
    .slice(0, state.questions.length)
    .filter((answer, index) => isValidAnswer(answer, state.questions[index]));

  if (validated.length === 0) {
    return;
  }

  state.answers = validated;

  const fallbackIndex = validated.length === state.questions.length
    ? state.questions.length - 1
    : validated.length;

  state.currentIndex = clamp(
    Number.isInteger(saved.currentIndex) ? saved.currentIndex : fallbackIndex,
    0,
    state.questions.length - 1
  );

  state.savedProgressMode = validated.length === state.questions.length && saved.view === "result"
    ? "result"
    : "quiz";

  state.notice = validated.length === state.questions.length
    ? "已恢复你上次的测试结果。"
    : "已恢复你上次的答题进度。";
}

function isValidAnswer(answer, question) {
  if (!answer || !question) {
    return false;
  }

  const selectedOption = question.options?.[answer.optionKey];
  return selectedOption?.type === answer.type && answer.questionId === question.id;
}

function readStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistProgress(view) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        view,
        currentIndex: state.currentIndex,
        answers: state.answers,
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage failures and keep the page functional.
  }
}

function clearProgress() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures and keep the page functional.
  }
}

document.addEventListener("click", (event) => {
  const actionTarget = event.target.closest("[data-action]");
  if (!actionTarget) {
    return;
  }

  const action = actionTarget.dataset.action;
  switch (action) {
    case "start-primary":
      handlePrimaryEntry();
      break;
    case "restart-from-home":
      restartQuiz();
      break;
    case "go-home":
      state.view = "home";
      state.selectionLock = false;
      render();
      break;
    case "prev-question":
      goToPreviousQuestion();
      break;
    case "next-question":
      goToNextQuestion();
      break;
    case "select-option":
      selectOption(actionTarget.dataset.optionKey);
      break;
    case "restart-quiz":
      restartQuiz();
      break;
    case "copy-result":
      void copyResultToClipboard();
      break;
    case "reload-page":
      window.location.reload();
      break;
    default:
      break;
  }
});

function handlePrimaryEntry() {
  if (state.savedProgressMode === "result" && state.answers.length === state.questions.length) {
    state.view = "result";
    render();
    return;
  }

  state.view = "quiz";
  state.currentIndex = clamp(
    state.answers.length === state.questions.length ? state.questions.length - 1 : state.currentIndex,
    0,
    state.questions.length - 1
  );

  if (state.answers.length === 0) {
    persistProgress("quiz");
  }

  render();
}

function restartQuiz() {
  window.clearTimeout(transitionTimer);
  state.answers = [];
  state.currentIndex = 0;
  state.savedProgressMode = null;
  state.selectionLock = false;
  clearProgress();
  flashNotice("已清空上次记录，从头开始。");
  state.view = "quiz";
  render();
}

function goToPreviousQuestion() {
  if (state.currentIndex === 0) {
    return;
  }

  state.selectionLock = false;
  state.currentIndex -= 1;
  persistProgress("quiz");
  render();
}

function goToNextQuestion() {
  if (!state.answers[state.currentIndex]) {
    flashNotice("先选一个答案再继续。");
    render();
    return;
  }

  state.selectionLock = false;

  if (state.currentIndex >= state.questions.length - 1) {
    state.savedProgressMode = "result";
    persistProgress("result");
    state.view = "result";
    render();
    return;
  }

  state.currentIndex += 1;
  persistProgress("quiz");
  render();
}

function selectOption(optionKey) {
  if (state.selectionLock) {
    return;
  }

  const question = state.questions[state.currentIndex];
  const selectedOption = question?.options?.[optionKey];
  if (!question || !selectedOption) {
    return;
  }

  state.answers[state.currentIndex] = {
    questionId: question.id,
    optionKey,
    type: selectedOption.type,
  };

  state.selectionLock = true;
  state.savedProgressMode = state.answers.length === state.questions.length ? "result" : "quiz";
  persistProgress("quiz");
  render();

  window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => {
    state.selectionLock = false;

    if (state.currentIndex >= state.questions.length - 1) {
      state.savedProgressMode = "result";
      persistProgress("result");
      state.view = "result";
      render();
      return;
    }

    state.currentIndex += 1;
    persistProgress("quiz");
    render();
  }, 180);
}

async function copyResultToClipboard() {
  const result = buildResult();
  if (!result) {
    return;
  }

  const summary = [
    `我测出的 YLTI 饮料人格是：${result.name}`,
    result.isBlend
      ? `主调人格：${result.primaryProfile.name} / 并列类型：${result.tiedProfiles.map((profile) => profile.name).join("、")}`
      : `人格标签：${result.tagline}`,
    `最高得分：${result.maxScore}`,
    `简述：${result.desc}`,
  ].join("\n");

  try {
    await navigator.clipboard.writeText(summary);
    flashNotice("结果文案已复制。");
  } catch {
    flashNotice("当前环境不支持自动复制，请手动复制结果页内容。");
  }

  render();
}

function flashNotice(message) {
  state.notice = message;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    state.notice = "";
    render();
  }, 2600);
}

function render() {
  switch (state.view) {
    case "loading":
      app.innerHTML = renderLoading();
      break;
    case "error":
      app.innerHTML = renderError();
      break;
    case "quiz":
      app.innerHTML = renderQuiz();
      break;
    case "result":
      app.innerHTML = renderResult();
      break;
    case "home":
    default:
      app.innerHTML = renderHome();
      break;
  }
}

function renderHome() {
  const actionLabel = state.savedProgressMode === "result"
    ? "查看上次结果"
    : state.savedProgressMode === "quiz"
      ? "继续测试"
      : "开始测试";

  const flavorChips = state.profiles
    .map((profile) => {
      const color = COLOR_MAP[profile.code] || "#D4B89A";
      return `<span class="flavor-chip" style="--chip:${color}">${escapeHtml(profile.name)}</span>`;
    })
    .join("");

  const noticeMarkup = state.notice
    ? `<div class="inline-banner">${escapeHtml(state.notice)}</div>`
    : "";

  const secondaryAction = state.savedProgressMode
    ? `<button class="secondary-button" type="button" data-action="restart-from-home">重新开始</button>`
    : `<button class="secondary-button" type="button" data-action="start-primary">先看看题型</button>`;

  return `
    <section class="panel panel--hero view-fade">
      <div class="hero-copy">
        <span class="hero-kicker">
          <span class="hero-kicker__dot"></span>
          Yin Liao Type Indicator
        </span>
        <h2 class="hero-title">你的人生，是哪一款特调饮料？</h2>
        <p class="hero-lead">
          YLTI 饮料人格测试会把你的计划感、社交反应、情绪起伏和亲密模式，
          调成一杯有气味、有温度的饮料。这不是正经八百的 MBTI 替代品，而是一场更有画面感的性格取样。
        </p>
        <div class="meta-strip">
          <span class="meta-chip">35 道单选题</span>
          <span class="meta-chip">约 3 分钟</span>
          <span class="meta-chip">12 种饮料人格</span>
          <span class="meta-chip">并列高分会生成特调人格</span>
        </div>
        <div class="hero-actions">
          <button class="primary-button" type="button" data-action="start-primary">${actionLabel}</button>
          ${secondaryAction}
        </div>
        ${noticeMarkup}
        <p class="hero-note">
          答题进度会自动保存在浏览器里。你可以中途离开，再回来接着做。
        </p>
      </div>

      <div class="hero-aside">
        <article class="mini-card">
          <p class="mini-card__eyebrow">Flavor Board</p>
          <h3>12 种饮料人格原液</h3>
          <p>黑咖啡、冷泡茶、莫吉托、珍珠奶茶……每一种都对应一种情绪驱动和生活姿态。</p>
          <div class="flavor-grid">${flavorChips}</div>
        </article>

        <article class="mini-card">
          <p class="mini-card__eyebrow">How It Works</p>
          <h3>结果不是随机牌面</h3>
          <p>
            每次选择都会给对应的饮料代号加分。完成 35 题后，系统会取最高分作为你的核心人格；
            如果出现并列，就会合成一张更有层次感的“特调人格”卡片。
          </p>
          <div class="stats-grid">
            <div class="stat-card">
              <strong>35</strong>
              <span>题目数量</span>
            </div>
            <div class="stat-card">
              <strong>12</strong>
              <span>人格类型</span>
            </div>
            <div class="stat-card">
              <strong>100%</strong>
              <span>静态可部署</span>
            </div>
          </div>
        </article>
      </div>
    </section>
  `;
}

function renderQuiz() {
  const question = state.questions[state.currentIndex];
  const currentAnswer = state.answers[state.currentIndex];
  const progress = ((state.currentIndex + (currentAnswer ? 1 : 0)) / state.questions.length) * 100;
  const selectedProfile = currentAnswer ? state.profileMap.get(currentAnswer.type) : null;

  const optionsMarkup = Object.entries(question.options)
    .map(([optionKey, option]) => {
      const color = COLOR_MAP[option.type] || "#D4B89A";
      const isSelected = currentAnswer?.optionKey === optionKey;
      return `
        <button
          class="option-card ${isSelected ? "is-selected" : ""}"
          type="button"
          data-action="select-option"
          data-option-key="${optionKey}"
          style="--accent:${color}"
          ${state.selectionLock ? "disabled" : ""}
        >
          <span class="option-letter">${escapeHtml(optionKey)}</span>
          <span class="option-body">
            <span class="option-text">${escapeHtml(option.text)}</span>
          </span>
        </button>
      `;
    })
    .join("");

  return `
    <section class="panel panel--quiz view-fade">
      <div class="quiz-topbar">
        <button class="ghost-button" type="button" data-action="go-home">回到首页</button>
        <div class="quiz-status">
          <span class="question-chip"><strong>进度</strong>${state.currentIndex + 1} / ${state.questions.length}</span>
          <span class="question-chip"><strong>已完成</strong>${state.answers.length} 题</span>
        </div>
      </div>

      <p class="question-index">Question ${String(question.id).padStart(2, "0")}</p>
      <h2 class="question-text">${escapeHtml(question.text)}</h2>
      <p class="question-helper">
        ${selectedProfile ? `当前已选：${escapeHtml(selectedProfile.name)}，点“下一题”可继续，也可以重新改选。` : "点击任一选项会自动进入下一题。"}
      </p>

      <div class="option-list">${optionsMarkup}</div>

      <div class="quiz-nav">
        <button class="secondary-button" type="button" data-action="prev-question" ${state.currentIndex === 0 ? "disabled" : ""}>上一题</button>
        <button class="primary-button" type="button" data-action="next-question">
          ${state.currentIndex === state.questions.length - 1 ? "查看结果" : "下一题"}
        </button>
      </div>

      <div class="progress-wrap">
        <div class="progress-label">
          <span>答题进度</span>
          <span>${Math.round(progress)}%</span>
        </div>
        <div class="progress-track">
          <span class="progress-bar" style="width:${progress}%"></span>
        </div>
      </div>

      ${state.notice ? `<div class="toast">${escapeHtml(state.notice)}</div>` : ""}
    </section>
  `;
}

function renderResult() {
  const result = buildResult();
  if (!result) {
    state.view = "home";
    return renderHome();
  }

  const scoreBars = result.sortedScores
    .slice(0, 6)
    .map((item) => {
      const width = result.maxScore > 0 ? (item.score / result.maxScore) * 100 : 0;
      return `
        <div class="score-row">
          <div class="score-row__meta">
            <span class="score-row__name" style="--accent:${item.color}">${escapeHtml(item.name)}</span>
            <span class="score-row__value">${item.score} 分</span>
          </div>
          <div class="score-row__track">
            <span class="score-row__fill" style="width:${width}%;--accent:${item.color}"></span>
          </div>
        </div>
      `;
    })
    .join("");

  const stackMarkup = result.tiedProfiles
    .map((profile) => {
      const color = COLOR_MAP[profile.code] || "#D4B89A";
      return `<span class="result-chip" style="--chip:${color}">${escapeHtml(profile.name)} · ${escapeHtml(profile.tagline)}</span>`;
    })
    .join("");

  const note = result.isBlend
    ? `你的最高分同时落在 ${result.tiedProfiles.length} 种类型上，所以结果页会按照“特调人格”来呈现，主调以 ${escapeHtml(result.primaryProfile.name)} 为准。`
    : `你的最高分最集中在 ${escapeHtml(result.primaryProfile.name)}，说明这是一杯辨识度很高的单一底色人格。`;

  return `
    <section class="panel panel--result view-fade">
      <div class="result-grid">
        <article class="result-card" style="--accent:${result.color}">
          <p class="result-code">${result.isBlend ? "SPECIAL MIX" : escapeHtml(result.code)}</p>
          <h2 class="result-title">${escapeHtml(result.name)}</h2>
          <p class="result-tagline">${escapeHtml(result.tagline)}</p>
          <div class="result-pill-row">
            <span class="result-pill">最高分 ${result.maxScore}</span>
            <span class="result-pill">${result.isBlend ? "并列高分特调" : "核心饮料人格"}</span>
          </div>
          <p class="result-desc">${escapeHtml(result.desc)}</p>
        </article>

        <div class="hero-aside">
          <article class="score-card">
            <p class="score-card__eyebrow">Score Spectrum</p>
            <h3>你的风味配比</h3>
            <div class="score-list">${scoreBars}</div>
          </article>

          <article class="score-card">
            <p class="score-card__eyebrow">Flavor Notes</p>
            <h3>结果拆解</h3>
            <div class="result-stack">${stackMarkup}</div>
            <p class="result-summary">${note}</p>
          </article>
        </div>
      </div>

      <div class="result-actions">
        <button class="primary-button" type="button" data-action="copy-result">复制结果文案</button>
        <button class="secondary-button" type="button" data-action="restart-quiz">重新测试</button>
        <button class="ghost-button" type="button" data-action="go-home">回到首页</button>
      </div>

      ${state.notice ? `<div class="toast">${escapeHtml(state.notice)}</div>` : ""}
    </section>
  `;
}

function renderLoading() {
  return `
    <section class="panel loading-state view-fade">
      <div class="loading-spinner" aria-hidden="true"></div>
      <div>
        <h2>正在调制你的测试页面</h2>
        <p>正在读取题库和人格文案，请稍等。</p>
      </div>
    </section>
  `;
}

function renderError() {
  return `
    <section class="panel error-state view-fade">
      <div class="inline-banner">加载失败</div>
      <div>
        <h2>页面没能顺利启动</h2>
        <p>${escapeHtml(state.error || "未知错误。")}</p>
      </div>
      <button class="secondary-button" type="button" data-action="reload-page">重新加载</button>
    </section>
  `;
}

function buildResult() {
  if (state.answers.length === 0) {
    return null;
  }

  const scores = createScoreBoard();
  for (const answer of state.answers) {
    if (scores[answer.type] !== undefined) {
      scores[answer.type] += 1;
    }
  }

  const maxScore = Math.max(...Object.values(scores));
  const tiedCodes = CODE_ORDER.filter((code) => scores[code] === maxScore && maxScore > 0);
  const primaryCode = tiedCodes.length > 1 ? findPrimaryCode(tiedCodes, maxScore) : tiedCodes[0];
  const primaryProfile = state.profileMap.get(primaryCode);
  const tiedProfiles = tiedCodes.map((code) => state.profileMap.get(code)).filter(Boolean);
  const sortedScores = CODE_ORDER
    .map((code) => {
      const profile = state.profileMap.get(code);
      return {
        code,
        name: profile?.name || code,
        score: scores[code],
        color: COLOR_MAP[code] || "#D4B89A",
      };
    })
    .sort((left, right) => right.score - left.score || CODE_ORDER.indexOf(left.code) - CODE_ORDER.indexOf(right.code));

  if (!primaryProfile) {
    return null;
  }

  if (tiedCodes.length === 1) {
    return {
      code: primaryCode,
      name: primaryProfile.name,
      tagline: primaryProfile.tagline,
      desc: primaryProfile.desc,
      color: COLOR_MAP[primaryCode] || "#D4B89A",
      maxScore,
      isBlend: false,
      primaryProfile,
      tiedProfiles,
      sortedScores,
    };
  }

  const blendNames = tiedProfiles.map((profile) => profile.name).join(" × ");
  const blendSummary = tiedProfiles
    .map((profile) => `你同时带有${profile.name}式的${profile.tagline}：${clipText(profile.desc, 78)}`)
    .join("");

  return {
    code: primaryCode,
    name: `${blendNames} 特调人格`,
    tagline: `主调：${primaryProfile.name} · ${primaryProfile.tagline}`,
    desc: `你的最高分同时落在 ${tiedProfiles.map((profile) => profile.name).join("、")} 上，这说明你不是单一配方，而是会随着场景切换层次的“特调人格”。多数时候，${primaryProfile.name}这一面最先站到台前，替你做决定、给出反应；但在关系、压力和情绪波动里，其他并列高分人格也会一起参与调味。${blendSummary}这类人格往往更有反差感，也更有故事性。只要你能看懂自己不同面向出现的时机，这杯特调就会非常迷人，而不是彼此打架。`,
    color: COLOR_MAP[primaryCode] || "#D4B89A",
    maxScore,
    isBlend: true,
    primaryProfile,
    tiedProfiles,
    sortedScores,
  };
}

function createScoreBoard() {
  return CODE_ORDER.reduce((accumulator, code) => {
    accumulator[code] = 0;
    return accumulator;
  }, {});
}

function findPrimaryCode(tiedCodes, maxScore) {
  const tally = tiedCodes.reduce((accumulator, code) => {
    accumulator[code] = 0;
    return accumulator;
  }, {});

  for (const answer of state.answers) {
    if (!Object.prototype.hasOwnProperty.call(tally, answer.type)) {
      continue;
    }

    tally[answer.type] += 1;
    if (tally[answer.type] === maxScore) {
      return answer.type;
    }
  }

  return tiedCodes[0];
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function clipText(text, length) {
  const content = String(text || "").trim();
  return content.length > length ? `${content.slice(0, length)}...` : content;
}

function escapeHtml(value) {
  const stringValue = String(value ?? "");
  return stringValue.replace(/[&<>"']/g, (match) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[match]));
}
