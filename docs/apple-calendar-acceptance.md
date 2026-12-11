# ShiftMate TEST Calendar acceptance

**Pilot withdrawn.** The signed Shortcut installed successfully but failed to execute on iOS 27.2.1. The steps below are retained as a historical test plan. See the [compatibility and deferral record](./apple-calendar-deferral.html).

Use the ShiftMate TEST Home Screen app and a synthetic pay cycle for this test. Keep Apple Calendar Sync disabled until the Shortcut and Calendar setup are complete.

1. Create or open the dedicated iCloud calendar **ShiftMate TEST**. Add one event to it with **both Title and Notes** set to `ShiftMate TEST calendar binding v1`. This is how the Shortcut confirms its destination before applying changes. Keep exactly one binding event. Add a separate unrelated event in the same calendar to check that it stays untouched.
2. In ShiftMate TEST open **Settings → Apple Calendar Sync → Install Calendar Shortcut**. Open **ShiftMate.TEST.Calendar.Sync.shortcut** from the browser's Downloads or from **Files → Downloads**, then tap **Add Shortcut**. The installer uses the exact downloaded filename as the Shortcut name. Leave the name as installed. The signed Shortcut comes preconfigured with the TEST relay.
3. Enable **Apple Calendar Sync**. Save a test cycle with an explicitly entered shift and a leave code. Allow Shortcuts to use Calendar and connect to the TEST receipt host when prompted. Return to ShiftMate TEST with the app switcher. Check **Last verified** and confirm the two all-day events have the correct dates, titles, calendar and no alerts. Check that the binding and unrelated event remain intact.
4. Press **Update Pay Cycle** again without a shift change. Shortcuts should stay closed. Change one code, clear the other, and update again. The first event should change in place, the cleared event should disappear, and no duplicate should appear.
5. Make one more synthetic change, start sync, then interrupt Shortcuts. The pay cycle should remain saved and **Last verified** should keep its earlier value. If the run is still pending, allow its 15-minute receipt window to expire, confirm the previous run has stopped, then retry through **Update Pay Cycle**. Check that the Calendar result contains one event per saved day. With airplane mode enabled, make another change and check that the pay cycle still saves. Turn Apple Calendar Sync off at the end of the test.

Record the first step that fails, any permission prompt, and what Calendar and ShiftMate display. The separate iCloud calendar, original pay-cycle data and receipt expiry are unaffected by installing the signed file.
