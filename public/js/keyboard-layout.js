// US ANSI 60% 배열. 화면 키보드·스킨 그림·열 지도가 같은 표를 쓴다. [기본 글자, Shift 글자, 손가락, 너비(1=기본 키)]
export const LAYOUT = Object.freeze([
  [['`', '~', 'LP'], ['1', '!', 'LP'], ['2', '@', 'LR'], ['3', '#', 'LM'], ['4', '$', 'LI'], ['5', '%', 'LI'], ['6', '^', 'RI'],
    ['7', '&', 'RI'], ['8', '*', 'RM'], ['9', '(', 'RR'], ['0', ')', 'RP'], ['-', '_', 'RP'], ['=', '+', 'RP'], ['Backspace', null, 'RP', 2]],
  [['Tab', null, 'LP', 1.5], ['q', 'Q', 'LP'], ['w', 'W', 'LR'], ['e', 'E', 'LM'], ['r', 'R', 'LI'], ['t', 'T', 'LI'], ['y', 'Y', 'RI'],
    ['u', 'U', 'RI'], ['i', 'I', 'RM'], ['o', 'O', 'RR'], ['p', 'P', 'RP'], ['[', '{', 'RP'], [']', '}', 'RP'], ['\\', '|', 'RP', 1.5]],
  [['Caps', null, 'LP', 1.75], ['a', 'A', 'LP'], ['s', 'S', 'LR'], ['d', 'D', 'LM'], ['f', 'F', 'LI'], ['g', 'G', 'LI'], ['h', 'H', 'RI'],
    ['j', 'J', 'RI'], ['k', 'K', 'RM'], ['l', 'L', 'RR'], [';', ':', 'RP'], ["'", '"', 'RP'], ['Enter', null, 'RP', 2.25]],
  [['ShiftLeft', null, 'LP', 2.25], ['z', 'Z', 'LP'], ['x', 'X', 'LR'], ['c', 'C', 'LM'], ['v', 'V', 'LI'], ['b', 'B', 'LI'], ['n', 'N', 'RI'],
    ['m', 'M', 'RI'], [',', '<', 'RM'], ['.', '>', 'RR'], ['/', '?', 'RP'], ['ShiftRight', null, 'RP', 2.75]],
  [['CtrlLeft', null, 'LP', 1.25], ['MetaLeft', null, 'LP', 1.25], ['AltLeft', null, 'TH', 1.25], ['Space', null, 'TH', 6.25],
    ['AltRight', null, 'TH', 1.25], ['MetaRight', null, 'RP', 1.25], ['Menu', null, 'RP', 1.25], ['CtrlRight', null, 'RP', 1.25]]
]);
export const ROW_UNITS = 15;
const ACCENT_KEYS = new Set(['Enter', 'Backspace']);

// 키를 자리(x·y, 키 단위)와 역할(글자 alpha · 기능 mod · 포인트 accent)이 붙은 한 줄 목록으로 펼친다
export const KEYS = Object.freeze(LAYOUT.flatMap((row, y) => {
  let x = 0;
  return row.map(([id, shifted, finger, width = 1]) => {
    const role = ACCENT_KEYS.has(id) ? 'accent' : id.length > 1 && id !== 'Space' ? 'mod' : 'alpha';
    const key = Object.freeze({ id, shifted, finger, width, x, y, role });
    x += width;
    return key;
  });
}));
