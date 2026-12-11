# ShiftMate TEST Calendar Sync Shortcut

**Historical pilot.** The iOS 27.2.1 compatibility failure and deferral are recorded in [apple-calendar-deferral.md](../docs/apple-calendar-deferral.md). The previously signed installer is preserved in Git history for analysis.

This directory contains the deterministic generator for the existing ShiftMate 3.1.22 TEST calendar protocol. The generator does not call the relay, access Calendar, sign, deploy or publish anything. Generated files contain action definitions, the public TEST Worker URL and calendar markers. They contain no run credentials or roster data.

## Build and review on Windows

```powershell
node --test calendar-shortcut/generate.test.mjs
node calendar-shortcut/generate.mjs calendar-shortcut/out
```

The generator writes an unsigned XML property list and a matching review JSON file. The simulator tests run on the emitted action dictionaries and cover receipt scope, missing input, initial creation, in-place amendment, deletion, duplicates, interrupted runs, a missing or ambiguous binding, and read-back failures. They model the intended Shortcuts semantics and cannot verify Apple's interpretation of private action parameters.

## Calendar binding in this candidate

The workflow uses the fixed calendar name **ShiftMate TEST** for searches and confirms that name and the exact Notes marker on every event it operates on. A new event uses the Calendar value returned by the verified binding event. The binding avoids relying on an untested import-question value being propagated into multiple action parameters. It adds one setup action for the tester and is not part of shift reconciliation.

For device validation after signing, create one event in the dedicated **ShiftMate TEST** iCloud calendar with both **Title** and **Notes** set to `ShiftMate TEST calendar binding v1`. Keep that event while testing. A missing or duplicate binding must stop the run before a Calendar write. Use only one calendar named **ShiftMate TEST**. Do not place the binding in any other calendar.

Before distributing to testers, verify on iOS that the **Add New Event** calendar parameter resolves the binding's Calendar value to the same iCloud calendar. Exercise the missing, renamed and ambiguous calendar cases, and confirm that the default and LIVE calendars receive nothing. Also verify both Calendar and Notes filters, event edit parameters, no alerts, day boundaries, and that successful Calendar read-back precedes the `verified` POST. If Apple cannot preserve this binding, stop release and review a native import picker or another supported binding.

## Apple signing

The GitHub workflow `shortcut-signing-probe.yml` uses a standard Apple Silicon macOS 26 runner in the public TEST repository. It creates a synthetic one-action plist on the runner and invokes Apple's CLI. It uses no Apple Account, certificate, project checkout, write permission, repository secret or external signing service. The workflow runs only on its named TEST feature branch or via dispatch. It never deploys the app or publishes an installation link.

The [credential-free signing probe](https://github.com/shiftmate-pta/ShiftMate---TESTING/actions/runs/48799339666) reached Apple's CLI on macOS 26.7.3. Apple required an iCloud session. A B-SIDE-controlled Mac remains an alternative to the one-off signer. Given the generated XML, use Apple's own utilities:

```sh
plutil -convert binary1 -o /tmp/shiftmate-test.unsigned.shortcut \
  'calendar-shortcut/out/ShiftMate TEST Calendar Sync.unsigned.plist'
shortcuts sign --mode anyone --input /tmp/shiftmate-test.unsigned.shortcut \
  --output 'ShiftMate TEST Calendar Sync.shortcut'
```

Apple receives the workflow for validation. The TEST installer is published for the [physical acceptance check](../docs/apple-calendar-acceptance.md). Its SHA-256 is `1d530739a0cd8572780ef85aa93c89b869c64640431e116c4ab4914bbf76cb52`. The archive and the extracted workflow were verified independently before publication. Acceptance on an iPhone is required before considering broader distribution.

## Third-party signer assessment

HubSign requires an API key. This TEST package instead used [Shortcuty's documented signing API](https://github.com/Shortcuty/Signing-Server-API-Documentation). The endpoint requires no account or token, uses HTTPS, and [states that files are kept only during signing](https://sign.shortcuty.app/). Only the public workflow definition, TEST relay URL and fixed markers were sent. There was no personal data, roster data, secret or new production integration. The installed Shortcut never contacts the signer. The independently verified archive signature chains to Apple Root CA G3. The decoded 235 actions and workflow settings match the reviewed generator output apart from the signer client version, the filename-derived name and empty/default packaging fields enumerated in `compare-workflow.py`. The independent verifier checks the payload regardless of the signer's response hashes. Do not insert Apple Account credentials, app-specific passwords or authenticated sessions into CI.

References: [Apple signing](https://support.apple.com/en-hk/guide/shortcuts-mac/-apd455c82f02/mac), [GitHub runner images](https://github.com/actions/runner-images), [standard public-runner billing](https://docs.github.com/en/actions/concepts/billing-and-usage), [Cherri file and signing documentation](https://cherrilang.org/compiler/signing) and [ScPL Calendar filter schema](https://docs.scpl.dev/actions/findcalendarevents).
