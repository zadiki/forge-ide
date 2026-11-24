'use strict';
/* Forge themes. Each theme sets the UI colours (CSS variables), the editor's syntax colours and the terminal's 16 ANSI colours.
   Custom themes: drop a .json file with the same shape into ~/.config/Forge/themes/ (any field you leave out
   is taken from the built-in theme named in "extends", or Forge Dark / Forge Light by "type"). */

const ANSI_KEYS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];

const BUILTIN_THEMES = [
  {
    id: 'forge-dark', name: 'Forge Dark', type: 'dark',
    ui: {
      bg0: '#0B0D11', bg1: '#0F1115', bg2: '#14171D', bg3: '#1C2029', hover: '#191D25', panel: '#161A21',
      line: '#242832', line2: '#2E333E', line3: '#3A404D', lineSoft: '#1A1D24',
      text: '#D6DAE1', text2: '#A9B1BE', muted: '#8A93A3',
      accent: '#6EA8FE', accentHover: '#8BBBFF', accentSoft: '#16233A', accentText: '#CFE1FF', onAccent: '#0B0D11',
      seg: '#262B36', sel: '#22324D', scroll: '#262B35',
      warn: '#F2B33D', ok: '#A3D9A5', danger: '#F28F6B', teal: '#62D2C4',
      overlay: 'rgba(5,6,9,.45)', shadow: 'rgba(0,0,0,.45)'
    },
    syntax: { kw: '#C9A7FF', str: '#A3D9A5', num: '#F2B33D', cm: '#8A93A3', ty: '#62D2C4', fn: '#7FB8FF', pn: '#A9B1BE', id: '#D6DAE1', tag: '#7FB8FF', attr: '#C9A7FF', re: '#F28F6B', lineNo: '#5F6879', lineHi: '#171B23', editorSel: '#2A3A55' },
    terminal: ['#1C2029', '#F28F6B', '#A3D9A5', '#F2B33D', '#7FB8FF', '#C9A7FF', '#62D2C4', '#D6DAE1',
      '#6E7789', '#FFAB8C', '#BDE8BE', '#FFCB66', '#A5CCFF', '#DCC4FF', '#8AE3D8', '#FFFFFF']
  },
  {
    id: 'forge-light', name: 'Forge Light', type: 'light',
    ui: {
      bg0: '#F1F3F6', bg1: '#FFFFFF', bg2: '#F7F8FA', bg3: '#E4E8EF', hover: '#ECEFF4', panel: '#FFFFFF',
      line: '#DCE0E7', line2: '#CBD1DA', line3: '#AEB6C3', lineSoft: '#EAECF0',
      text: '#1D232C', text2: '#3F4856', muted: '#5D6676',
      accent: '#2563EB', accentHover: '#1D4ED8', accentSoft: '#E2EBFD', accentText: '#1E3A8A', onAccent: '#FFFFFF',
      seg: '#FFFFFF', sel: '#D9E5FC', scroll: '#C9CFD9',
      warn: '#A35F00', ok: '#2E7D32', danger: '#C2410C', teal: '#0E7C70',
      overlay: 'rgba(20,24,32,.25)', shadow: 'rgba(15,20,30,.18)'
    },
    syntax: { kw: '#8338D4', str: '#2E7D32', num: '#A35F00', cm: '#6A7380', ty: '#0E7C70', fn: '#1D5FC9', pn: '#4A5361', id: '#1D232C', tag: '#1D5FC9', attr: '#8338D4', re: '#C2410C', lineNo: '#9AA2AF', lineHi: '#F4F6F9', editorSel: '#CFDDFB' },
    terminal: ['#1D232C', '#C2410C', '#2E7D32', '#9A6700', '#1D5FC9', '#8338D4', '#0E7C70', '#6A7380',
      '#4A5361', '#D9480F', '#388E3C', '#B26B00', '#2563EB', '#9D4EDD', '#0F8C80', '#8A93A3']
  },
  {
    id: 'midnight', name: 'Midnight Blue', type: 'dark',
    ui: {
      bg0: '#0A1020', bg1: '#0E1528', bg2: '#111A30', bg3: '#1A2540', hover: '#16203A', panel: '#121B33',
      line: '#1F2A44', line2: '#2A3654', line3: '#3A4766', lineSoft: '#152036',
      text: '#D8E0F0', text2: '#AEB9CF', muted: '#8B97B0',
      accent: '#7AA2FF', accentHover: '#9CB9FF', accentSoft: '#18264A', accentText: '#D3E0FF', onAccent: '#0A1020',
      seg: '#22304F', sel: '#22345E', scroll: '#26324F',
      warn: '#F5C36B', ok: '#8BD5A0', danger: '#FF9A7A', teal: '#6FD6E8',
      overlay: 'rgba(3,6,14,.5)', shadow: 'rgba(0,0,0,.5)'
    },
    syntax: { kw: '#C792EA', str: '#C3E88D', num: '#F78C6C', cm: '#7F8BA6', ty: '#FFCB6B', fn: '#82AAFF', pn: '#A6B1CC', id: '#D8E0F0', tag: '#F07178', attr: '#C792EA', re: '#89DDFF', lineNo: '#4B5878', lineHi: '#131D35', editorSel: '#263A66' },
    terminal: ['#1A2540', '#F07178', '#C3E88D', '#FFCB6B', '#82AAFF', '#C792EA', '#89DDFF', '#D8E0F0',
      '#5B6A8C', '#FF8B92', '#DDFFA7', '#FFE585', '#9CC4FF', '#E1ACFF', '#A3F7FF', '#FFFFFF']
  },
  {
    id: 'solarized-dark', name: 'Solarized Dark', type: 'dark',
    ui: {
      bg0: '#00212B', bg1: '#002B36', bg2: '#04313C', bg3: '#073642', hover: '#063540', panel: '#04313C',
      line: '#0A4250', line2: '#12505F', line3: '#1C6070', lineSoft: '#053440',
      text: '#C9D3D3', text2: '#A3B1B1', muted: '#8A9C9E',
      accent: '#3A9AE0', accentHover: '#5BB0EA', accentSoft: '#0A3D55', accentText: '#CBE8FF', onAccent: '#002B36',
      seg: '#0A4250', sel: '#0D4A63', scroll: '#0F4E5C',
      warn: '#C8A000', ok: '#9DB300', danger: '#E5544F', teal: '#2AA198',
      overlay: 'rgba(0,10,14,.5)', shadow: 'rgba(0,0,0,.45)'
    },
    syntax: { kw: '#859900', str: '#2AA198', num: '#D33682', cm: '#7A8C8E', ty: '#B58900', fn: '#268BD2', pn: '#93A1A1', id: '#C9D3D3', tag: '#268BD2', attr: '#B58900', re: '#CB4B16', lineNo: '#4F6B72', lineHi: '#05323E', editorSel: '#0D4A63' },
    terminal: ['#073642', '#DC322F', '#859900', '#B58900', '#268BD2', '#D33682', '#2AA198', '#EEE8D5',
      '#586E75', '#CB4B16', '#93A1A1', '#B9A44A', '#839496', '#6C71C4', '#5FC4BA', '#FDF6E3']
  },
  {
    id: 'solarized-light', name: 'Solarized Light', type: 'light',
    ui: {
      bg0: '#EEE8D5', bg1: '#FDF6E3', bg2: '#F5EFDC', bg3: '#E6DFC8', hover: '#EFE9D6', panel: '#FDF6E3',
      line: '#DDD6C1', line2: '#CFC7AF', line3: '#B9B19A', lineSoft: '#EAE4D0',
      text: '#073642', text2: '#3D5A63', muted: '#5A6A6C',
      accent: '#1F6FB0', accentHover: '#185C93', accentSoft: '#E0E9EE', accentText: '#0B3A5E', onAccent: '#FDF6E3',
      seg: '#FDF6E3', sel: '#D7E3EA', scroll: '#D5CDB6',
      warn: '#8A6700', ok: '#5F7200', danger: '#C62E2B', teal: '#1E7F78',
      overlay: 'rgba(40,36,20,.2)', shadow: 'rgba(60,50,20,.18)'
    },
    syntax: { kw: '#5F7200', str: '#1E7F78', num: '#B02A6D', cm: '#7A8784', ty: '#8A6700', fn: '#1F6FB0', pn: '#586E75', id: '#073642', tag: '#1F6FB0', attr: '#8A6700', re: '#B5400F', lineNo: '#A7A08A', lineHi: '#F5EEDA', editorSel: '#E3DCC4' },
    terminal: ['#073642', '#C62E2B', '#5F7200', '#8A6700', '#1F6FB0', '#B02A6D', '#1E7F78', '#93A1A1',
      '#586E75', '#B5400F', '#6E8300', '#9A7800', '#2A7BC0', '#5D61B3', '#22918A', '#657B83']
  },
  {
    id: 'high-contrast', name: 'High Contrast', type: 'hc',
    ui: {
      bg0: '#000000', bg1: '#000000', bg2: '#050505', bg3: '#1C1C1C', hover: '#141414', panel: '#0A0A0A',
      line: '#707070', line2: '#8F8F8F', line3: '#B5B5B5', lineSoft: '#3D3D3D',
      text: '#FFFFFF', text2: '#F2F2F2', muted: '#D4D4D4',
      accent: '#3FD1FF', accentHover: '#7FE0FF', accentSoft: '#00344A', accentText: '#FFFFFF', onAccent: '#000000',
      seg: '#2A2A2A', sel: '#00475F', scroll: '#707070',
      warn: '#FFD23F', ok: '#7CFF7C', danger: '#FF7A5C', teal: '#3FFFE0',
      overlay: 'rgba(0,0,0,.6)', shadow: 'rgba(0,0,0,.7)'
    },
    syntax: { kw: '#D7A6FF', str: '#9CFF9C', num: '#FFD23F', cm: '#C2C2C2', ty: '#6FFFE9', fn: '#8CC8FF', pn: '#FFFFFF', id: '#FFFFFF', tag: '#8CC8FF', attr: '#D7A6FF', re: '#FF9F7A', lineNo: '#B5B5B5', lineHi: '#0F0F0F', editorSel: '#00475F' },
    terminal: ['#000000', '#FF7A5C', '#7CFF7C', '#FFD23F', '#8CC8FF', '#D7A6FF', '#3FFFE0', '#FFFFFF',
      '#9E9E9E', '#FF9F85', '#A8FFA8', '#FFE27A', '#B5DCFF', '#E6C7FF', '#8CFFF0', '#FFFFFF']
  }
];

const THEME_SYSTEM = { id: 'system', name: 'Follow System (Forge Dark / Light)', type: 'auto' };

function cssVarName(k) { return '--' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()); }

/** Fill a (possibly partial, user-supplied) theme from its base so every field exists. */
function completeTheme(t, all) {
  const baseId = t.extends || (t.type === 'light' ? 'forge-light' : 'forge-dark');
  const base = all.find(x => x.id === baseId) || BUILTIN_THEMES[0];
  const terminal = Array.isArray(t.terminal) && t.terminal.length === 16 ? t.terminal : base.terminal;
  return {
    id: t.id, name: t.name || t.id, type: t.type || base.type, custom: !!t.custom, file: t.file,
    ui: Object.assign({}, base.ui, t.ui || {}),
    syntax: Object.assign({}, base.syntax, t.syntax || {}),
    terminal
  };
}

function xtermThemeOf(t) {
  const o = {
    background: t.ui.bg1, foreground: t.ui.text, cursor: t.ui.text, cursorAccent: t.ui.bg1,
    selectionBackground: t.syntax.editorSel
  };
  ANSI_KEYS.forEach((k, i) => { o[k] = t.terminal[i]; });
  return o;
}

function monacoThemeOf(t) {
  const s = t.syntax, u = t.ui;
  const c = (x) => String(x).replace('#', '');
  return {
    base: t.type === 'light' ? 'vs' : t.type === 'hc' ? 'hc-black' : 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: c(s.id) },
      { token: 'comment', foreground: c(s.cm), fontStyle: 'italic' },
      { token: 'keyword', foreground: c(s.kw) },
      { token: 'string', foreground: c(s.str) },
      { token: 'string.escape', foreground: c(s.ty) },
      { token: 'number', foreground: c(s.num) },
      { token: 'regexp', foreground: c(s.re) },
      { token: 'type', foreground: c(s.ty) },
      { token: 'type.identifier', foreground: c(s.ty) },
      { token: 'identifier', foreground: c(s.id) },
      { token: 'delimiter', foreground: c(s.pn) },
      { token: 'tag', foreground: c(s.tag) },
      { token: 'attribute.name', foreground: c(s.attr) },
      { token: 'attribute.value', foreground: c(s.str) },
      { token: 'key', foreground: c(s.fn) },
      { token: 'string.key.json', foreground: c(s.fn) },
      { token: 'string.value.json', foreground: c(s.str) },
      { token: 'variable', foreground: c(s.id) },
      { token: 'constant', foreground: c(s.num) }
    ],
    colors: {
      'editor.background': u.bg1,
      'editor.foreground': u.text,
      'editor.lineHighlightBackground': s.lineHi,
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': s.lineNo,
      'editorLineNumber.activeForeground': u.text,
      'editor.selectionBackground': s.editorSel,
      'editor.inactiveSelectionBackground': u.sel,
      'editorCursor.foreground': u.accent,
      'editorIndentGuide.background1': u.lineSoft,
      'editorIndentGuide.activeBackground1': u.line2,
      'editorWhitespace.foreground': u.line2,
      'editorWidget.background': u.panel,
      'editorWidget.border': u.line2,
      'editorSuggestWidget.background': u.panel,
      'editorSuggestWidget.selectedBackground': u.sel,
      'editorHoverWidget.background': u.panel,
      'scrollbarSlider.background': u.scroll + '99',
      'scrollbarSlider.hoverBackground': u.line3,
      'minimap.background': u.bg1,
      'editorGutter.background': u.bg1,
      'focusBorder': u.accent
    }
  };
}

window.ForgeThemes = { BUILTIN_THEMES, THEME_SYSTEM, ANSI_KEYS, completeTheme, xtermThemeOf, monacoThemeOf, cssVarName };
