// 코드 쓰기 화면: 프로그램 전체를 에디터처럼 보여 주고, 지금 줄만 글자마다 맞음·틀림을 칠한다.
import { LANGUAGES, TOKEN_KINDS } from './tokens.js';

const PIECE_PATTERN = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#?[A-Za-z_]\w*|\d+|\s+|./g;

// 한 줄을 문법 종류로 나눈다. 반환: [{ text, kind }]. O(글자 수)
export function highlightCode(text, languageKey) {
  const groups = LANGUAGES[languageKey]?.groups ?? {};
  const has = (kind, word) => groups[kind]?.includes(word);
  return (text.match(PIECE_PATTERN) ?? []).map(part => {
    if (/^["'\d]/.test(part)) return { text: part, kind: 'literal' };
    if (/^#[A-Za-z]/.test(part)) return { text: part, kind: 'directive' };
    if (/^[A-Za-z_]/.test(part)) return { text: part, kind: ['keyword', 'type', 'builtin'].find(kind => has(kind, part)) ?? null };
    return { text: part, kind: null };
  });
}

function element(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createCodeView(container) {
  let shownEngine = null;
  let rowNodes = new Map();
  let characterNodes = [];
  let activeNumber = null;

  // 글자마다 span을 만들어 두고, 칠 때는 클래스만 바꾼다
  function buildRow(row, languageKey) {
    const node = element('div', 'code-row');
    node.dataset.line = row.number;
    node.style.setProperty('--indent', row.indent);
    for (const part of highlightCode(row.text, languageKey)) {
      for (const character of part.text) {
        const span = element('span', `ch${character === ' ' ? ' space' : ''}`, character);
        if (part.kind) span.style.setProperty('--kind-color', `var(--kind-${part.kind}, ${TOKEN_KINDS[part.kind].color})`);
        node.appendChild(span);
      }
    }
    return node;
  }

  function build(engine, languageKey) {
    shownEngine = engine;
    activeNumber = null;
    rowNodes = new Map(engine.rows.map(row => [row.number, buildRow(row, languageKey)]));
    container.replaceChildren(...rowNodes.values());
    container.scrollTop = 0;
  }

  function activate(engine) {
    const number = engine.current.number;
    characterNodes.forEach(node => node.classList.remove('next', 'wrong'));
    for (const [rowNumber, node] of rowNodes) {
      node.classList.toggle('done', rowNumber < number);
      node.classList.toggle('active', rowNumber === number);
    }
    activeNumber = number;
    const node = rowNodes.get(number);
    characterNodes = [...node.children];
    // 지금 줄이 늘 위에서 삼분의 일쯤에 오게 굴린다
    container.scrollTop = node.offsetTop - container.clientHeight / 3;
  }

  function render(engine, languageKey) {
    if (engine !== shownEngine) build(engine, languageKey);
    if (engine.current.number !== activeNumber) activate(engine);
    engine.getCharacterStates().forEach((state, index) => {
      const node = characterNodes[index];
      node.classList.toggle('correct', state === 'correct');
      node.classList.toggle('wrong', state === 'wrong');
      node.classList.toggle('next', state === 'current');
    });
  }

  return { render, activeRow: () => rowNodes.get(activeNumber) ?? container };
}
