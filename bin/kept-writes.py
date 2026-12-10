#!/usr/bin/env python3
"""Every write to a value kept with the conversation passes `{ lasts: 'transcript' }`; resetAll's writes pass none.

The engine keeps whatever the last write of a turn says, so one write without `lasts` silently stops the session
log, the agent cards, the permission checks, the architect or the receipt coming back on a resume. `lasts` must be
a literal at each call (the state scan refuses a helper that takes the atom), so this reads every call.
Usage: bin/kept-writes.py [hooks/register.tsx]; exit 1 lists each write that breaks the rule, by line.
Origin: 2026-12-09, 0.6.2-jw.51 kept these five with the conversation.
"""
import re
import sys

KEPT = ('log', 'agents', 'gate', 'architect', 'receipt')
CALL = re.compile(r'\b(update\(\$, |\$\.state\.set\()(' + '|'.join(KEPT) + r')\b')


def call_end(s: str, start: int) -> int:
    """Index just past the parenthesis that closes the call opened at `start`, skipping strings."""
    depth, k = 0, start
    while True:
        c = s[k]
        if c in '\'"`':
            k += 1
            while s[k] != c:
                k += 2 if s[k] == '\\' else 1
        elif c in '([{':
            depth += 1
        elif c in ')]}':
            depth -= 1
            if depth == 0:
                return k + 1
        k += 1


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else 'hooks/register.tsx'
    s = open(path).read()
    a = s.index('async function resetAll(')
    reset = range(a, s.index('\n}\n', a))
    bad = []
    for m in CALL.finditer(s):
        call = s[m.start():call_end(s, s.index('(', m.start()))]
        has = "lasts: 'transcript'" in call
        if has == (m.start() in reset):
            line = s.count('\n', 0, m.start()) + 1
            why = 'lasts inside resetAll (a reset must start empty)' if has else "write without { lasts: 'transcript' }"
            bad.append(f'{path}:{line}: {m.group(2)}: {why}')
    print('\n'.join(bad) or f'kept writes: every write to {", ".join(KEPT)} is kept; resetAll keeps none')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
