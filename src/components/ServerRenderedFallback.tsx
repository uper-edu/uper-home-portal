import { useLocation } from "react-router-dom";
import type { ReactNode } from "react";
// Keep the public HTML visible while route chunks load. This is the same public render sent to every visitor.
const initial =
  typeof document === "undefined"
    ? ""
    : document.getElementById("root")?.innerHTML || "";
const initialPath =
  typeof window === "undefined" ? "" : window.location.pathname;
export function ServerRenderedFallback({ fallback }: { fallback: ReactNode }) {
  return useLocation().pathname === initialPath &&
    initial.includes("data-public-document") ? (
    <div dangerouslySetInnerHTML={{ __html: initial }} />
  ) : (
    fallback
  );
}
