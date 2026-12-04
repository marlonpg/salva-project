import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Like useState, but the value lives in the URL query string (?key=value), so filters
 * survive a refresh, work with the back button and can be shared as a link.
 * The default value is never written to the URL, keeping links clean.
 */
export function useUrlState(key, defaultValue = "") {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? defaultValue;

  const setValue = useCallback((next) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === defaultValue || next === "" || next == null) {
        updated.delete(key);
      } else {
        updated.set(key, next);
      }
      return updated;
    }, { replace: true });
  }, [key, defaultValue, setParams]);

  return [value, setValue];
}

/** Sort state stored in the URL as ?sort=field.dir — falls back to the given default. */
export function useUrlSort(defaultSort, typesByField) {
  const defaultToken = `${defaultSort.key}.${defaultSort.dir}`;
  const [token, setToken] = useUrlState("sort", defaultToken);
  const [key, dir] = token.split(".");
  const sort = typesByField[key]
    ? { key, dir: dir === "asc" ? "asc" : "desc", type: typesByField[key] }
    : defaultSort;

  const setSort = useCallback((updater) => {
    const next = typeof updater === "function" ? updater(sort) : updater;
    setToken(`${next.key}.${next.dir}`);
  }, [sort, setToken]);

  return [sort, setSort];
}

/** Clears every query-string filter at once, keeping only the sort. */
export function useClearFilters() {
  const [, setParams] = useSearchParams();
  return useCallback(() => {
    setParams((current) => {
      const kept = new URLSearchParams();
      if (current.get("sort")) kept.set("sort", current.get("sort"));
      return kept;
    }, { replace: true });
  }, [setParams]);
}
