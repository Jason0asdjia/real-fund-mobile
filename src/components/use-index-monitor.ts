"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type IndexCache, needsUpdate, readIndexCache, seriesKeys, updateIndex } from "@/lib/index-cache";
import type { SeriesKey } from "@/lib/index-valuation";
import { indexUpdateDay } from "@/lib/time";

export function useIndexMonitor(refreshMs: number) {
  const [cache, setCache] = useState<IndexCache>({});
  const [errors, setErrors] = useState<SeriesKey[]>([]);
  const [pending, setPending] = useState<readonly SeriesKey[]>(seriesKeys);
  const [storageError, setStorageError] = useState(false);
  const latest = useRef<IndexCache>({});
  const running = useRef(false);
  const lastCheck = useRef("");

  const refresh = useCallback(async (manual = false) => {
    if (running.current) return;
    const keys = seriesKeys.filter((key) => manual || needsUpdate(latest.current[key]));
    lastCheck.current = indexUpdateDay();
    if (!keys.length) {
      setPending([]);
      return;
    }
    running.current = true;
    setPending(keys);
    setErrors([]);
    setStorageError(false);
    await Promise.all(keys.map(async (key) => {
      try {
        const { snapshot, saved } = await updateIndex(key, latest.current, manual);
        latest.current = { ...latest.current, [key]: snapshot };
        setCache(latest.current);
        if (!saved) setStorageError(true);
      } catch {
        setErrors((prev) => [...prev, key]);
      } finally {
        setPending((prev) => prev.filter((item) => item !== key));
      }
    }));
    running.current = false;
  }, []);

  useEffect(() => {
    let active = true;
    readIndexCache().catch(() => ({})).then((cached) => {
      if (!active) return;
      latest.current = cached;
      setCache(cached);
      void refresh();
    });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const check = () => {
      if (!document.hidden && lastCheck.current && lastCheck.current !== indexUpdateDay()) void refresh();
    };
    const resume = () => {
      if (!document.hidden && lastCheck.current) void refresh();
    };
    const timer = window.setInterval(check, refreshMs);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [refresh, refreshMs]);

  return { cache, pending, storageError, errors, refresh };
}
