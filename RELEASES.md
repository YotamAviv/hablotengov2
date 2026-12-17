# Releases

Web deploys to hablotengo.com, newest first. Build numbers come from the git commit count
(`bin/deploy_web.sh`).

## Smoke test

Run against the deployed site after a deploy:

- Sign in by scanning the QR with the ONE-OF-US phone app
- Contacts load

## 0.1.6+208 — 2026-12-16 — deployed to hablotengo.com

- New rules for who can see which card ([doc/access.md](doc/access.md)); works with identity keys hosted at any server;
  new Simpsons demo keys
- Automated: `bin/run_all_tests.sh` passed (7/7), before the new demo keys and the `security.html` deploy fix
- Smoke test: passed, by Yotam with his own identity (signed out and in by phone app; contacts shown; card edited and
  saved)

## 0.1.6+199 — 2026-12-03 — deployed to hablotengo.com

- Toolchain: Flutter 3.50.1
- Automated: `bin/run_all_tests.sh` passed (6/6)
- Smoke test: passed (Chrome; contacts loaded, shows 0.1.6+199)

## 0.1.6+198 — 2026-10-12 — deployed to hablotengo.com

- Toolchain: Flutter 3.44.6
- Automated / smoke test: not recorded (deployed before this log existed)
