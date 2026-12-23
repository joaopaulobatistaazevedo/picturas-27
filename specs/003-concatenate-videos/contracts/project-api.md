# Project API Contract — UC-F3-03

This contract describes the proposed behavior over the existing authenticated project routes. The gateway forwards the caller identity and `X-Project-Version`; clients cannot supply internal storage paths or choose quota costs.

## Save/confirm the ordered composition

**Request:** `POST /api-gateway/projects/{user}/{project}/tool`

```json
{
  "procedure": "concatenate",
  "params": {
    "sourceIds": ["video-a", "video-b"]
  }
}
```

Header: `X-Project-Version: 12`.

The ordered IDs are distinct videos from the named project. The server verifies permission, current source content, profile, source effects, pipeline position and selection limits, computes and stores authoritative source fingerprints, and returns the saved pipeline entry. Fingerprints are not trusted from the client.

**Success:** `201 Created`, updated project version in `X-Project-Version`, and the saved pipeline entry.

**Errors:**

- `400 Bad Request` for malformed IDs, duplicate sources or unsupported pipeline placement.
- `403 Forbidden` for missing edit access.
- `409 Conflict` if project version changed or the selected source/effects no longer match the confirmed snapshot; no quota is reserved.
- `422 Unprocessable Entity` for images, missing sources, unsupported media or profile-limit violations.

## Start the project batch

**Request:** `POST /api-gateway/projects/{user}/{project}/process` with the current project version and `X-Run-Id: <uuid>`. The frontend creates the run ID on explicit confirmation and reuses it for retries of that confirmation.

The server revalidates the composition, builds an immutable output plan, calculates and reserves the full batch cost, registers all output units, then dispatches. A quota failure rejects the batch before media jobs start. A repeated request with the same run identity returns the existing run state.

**Accepted:** `201 Created` (existing route behavior) and a run identifier. **Errors:** `403` for quota/access; `409` for stale relevant project state; `422` for invalid media or incompatible ordering.

## Read result state

**Request:** `GET /api-gateway/projects/{user}/{project}/process`.

The response identifies the run and reports state per output unit. The composition is available only after complete validation and publication. A failed composition does not hide successful independent outputs. Legacy projects without a composition keep their existing response format.

## Preview

The existing project preview flow is extended to address the composed output ID, not an arbitrary source ID. Preview follows the confirmed order and post-join steps, is limited by the configured preview duration, and never reserves export quota or publishes the full result.

## Cancellation

**Request:** `DELETE /api-gateway/projects/{user}/{project}/process` with the active project version/run identity.

Cancellation invalidates the run token, releases only unconsumed reservations once, removes run-scoped temporary objects, and retains completed independent outputs and prior published results. Late worker responses cannot publish.

### Compatibility details (DA-20)

Send `X-Run-Id` on GET to read the JSON run state, including `done`, `state` and
`outputs` with progress, cost and settlement. GET without it downloads the existing
ZIP. The editor uses `POST /preview/composition` or the current media preview
route for a saved join. Both return the preview run ID. Preview never changes
the export ZIP. DELETE accepts the run ID and project version and returns 204.
