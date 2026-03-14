// Test cases shared by tests/lmc.test.js (node --test) and tests.html (browser).
// Plain functions that throw on failure, so they run in both places without a library.

import { createMachine, step, run, opName } from '../js/lmc.js';
import { programs } from '../js/programs.js';

function eq(actual, expected, what = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what} expected ${e}, got ${a}`);
}

const prog = (id) => programs.find((p) => p.id === id);
const outputsOf = (id, inputs) => {
  const m = run(createMachine(prog(id).codes, inputs));
  eq(m.error, null, 'error');
  return m.outputs;
};

const BASE = { ADD: 100, SUB: 200, STA: 300, LDA: 500, BRA: 600, BRZ: 700, BRP: 800, INP: 901, OUT: 902, HLT: 0, COB: 0 };

// A tiny assembler for the listings, used only to check the shipped mailbox codes.
function assemble(listing) {
  const labels = {};
  listing.forEach(([label], i) => { if (label) labels[label] = i; });
  return listing.map(([, op, arg]) => {
    if (op === 'DAT') return Number(arg || 0);
    if (!(op in BASE)) throw new Error(`unknown mnemonic ${op}`);
    if (['INP', 'OUT', 'HLT', 'COB'].includes(op)) return BASE[op];
    if (!(arg in labels)) throw new Error(`unknown label ${arg}`);
    return BASE[op] + labels[arg];
  });
}

export const cases = [];
const add = (name, fn) => cases.push({ name, fn });

// Program outputs, including ties, zero and wrap-around.
add('add: 12 + 30 = 42 (hand-checked)', () => eq(outputsOf('add', [12, 30]), [42]));
add('add: 0 + 0 = 0', () => eq(outputsOf('add', [0, 0]), [0]));
add('add: 600 + 500 wraps to 100', () => eq(outputsOf('add', [600, 500]), [100]));

add('sub: 50 - 8 = 42', () => eq(outputsOf('sub', [50, 8]), [42]));
add('sub: 8 - 8 = 0', () => eq(outputsOf('sub', [8, 8]), [0]));
add('sub: 3 - 8 posts 995 with the lamp lit', () => {
  const m = run(createMachine(prog('sub').codes, [3, 8]));
  eq(m.outputs, [995]);
  eq(m.neg, true, 'negative flag');
});

add('largest: 4 9 2 -> 9', () => eq(outputsOf('largest', [4, 9, 2]), [9]));
add('largest: 5 1 8 -> 8', () => eq(outputsOf('largest', [5, 1, 8]), [8]));
add('largest: tie 7 7 3 -> 7', () => eq(outputsOf('largest', [7, 7, 3]), [7]));
add('largest: 0 0 0 -> 0', () => eq(outputsOf('largest', [0, 0, 0]), [0]));
add('largest: 999 0 998 -> 999', () => eq(outputsOf('largest', [999, 0, 998]), [999]));

add('sort: 2 9 5 -> 9 5 2', () => eq(outputsOf('sort', [2, 9, 5]), [9, 5, 2]));
add('sort: 1 2 3 -> 3 2 1', () => eq(outputsOf('sort', [1, 2, 3]), [3, 2, 1]));
add('sort: tie 3 3 1 -> 3 3 1', () => eq(outputsOf('sort', [3, 3, 1]), [3, 3, 1]));
add('sort: tie 1 4 4 -> 4 4 1', () => eq(outputsOf('sort', [1, 4, 4]), [4, 4, 1]));
add('sort: 0 0 0 -> 0 0 0', () => eq(outputsOf('sort', [0, 0, 0]), [0, 0, 0]));

add('odds: 1, 3, ... 99', () => eq(outputsOf('odds', []), Array.from({ length: 50 }, (_, i) => 2 * i + 1)));
add('squares: 1, 4, 9 ... 400', () => eq(outputsOf('squares', []), Array.from({ length: 20 }, (_, i) => (i + 1) ** 2)));

// Instruction behaviour.
add('one instruction is fetch, decode, execute', () => {
  const m = createMachine([901, 0], [7]);
  const phases = [];
  for (let i = 0; i < 3; i++) phases.push(step(m).last);
  eq(phases, ['fetch', 'decode', 'execute']);
  eq([m.acc, m.pc, m.cycles], [7, 1, 1]);
});

add('SUB below zero sets the flag and BRP does not branch', () => {
  // LDA 10, SUB 11, BRP 06, OUT, HLT, -, OUT(06), HLT ... 10: 5, 11: 6
  const m = run(createMachine([510, 211, 806, 902, 0, 0, 0, 0, 0, 0, 5, 6]));
  eq([m.acc, m.neg, m.outputs], [999, true, [999]]);
});

add('SUB to exactly zero clears the flag, BRP and BRZ branch', () => {
  // LDA 10, SUB 10, BRZ 05, HLT, HLT, OUT, HLT
  const m = run(createMachine([510, 210, 705, 0, 0, 902, 0, 0, 0, 0, 7]));
  eq([m.acc, m.neg, m.outputs], [0, false, [0]]);
  const n = run(createMachine([510, 210, 805, 0, 0, 902, 0, 0, 0, 0, 7]));
  eq(n.outputs, [0]);
});

add('BRZ does not branch while the flag is set', () => {
  // 5 - 6 leaves 999 with the flag set; BRZ 05 must fall through to OUT.
  const m = run(createMachine([510, 211, 705, 902, 0, 0, 0, 0, 0, 0, 5, 6]));
  eq([m.neg, m.outputs], [true, [999]]);
});

add('LDA clears the flag', () => {
  const m = run(createMachine([510, 211, 510, 0, 0, 0, 0, 0, 0, 0, 5, 6]));
  eq([m.acc, m.neg], [5, false]);
});

add('ADD wraps past 999: 999 + 2 = 1', () => {
  const m = run(createMachine([510, 111, 902, 0, 0, 0, 0, 0, 0, 0, 999, 2]));
  eq([m.acc, m.neg, m.outputs], [1, false, [1]]);
});

add('PC wraps from 99 to 00', () => {
  const codes = new Array(100).fill(0);
  codes[0] = 699;   // BRA 99
  codes[99] = 902;  // OUT, then the PC wraps to 00
  const m = createMachine(codes);
  for (let i = 0; i < 3; i++) step(m);
  eq([m.at, m.pc], [0, 99], 'after BRA 99');
  for (let i = 0; i < 3; i++) step(m);
  eq([m.at, m.pc], [99, 0], 'after OUT at 99');
});

add('STA writes the accumulator into a mailbox', () => {
  const m = run(createMachine([901, 350, 0], [123]));
  eq(m.mem[50], 123);
});

add('running out of input is an error', () => {
  const m = run(createMachine([901, 901, 0], [5]));
  eq(m.halted, true);
  eq(/out of input/i.test(m.error), true, 'error message');
});

add('unknown instruction 4xx is an error', () => {
  const m = run(createMachine([412]));
  eq(/unknown instruction 412 at mailbox 00/i.test(m.error), true, 'error message');
});

add('unknown instruction 903 is an error', () => {
  const m = run(createMachine([902, 903]));
  eq(/unknown instruction 903 at mailbox 01/i.test(m.error), true, 'error message');
});

add('only 000 halts; 042 is unknown', () => {
  eq(opName(0), 'HLT');
  eq(opName(42), null);
});

add('step limit stops an endless loop', () => {
  const m = run(createMachine([600], [], 50)); // BRA 00 forever
  eq(m.cycles, 50);
  eq(/step limit/.test(m.error), true, 'error message');
});

add('default step limit is 10000', () => {
  const m = run(createMachine([600]));
  eq(m.cycles, 10000);
});

add('a halted machine ignores further steps', () => {
  const m = run(createMachine([0]));
  const before = JSON.stringify(m);
  step(m);
  eq(JSON.stringify(m), before);
});

// Every shipped program: listing and mailbox codes agree.
for (const p of programs) {
  add(`${p.id}: mailbox codes match the listing`, () => eq(p.codes, assemble(p.listing)));
}
