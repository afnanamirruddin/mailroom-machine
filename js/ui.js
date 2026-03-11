// The page. It owns one machine, calls step() on it, and redraws from the machine's state.
// All LMC rules live in lmc.js; this file only reads the state it returns.

import { createMachine, step } from './lmc.js';
import { programs } from './programs.js';

const $ = (id) => document.getElementById(id);
const pad = (n, w = 3) => String(n).padStart(w, '0');

const els = {
  program: $('program'), inputs: $('inputs'), description: $('description'),
  step: $('step'), run: $('run'), pause: $('pause'), reset: $('reset'), speed: $('speed'),
  acc: $('acc'), lamp: $('lamp'), lampText: $('lamp-text'),
  pc: $('pc'), ir: $('ir'), cycles: $('cycles'), note: $('note'),
  inTray: $('in-tray'), outTray: $('out-tray'),
  grid: $('grid'), clerk: $('clerk'), listing: $('listing'),
  editor: $('editor'), editAddr: $('edit-addr'), editValue: $('edit-value'), editMsg: $('edit-msg'),
};

let program = programs[0];
let machine;
let timer = null;      // set while running
let editing = 0;       // mailbox shown in the editor
let shownOutputs = 0;  // OUT slips already on the page, so only new ones are added

// One button per mailbox. Only one is in the tab order; arrow keys move between them.
const cells = Array.from({ length: 100 }, (_, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'box';
  b.tabIndex = i === 0 ? 0 : -1;
  b.innerHTML = `<span class="addr">${pad(i, 2)}</span><span class="val">000</span>`;
  b.addEventListener('click', () => {
    cells.forEach((c) => { c.tabIndex = -1; });
    b.tabIndex = 0;
    openEditor(i);
  });
  els.grid.append(b);
  return b;
});

els.grid.addEventListener('keydown', (e) => {
  const i = cells.indexOf(document.activeElement);
  if (i < 0) return;
  const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10, Home: -(i % 10), End: 9 - (i % 10) }[e.key];
  if (move === undefined) return;
  e.preventDefault();
  const j = Math.min(99, Math.max(0, i + move));
  cells[i].tabIndex = -1;
  cells[j].tabIndex = 0;
  cells[j].focus();
});

for (const p of programs) els.program.add(new Option(p.name, p.id));

function parseInputs() {
  const parts = els.inputs.value.split(/[\s,]+/).filter(Boolean);
  const bad = parts.find((s) => !/^\d{1,3}$/.test(s));
  if (bad) {
    els.note.textContent = `"${bad}" is not a number from 0 to 999. Fix the inputs, then press Step or Run.`;
    return null;
  }
  return parts.map(Number);
}

// shortcut: the listing shows the program as loaded and is not redrawn after mailbox edits;
// add a small disassembler if people edit programs a lot.
function load(p) {
  program = p;
  els.inputs.value = p.inputs;
  els.description.textContent = p.description;
  els.listing.innerHTML = p.listing.map(([label, op, arg, note], i) =>
    `<tr><td>${pad(i, 2)}</td><td>${pad(p.codes[i])}</td><td>${label}</td><td>${op} ${arg}</td><td>${note}</td></tr>`).join('');
  reset();
}

function reset() {
  stop();
  const inputs = parseInputs();
  machine = createMachine(program.codes, inputs || []);
  els.outTray.innerHTML = '';
  shownOutputs = 0;
  if (inputs) els.note.textContent = 'Ready. Press Step to watch one phase, or Run.';
  openEditor(editing, false);
  render();
}

// Before the first step, pick up whatever is typed in the inputs box.
function freshInputs() {
  if (machine.last !== null) return true;
  const inputs = parseInputs();
  if (!inputs) return false;
  machine.inputs = inputs;
  return true;
}

function doStep() {
  step(machine);
  render();
  if (machine.halted) {
    stop();
    // Step, Run and Pause are now disabled; keep keyboard focus on something usable.
    if (document.activeElement?.disabled) els.reset.focus();
  }
}

function delay() {
  // Speed 1 waits a second between phases; each notch halves the wait.
  // shortcut: one phase per timer tick, so browsers cap Run at a few hundred phases a second;
  // run several steps per tick if long programs feel slow.
  return 1000 / 2 ** (Number(els.speed.value) - 1);
}

function tick() {
  doStep();
  if (!machine.halted && timer) timer = setTimeout(tick, delay());
}

function start() {
  if (machine.halted || timer || !freshInputs()) return;
  timer = setTimeout(tick, 0);
  render();
}

function stop() {
  clearTimeout(timer);
  timer = null;
  if (machine) render();
}

function openEditor(i, focus = true) {
  editing = i;
  els.editAddr.textContent = pad(i, 2);
  els.editValue.value = pad(machine ? machine.mem[i] : 0);
  els.editMsg.textContent = '';
  if (focus) { els.editValue.focus(); els.editValue.select(); }
}

els.editor.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = els.editValue.value.trim();
  if (!/^\d{1,3}$/.test(v)) {
    els.editMsg.textContent = 'Use a number from 000 to 999';
    return;
  }
  machine.mem[editing] = Number(v);
  els.editMsg.textContent = `Filed ${pad(v)} in mailbox ${pad(editing, 2)}`;
  render();
  cells[editing].focus();
});

function render() {
  const m = machine;
  const running = timer !== null;
  const at = clerkAt();
  // The box the instruction reads or writes, once it has been decoded.
  const usesBox = ['ADD', 'SUB', 'STA', 'LDA'].includes(m.op) && m.next !== 'decode';
  const touched = usesBox ? m.ir % 100 : -1;

  cells.forEach((c, i) => {
    const v = pad(m.mem[i]);
    c.lastChild.textContent = v;
    c.classList.toggle('touched', i === touched);
    c.setAttribute('aria-label', `Mailbox ${pad(i, 2)}: ${v}${i === at ? ', clerk here' : ''}`);
  });
  placeClerk(at);

  els.listing.querySelectorAll('tr').forEach((tr, i) => tr.classList.toggle('current', i === at));

  for (const li of document.querySelectorAll('.phases li')) {
    if (li.dataset.phase === m.last) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  }

  els.acc.textContent = pad(m.acc);
  els.lamp.classList.toggle('lit', m.neg);
  els.lampText.textContent = m.neg ? 'Negative lamp lit' : 'Negative lamp off';
  els.pc.textContent = pad(m.pc, 2);
  els.ir.textContent = m.last ? pad(m.ir) : '---';
  els.cycles.textContent = m.cycles;
  if (m.last) els.note.textContent = m.error ? m.error : (m.halted ? `${m.note}. Press Reset to run again.` : m.note);
  els.note.classList.toggle('error', Boolean(m.error));
  // Silence the note while Run animates, or screen readers queue hundreds of stale updates.
  els.note.setAttribute('aria-live', running ? 'off' : 'polite');

  els.inTray.innerHTML = m.inputs.map((v) => `<li>${pad(v)}</li>`).join('') || '<li class="empty">empty</li>';
  for (; shownOutputs < m.outputs.length; shownOutputs++) {
    const li = document.createElement('li');
    li.textContent = pad(m.outputs[shownOutputs]);
    els.outTray.append(li);
  }
  els.outTray.scrollTop = els.outTray.scrollHeight;

  els.step.disabled = running || m.halted;
  els.run.disabled = running || m.halted;
  els.pause.disabled = !running;
  els.speed.setAttribute('aria-valuetext', `${els.speed.value} of 10`);
}

// The clerk stands at the instruction being worked on, or at the first one before any step.
function clerkAt() {
  return machine.last ? machine.at : machine.pc;
}

function placeClerk(i) {
  const c = cells[i];
  els.clerk.style.transform = `translate(${c.offsetLeft}px, ${c.offsetTop}px)`;
  els.clerk.style.width = `${c.offsetWidth}px`;
  els.clerk.style.height = `${c.offsetHeight}px`;
}

els.program.addEventListener('change', () => load(programs.find((p) => p.id === els.program.value)));
els.step.addEventListener('click', () => { if (freshInputs()) doStep(); });
// Run and Pause disable themselves, so hand focus to the button that is still useful.
els.run.addEventListener('click', () => { start(); if (timer) els.pause.focus(); });
els.pause.addEventListener('click', () => { stop(); els.step.focus(); });
els.reset.addEventListener('click', reset);
els.speed.addEventListener('input', render);
window.addEventListener('resize', () => placeClerk(clerkAt()));

load(program);
