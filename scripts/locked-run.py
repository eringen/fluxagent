#!/usr/bin/env python3
"""Hold an advisory workspace lock until a process group finishes or is killed."""
import fcntl
import os
import signal
import stat
import subprocess
import sys
import time

stopping = None

def cancel(_signum, _frame):
    global stopping
    stopping = stopping or time.monotonic()

signal.signal(signal.SIGTERM, cancel)
signal.signal(signal.SIGINT, cancel)
try:
    args = sys.argv[1:]
    immediate = args[0] == "--try"
    if immediate:
        args = args[1:]
    if os.getpgrp() != os.getpid():
        raise ValueError("launcher requires its own process group")
    fd = os.open(args[0], os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        raise ValueError('invalid lock')
    while True:
        if stopping:
            sys.exit(130)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if immediate:
                print("Another bridge instance is using this state directory.", file=sys.stderr)
                sys.exit(73)
            time.sleep(0.05)
    if stopping:
        sys.exit(130)
    child = subprocess.Popen(args[1:])
    while child.poll() is None or stopping:
        if stopping and time.monotonic() - stopping >= 2:
            # Parent created this group. Keep the lock until even grandchildren
            # that ignore SIGTERM have been stopped, then let the kernel close it.
            os.killpg(os.getpgrp(), signal.SIGKILL)
        time.sleep(0.05)
    sys.exit(child.returncode if child.returncode >= 0 else 1)
except Exception:
    print('Workspace lock or worker launch failed.', file=sys.stderr)
    sys.exit(1)
