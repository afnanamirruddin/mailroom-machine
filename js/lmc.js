// Little Man Computer emulator. No DOM here: the page and the tests both drive it.
//
// One instruction takes three calls to step(): fetch, decode, execute.
// Errors (unknown instruction, out of input, step limit) halt the machine and set
// machine.error instead of throwing, so the page can show them like any other state.

export const STEP_LIMIT = 10000;

const NAMES = { 1: 'ADD', 2: 'SUB', 3: 'STA', 5: 'LDA', 6: 'BRA', 7: 'BRZ', 8: 'BRP' };

// Name of the instruction in a 3-digit word, or null if the word is not an instruction.
// Only exactly 000 is HLT; 001-099, 4xx and 903-999 are unknown.
export function opName(word) {
  if (word === 0) return 'HLT';
  if (word === 901) return 'INP';
  if (word === 902) return 'OUT';
  return NAMES[Math.floor(word / 100)] || null;
}

export function createMachine(codes, inputs = [], limit = STEP_LIMIT) {
  const mem = new Array(100).fill(0);
  codes.forEach((c, i) => { mem[i] = c; });
  return {
    mem,
    acc: 0,
    neg: false,      // the negative flag, set only by SUB
    pc: 0,
    at: 0,           // mailbox of the instruction being worked on
    ir: 0,           // instruction register: the word just fetched
    op: null,        // decoded instruction name
    next: 'fetch',   // phase the next step() will run
    last: null,      // phase the previous step() ran
    note: '',        // one line saying what the previous step did
    inputs: [...inputs],
    outputs: [],
    cycles: 0,       // instructions fetched so far ("postage used")
    limit,
    halted: false,
    error: null,
  };
}

const pad = (n, w = 3) => String(n).padStart(w, '0');

function fail(m, message) {
  m.halted = true;
  m.error = message;
  m.note = message;
}

// Runs one phase and returns the machine (changed in place).
export function step(m) {
  if (m.halted) return m;
  const phase = m.next;
  m.last = phase;

  if (phase === 'fetch') {
    if (m.cycles >= m.limit) {
      fail(m, `Stopped after ${m.limit} instructions (step limit). Is there an endless loop?`);
      return m;
    }
    const at = m.pc;
    m.at = at;
    m.ir = m.mem[at];
    m.pc = (at + 1) % 100;
    m.cycles++;
    m.next = 'decode';
    m.note = `Took ${pad(m.ir)} from mailbox ${pad(at, 2)}`;
    return m;
  }

  const a = m.ir % 100;

  if (phase === 'decode') {
    m.op = opName(m.ir);
    if (!m.op) {
      fail(m, `Unknown instruction ${pad(m.ir)} at mailbox ${pad(m.at, 2)}`);
      return m;
    }
    m.next = 'execute';
    m.note = ['INP', 'OUT', 'HLT'].includes(m.op) ? `${pad(m.ir)} means ${m.op}` : `${pad(m.ir)} means ${m.op} ${pad(a, 2)}`;
    return m;
  }

  // execute
  m.next = 'fetch';
  switch (m.op) {
    case 'ADD':
      m.note = `${m.acc} + ${m.mem[a]} = ${(m.acc + m.mem[a]) % 1000}`;
      m.acc = (m.acc + m.mem[a]) % 1000;
      m.neg = false;
      break;
    case 'SUB': {
      const r = m.acc - m.mem[a];
      m.note = `${m.acc} - ${m.mem[a]} = ${r}`;
      m.neg = r < 0;
      m.acc = (r + 1000) % 1000; // r is never below -999, so one +1000 is enough
      break;
    }
    case 'STA':
      m.mem[a] = m.acc;
      m.note = `Filed ${pad(m.acc)} in mailbox ${pad(a, 2)}`;
      break;
    case 'LDA':
      m.acc = m.mem[a];
      m.neg = false;
      m.note = `Loaded ${pad(m.acc)} from mailbox ${pad(a, 2)}`;
      break;
    case 'BRA':
      m.pc = a;
      m.note = `Go to mailbox ${pad(a, 2)}`;
      break;
    case 'BRZ': {
      const zero = m.acc === 0 && !m.neg;
      if (zero) m.pc = a;
      m.note = zero ? `Counter is zero, go to ${pad(a, 2)}` : 'Counter not zero, carry on';
      break;
    }
    case 'BRP':
      if (!m.neg) m.pc = a;
      m.note = m.neg ? 'Lamp is lit (negative), carry on' : `Lamp is off, go to ${pad(a, 2)}`;
      break;
    case 'INP':
      if (m.inputs.length === 0) {
        fail(m, 'Out of input: the IN tray is empty');
        return m;
      }
      m.acc = m.inputs.shift();
      m.neg = false;
      m.note = `Took ${pad(m.acc)} from the IN tray`;
      break;
    case 'OUT':
      m.outputs.push(m.acc);
      m.note = `Posted ${pad(m.acc)} to the OUT tray`;
      break;
    case 'HLT':
      m.halted = true;
      m.note = 'Halted';
      break;
  }
  return m;
}

// Steps until the machine halts (normally or with an error). The step limit ends endless loops.
export function run(m) {
  while (!m.halted) step(m);
  return m;
}
