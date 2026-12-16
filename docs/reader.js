// Preserve native MathML for copying and assistive technology. Only equations
// wider than their column need a second, visually reflowed representation.
const reader = document.querySelector(".reader");
const equations = [...reader.querySelectorAll("math")];
const ns = "http://www.w3.org/1998/Math/MathML";
const wrapped = new Map();

function splitRow(nodes) {
  const groups = [];
  let group = [];
  let depth = 0;
  for (const node of nodes) {
    // A sign after a closing absolute-value bar can be emitted as an identifier.
    const op = node.localName === "mo" || (node.localName === "mi" && /^[+−]$/.test(node.textContent))
      ? node.textContent : "";
    const space = node.localName === "mspace";
    const boundary = depth === 0 && (space || /^(=|:=|≤|≥|≠|⇔|→|⊆|∈|\+|−)$/.test(op));
    // Permit a long polynomial or set definition to continue on the next line.
    const inner = depth === 1 && (op === "+" ||
      (space && group.length && group[group.length - 1].textContent === ":"));
    if ((boundary || inner) && group.length) {
      groups.push(group);
      group = [];
    }
    if (space && !group.length) continue;
    group.push(node);
    // Pandoc can attach a power or subscript directly to a closing fence.
    const base = ["msub", "msup", "msubsup"].includes(node.localName) ? node.firstElementChild : node;
    const fence = base.localName === "mo" ? base.textContent : "";
    if (["(", "[", "{"].includes(fence)) depth++;
    if ([")", "]", "}"].includes(fence)) depth = Math.max(0, depth - 1);
    if (op === "," && depth === 0) {
      groups.push(group);
      group = [];
    }
  }
  if (group.length) groups.push(group);
  return groups;
}

function wrap(math) {
  const display = math.getAttribute("display") === "block";
  const outer = document.createElement("span");
  outer.className = display ? "wrapped-display" : "wrapped-inline";
  const source = document.createElement("span");
  source.className = "math-source";
  math.replaceWith(outer);
  outer.append(source);
  source.append(math);
  const root = math.querySelector("semantics").firstElementChild;
  const rows = root.localName === "mtable"
    ? [...root.children].map(row => [...row.children].flatMap(cell => [...cell.children]))
    : [root.localName === "mrow" ? [...root.children] : [root]];
  for (const row of rows) {
    const line = document.createElement("span");
    line.className = "math-line";
    line.setAttribute("aria-hidden", "true");
    for (const nodes of splitRow(row)) {
      const piece = document.createElementNS(ns, "math");
      if (display) piece.setAttribute("displaystyle", "true");
      const content = document.createElementNS(ns, "mrow");
      content.append(...nodes.map(node => node.cloneNode(true)));
      piece.append(content);
      if (line.childNodes.length) line.append(document.createElement("wbr"));
      line.append(piece);
    }
    outer.append(line);
  }
  wrapped.set(math, outer);
}

function reflow() {
  for (const [math, outer] of wrapped) outer.replaceWith(math);
  wrapped.clear();
  const wide = equations.filter(math => {
    if (math.closest("details:not([open]),[hidden]")) return false;
    const parent = math.closest("p, td, th, li, h3") || reader;
    const style = getComputedStyle(parent);
    const available = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return Math.max(math.scrollWidth,math.getBoundingClientRect().width) > available - 1;
  });
  wide.forEach(wrap);
}

let lastWidth = -1;
let request = 0;
function scheduleReflow() {
  if (request) return;
  request = requestAnimationFrame(() => {
    request = 0;
    reflow();
  });
}
function resize() {
  if (reader.clientWidth === lastWidth) return;
  lastWidth = reader.clientWidth;
  scheduleReflow();
}
if (window.ResizeObserver) new ResizeObserver(resize).observe(reader);
else window.addEventListener('resize', resize);
resize();
if (document.fonts) document.fonts.ready.then(scheduleReflow);

const answersButton = reader.querySelector('#toggle-answers');
if (answersButton) {
  const answers = [...reader.querySelectorAll('.answer')];
  answersButton.hidden = false;
  answersButton.addEventListener('click', () => {
    const hide = !answers[0].hidden;
    answers.forEach(el => el.hidden = hide);
    answersButton.textContent = hide ? '显示解答' : '隐藏解答';
    if (!hide) scheduleReflow();
  });
}

for (const toggle of reader.querySelectorAll('button.all')) {
  const proofs = [...toggle.closest('section').querySelectorAll('.proof')];
  const updateProofs = () => {
    toggle.textContent = (proofs.some(d=>d.open) ? '收起' : '展开') + toggle.dataset.caption;
  };
  proofs.forEach(el=>el.addEventListener('toggle',updateProofs));
  updateProofs();
  toggle.hidden = false;
  toggle.addEventListener('click',()=>{
    const show = !proofs.some(d=>d.open);
    proofs.forEach(d=>d.open=show);
    updateProofs();
  });
}
for(const el of reader.querySelectorAll('.proof,.hint')){
  el.addEventListener('toggle',()=>{
    if(el.open) scheduleReflow();
  });
}
const search = reader.querySelector('#filter');
if (search) {
  const type = reader.querySelector('#type');
  const hit = reader.querySelector('#hit');
  const sets = [...reader.querySelectorAll('.set')];
  const jump = reader.querySelector('.jump');
  const items = [...reader.querySelectorAll('.topic')];
  search.parentElement.hidden = false;
  function filter() {
    let count = 0;
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    for(const a of items){
      const text = a.textContent.toLowerCase();
      a.hidden = (type.value && !type.value.includes(a.dataset.k)) || !terms.every(t=>text.includes(t));
      if (!a.hidden) count++;
    }
    for(const set of sets){
      set.hidden = !set.querySelector('.topic:not([hidden])');
      jump.querySelector('[href="#'+set.id+'"]').hidden=set.hidden;
    }
    hit.hidden = !search.value && !type.value;
    hit.textContent = count ? '找到 '+count+' 条' : '没有匹配项，请试试其他编号或关键词。';
  }
  search.addEventListener('input',filter);
  type.addEventListener('change',filter);
  window.addEventListener('pageshow',filter);
  filter();
}

// Keep the manual compact view across the site, including same-page anchors.
if (new URLSearchParams(location.search).get('view') === 'compact') {
  for(const el of document.links) {
    const addr = el.getAttribute('href');
    if (addr && !addr.startsWith('#')) el.search = '?view=compact';
  }
}
