export const dynamic = "force-dynamic";

import { LoginForm } from "./login-form";
import { DemoLogin } from "./demo-login";
import { isDemoLoginEnabled } from "@/lib/demo";

export default function LoginPage() {
  return <LoginForm demo={isDemoLoginEnabled() ? <DemoLogin /> : null} />;
}
