# Riot Tournament-V5 & Match-V5 Day-1 Setup Runbook

This runbook documents the exact environment variables, Riot Developer Portal hookups, and Admin/Operations Console workflows needed when your Riot Production Tournament-V5 API key is approved.

---

## 1. Vercel Environment Variables

Set these in **Vercel → Project Settings → Environment Variables** (Production & Preview as needed):

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `RIOT_TOURNAMENT_API_KEY` | **Yes** | Production Riot API key with Tournament-V5 & Match-V5 access. |
| `RIOT_TOURNAMENT_PROVIDER_ID` | **Yes** | Numeric Provider ID returned by Riot when registering your webhook URL (see §2). |
| `RIOT_TOURNAMENT_WEBHOOK_SECRET` | **Yes** | Shared secret string sent by your webhook proxy/header (`x-rankr-webhook-secret` or `Authorization: Bearer <secret>`). |
| `NEXT_PUBLIC_TOURNAMENT_STUB_MODE` | **Yes** | Set to `"false"` in production so stub `RANKR-STUB-*` codes are disabled. |
| `RIOT_TOURNAMENT_REGION_HOST` | Optional | Defaults to `https://americas.api.riotgames.com`. |
| `RIOT_TOURNAMENT_PLATFORM` | Optional | Defaults to `NA1` (used when normalizing numeric Riot game IDs). |

---

## 2. One-Time Riot Provider Registration

1. Register your webhook callback URL with Riot Tournament-V5:
   - **Endpoint:** `POST https://americas.api.riotgames.com/lol/tournament/v5/providers`
   - **Headers:** `X-Riot-Token: <RIOT_TOURNAMENT_API_KEY>`
   - **Body:**
     ```json
     {
       "region": "NA",
       "url": "https://leaguerankr.com/api/webhooks/riot-tournament"
     }
     ```
2. Save the numeric Provider ID returned in `RIOT_TOURNAMENT_PROVIDER_ID`.
3. Ensure your webhook receiver/forwarding includes `x-rankr-webhook-secret: <RIOT_TOURNAMENT_WEBHOOK_SECRET>` (or `Authorization: Bearer <RIOT_TOURNAMENT_WEBHOOK_SECRET>`).

---

## 3. Day-1 Season Setup (Admin / Operations Console)

1. Create the new season in **Leagues & Seasons** (starts as `Inactive` while you configure it).
2. Switch to **Config & Recovery** → **Season Configuration**:
   - Set **Stats Provider** to **`Riot Tournament-V5 & Native DB (Automated + Manual)`** (`supabase_native`).
   - Set **Roster Type**, **Season Structure**, **Default Series**, **Regular Season Rounds Cutoff**, and **Series / Round Term**, then click **Save Config**.
3. Set up **Divisions**, **Teams** (rosters + alt accounts + captain Discord links), and **Schedule & Playoffs**.
4. Flip the season status to **`Active`** in **Leagues & Seasons**.
5. On the first Tournament Code generated for the season, Rankr automatically creates and caches `seasons.riot_tournament_id` so all subsequent codes in that season reuse the same Riot Tournament.

---

## 4. Operator & Admin UI Workflows (No Terminal Required)

- **Generate / Re-issue Codes:** Open **Schedule & Playoffs** → click **Codes** on any match.
  - If a game already has completed stats, re-issuing prompts for confirmation before soft-superseding the old code and clearing its prior stats.
- **Retry Failed Webhook Ingest:** In the **Codes** modal, any game with `Ingest Failed` shows the error and a one-click **Retry Ingest** button.
- **Custom Lobby Without a Code / Manual Overrides:**
  - Per-game: In the **Codes** modal, click **Import ID** on any game row and paste the Riot Match ID (`NA1_...` or numeric ID).
  - Season-wide: Open **Data Management (`/admin/stats`) → Data Import & Overrides** to pull any Riot Match ID, upload CSV/TSV/Match-V5 JSON, or add/override draft picks & bans.
