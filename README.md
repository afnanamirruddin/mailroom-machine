# Mailroom Machine

[![tests](https://github.com/byafnan/mailroom-machine/actions/workflows/tests.yml/badge.svg)](https://github.com/byafnan/mailroom-machine/actions/workflows/tests.yml)

A Little Man Computer simulator drawn as a 1950s post-office sorting room. The 100 mailboxes are pigeonholes in an oak cabinet, the accumulator is a brass counter with a red negative lamp, and a clerk marker walks from pigeonhole to pigeonhole as the program runs. You can step through every fetch, decode and execute phase and watch what changes.

**Use it:** https://byafnan.github.io/mailroom-machine/

![The simulator part-way through "Largest of three": SUB has just run, the counter reads 995 and the negative lamp is lit](docs/screenshot.png)

It is one static page: plain HTML, CSS and JavaScript modules, with no build step and nothing loaded from other sites.

## Run it

The page uses JavaScript modules, which browsers will not load from a `file://` address. Serve the folder instead:

```
python -m http.server 8000
```

Then open <http://localhost:8000/>. On GitHub Pages it works as is.

Using it:

- Pick one of the six programs. Its mailbox codes go into the pigeonholes and its listing appears beside them.
- Type inputs (0 to 999, spaces between). They go into the IN tray when you press Reset, Step or Run.
- **Step** runs one phase. **Run** keeps stepping at the chosen speed until the program halts or you press **Pause**. **Reset** reloads the program and the inputs.
- Click a pigeonhole (or move to it with the arrow keys and press Enter) to type a new 3-digit value into it. Edit after Reset and before the first Step: Reset reloads the program and wipes edits.
- "Postage used" counts the instructions fetched so far.

## Test it

- In a browser: serve the folder as above and open <http://localhost:8000/tests.html>. It runs every case and shows pass or fail for each.
- With Node 20 or later: `node --test tests/lmc.test.js`. GitHub Actions runs this on every push.

Both run the same cases from `tests/cases.js`: each program's outputs for several inputs (including ties and zero), the negative flag with BRP and BRZ, wrap-around past 999, running out of input, unknown instructions, the step limit, and a check that every program's mailbox codes match its mnemonic listing.

## Instruction set

| Code | Mnemonic | What the clerk does |
|------|----------|---------------------|
| 1xx | ADD xx | Counter = (counter + mailbox xx) mod 1000. Lamp off |
| 2xx | SUB xx | Counter = counter - mailbox xx. If that is below zero the lamp lights and the counter shows the result plus 1000 |
| 3xx | STA xx | Copy the counter into mailbox xx |
| 5xx | LDA xx | Copy mailbox xx into the counter. Lamp off |
| 6xx | BRA xx | Go to mailbox xx next |
| 7xx | BRZ xx | Go to mailbox xx if the counter is 000 and the lamp is off |
| 8xx | BRP xx | Go to mailbox xx if the lamp is off |
| 901 | INP | Take the next number from the IN tray into the counter. Lamp off |
| 902 | OUT | Put a copy of the counter in the OUT tray |
| 000 | HLT (or COB) | Stop |
| any | DAT n | Not an instruction: a mailbox holding the number n (0 if left out) |

Anything else (4xx, 001 to 099, 903 to 999) stops the machine with an "unknown instruction" error. So does INP with an empty IN tray, and so does a program that runs more than 10,000 instructions.

## How it works

- `js/lmc.js` is the emulator, with no page code in it. `createMachine(codes, inputs)` builds the state, `step(machine)` runs one phase (fetch, decode or execute) and `run(machine)` steps until it halts. Errors halt the machine and set `machine.error`.
- `js/programs.js` holds the six programs: name, description, sample inputs, the mnemonic listing and the assembled mailbox codes.
- `js/ui.js` calls `step()` and redraws the page from the machine state. It never changes registers itself; the only thing it writes is a mailbox value when you edit one.

The shipped programs:

1. Add two numbers
2. Subtract second from first
3. Largest of three
4. Three numbers, largest first
5. Odd numbers 1 to 99
6. Running sums of odd numbers 1 + 3 + ... + 39, which post the squares 1, 4, 9 up to 400

## Limitations

- There is no assembler on the page. You change a program by editing mailbox codes, and the listing beside the pigeonholes keeps showing the program as it was loaded.
- The fastest speed is limited by the browser's timer, so long programs take a few seconds to run in full.
- New inputs typed after the first step are used only after Reset.

## License

© Afnan Amirruddin. All rights reserved. Shared for viewing and learning.
