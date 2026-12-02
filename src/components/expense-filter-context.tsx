"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type ExpenseFilters = {
  categoryId: number | null;
  accountId: number | null;
  setCategoryId: (id: number | null) => void;
  setAccountId: (id: number | null) => void;
};

const ExpenseFilterContext = createContext<ExpenseFilters | null>(null);

export function ExpenseFilterProvider({
  children,
  initialCategoryId = null,
}: {
  children: ReactNode;
  initialCategoryId?: number | null;
}) {
  const [categoryId, setCategoryId] = useState<number | null>(
    initialCategoryId,
  );
  const [accountId, setAccountId] = useState<number | null>(null);

  useEffect(() => {
    if (initialCategoryId != null) {
      setCategoryId(initialCategoryId);
    }
  }, [initialCategoryId]);

  const value = useMemo(
    () => ({ categoryId, accountId, setCategoryId, setAccountId }),
    [categoryId, accountId],
  );
  return (
    <ExpenseFilterContext.Provider value={value}>
      {children}
    </ExpenseFilterContext.Provider>
  );
}

export function useExpenseFilters(): ExpenseFilters {
  const ctx = useContext(ExpenseFilterContext);
  if (!ctx) {
    throw new Error("useExpenseFilters must be used inside ExpenseFilterProvider");
  }
  return ctx;
}
