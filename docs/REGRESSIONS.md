# HomeBeacon Expo App — MUST-SURVIVE Regression Checklist

This file is a guard rail. Every item below must remain true after any refactor.
Before committing a UI change that touches the listed files, run the smoke
commands in the **Verify** column.

Legend: `[ ]` = manual / visual smoke test; `✅` = covered by a grep or compile
command below.

## Form / Modal Layout (KeyboardAvoidingView + ScrollView)

Every form/modal that contains text inputs must wrap its content in
`KeyboardAvoidingView` (iOS `behavior="padding"`) and a `ScrollView` so the
keyboard never hides the submit button on small devices.

| # | What must survive | Where it lives | How to verify |
|---|-------------------|----------------|---------------|
| 1 | Sign-up / login form uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/AuthScreen.tsx` | `grep -n "KeyboardAvoidingView\|ScrollView" src/screens/AuthScreen.tsx` |
| 2 | Medication add/edit modal uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/MedicationsScreen.tsx` | `grep -n "KeyboardAvoidingView\|ScrollView" src/screens/MedicationsScreen.tsx` |
| 3 | Doctor visit add/edit modal uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/DoctorVisitsScreen.tsx` | `grep -n "KeyboardAvoidingView\|ScrollView" src/screens/DoctorVisitsScreen.tsx` |
| 4 | Family "Request Check-In" modal uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/FamilyView.tsx` | `grep -n "KeyboardAvoidingView\|ScrollView" src/screens/FamilyView.tsx` |
| 5 | Family "Connect to Senior" modal uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/FamilyView.tsx` | Same grep as #4 |
| 6 | Settings / profile form uses `KeyboardAvoidingView` + `ScrollView` | `src/screens/SettingsScreen.tsx` | `grep -n "KeyboardAvoidingView\|ScrollView" src/screens/SettingsScreen.tsx` |

## Bottom Action Bar Layout (fixed footer + SafeArea insets.bottom)

Every bottom action bar / bottom nav must be a fixed-height footer positioned
at the bottom of the screen and must respect `useSafeAreaInsets().bottom`
so it is not hidden by the home indicator / navigation bar.

| # | What must survive | Where it lives | How to verify |
|---|-------------------|----------------|---------------|
| 7 | Pricing screen bottom bar respects `insets.bottom` | `src/screens/PricingScreen.tsx` | `grep -n "useSafeAreaInsets\|insets" src/screens/PricingScreen.tsx` |
| 8 | `BottomNav` component respects `insets.bottom` (used by Senior & Family hubs) | `src/components/BottomNav.tsx` | `grep -n "useSafeAreaInsets\|insets\|paddingBottom" src/components/BottomNav.tsx` |

## Date / Time Input Parsing

Date and time inputs must accept US formats everywhere: `M/D/YYYY` (or
`MM/DD/YYYY`) for dates and 12-hour `H:MM AM/PM` (or `HH:MM AM/PM`) for times.
The app must normalize these to ISO before sending to the backend.

| # | What must survive | Where it lives | How to verify |
|---|-------------------|----------------|---------------|
| 9 | Medication "times" input accepts 12-hour AM/PM and normalizes to `HH:MM` | `src/screens/MedicationsScreen.tsx` + `src/utils/datetime.ts` | `grep -n "parseUsTime" src/screens/MedicationsScreen.tsx` |
| 10 | Doctor visit date input accepts `M/D/YYYY` and normalizes to ISO | `src/screens/DoctorVisitsScreen.tsx` + `src/utils/datetime.ts` | `grep -n "parseUsDate" src/screens/DoctorVisitsScreen.tsx` |
| 11 | Doctor visit time input accepts 12-hour AM/PM and normalizes to `HH:MM` | `src/screens/DoctorVisitsScreen.tsx` + `src/utils/datetime.ts` | `grep -n "parseUsTime" src/screens/DoctorVisitsScreen.tsx` |
| 12 | Existing visits display in US date + 12-hour format | `src/screens/DoctorVisitsScreen.tsx` | `grep -n "formatDateUs\|formatTime12" src/screens/DoctorVisitsScreen.tsx` |

## Version Label

| # | What must survive | Where it lives | How to verify |
|---|-------------------|----------------|---------------|
| 13 | Version label is bound to `app.json` at runtime, not hard-coded | `src/screens/SettingsScreen.tsx` (imports `app.json` and renders version) | `grep -n "from.*app.json\|appConfig\|nativeApplicationVersion" src/screens/SettingsScreen.tsx` |

## Smoke-Test Script

Run all checks in one pass from the repo root:

```bash
cd src

echo "=== KeyboardAvoidingView + ScrollView on forms/modals ==="
for f in screens/AuthScreen.tsx screens/MedicationsScreen.tsx screens/DoctorVisitsScreen.tsx screens/FamilyView.tsx screens/SettingsScreen.tsx; do
  echo "-- $f"
  grep -n "KeyboardAvoidingView" "$f" && echo "  OK KeyboardAvoidingView" || echo "  FAIL: missing KeyboardAvoidingView"
  grep -n "ScrollView" "$f" && echo "  OK ScrollView" || echo "  FAIL: missing ScrollView"
done

echo "=== SafeArea insets on bottom bars ==="
for f in screens/PricingScreen.tsx components/BottomNav.tsx; do
  echo "-- $f"
  grep -n "useSafeAreaInsets\|insets" "$f" && echo "  OK insets" || echo "  FAIL: missing insets"
done

echo "=== US date/time parsing referenced ==="
for f in screens/MedicationsScreen.tsx screens/DoctorVisitsScreen.tsx; do
  echo "-- $f"
  grep -n "parseUsDate\|parseUsTime\|formatDateUs\|formatTime12" "$f" && echo "  OK" || echo "  FAIL"
done

echo "=== Version bound to app.json ==="
grep -n "from.*app.json\|appConfig\|nativeApplicationVersion" screens/SettingsScreen.tsx && echo "OK version binding" || echo "FAIL: version not bound"

cd ..
npx tsc --noEmit 2>&1 | head -10
echo "TypeScript check complete"
```

If any check prints `FAIL`, stop the commit and fix the regression first.
