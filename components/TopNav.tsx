"use client";

import Link from "next/link";

export type WorkspaceTab = "workspace" | "watch" | "backtest";

interface TopNavProps {
  activeTab: WorkspaceTab | "logs" | "about";
  onSelectTab?: (tab: WorkspaceTab) => void;
  onPrimaryAction?: () => void;
  isRunning?: boolean;
}

export default function TopNav({
  activeTab,
  onSelectTab,
  onPrimaryAction,
  isRunning = false,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1E2942] bg-[#07090F]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          href="/"
          onClick={() => onSelectTab?.("workspace")}
          className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-white transition-colors"
        >
          Ar<span className="text-[#DC2626]">X</span>ynth
        </Link>

        {/* Zone 2: 4 Concise Single-Line Navigation Links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
          {onSelectTab ? (
            <>
              <button
                type="button"
                onClick={() => onSelectTab("workspace")}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === "workspace"
                    ? "border-[#DC2626] text-white"
                    : "border-transparent text-slate-400 hover:text-slate-100"
                }`}
              >
                Workspace
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("watch")}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === "watch"
                    ? "border-[#DC2626] text-white"
                    : "border-transparent text-slate-400 hover:text-slate-100"
                }`}
              >
                Watch
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("backtest")}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === "backtest"
                    ? "border-[#DC2626] text-white"
                    : "border-transparent text-slate-400 hover:text-slate-100"
                }`}
              >
                Backtests
              </button>
            </>
          ) : (
            <>
              <Link
                href="/"
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-slate-400 hover:text-slate-100 transition-colors"
              >
                Workspace
              </Link>
              <Link
                href="/?tab=watch"
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-slate-400 hover:text-slate-100 transition-colors"
              >
                Watch
              </Link>
              <Link
                href="/?tab=backtest"
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-slate-400 hover:text-slate-100 transition-colors"
              >
                Backtests
              </Link>
            </>
          )}
          <Link
            href="/logs"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === "logs"
                ? "border-[#DC2626] text-white"
                : "border-transparent text-slate-400 hover:text-slate-100"
            }`}
          >
            Judge Logs
          </Link>
          <Link
            href="/about"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === "about"
                ? "border-[#DC2626] text-white"
                : "border-transparent text-slate-400 hover:text-slate-100"
            }`}
          >
            About
          </Link>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          {onPrimaryAction ? (
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={isRunning}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444]"
            >
              {isRunning ? "Running Pipeline..." : "Run Live Pipeline"}
            </button>
          ) : (
            <Link
              href="/"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Open Workspace
            </Link>
          )}
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <div className="flex md:hidden items-center justify-around border-t border-[#1E2942] px-3 py-2 text-xs font-medium">
        {onSelectTab ? (
          <>
            <button
              type="button"
              onClick={() => onSelectTab("workspace")}
              className={`px-2 py-1 ${activeTab === "workspace" ? "text-white font-semibold" : "text-slate-400"}`}
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => onSelectTab("watch")}
              className={`px-2 py-1 ${activeTab === "watch" ? "text-white font-semibold" : "text-slate-400"}`}
            >
              Watch
            </button>
            <button
              type="button"
              onClick={() => onSelectTab("backtest")}
              className={`px-2 py-1 ${activeTab === "backtest" ? "text-white font-semibold" : "text-slate-400"}`}
            >
              Backtests
            </button>
          </>
        ) : (
          <>
            <Link href="/" className="px-2 py-1 text-slate-400 hover:text-white">
              Workspace
            </Link>
            <Link href="/?tab=watch" className="px-2 py-1 text-slate-400 hover:text-white">
              Watch
            </Link>
            <Link href="/?tab=backtest" className="px-2 py-1 text-slate-400 hover:text-white">
              Backtests
            </Link>
          </>
        )}
        <Link
          href="/logs"
          className={`px-2 py-1 ${activeTab === "logs" ? "text-white font-semibold" : "text-slate-400 hover:text-white"}`}
        >
          Logs
        </Link>
        <Link
          href="/about"
          className={`px-2 py-1 ${activeTab === "about" ? "text-white font-semibold" : "text-slate-400 hover:text-white"}`}
        >
          About
        </Link>
      </div>
    </header>
  );
}
