import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Grid3X3,
  Info,
  Moon,
  Play,
  RotateCcw,
  Shuffle,
  Sun,
  Trash2,
  X,
  XCircle,
  Zap
} from "lucide-react";
import { QUESTIONS, SECTIONS } from "./data/questions.js";

const html = htm.bind(React.createElement);

const WRONG_KEY = "emf301c_wrong_ids_v1";
const THEME_KEY = "emf301c_theme_v1";

function loadWrongIds() {
  try {
    const raw = localStorage.getItem(WRONG_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    const valid = new Set(QUESTIONS.map((q) => q.id));
    return Array.isArray(arr) ? arr.filter((id) => valid.has(id)) : [];
  } catch {
    return [];
  }
}

function saveWrongIds(ids) {
  try {
    localStorage.setItem(WRONG_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function loadThemePref() {
  try {
    return localStorage.getItem(THEME_KEY) || "auto";
  } catch {
    return "auto";
  }
}

function resolveIsDark(pref) {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function setsEqual(a, b) {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}

function renderInlineItalics(text, keyPrefix) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return html`<em key=${`${keyPrefix}-em-${idx}`}>${part.slice(1, -1)}</em>`;
    }
    return part;
  });
}

function MathText({ text, katexReady }) {
  if (!text) return null;
  const tokens = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return html`
    <span>
      ${tokens.map((tok, i) => {
        if (tok.startsWith("$$") && tok.endsWith("$$") && tok.length > 4) {
          const expr = tok.slice(2, -2);
          if (katexReady && window.katex) {
            try {
              const rendered = window.katex.renderToString(expr, {
                displayMode: true,
                throwOnError: false,
                strict: false
              });
              return html`<span
                key=${i}
                class="katex-block"
                dangerouslySetInnerHTML=${{ __html: rendered }}
              />`;
            } catch {
              return tok;
            }
          }
          return tok;
        }
        if (tok.startsWith("$") && tok.endsWith("$") && tok.length > 2) {
          const expr = tok.slice(1, -1);
          if (katexReady && window.katex) {
            try {
              const rendered = window.katex.renderToString(expr, {
                displayMode: false,
                throwOnError: false,
                strict: false
              });
              return html`<span
                key=${i}
                class="katex-inline"
                dangerouslySetInnerHTML=${{ __html: rendered }}
              />`;
            } catch {
              return tok;
            }
          }
          return tok;
        }
        return renderInlineItalics(tok, i);
      })}
    </span>
  `;
}

function App() {
  const [themePref, setThemePref] = useState(loadThemePref);
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false
  );
  const [katexReady, setKatexReady] = useState(() => Boolean(window.katex));

  // Home setup states
  const [selectedSections, setSelectedSections] = useState(() => SECTIONS.map((s) => s.id));
  const [mode, setMode] = useState("practice"); // "practice" | "exam"
  const [countChoice, setCountChoice] = useState("all"); // 20 | 50 | "all"
  const [shuffleQ, setShuffleQ] = useState(true);
  const [wrongIds, setWrongIds] = useState(loadWrongIds);
  const [confirmClearWrong, setConfirmClearWrong] = useState(false);

  // Active session states
  const [screen, setScreen] = useState("home"); // "home" | "quiz" | "summary" | "review"
  const [deck, setDeck] = useState([]);
  const [idx, setIdx] = useState(0);
  const [picks, setPicks] = useState({}); // { [qid]: string[] }
  const [graded, setGraded] = useState({}); // { [qid]: boolean } (for practice mode)
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (!mq) return;
    const handler = (e) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const rootEl = document.documentElement;
    if (themePref === "auto") {
      rootEl.removeAttribute("data-theme");
    } else {
      rootEl.setAttribute("data-theme", themePref);
    }
    try {
      localStorage.setItem(THEME_KEY, themePref);
    } catch {
      // Ignore
    }
  }, [themePref]);

  useEffect(() => {
    if (window.katex) {
      setKatexReady(true);
      return;
    }
    const timer = setInterval(() => {
      if (window.katex) {
        setKatexReady(true);
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const isDark = themePref === "auto" ? systemDark : themePref === "dark";

  const toggleTheme = () => {
    setThemePref(isDark ? "light" : "dark");
  };

  const pool = useMemo(() => {
    const secSet = new Set(selectedSections);
    return QUESTIONS.filter((q) => secSet.has(q.section));
  }, [selectedSections]);

  const effectiveCount = useMemo(() => {
    if (countChoice === "all") return pool.length;
    return Math.min(Number(countChoice), pool.length);
  }, [countChoice, pool.length]);

  const toggleSection = (secId) => {
    setSelectedSections((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const updateWrongBank = (qid, isCorrect) => {
    setWrongIds((prev) => {
      const exists = prev.includes(qid);
      let next = prev;
      if (isCorrect && exists) {
        next = prev.filter((id) => id !== qid);
      } else if (!isCorrect && !exists) {
        next = [...prev, qid];
      }
      if (next !== prev) saveWrongIds(next);
      return next;
    });
  };

  const startSession = (sourceList, sessionMode = mode) => {
    if (!sourceList.length) return;
    let items = shuffleQ ? shuffleArray(sourceList) : [...sourceList];
    if (sessionMode !== "wrong_only" && countChoice !== "all") {
      items = items.slice(0, Number(countChoice));
    }
    setDeck(items);
    setIdx(0);
    setPicks({});
    setGraded({});
    setConfirmSubmit(false);
    setMode(sessionMode === "wrong_only" ? "practice" : sessionMode);
    setScreen("quiz");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const startWrongReview = () => {
    const wrongSet = new Set(wrongIds);
    const list = QUESTIONS.filter((q) => wrongSet.has(q.id));
    startSession(list, "wrong_only");
  };

  const currentQ = deck[idx] || null;

  const gradeQuestion = (q, selectedLetters) => {
    const ok = setsEqual(selectedLetters, q.answer);
    setGraded((prev) => ({ ...prev, [q.id]: true }));
    updateWrongBank(q.id, ok);
  };

  const handleOptionClick = (letter) => {
    if (!currentQ || screen === "review") return;
    const isAlreadyGraded = mode === "practice" && graded[currentQ.id];
    if (isAlreadyGraded) return;

    const cur = picks[currentQ.id] || [];
    if (mode === "practice" && currentQ.chooseCount === 1) {
      const next = [letter];
      setPicks((prev) => ({ ...prev, [currentQ.id]: next }));
      gradeQuestion(currentQ, next);
      return;
    }

    if (mode === "exam" && currentQ.chooseCount === 1) {
      const next = cur.includes(letter) ? [] : [letter];
      setPicks((prev) => ({ ...prev, [currentQ.id]: next }));
      setConfirmSubmit(false);
      return;
    }

    // Multi-select toggle
    const next = cur.includes(letter)
      ? cur.filter((x) => x !== letter)
      : [...cur, letter].sort();
    setPicks((prev) => ({ ...prev, [currentQ.id]: next }));
    setConfirmSubmit(false);
  };

  const handleCheckMulti = () => {
    if (!currentQ) return;
    const cur = picks[currentQ.id] || [];
    if (!cur.length) return;
    gradeQuestion(currentQ, cur);
  };

  const submitExam = () => {
    const unanswered = deck.filter((q) => !(picks[q.id] && picks[q.id].length)).length;
    if (unanswered > 0 && !confirmSubmit) {
      setConfirmSubmit(true);
      return;
    }
    // Persist wrong answers & remove right ones
    setWrongIds((prev) => {
      const set = new Set(prev);
      for (const q of deck) {
        const cur = picks[q.id] || [];
        if (setsEqual(cur, q.answer)) {
          set.delete(q.id);
        } else {
          set.add(q.id);
        }
      }
      const next = [...set];
      saveWrongIds(next);
      return next;
    });
    setConfirmSubmit(false);
    setScreen("summary");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goIndex = (nextIdx) => {
    if (nextIdx < 0 || nextIdx >= deck.length) return;
    setIdx(nextIdx);
    setConfirmSubmit(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Keyboard shortcuts for desktop users
  useEffect(() => {
    if (screen !== "quiz" && screen !== "review") return;
    const onKeyDown = (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goIndex(idx - 1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goIndex(idx + 1);
        return;
      }

      if (!currentQ) return;
      const optKeys = Object.keys(currentQ.options).sort();

      if (e.key === "Enter") {
        if (screen === "quiz" && mode === "practice" && currentQ.chooseCount > 1 && !graded[currentQ.id]) {
          const cur = picks[currentQ.id] || [];
          if (cur.length > 0) {
            e.preventDefault();
            gradeQuestion(currentQ, cur);
            return;
          }
        }
        if (idx < deck.length - 1) {
          e.preventDefault();
          goIndex(idx + 1);
        }
        return;
      }

      if (screen !== "quiz") return;
      const upper = e.key.toUpperCase();
      let chosen = null;
      if (optKeys.includes(upper)) {
        chosen = upper;
      } else if (/^[1-6]$/.test(e.key)) {
        const numIdx = Number(e.key) - 1;
        if (numIdx < optKeys.length) chosen = optKeys[numIdx];
      }
      if (chosen) {
        e.preventDefault();
        handleOptionClick(chosen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screen, idx, deck, currentQ, mode, graded, picks]);

  // Stats computation
  const stats = useMemo(() => {
    let correct = 0;
    let answered = 0;
    const wrongList = [];
    const bySection = {};

    for (const q of deck) {
      if (!bySection[q.section]) {
        bySection[q.section] = { label: q.sectionLabel, total: 0, correct: 0 };
      }
      bySection[q.section].total += 1;

      const cur = picks[q.id] || [];
      const isGraded = screen === "summary" || screen === "review" || (mode === "practice" && graded[q.id]);
      if (cur.length > 0) answered += 1;
      if (isGraded) {
        if (setsEqual(cur, q.answer)) {
          correct += 1;
          bySection[q.section].correct += 1;
        } else {
          wrongList.push(q);
        }
      }
    }
    const gradedCount =
      screen === "summary" || screen === "review"
        ? deck.length
        : deck.filter((q) => graded[q.id]).length;

    return { correct, answered, gradedCount, wrongList, bySection };
  }, [deck, picks, graded, mode, screen]);

  const themeToggleBtn = html`
    <button
      type="button"
      class="icon-btn"
      onClick=${toggleTheme}
      aria-label=${isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
      title=${isDark ? "Giao diện sáng" : "Giao diện tối"}
    >
      ${isDark
        ? html`<${Sun} size=${18} strokeWidth=${1.75} />`
        : html`<${Moon} size=${18} strokeWidth=${1.75} />`}
    </button>
  `;

  // === HOME SCREEN ===
  if (screen === "home") {
    return html`
      <main>
        <div class="header-row">
          <div>
            <h1>
              <${Zap} size=${24} strokeWidth=${1.9} />
              <span>Quiz EMF301c</span>
            </h1>
            <p class="mute">
              ${QUESTIONS.length} câu Điện từ học tổng hợp từ 6 thư mục đề thi (đã lọc trùng). Bấm chọn, chấm liền, giải thích tiếng Việt theo bài giảng.
            </p>
          </div>
          ${themeToggleBtn}
        </div>

        <section class="card">
          <h2>Phần muốn cày</h2>
          <div class="chips">
            ${SECTIONS.map((sec) => {
              const active = selectedSections.includes(sec.id);
              return html`
                <button
                  key=${sec.id}
                  type="button"
                  class="chip chip-col"
                  aria-pressed=${active}
                  onClick=${() => toggleSection(sec.id)}
                >
                  <span>${sec.label} (${sec.count})</span>
                  <span class="chip-sub">${sec.subtitle}</span>
                </button>
              `;
            })}
          </div>
        </section>

        <section class="card">
          <h2>Chế độ</h2>
          <div class="chips">
            <button
              type="button"
              class="chip"
              aria-pressed=${mode === "practice"}
              onClick=${() => setMode("practice")}
            >
              <${BookOpen} size=${17} strokeWidth=${1.75} />
              <span>Luyện: chấm từng câu</span>
            </button>
            <button
              type="button"
              class="chip"
              aria-pressed=${mode === "exam"}
              onClick=${() => setMode("exam")}
            >
              <${FileText} size=${17} strokeWidth=${1.75} />
              <span>Thi thử: chấm khi nộp</span>
            </button>
          </div>

          <h2 class="group-gap">Số câu</h2>
          <div class="chips">
            ${[
              { val: 20, label: "20 câu random" },
              { val: 50, label: "50 câu random" },
              { val: "all", label: "Tất cả" }
            ].map(
              (opt) => html`
                <button
                  key=${String(opt.val)}
                  type="button"
                  class="chip"
                  aria-pressed=${countChoice === opt.val}
                  onClick=${() => setCountChoice(opt.val)}
                >
                  ${opt.label}
                </button>
              `
            )}
            <button
              type="button"
              class="chip"
              aria-pressed=${shuffleQ}
              onClick=${() => setShuffleQ((v) => !v)}
            >
              <${Shuffle} size=${16} strokeWidth=${1.75} />
              <span>Trộn thứ tự câu</span>
            </button>
          </div>
        </section>

        <div class="action-row">
          <button
            type="button"
            class="pri grow"
            disabled=${effectiveCount === 0}
            onClick=${() => startSession(pool, mode)}
          >
            <${Play} size=${18} strokeWidth=${1.85} />
            <span>
              ${effectiveCount === 0
                ? "Hãy chọn ít nhất 1 phần"
                : `Vào học thôi (${effectiveCount} câu)`}
            </span>
          </button>

          <button
            type="button"
            disabled=${wrongIds.length === 0}
            onClick=${startWrongReview}
          >
            <${RotateCcw} size=${17} strokeWidth=${1.75} />
            <span>Ôn câu sai (${wrongIds.length})</span>
          </button>

          ${wrongIds.length > 0 &&
          html`
            <button
              type="button"
              class=${confirmClearWrong ? "warn-btn" : "icon-btn"}
              onClick=${() => {
                if (!confirmClearWrong) {
                  setConfirmClearWrong(true);
                  return;
                }
                setWrongIds([]);
                saveWrongIds([]);
                setConfirmClearWrong(false);
              }}
              title="Xóa danh sách câu sai"
              aria-label="Xóa danh sách câu sai"
            >
              <${Trash2} size=${17} strokeWidth=${1.75} />
              ${confirmClearWrong ? html`<span>Xác nhận xóa</span>` : null}
            </button>
          `}
        </div>

        <section class="card">
          <div class="note-list">
            <div style=${{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 600, color: "var(--ink)" }}>
              <${Info} size=${16} strokeWidth=${1.75} />
              <span>Mẹo sử dụng & Nguồn dữ liệu</span>
            </div>
            <p>
              • Trên máy tính: dùng phím <b>A–F</b> hoặc <b>1–6</b> để chọn đáp án, <b>Enter</b> để kiểm tra / qua câu sau, <b>←</b> <b>→</b> để chuyển câu.
            </p>
            <p>
              • Các câu làm sai được lưu tự động trên trình duyệt thiết bị; khi bạn ôn lại và trả lời đúng, câu đó sẽ tự động được gỡ khỏi danh sách sai.
            </p>
            <p>
              • Thư mục <b>1</b> trùng hoàn toàn 50 câu với <b>EMF301c SP26 FE 16H20</b> nên đã gộp chung một bộ có đáp án gốc. Bộ <b>SP26 RE</b> bỏ 3 câu lỗi <code>[no text]</code> (#15, #21, #34). Bộ <b>FA26 FE</b> đã lọc bỏ 22 câu trùng, giữ lại 28 câu mới kèm đáp án gốc. Đáp án & giải thích toàn bộ bộ đề đều đối chiếu trực tiếp từ 20 tài liệu bài giảng Tuần 1–4.
            </p>
          </div>
        </section>
      </main>
    `;
  }

  // === SCORE SUMMARY SCREEN ===
  if (screen === "summary") {
    const pct = deck.length ? Math.round((stats.correct / deck.length) * 100) : 0;
    let cheer = "Chưa sao hết, bấm xem lại giải thích và ôn các câu sai vài vòng là nắm chắc ngay.";
    if (pct >= 80) cheer = "Quá vững luôn! Kiến thức điện từ học đã rất chắc rồi.";
    else if (pct >= 50) cheer = "Khá ổn rồi đó! Cày lại các câu còn nhầm để lên hẳn mốc 80%+ nhé.";

    return html`
      <main>
        <div class="header-row">
          <button type="button" onClick=${() => setScreen("home")}>
            <${ArrowLeft} size=${17} strokeWidth=${1.75} />
            <span>Trang chủ</span>
          </button>
          ${themeToggleBtn}
        </div>

        <section class="card">
          <div class="tags">
            <span class="tag">
              <${Award} size=${14} strokeWidth=${1.8} />
              <span>Kết quả thi thử</span>
            </span>
          </div>
          <div class="score-big">${stats.correct}/${deck.length}</div>
          <p class="mute" style=${{ fontSize: "1rem", marginBottom: "6px" }}>
            ${pct}% chính xác — ${cheer}
          </p>

          <div class="breakdown">
            ${Object.entries(stats.bySection).map(
              ([secId, info]) => html`
                <div key=${secId} class="breakdown-item">
                  <div style=${{ fontWeight: 700 }}>${info.label}</div>
                  <div class="mute">${info.correct}/${info.total} câu đúng</div>
                </div>
              `
            )}
          </div>

          <div class="action-row" style=${{ marginBottom: 0 }}>
            <button
              type="button"
              class="pri"
              onClick=${() => {
                setIdx(0);
                setScreen("review");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <${Eye} size=${17} strokeWidth=${1.75} />
              <span>Xem lại bài</span>
            </button>

            ${stats.wrongList.length > 0 &&
            html`
              <button
                type="button"
                onClick=${() => startSession(stats.wrongList, "wrong_only")}
              >
                <${RotateCcw} size=${17} strokeWidth=${1.75} />
                <span>Làm lại ${stats.wrongList.length} câu sai</span>
              </button>
            `}

            <button type="button" onClick=${() => setScreen("home")}>
              <${ArrowLeft} size=${17} strokeWidth=${1.75} />
              <span>Về trang chủ</span>
            </button>
          </div>
        </section>
      </main>
    `;
  }

  // === QUIZ & REVIEW SCREEN ===
  if (!currentQ) return null;
  const curPicks = picks[currentQ.id] || [];
  const isRevealed = screen === "review" || (mode === "practice" && Boolean(graded[currentQ.id]));
  const isExactRight = setsEqual(curPicks, currentQ.answer);
  const pctBar = deck.length ? ((idx + 1) / deck.length) * 100 : 0;
  const unansweredCount = deck.filter((q) => !(picks[q.id] && picks[q.id].length)).length;

  const statusText =
    screen === "review"
      ? `Xem lại ${idx + 1}/${deck.length} · đúng ${stats.correct}/${deck.length}`
      : mode === "practice"
        ? `Câu ${idx + 1}/${deck.length} · đúng ${stats.correct}/${stats.gradedCount}`
        : `Câu ${idx + 1}/${deck.length} · đã chọn ${stats.answered}/${deck.length}`;

  return html`
    <main>
      <div class="quiz-topbar">
        <button type="button" onClick=${() => setScreen("home")}>
          <${ArrowLeft} size=${17} strokeWidth=${1.75} />
          <span>Trang chủ</span>
        </button>

        <div class="quiz-topbar-right">
          <span class="mute status-text">${statusText}</span>
          ${themeToggleBtn}
        </div>
      </div>

      <div class="bar" aria-hidden="true">
        <i style=${{ width: `${pctBar}%` }}></i>
      </div>

      <article class="card">
        <div class="tags">
          <span class="tag">${currentQ.sectionLabel} · #${currentQ.num}</span>
          ${currentQ.chooseCount > 1 &&
          html`<span class="tag warn-tag">Chọn ${currentQ.chooseCount} đáp án</span>`}
        </div>

        <div class="q">
          <${MathText} text=${currentQ.question} katexReady=${katexReady} />
        </div>

        <div class="opts">
          ${Object.entries(currentQ.options)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([letter, optText]) => {
              const picked = curPicks.includes(letter);
              const isAns = currentQ.answer.includes(letter);

              let cls = "opt";
              let statusBadge = null;

              if (isRevealed) {
                if (isAns) {
                  cls += " ok";
                  statusBadge = html`
                    <em class="status">
                      <${Check} size=${15} strokeWidth=${2.2} />
                      <span>${picked ? "Đúng" : "Đáp án"}</span>
                    </em>
                  `;
                } else if (picked) {
                  cls += " no";
                  statusBadge = html`
                    <em class="status">
                      <${X} size=${15} strokeWidth=${2.2} />
                      <span>Sai</span>
                    </em>
                  `;
                }
              } else if (picked) {
                cls += " sel";
              }

              return html`
                <button
                  key=${letter}
                  type="button"
                  class=${cls}
                  aria-pressed=${picked}
                  disabled=${isRevealed}
                  onClick=${() => handleOptionClick(letter)}
                >
                  <b class="badge">${letter}</b>
                  <span class="opt-text">
                    <${MathText} text=${optText} katexReady=${katexReady} />
                  </span>
                  ${statusBadge}
                </button>
              `;
            })}
        </div>

        ${screen === "quiz" &&
        mode === "practice" &&
        currentQ.chooseCount > 1 &&
        !isRevealed &&
        html`
          <div class="check-wrap">
            <button
              type="button"
              class="pri"
              disabled=${curPicks.length === 0}
              onClick=${handleCheckMulti}
            >
              <${CheckCircle2} size=${17} strokeWidth=${1.8} />
              <span>Kiểm tra (${curPicks.length}/${currentQ.chooseCount})</span>
            </button>
          </div>
        `}

        ${isRevealed &&
        html`
          <div class="fb" role="status">
            ${isExactRight
              ? html`
                  <div class="verdict vok">
                    <${CheckCircle2} size=${18} strokeWidth=${1.9} />
                    <span>Chính xác! Đáp án: ${currentQ.answer.join(", ")}</span>
                  </div>
                `
              : curPicks.length === 0
                ? html`
                    <div class="verdict vno">
                      <${Eye} size=${18} strokeWidth=${1.9} />
                      <span>Câu này bỏ trống. Đáp án: ${currentQ.answer.join(", ")}</span>
                    </div>
                  `
                : html`
                    <div class="verdict vno">
                      <${XCircle} size=${18} strokeWidth=${1.9} />
                      <span>Chưa đúng rồi. Đáp án: ${currentQ.answer.join(", ")}</span>
                    </div>
                  `}
            <div class="explain">
              <${MathText} text=${currentQ.explain} katexReady=${katexReady} />
            </div>
          </div>
        `}
      </article>

      <div class="nav-row sticky-mobile">
        <button type="button" disabled=${idx === 0} onClick=${() => goIndex(idx - 1)}>
          <${ChevronLeft} size=${17} strokeWidth=${1.8} />
          <span>Câu trước</span>
        </button>

        ${screen === "quiz" && mode === "exam"
          ? html`
              <button
                type="button"
                class=${confirmSubmit ? "warn-btn" : ""}
                onClick=${submitExam}
              >
                <span>
                  ${confirmSubmit
                    ? `Bấm lại để nộp (${unansweredCount} trống)`
                    : "Nộp bài"}
                </span>
              </button>
            `
          : screen === "review"
            ? html`
                <button type="button" onClick=${() => setScreen("summary")}>
                  <${Award} size=${17} strokeWidth=${1.75} />
                  <span>Xem điểm</span>
                </button>
              `
            : null}

        <button
          type="button"
          class="pri"
          disabled=${idx >= deck.length - 1}
          onClick=${() => goIndex(idx + 1)}
        >
          <span>Câu sau</span>
          <${ChevronRight} size=${17} strokeWidth=${1.8} />
        </button>
      </div>

      <details class="card">
        <summary>
          <span style=${{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <${Grid3X3} size=${17} strokeWidth=${1.75} />
            <span>Nhảy tới câu bất kỳ (${deck.length} câu)</span>
          </span>
          <${ChevronDown} size=${17} strokeWidth=${1.75} />
        </summary>
        <div class="grid">
          ${deck.map((q, qIdx) => {
            const p = picks[q.id] || [];
            const qGraded = screen === "review" || (mode === "practice" && graded[q.id]);
            let cls = qIdx === idx ? "cur" : "";
            if (qGraded) {
              cls += setsEqual(p, q.answer) ? " g-ok" : " g-no";
            } else if (p.length > 0) {
              cls += " g-pick";
            }
            return html`
              <button
                key=${q.id}
                type="button"
                class=${cls.trim()}
                onClick=${() => goIndex(qIdx)}
              >
                ${qIdx + 1}
              </button>
            `;
          })}
        </div>
      </details>
    </main>
  `;
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
