"use client";

import { useCallback, useEffect, useState } from "react";
import { usePolling } from "../hooks/usePolling";

type Player = {
  name: string;
  playerId: string;
  url: string;
  letter: string;
};

type Progress = {
  status: "idle" | "running" | "complete" | "error";
  currentLetter: string | null;
  lettersDone: number;
  totalLetters: number;
  playersScanned: number;
  matchesFound: number;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  hasSnapshot?: boolean;
  snapshotPath?: string | null;
};

type ApiResponse = {
  count: number;
  players: Player[];
  totalIndexed?: number;
  progress: Progress;
  error?: string;
};

type FaqQuestionStat = {
  question: string;
  playerCount: number;
};

type FaqAggregation = {
  aggregatedAt: string;
  playerCount: number;
  playersTarget?: number;
  pagesCached?: number;
  uniqueQuestions: string[];
  questions: FaqQuestionStat[];
  progress?: FaqProgress;
  error?: string;
};

type FaqProgress = {
  status: "idle" | "running" | "in_progress" | "complete" | "error";
  inProgressMode?: "currently" | "waiting" | null;
  phase: "idle" | "fetching" | "parsing";
  playersTotal: number;
  playersDone: number;
  playersTarget: number;
  pagesCached: number;
  playersAggregated: number;
  currentPlayer: string | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  hasPageCache?: boolean;
  hasAggregation?: boolean;
};

export default function Home() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [totalIndexed, setTotalIndexed] = useState<number | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rechecking, setRechecking] = useState(false);
  const [faq, setFaq] = useState<FaqAggregation | null>(null);
  const [faqProgress, setFaqProgress] = useState<FaqProgress | null>(null);
  const [faqLoading, setFaqLoading] = useState(false);
  const [faqError, setFaqError] = useState<string | null>(null);
  const [reparsingFaq, setReparsingFaq] = useState(false);

  const loadPlayers = useCallback(async () => {
    try {
      const res = await fetch("/api/players/triple-a");
      const data: ApiResponse = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load players");
      } else {
        setError(null);
      }
      setPlayers(data.players ?? []);
      setTotalIndexed(data.totalIndexed ?? data.progress?.playersScanned ?? null);
      setProgress(data.progress);
    } catch {
      setError("Could not reach the API. Is the Express server running on port 3001?");
    } finally {
      setLoading(false);
    }
  }, []);

  const pollStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/aggregate/status");
      const data: Progress = await res.json();
      setProgress(data);
      if (data.status === "complete" || data.status === "error") {
        await loadPlayers();
      }
    } catch {
      /* ignore poll errors */
    }
  }, [loadPlayers]);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      await fetch("/api/aggregate/refresh", { method: "POST" });
      setProgress((p) =>
        p
          ? { ...p, status: "running", lettersDone: 0, matchesFound: 0 }
          : null,
      );
    } catch {
      setError("Failed to start refresh");
      setLoading(false);
    }
  };

  const loadFaq = useCallback(async () => {
    try {
      const res = await fetch("/api/faq/aggregate");
      const data: FaqAggregation = await res.json();
      if (!res.ok) {
        setFaqError(data.error ?? "Failed to load FAQ aggregation");
      } else {
        setFaqError(null);
        setFaq(data);
      }
      if (data.progress) setFaqProgress(data.progress);
    } catch {
      setFaqError("Could not load FAQ aggregation.");
    } finally {
      setFaqLoading(false);
    }
  }, []);

  const pollFaqStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/faq/aggregate/status");
      const data: FaqProgress = await res.json();
      setFaqProgress(data);
      if (data.error) {
        setFaqError(data.error);
      } else if (data.status !== "running") {
        setFaqError(null);
      }
      if (data.status !== "running") {
        setReparsingFaq(false);
        await loadFaq();
      }
    } catch {
      /* ignore */
    }
  }, [loadFaq]);

  const reparseFaq = async () => {
    setReparsingFaq(true);
    setFaqError(null);
    setFaqProgress((p) => ({
      ...(p ?? {
        playersTotal: 0,
        playersDone: 0,
        playersTarget: players.length,
        pagesCached: 0,
        playersAggregated: 0,
        currentPlayer: null,
        error: null,
        startedAt: null,
        finishedAt: null,
      }),
      status: "running",
      inProgressMode: "currently",
      phase: "parsing",
      playersDone: 0,
      playersTotal: p?.pagesCached ?? faqPagesCached ?? 0,
      playersTarget: p?.playersTarget ?? players.length,
    }));
    try {
      const res = await fetch("/api/faq/aggregate/reparse", { method: "POST" });
      const data: FaqAggregation & { error?: string } = await res.json();
      if (!res.ok) {
        setFaqError(data.error ?? "FAQ reparse failed");
        setReparsingFaq(false);
        if (data.progress) setFaqProgress(data.progress);
        return;
      }
      if (data.progress) setFaqProgress(data.progress);
    } catch {
      setFaqError("Could not reparse saved FAQ pages");
      setReparsingFaq(false);
    }
  };

  const refreshFaq = async () => {
    setFaqError(null);
    try {
      const res = await fetch("/api/faq/aggregate/refresh", { method: "POST" });
      const data: { error?: string; progress?: FaqProgress } = await res.json();
      if (!res.ok) {
        setFaqError(data.error ?? "Failed to start FAQ aggregation");
        if (data.progress) setFaqProgress(data.progress);
        return;
      }
      if (data.progress) {
        setFaqProgress(data.progress);
      } else {
        setFaqProgress((p) =>
          p
            ? {
                ...p,
                status: "running",
                inProgressMode: "currently",
                phase: "fetching",
                playersDone: 0,
                finishedAt: null,
              }
            : {
                status: "running",
                inProgressMode: "currently",
                phase: "fetching",
                playersTotal: players.length,
                playersDone: 0,
                playersTarget: players.length,
                pagesCached: 0,
                playersAggregated: 0,
                currentPlayer: null,
                error: null,
                startedAt: new Date().toISOString(),
                finishedAt: null,
              },
        );
      }
    } catch {
      setFaqError("Failed to start FAQ aggregation — is the API running on port 3001?");
    }
  };

  const recheck = async () => {
    setRechecking(true);
    setError(null);
    try {
      const res = await fetch("/api/aggregate/recheck", { method: "POST" });
      const data: ApiResponse & { message?: string } = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Re-check failed");
        return;
      }
      setPlayers(data.players ?? []);
      setTotalIndexed(data.totalIndexed ?? null);
      setProgress(data.progress);
    } catch {
      setError("Could not re-check matches");
    } finally {
      setRechecking(false);
    }
  };

  useEffect(() => {
    void loadPlayers();
  }, [loadPlayers]);

  useEffect(() => {
    if (players.length === 0) return;
    setFaqLoading(true);
    void loadFaq();
  }, [players.length, loadFaq]);

  const faqJobLive =
    faqProgress?.status === "running" &&
    !(faqProgress.phase === "idle" && faqProgress.finishedAt);

  usePolling(pollStatus, progress?.status === "running", 800);
  usePolling(pollFaqStatus, faqJobLive || reparsingFaq, 400);

  const pct =
    progress && progress.totalLetters > 0
      ? Math.round((progress.lettersDone / progress.totalLetters) * 100)
      : 0;

  const isRunning = progress?.status === "running";
  const isFaqRunning = faqJobLive || reparsingFaq;

  const faqStatusLabel = (() => {
    const p = faqProgress;
    if (!p || faqLoading) return faqLoading ? "loading…" : "idle";
    if (p.status === "running" || p.inProgressMode === "currently") {
      return "In progress (currently)";
    }
    if (p.status === "in_progress" || p.inProgressMode === "waiting") {
      return "In progress (waiting to try later)";
    }
    if (p.status === "complete") return "Complete";
    if (p.status === "error") return "Error";
    return "Not started";
  })();

  const faqStatusClass =
    faqProgress?.status === "complete"
      ? "complete"
      : faqProgress?.status === "error"
        ? "error"
        : faqProgress?.status === "running" || faqProgress?.status === "in_progress"
          ? "running"
          : "idle";
  const faqTarget =
    faqProgress?.playersTarget ?? faq?.playersTarget ?? players.length ?? 0;
  const faqPagesCached = faqProgress?.pagesCached ?? faq?.pagesCached ?? 0;
  const faqAggregated =
    faqProgress?.playersAggregated ?? faq?.playerCount ?? 0;
  const faqFetchPct =
    faqTarget > 0
      ? Math.round(((faqProgress?.playersDone ?? 0) / faqTarget) * 100)
      : 0;
  const faqParsePct =
    faqProgress && faqProgress.playersTotal > 0
      ? Math.round((faqProgress.playersDone / faqProgress.playersTotal) * 100)
      : 0;
  const faqBarIndeterminate =
    isFaqRunning && faqProgress?.phase === "parsing";
  const faqBarPct = faqProgress?.phase === "fetching" ? faqFetchPct : faqParsePct;

  return (
    <main>
      <h1>Exactly Three A&apos;s</h1>
      <p className="subtitle">
        Players from{" "}
        <a
          href="https://www.baseball-reference.com/players/a/"
          target="_blank"
          rel="noreferrer"
        >
          Baseball-Reference
        </a>{" "}
        whose <strong>first and last names</strong> together contain exactly three
        letter &ldquo;a&rdquo;s (case-insensitive). Example: Tal Abernathy matches;
        David Aardsma does not (four a&apos;s).
      </p>

      {error && <div className="error-banner">{error}</div>}

      <section className="card">
        <div className="status-row">
          <span>
            Status:{" "}
            <strong className={`status-${progress?.status ?? "idle"}`}>
              {progress?.status ?? (loading ? "loading…" : "idle")}
            </strong>
          </span>
          {isRunning && progress.currentLetter && (
            <span>
              Scraping letter: <strong>{progress.currentLetter.toUpperCase()}</strong>
            </span>
          )}
          <span>
            Index size: <strong>{totalIndexed ?? progress?.playersScanned ?? "—"}</strong>
          </span>
          <span>
            Matches: <strong>{players.length}</strong>
          </span>
          {progress?.hasSnapshot && (
            <span className="snapshot-hint">Saved index on disk</span>
          )}
        </div>

        {isRunning && (
          <div className="progress-bar" aria-hidden>
            <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        )}

        <div className="button-row">
          <button
            type="button"
            onClick={() => void recheck()}
            disabled={isRunning || rechecking || !progress?.hasSnapshot}
          >
            {rechecking ? "Re-checking…" : "Re-check matches"}
          </button>
          <button type="button" onClick={() => void refresh()} disabled={isRunning || rechecking}>
            {isRunning ? "Scraping…" : "Re-scrape index"}
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">FAQ aggregation</h2>
        <p className="subtitle section-subtitle">
          Phase 1 downloads each profile HTML to disk; phase 2 parses FAQ JSON-LD
          locally. Player names become <code>{`{player}`}</code> so the same
          template counts once.
        </p>

        {faqError && <div className="error-banner">{faqError}</div>}

        <div className="status-row">
          <span>
            FAQ status:{" "}
            <strong className={`status-${faqStatusClass}`}>{faqStatusLabel}</strong>
          </span>
          {isFaqRunning && faqProgress && faqProgress.phase !== "idle" && (
            <span>
              Phase: <strong>{faqProgress.phase}</strong>
            </span>
          )}
          {isFaqRunning && faqProgress?.currentPlayer && (
            <span>
              {faqProgress.phase === "fetching" ? "Fetching" : "Parsing"}:{" "}
              <strong>{faqProgress.currentPlayer}</strong>
            </span>
          )}
          <span>
            Pages cached:{" "}
            <strong>
              {faqPagesCached}
              {faqTarget > 0 ? ` / ${faqTarget}` : ""}
            </strong>
          </span>
          <span>
            Players aggregated:{" "}
            <strong>
              {faqAggregated}
              {faqTarget > 0 ? ` / ${faqTarget}` : ""}
            </strong>
          </span>
          <span>
            Unique questions: <strong>{faq?.uniqueQuestions.length ?? "—"}</strong>
          </span>
        </div>

        {isFaqRunning && (
          <>
            <div
              className={`progress-bar${faqBarIndeterminate ? " progress-bar-indeterminate" : ""}`}
              aria-hidden
            >
              <div
                className="progress-bar-fill"
                style={faqBarIndeterminate ? undefined : { width: `${faqBarPct}%` }}
              />
            </div>
            {faqProgress?.phase === "parsing" && (faqProgress?.playersTotal ?? 0) > 0 && (
              <p className="faq-progress-detail">
                Parsing {faqProgress?.playersDone ?? 0} / {faqProgress?.playersTotal ?? 0}
                {faqProgress?.currentPlayer ? ` — ${faqProgress.currentPlayer}` : ""}
              </p>
            )}
            {faqProgress?.phase === "fetching" && faqTarget > 0 && (
              <p className="faq-progress-detail">
                Fetching {faqProgress?.playersDone ?? 0} / {faqTarget}
                {faqProgress?.currentPlayer ? ` — ${faqProgress.currentPlayer}` : ""}
              </p>
            )}
          </>
        )}

        <div className="button-row">
          <button
            type="button"
            onClick={() => void reparseFaq()}
            disabled={isRunning || isFaqRunning || reparsingFaq || !faqProgress?.hasPageCache}
          >
            {reparsingFaq ? "Reparsing…" : "Reparse from saved HTML"}
          </button>
          <button
            type="button"
            onClick={() => void refreshFaq()}
            disabled={isRunning || isFaqRunning || reparsingFaq || players.length === 0}
          >
            {isFaqRunning ? "Fetching / parsing…" : "Fetch pages & aggregate"}
          </button>
        </div>

        {faq && faq.questions.length > 0 && (
          <table className="faq-table">
            <thead>
              <tr>
                <th>Question template</th>
                <th>Players</th>
              </tr>
            </thead>
            <tbody>
              {faq.questions.map((q) => (
                <tr key={q.question}>
                  <td>{q.question}</td>
                  <td>{q.playerCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        {loading && players.length === 0 ? (
          <p className="empty">Loading player index from Baseball-Reference…</p>
        ) : players.length === 0 ? (
          <p className="empty">No matching players yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Index</th>
                <th>Profile</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.playerId}>
                  <td>{p.name}</td>
                  <td>{p.letter.toUpperCase()}</td>
                  <td>
                    <a href={p.url} target="_blank" rel="noreferrer">
                      View on B-R
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
