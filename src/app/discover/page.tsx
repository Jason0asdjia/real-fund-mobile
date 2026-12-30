"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Minus, Plus, Search, Trash2 } from "lucide-react";

import { MobilePage } from "@/components/ui/mobile-page";
import { Card } from "@/components/ui/card";
import { useAppState } from "@/components/app-provider";
import { Button, CloseButton } from "@/components/ui/button";
import { fetchFundsBestSources, prepareFundPreview, rememberSearchFund } from "@/lib/fund-api";
import type { FundSnapshot, SearchFundResult } from "@/lib/types";

const fallbackPopularSearches = ["高增长科技", "标普500", "全球ESG领先", "债券阿尔法"];
const defaultFundTag = "基金";

const tagColorMap: Record<string, string> = {
  equity: "border-[#dbe8ff] bg-[#f2f7ff] text-[#24467c]",
  index: "border-[#d7dce8] bg-[#f2f4f8] text-[#4b556b]",
  bond: "border-[#f5dcc6] bg-[#fff5ec] text-[#8f5a2c]",
  fund: "border-[#dbe8ff] bg-[#f2f7ff] text-[#24467c]",
};

const normalizeTag = (raw?: string) => {
  const text = raw?.trim();
  if (!text) return defaultFundTag;
  if (text.length <= 6) return text.toUpperCase();
  return text.slice(0, 6).toUpperCase();
};

export default function DiscoverPage() {
  const { state, search, recordSearchHistory, addFund, removeFund, clearSearchHistory } = useAppState();
  const router = useRouter();
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<SearchFundResult[]>([]);
  const [resultSnapshots, setResultSnapshots] = useState<Record<string, FundSnapshot>>({});
  const [pendingCodes, setPendingCodes] = useState<Set<string>>(new Set());
  const [addingCode, setAddingCode] = useState<string | null>(null);
  const [removeConfirmCode, setRemoveConfirmCode] = useState<string | null>(null);
  const latestSearchTokenRef = useRef(0);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("app-modal-open", Boolean(removeConfirmCode));
    return () => {
      document.body.classList.remove("app-modal-open");
    };
  }, [removeConfirmCode]);

  const handleSearch = useCallback(async (nextKeyword: string) => {
    if (!nextKeyword.trim()) {
      setResults([]);
      setResultSnapshots({});
      setPendingCodes(new Set());
      setError("");
      setLoading(false);
      return;
    }

    const token = ++latestSearchTokenRef.current;
    setLoading(true);
    setError("");

    try {
      const found = await search(nextKeyword);
      if (token !== latestSearchTokenRef.current) return;
      setResults(found.slice(0, 10));
    } catch (nextError) {
      if (token !== latestSearchTokenRef.current) return;
      setError(nextError instanceof Error ? nextError.message : "搜索失败");
    } finally {
      if (token === latestSearchTokenRef.current) {
        setLoading(false);
      }
    }
  }, [search]);

  useEffect(() => {
    const trimmed = keyword.trim();
    latestSearchTokenRef.current += 1;
    if (!trimmed) {
      void handleSearch("");
      return;
    }

    setError("");
    setResults([]);
    setLoading(true);
    if (/^\d{6}$/.test(trimmed)) {
      void handleSearch(trimmed);
      return;
    }
    const timer = window.setTimeout(() => void handleSearch(trimmed), 260);

    return () => {
      window.clearTimeout(timer);
    };
  }, [handleSearch, keyword]);

  const showResultLayer = Boolean(keyword.trim()) || loading || Boolean(error);
  const popularSearches = state.searchHistory.length ? state.searchHistory : fallbackPopularSearches;

  const handleAddFund = async (item: SearchFundResult) => {
    if (addingCode) return;
    const targetCode = item.resolvedCode || item.code;
    setAddingCode(targetCode);
    try {
      const snapshot = await addFund({ ...item, code: targetCode });
      if (!snapshot) return;
      router.push(`/portfolio/${snapshot.code}/manage?from=discover`);
    } finally {
      setAddingCode(null);
    }
  };

  const confirmTargetFund = removeConfirmCode ? state.funds.find((fund) => fund.code === removeConfirmCode) : null;

  const handleBack = useCallback(() => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }

    router.push("/portfolio");
  }, [router]);

  const hasHolding = (code: string) => {
    const holding = state.holdings[code];
    return typeof holding?.share === "number" && Number.isFinite(holding.share) && holding.share > 0;
  };

  // 持仓报价刷新不应重新触发整组搜索预览。
  const ownedCodes = state.funds.map((fund) => fund.code).join(",");
  useEffect(() => {
    const owned = new Set(ownedCodes.split(","));
    const targets = new Map(results.map((item) => [item.resolvedCode || item.code, item.name]));
    for (const code of owned) targets.delete(code);
    setPendingCodes(new Set(targets.keys()));
    setResultSnapshots({});
    if (!targets.size) return;

    let active = true;
    const sources = targets.size > 1 ? fetchFundsBestSources([...targets.keys()]).catch(() => ({})) : undefined;
    for (const [code, name] of targets) {
      void prepareFundPreview(code, name, sources).estimate
        .then((snapshot) => {
          if (active) setResultSnapshots((previous) => ({ ...previous, [code]: snapshot }));
        })
        .catch(() => { /* 保留搜索接口随附的净值。 */ })
        .finally(() => {
          if (active) setPendingCodes((previous) => {
            const next = new Set(previous);
            next.delete(code);
            return next;
          });
        });
    }
    return () => { active = false; };
  }, [results, ownedCodes]);

  return (
    <MobilePage>
      <header className="shrink-0 px-3 py-3">
        <div className="flex items-center gap-2">
          <span
            role="link"
            tabIndex={0}
            aria-label="返回上一页"
            className="inline-flex shrink-0 cursor-pointer items-center justify-center text-[#4d5b74] outline-none transition-colors hover:text-[#131b2e] focus-visible:text-[#131b2e]"
            onClick={handleBack}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleBack();
              }
            }}
          >
            <ArrowLeft size={18} strokeWidth={2.2} />
          </span>
          <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5">
            <Search size={14} className="shrink-0 text-[#8a93a4]" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="输入基金名称或代码"
              aria-label="搜索基金"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base font-medium text-[#131b2e] outline-none placeholder:text-[#8a93a4] focus:ring-0"
              style={{ fontSize: 16 }}
            />
            {keyword ? (
              <CloseButton onClick={() => setKeyword("")} label="清空搜索" />
            ) : null}
          </label>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4">
        {!showResultLayer && <Card className="mx-3 mb-3 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#747781]">{state.searchHistory.length ? "历史搜索" : "热门搜索"}</h2>
            {state.searchHistory.length > 0 && <Button variant="outline" style={{ border: 0 }}
              onClick={clearSearchHistory}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#9aa5bb] hover:bg-[#f2f4f8]"
              aria-label="清除历史搜索"
            >
              <Trash2 size={16} />
            </Button>}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {popularSearches.map((item) => (
              <Button
                key={item}
                variant="outline"
                className="min-h-9 min-w-0 rounded-lg px-2 text-xs font-medium"
                onClick={() => setKeyword(item)}
                title={item}
              >
                <span className="block truncate">{item}</span>
              </Button>
            ))}
          </div>
        </Card>}

        {showResultLayer ? (
          <Card className="mx-3 overflow-hidden">
            <div className="flex items-center justify-between border-y border-[#f0f2f7] bg-[#f9fafc] px-4 py-2">
              <span className="text-sm font-semibold text-[#747781]">{loading ? "搜索中" : `搜索结果 (${results.length})`}</span>
              {error && <Button variant="outline" className="min-h-8 px-2 text-xs" onClick={() => void handleSearch(keyword)}>重试</Button>}
            </div>

            {error ? <p className="m-3 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p> : null}
            {!loading && !error && !results.length ? (
              <div className="mx-3 mb-3 pt-6">
                <div className="rounded-md bg-[#f5f7fb] px-3 py-4 text-center text-sm text-[#747781]">暂无匹配基金</div>
              </div>
            ) : null}

            <div className="divide-y divide-[#f1f3f8]">
                {results.map((item) => {
                  const targetCode = item.resolvedCode || item.code;
                  const fundInState = state.funds.find((fund) => fund.code === targetCode);
                  const previewFund = fundInState || resultSnapshots[targetCode];
                  const recent = item.recentNav;
                  const preferSearchNav = recent && (!previewFund?.dwjz || recent.date > (previewFund.jzrq ?? ""));
                  const officialNav = preferSearchNav ? recent.value : previewFund?.dwjz;
                  const date = preferSearchNav ? recent.date : previewFund?.jzrq;
                  const estimate = previewFund?.gsz;
                  const change = previewFund?.gszzl ?? (preferSearchNav ? null : previewFund?.zzl);
                  const nav = Number(estimate ?? officialNav);
                  const added = Boolean(fundInState);
                  const adding = addingCode === targetCode;
                  const previewLoading = pendingCodes.has(targetCode);
                  const rawTag = item.fundType || item.category || item.shortName || defaultFundTag;
                  const tag = normalizeTag(rawTag);
                  const tagTone = tagColorMap[tag.toLowerCase()] || tagColorMap.fund;

                  return (
                    <article key={item.code} className="flex items-center gap-2 px-3 py-2">
                      <Link href={`/portfolio/${targetCode}`} className="flex min-w-0 flex-1 items-center gap-2 py-1"
                        onClick={() => {
                          rememberSearchFund({ ...previewFund, code: targetCode, name: item.name, dwjz: officialNav, jzrq: date });
                          recordSearchHistory(item.name);
                        }}>
                        <div className="min-w-0 flex-1">
                          <h3 className="m-0 truncate text-[15px] font-bold tracking-tight">{item.name}</h3>
                          <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                            {item.code}
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${tagTone}`}>{tag}</span>
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          {change != null && Number.isFinite(change) ? (
                            <p className={`text-[15px] font-bold ${change >= 0 ? "text-rose-600" : "text-emerald-700"}`}>
                              {change >= 0 ? "+" : ""}{change.toFixed(2)}%
                            </p>
                          ) : <p className="text-xs text-slate-500">{previewLoading ? "估值更新中" : "暂无估值"}</p>}
                          {nav > 0 && Number.isFinite(nav) && (
                            <p className="mt-1 text-[11px] text-slate-600">
                              {estimate != null ? "估值" : `${date?.slice(5) ?? ""} 净值`} {nav.toFixed(4)}
                            </p>
                          )}
                        </div>
                      </Link>
                      <Button
                        variant="outline"
                        className="w-10 shrink-0 rounded-full p-0"
                        onClick={() => {
                          if (added) {
                            if (hasHolding(targetCode)) {
                              setRemoveConfirmCode(targetCode);
                              return;
                            }
                            removeFund(targetCode);
                            return;
                          }
                          void handleAddFund(item);
                        }}
                        disabled={adding}
                        aria-label={added ? "移除基金" : "加入基金"}
                      >
                        {adding ? <Loader2 size={14} className="animate-spin" /> : added ? <Minus size={16} /> : <Plus size={16} />}
                      </Button>
                    </article>
                  );
                })}
            </div>
          </Card>
        ) : (
          <section className="px-4 pb-6 pt-10 text-center">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-[#edf1f8] bg-[#f8fafd] text-[#95a0b5]">
              <Search size={26} />
            </div>
            <h2 className="text-base font-extrabold text-[#131b2e]">搜索基金</h2>
            <p className="mx-auto mt-1 max-w-[240px] text-xs leading-5 text-[#747781]">输入基金名称或代码，查看净值并添加到持仓。</p>
          </section>
        )}

        {removeConfirmCode ? (
          <div className="app-modal-backdrop" onClick={() => setRemoveConfirmCode(null)}>
            <div className="app-modal-sheet" onClick={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby="discover-remove-title" aria-describedby="discover-remove-desc">
              <div className="app-modal-sheet__grabber" />
              <div className="app-modal-sheet__header">
                <h3 id="discover-remove-title" className="m-0 text-base font-bold text-[#131b2e]">该基金有持仓记录</h3>
                <CloseButton onClick={() => setRemoveConfirmCode(null)} />
              </div>
              <div className="app-modal-sheet__content">
                <p id="discover-remove-desc" className="m-0 text-sm leading-6 text-[#4a5265]">
                  {confirmTargetFund?.name || "该基金"} 已有持仓。你可以继续删除（会从持仓表中移除），或先进入基金详情查看后再决定。
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setRemoveConfirmCode(null);
                      removeFund(removeConfirmCode);
                    }}
                  >
                    <span className="block leading-tight">删除基金</span>
                    <span className="mt-0.5 block text-xs font-medium leading-tight text-white/80">（含历史交易）</span>
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => {
                      const code = removeConfirmCode;
                      if (!code) return;
                      const target = state.funds.find((fund) => fund.code === code);
                      if (target) {
                        recordSearchHistory(target.name);
                      }
                      setRemoveConfirmCode(null);
                      router.push(`/portfolio/${code}`);
                    }}
                  >
                    进入基金详情
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </MobilePage>
  );
}
