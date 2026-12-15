"use client";

import { useEffect } from "react";

/** 화면이 다 그려지면 인쇄 대화상자를 연다. 관리자 화면 안의 숨은 프레임에서 열렸으면 끝난 것을 알려준다. */
export function AutoPrint() {
  useEffect(() => {
    const done = () => { if (window.parent !== window) window.parent.postMessage({ type: "bnf-statements-printed" }, window.location.origin); };
    window.addEventListener("afterprint", done);
    const timer = setTimeout(() => document.fonts.ready.then(() => window.print()), 300);
    return () => { clearTimeout(timer); window.removeEventListener("afterprint", done); };
  }, []);
  return null;
}
