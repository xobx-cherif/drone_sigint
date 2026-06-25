import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { getSession } from "@/lib/session.server";
import styles from "@/components/login.module.css";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (getSession()) redirect("/");

  return (
    <main className={styles.wrap}>
      <div className={styles.brand}>
        <h1 className={styles.brandTitle}>
          SIGINT<span>SPY</span>
        </h1>
        <div className={styles.brandSub}>
          Counter-UAS Signals-Intelligence Range · Classify / Localize / Neutralize
        </div>
      </div>
      <LoginForm />
      <div className={styles.hint}>
        CLASS // TRAINING · CREDENTIALS ISSUED BY YOUR INSTRUCTOR
      </div>
    </main>
  );
}
