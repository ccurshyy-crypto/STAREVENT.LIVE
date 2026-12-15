# Security Specification — Star Event Live (Firestore)

## 1. Data Invariants

### A. Live Cricket Scoreboard Sync (`/liveScoreboards/{roomId}` & `/matches/{matchId}`)
1. **Strict Room Ownership**: Every `/liveScoreboards/{roomId}` document is bound to its verified Firebase Auth creator via an immutable `ownerUid == request.auth.uid` field. No other user can update or delete that room.
2. **Master Gate Relational Binding**: Every `/liveScoreboards/{roomId}/matches/{matchId}` subcollection document validates parent room ownership via `get()` / `getAfter()` on `/liveScoreboards/{roomId}` and enforces atomicity (`existsAfter()`) on creation.
3. **Zero PII in Broadcast Documents**: Strict `keys().hasOnly(...)` allowlists reject any shadow/PII fields.
4. **Public Exact-Key OBS/vMix Reads Only**: OBS Studio and vMix browser sources can perform exact-key `get` on `/liveScoreboards/{roomId}` or `/liveScoreboards/{roomId}/matches/{matchId}` using a valid ID, while `list` queries are strictly denied (`allow list: if false`).
5. **Verified Auth & Strict Server Timestamps**: All writes require `request.auth != null && request.auth.token.email_verified == true`. `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on every write.
6. **Bounded Scoring Values & Arrays**: `runs` (`0..9999`), `wickets` (`0..10`), `legalBalls` (`0..6000`), `extrasTotal` (`0..999`), `target` (`0..9999`), `revision` (`>= 1`), `teams` list (`size() <= 4`), and every string field have strict `.size()` upper bounds.
7. **Terminal State Locking**: Once `matchStatus` transitions to `'archived'`, regular scorers can no longer mutate the document.
8. **Admin Isolation**: `/admins/{adminUid}` denies all client writes (`allow create, update, delete: if false`) and checks `email_verified == true` for bootstrapped owner admin `crushyyphotography@gmail.com`.

### B. Tournament Unlock Codes (`/tournamentUnlockCodes/{codeId}`)
9. **Admin-Only Code Generation & Revocation**: Only verified admins (`isAdmin()`) can create or revoke documents in `/tournamentUnlockCodes/{codeId}`. Customers can never generate codes, alter duration, price (`amount == durationDays * 99`), expiry (`expiresAt`), `lockedCustomerId`, or `createdBy`.
10. **Unique Code = Document ID**: `id == unlockCode == codeId` with strict format `^[A-Z0-9\-]+$` (`6..40` chars), guaranteeing zero duplicate codes.
11. **Server-Side Expiry Enforcement**: Customer redemption requires `existing().status == 'ACTIVE' && request.time < existing().expiresAt`. Client clock tampering cannot redeem an expired code.
12. **Single-Redemption & Single-Tournament Atomicity**:
    - Redemption atomically transitions `ACTIVE -> REDEEMED`, sets `redeemedAt == request.time`, `redeemedBy`, `redeemedByUid == request.auth.uid`, and `updatedAt == request.time`.
    - Tournament binding atomically sets `tournamentId` + `tournamentName` ONCE (`existing().tournamentId == null && existing().redeemedByUid == request.auth.uid`).
    - Once redeemed and bound (or revoked/expired), no non-admin mutation is ever allowed.
13. **Zero Deletion / Complete Historical Audit**: `allow delete: if false` preserves every active, redeemed, expired, and revoked code permanently in Firestore.
14. **Query Isolation (`allow list`)**: Only the verified owner admin can list all codes; verified customers can ONLY list documents where `resource.data.redeemedByUid == request.auth.uid`.

### C. Live Auction Scoreboard Push Sync (`/liveAuctions/{roomId}`)
15. **Strict Auction Room Ownership**: Every `/liveAuctions/{roomId}` document is bound to its verified Firebase Auth operator via an immutable `ownerUid == request.auth.uid` field.
16. **Public Exact-Key vMix/OBS Reads Only**: vMix/OBS browser sources subscribe via exact-key `get` (`onSnapshot`) on `/liveAuctions/{roomId}` with zero PII; `allow list: if false` prevents collection scraping.
17. **Action-Based Bid & Board Updates**: Fast live bid updates (`pushNewBid`) are restricted via `affectedKeys().hasOnly(['currentBid', 'leadingTeam', 'bidFlashNonce', 'revision', 'deviceId', 'updatedAt'])`; full live board updates (player switch, hammer SOLD/UNSOLD, theme, photo) are strictly bounded by `isValidLiveAuctionBoard(incoming())` with strict size caps (`playerPhoto.size() <= 380000`, `currentBid` `0..100000000`) and server timestamp enforcement (`updatedAt == request.time`).

### D. Cricket Workspace & Match Persistence (`/cricketWorkspaces/{roomId}` + `tournaments`, `teams`, `matches`)
18. **Strict Private Workspace Isolation**: Every `/cricketWorkspaces/{roomId}` document and its `tournaments`, `teams`, and `matches` subcollection documents are strictly private to their verified Firebase Auth `ownerUid == request.auth.uid` (or verified `isAdmin()`). Unauthenticated and cross-tenant reads or writes are denied.
19. **Subcollection Architecture & Master Gate**: Tournaments, teams, and matches are stored as individual subcollection documents (never unbounded arrays) so every match remains well under the 1MB Firestore document limit. Subcollection `create` verifies parent existence and ownership via `existsAfter()` + `getAfter()`; `update` and `delete` verify parent ownership via `get()`.
20. **Query-Safe Subcollection Listing**: `allow list` on `tournaments`, `teams`, and `matches` checks `isVerifiedUser() && isValidRoomId(roomId) && resource.data.ownerUid == request.auth.uid` with zero `get()`/`exists()` lookups, ensuring Firestore query rules stay statically verifiable.
21. **Bounded Lists & Immutable Fields**: `groups` (`<= 100`), `pointTableOverrides` (`<= 200`), `pointTableAuditLog` (`<= 200`), and `fieldPositions` (`<= 30`) have strict list size limits; `id`, `roomId`, `ownerUid`, and `createdAt` are immutable on update; `updatedAt == request.time` is enforced on every write.

### E. Live Kabaddi Scoreboard (`/liveKabaddi/{roomId}`)
22. **Owner-Scoped Writes & Public Exact-Key OBS Reads**: Exact-key `get` is permitted for OBS/vMix overlays (zero PII, `allow list: if false`); `create`, `update`, and `delete` require `isVerifiedUser()` and immutable `ownerUid == request.auth.uid`.

### F. Client Access Accounts (`/accessAccounts/{accessId}`)
23. **Admin-Only Management & Hashed Credentials**: Only verified admins (`isAdmin()`) can create, update, delete, or list `/accessAccounts/{accessId}` documents. No plaintext password or PII is ever permitted; `passwordSalt` (`16..64` hex chars) and `passwordHash` (`64..128` hex chars, PBKDF2-SHA256) are strictly validated alongside `createdAt == request.time` and `updatedAt == request.time`.
24. **Exact-Key Server Verification Only**: Exact-key `get` is permitted for valid uppercase `accessId` (`^[A-Z0-9_\-]+$`, `3..32` chars) so the backend login route can verify PBKDF2-SHA256 hashes server-side; `allow list` is strictly limited to `isBootstrappedOwnerAdmin()` to block collection scraping.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Score, Workspace & Auction Hijack**: User B attempts to `update` `/liveScoreboards/ROOM_A`, `/cricketWorkspaces/ROOM_A`, `/cricketWorkspaces/ROOM_A/matches/M1`, or `/liveAuctions/auction_ROOM_A` owned by User A.
2. **Owner UID Spoofing on Create**: User A attempts to `create` `/cricketWorkspaces/ROOM_X`, `/liveScoreboards/ROOM_X`, or `/liveKabaddi/kabaddi_X` with `ownerUid: "USER_B"`.
3. **Immutable Owner Transfer on Update**: User A attempts to change `ownerUid` on `/cricketWorkspaces/ROOM_A` or `/liveScoreboards/ROOM_A` to `"USER_B"`.
4. **Shadow / Ghost Field Injection**: User A writes `{ isVerified: true, password: "leak" }` alongside valid fields into `/cricketWorkspaces/ROOM_A`, `/cricketWorkspaces/ROOM_A/matches/M1`, `/liveScoreboards/ROOM_A`, `/accessAccounts/STAR-1001`, or `/tournamentUnlockCodes/TRN-3D-AAAA-BBBB`.
5. **Unauthenticated Write / Private Workspace Read**: Unauthenticated client attempts to `get`, `create`, or `update` `/cricketWorkspaces/ROOM_A`, its `matches` subcollection, or `/accessAccounts/STAR-1001`.
6. **Collection Scraping (`list`)**: Regular customer attempts unbounded `list` on `/liveScoreboards`, `/liveAuctions`, `/liveKabaddi`, `/accessAccounts`, `/cricketWorkspaces/ROOM_A/matches` without `where('ownerUid', '==', uid)`, or `/tournamentUnlockCodes` without `where('redeemedByUid', '==', uid)`.
7. **Unverified Admin Email Spoof**: Authenticated user with `email: "crushyyphotography@gmail.com"` and `email_verified: false` attempts to create or list `/tournamentUnlockCodes` or `/accessAccounts`.
8. **Customer Code / Account Creation Escalation**: Non-admin customer attempts to `create` `/tournamentUnlockCodes/TRN-30D-HACK-9999` or `/accessAccounts/STAR-9999`.
9. **Customer Price / Duration / Expiry Tampering**: Customer attempts to `update` `durationDays`, `amount`, or `expiresAt` during redemption.
10. **Expired Code Redemption**: Customer attempts to redeem an `ACTIVE` code whose `expiresAt <= request.time`.
11. **Double Redemption / Second Tournament Hijack**: Customer attempts to re-redeem a `REDEEMED` code, spoof `redeemedByUid`, or overwrite an already-set `tournamentId`.
12. **Orphan Match Injection & Historical Code Deletion**: User attempts to `create` `/cricketWorkspaces/MISSING_ROOM/matches/M1` without a parent workspace owned by them, or attempts `delete` on `/tournamentUnlockCodes/{codeId}`, or attempts `create` on `/admins/{theirUid}`.


