# ShiftMate TEST Calendar pilot withdrawn

On iOS 27.2.1 the signed Shortcut installed, but the first If action after reading `environment` displayed a blank comparison and could not execute. The required literal `shiftmate-test-v1` was present in the signed archive. This is an action encoding and interpretation problem at runtime. Package signing, hosting, and the receipt relay are separate from this failure.

## Whole-workflow audit

The generated workflow has 235 actions. It contains 34 condition starts, including 8 literal text, 6 variable text, 9 numeric, and 11 presence checks. The other conditional actions are control-flow markers. The analysis covered data flow from Shortcut Input through validation, date and marker construction, the claim and finish requests, event lookup and mutations, and read-back.

| Area | Finding |
| --- | --- |
| Literal and variable comparisons | The first condition compares the untyped Get Dictionary Value output directly. An independent macOS 27 Shortcut validator flags this pattern and recommends conversion through a Text action. Numeric equality uses the string comparison operator with a numeric argument in nine checks. This affects counts, the duplicate guard and all-day and alarm verification. The selector and argument encodings both need to match the output type. |
| Variable references and text | The generator serialises interpolated text with `Value.String`. Modern reference workflows use `Value.string`. This affects date conversion, Notes markers, dynamic comparisons and JSON request values. Count input bindings, Format Date bindings and nested repeat item resolution also require validation against native exports. |
| Calendar query and destination | All three generated lookups request a Calendar and Notes filter. Their behaviour with a device-selected Calendar and a Notes variable is unverified. Calendar creation passes the value returned from the binding event to the Calendar picker parameter. A successful archive import does not prove that the picker resolves to the intended calendar or fails safely if the binding is absent. |
| Mutations and verification | The generated edit, remove, create, all-day flags, alarms and event-detail actions rely on internal Shortcuts encodings. The local simulator assumes those fields behave as intended. It cannot demonstrate that iOS honours them or that a failed mutation prevents a success receipt. The device failure occurred before the claim and Calendar actions, so it provides no evidence of their behaviour. |

Reference material: [Apple If actions](https://support.apple.com/guide/shortcuts/use-if-actions-apd83dcd1b51/ios) and the [Shortcuts Playground control-flow reference](https://github.com/viticci/shortcuts-playground-plugin/blob/main/codex/skills/shortcuts-playground/CONTROL_FLOW.md). The external validator provides diagnostic evidence and is not an iOS runtime.

## Decision and preserved work

Defer Calendar sync until native iOS development is practical. Public reference material and local tooling cannot establish end-to-end iOS compatibility or fail-closed Calendar targeting for this workflow. Replacing the first If action and signing the package again would still leave the Calendar actions unverified.

The TEST UI no longer exposes the feature and no longer loads its launch module. Existing TEST calendar events, pay cycles, and backup format are preserved. The historical implementation remains in commit `48700f1`, including the generator, simulator, signed package and installer. The isolated Worker source and deployed verification are recorded in the repository. The withdrawal does not rely on Cloudflare configuration changes.

For a future native implementation, preserve the same opt-in and Update Pay Cycle workflow. Use EventKit to bind the selected calendar, reconcile only marked events and confirm saves from native read-back. This removes the dependency on generated Shortcuts action encodings. Native development and distribution are outside this deferral. [EventKit Calendar access](https://developer.apple.com/documentation/eventkit/accessing-calendar-using-eventkit-and-eventkitui)
