# Big vaults open smoothly (2026-12-02). On a vault on disk (her host's folder, the desktop app's, the phone's), every
# BusyBox run copied the whole vault into the shell first, one blocking read per file. That included the startup check
# (busybox --list), which needs no files at all. With a workspace of tens of thousands of files (node_modules, .git,
# builds), the page froze for minutes as soon as it opened. A run that needs no files now gets none; everything else
# (her files, every folder, .git and builds included) stays exactly as it was. Run last by build.py.

rep("async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/') {",
    "async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/', { noFiles = false } = {}) {   // noFiles: a run that reads no vault file (app/big_vaults.py)")
rep("entries: entriesForBb()", "entries: noFiles ? [] : entriesForBb()", count=2)
rep("await bbRun(['--list'], '', 20000)", "await bbRun(['--list'], '', 20000, '/', { noFiles: true })")
