"""
AutoX — Constant Watch burst script

Performs a single short burst of harmless simulated input and exits.
Electron spawns this once per burst; the rhythm (idle threshold, pause
between bursts) is owned entirely by the Electron main process via
powerMonitor.getSystemIdleTime().

Intensity levels (never real clicks, never lone modifier keys):
- light  : invisible mouse jiggle only (few px out and back)
- medium : jiggle + a small scroll
- high   : jiggle + small scroll + harmless key taps (arrow keys / F15)

Simulated input resets the OS idle timer, so the next burst fires after
the user has been idle for the configured threshold again. Bursts are
short and harmless by design: if the user returns mid-burst, at most a
few seconds of jiggle/scroll/arrow taps remain.

Lifecycle is owned by Electron (spawn per burst, SIGTERM / taskkill on
disable or quit). Entry goes through the lib package so the macOS Dock
icon stays hidden (see lib/macos_background.py).
"""

import argparse
import random
import signal
import sys
import time

# macOS: hide the Dock icon before pyautogui/pynput touch AppKit/Quartz.
from lib import macos_background
macos_background.hide_dock_icon()

import pyautogui  # noqa: E402

# ── CLI args ──────────────────────────────────────────────────────────────────

parser = argparse.ArgumentParser(description='AutoX — constant watch burst script')
parser.add_argument('--intensity', default='medium', choices=['light', 'medium', 'high'],
                    help='Activity mix for this burst.')
parser.add_argument('--duration', type=int, default=15,
                    help='Burst length in seconds (default 15).')
args = parser.parse_args()

# ── Signal handling ───────────────────────────────────────────────────────────

_running: bool = True


def _stop_handler(signum: int, frame) -> None:  # noqa: ANN001, ARG001
    global _running
    _running = False


signal.signal(signal.SIGTERM, _stop_handler)
signal.signal(signal.SIGINT, _stop_handler)
if hasattr(signal, 'SIGBREAK'):
    signal.signal(signal.SIGBREAK, _stop_handler)  # type: ignore[attr-defined]

POLL_INTERVAL: float = 0.05
ACTION_GAP_MIN: float = 2.0
ACTION_GAP_MAX: float = 4.0


# ── Actions (all harmless: no clicks, no lone modifiers) ─────────────────────

def action_jiggle() -> None:
    """Move the cursor a few px and straight back — invisible, resets idle."""
    dx = random.choice([-3, -2, 2, 3])
    dy = random.choice([-3, -2, 2, 3])
    pyautogui.moveRel(dx, dy, duration=0.05)
    time.sleep(0.1)
    pyautogui.moveRel(-dx, -dy, duration=0.05)


def action_small_scroll() -> None:
    """Tiny scroll, 1-2 notches either way."""
    pyautogui.scroll(random.choice([-2, -1, 1, 2]))


def action_key_tap() -> None:
    """Harmless key tap: arrow keys (weighted) or F15/F16 (apps ignore them)."""
    key = random.choices(
        ['up', 'down', 'f15', 'f16'],
        weights=[4, 4, 1, 1],
        k=1,
    )[0]
    pyautogui.press(key)


def pick_action(intensity: str):
    if intensity == 'light':
        return action_jiggle
    if intensity == 'medium':
        return random.choice([action_jiggle, action_jiggle, action_small_scroll])
    return random.choice(
        [action_jiggle, action_jiggle, action_small_scroll, action_key_tap, action_key_tap]
    )


def safe_action(fn) -> None:
    try:
        fn()
    except Exception as exc:
        print(f'[watch] WARN action {fn.__name__} failed: {exc}', file=sys.stderr, flush=True)


def sleep_interruptible(min_s: float, max_s: float) -> None:
    deadline = time.monotonic() + random.uniform(min_s, max_s)
    while time.monotonic() < deadline and _running:
        time.sleep(POLL_INTERVAL)


# ── Main loop ─────────────────────────────────────────────────────────────────

print(
    f'[watch] burst started  intensity={args.intensity}  duration={args.duration}s',
    flush=True,
)

deadline = time.monotonic() + max(1, args.duration)
while time.monotonic() < deadline and _running:
    safe_action(pick_action(args.intensity))
    sleep_interruptible(ACTION_GAP_MIN, ACTION_GAP_MAX)

print('[watch] burst done', flush=True)
sys.exit(0)
