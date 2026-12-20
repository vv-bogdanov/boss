# Security Center development VM

The host prototype is tested in a disposable Ubuntu guest; it is not part
of the OS build. VM disks, test files, logs, and screenshots stay under the
Git-ignored `vm/security-center/` directory.

The current guest already has GDM automatic login enabled. Prepare its user
session once (or after recreating the guest) to prevent idle lock and sleep:

```bash
npm run security-center:vm -- prepare
```

The helper defaults to the local SSH-forwarded guest on port `2223` and the
development key under `vm/tests/keys/`. Set `SC_VM_TARGET`, `SC_VM_PORT`, or
`SC_VM_KEY` to use another SSH-accessible guest.

For code iteration, install packages and settings once with
`SecurityCenter/install-host.sh`. After editing the GUI, logic module, or
Shell extension, deploy only those files:

```bash
npm run security-center:vm -- deploy
npm run security-center:vm -- check
```

Run `deploy` from an interactive host terminal: SSH prompts for `sudo` to
install the GUI and its adjacent logic module; the helper does not save or
transmit a password. It separately copies the user extension and reloads it.
Non-interactive invocations fail fast rather than waiting on an invisible
password prompt. `check` runs `--self-test` and a rootless severity
aggregation without reinstalling packages or changing system settings.
Use `status` to inspect the guest's idle policy, autologin, extension, and
scheduled-service state.

For this local test VM only, the sudo credential reminder is in the
Git-ignored `vm/security-center/credentials.md` file (mode 0600). Do not copy
credentials into tracked documentation or commit them; the VM helper does not
read or transmit this credential.

Run the host unit suite after GUI/backend changes:

```bash
python3 -m unittest discover -s SecurityCenter/tests -v
pyflakes3 SecurityCenter/src/boss-security-center SecurityCenter/src/security_center_core.py SecurityCenter/tests/test_security_center.py
```

Keep scenario-specific screenshots and logs in `vm/security-center/`; record
results in `STEP.md` only after the relevant guest artifact exists.
