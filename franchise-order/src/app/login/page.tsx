export const dynamic = "force-dynamic";

import { LoginForm } from "./login-form";
import { demoLoginAction } from "./demo-actions";
import { DEMO_PORTALS, isDemoLoginEnabled, type DemoPortal } from "@/lib/demo";

const ICONS: Record<DemoPortal, string> = { store: "🏪", logistics: "🚚", brand: "🏢", supplier: "🤝" };

export default function LoginPage() {
  const demo = isDemoLoginEnabled() ? (
    <section className="mb-5 rounded-2xl border border-amber-300/60 bg-amber-50/80 p-4 dark:bg-amber-400/10">
      <p className="mb-3 text-center text-xs font-semibold text-amber-700 dark:text-amber-300">
        테스트 버전 · 버튼을 누르면 바로 들어가 볼 수 있어요
      </p>
      <div className="stagger grid grid-cols-2 gap-2">
        {(Object.keys(DEMO_PORTALS) as DemoPortal[]).map((key) => (
          <form key={key} action={demoLoginAction}>
            <input type="hidden" name="portal" value={key} />
            <button
              type="submit"
              className="flex h-full w-full flex-col items-center gap-1 rounded-xl border border-border bg-surface px-2 py-3 text-center shadow-sm lift hover:border-brand-300 active:scale-[0.97]"
            >
              <span className="text-2xl" aria-hidden>{ICONS[key]}</span>
              <span className="text-sm font-bold">{DEMO_PORTALS[key].label}</span>
              <span className="text-[11px] leading-tight text-muted">{DEMO_PORTALS[key].desc}</span>
            </button>
          </form>
        ))}
      </div>
    </section>
  ) : null;

  return <LoginForm demo={demo} />;
}
