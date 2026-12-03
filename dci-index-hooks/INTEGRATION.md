# Integration

Call site status: NOT WIRED.

Intended guarded line, not applied:

```
void emitEarn({ platform_id: "healthie", action_id: "pack_scanned_new", weight_ref: "FOUNDER_FILL", subject_ref: subjectRef, idempotency_key: idempotencyKey });
```

The function returns immediately while DCI_EARN_ENABLED is off, so the line would not network and would not write.

Step 0 file check:

- `src/routes/api/products.$barcode.ts` (file) exists on main. Intended host for one guarded line. NOT WIRED.
- `src/components/lumen/scanner.tsx` (file) exists on main. Intended host for one guarded line. NOT WIRED.
- `src/lib/edge/score-graph.ts` (file) exists on main. Intended host for one guarded line. NOT WIRED.
