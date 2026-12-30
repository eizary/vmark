import { ReactNode, useState } from "react";

import { Locale, useI18n } from "../i18n";

export function Card(props: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <section className={props.compact ? "card card-compact" : "card"}>
      {(props.title || props.actions) && (
        <header className="card-head">
          <div>
            {props.title && <h2 className="card-title">{props.title}</h2>}
            {props.subtitle && <p className="card-subtitle">{props.subtitle}</p>}
          </div>
          {props.actions && <div className="card-actions">{props.actions}</div>}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function Field(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

export function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "default" | "ghost" | "danger";
  type?: "button" | "submit";
  disabled?: boolean;
  title?: string;
}) {
  const variant = props.variant ?? "default";
  return (
    <button
      type={props.type ?? "button"}
      className={`btn btn-${variant}`}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
    >
      {props.children}
    </button>
  );
}

export function Badge(props: { tone?: "neutral" | "ok" | "warn" | "danger"; children: ReactNode }) {
  return <span className={`badge badge-${props.tone ?? "neutral"}`}>{props.children}</span>;
}

/** Compact language switch used in the shell and on the sign in screens. */
export function LanguageSelect() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="row gap-8">
      <span className="cell-muted" style={{ fontSize: 12 }}>
        {t("Language")}
      </span>
      <select
        className="select"
        style={{ width: "auto" }}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
      >
        <option value="en">English</option>
        <option value="zh">简体中文</option>
      </select>
    </div>
  );
}

export function Notice(props: { tone?: "info" | "warn" | "danger" | "ok"; title?: string; children: ReactNode }) {
  return (
    <div className={`notice notice-${props.tone ?? "info"}`}>
      {props.title && <div className="notice-title">{props.title}</div>}
      <div className="notice-body">{props.children}</div>
    </div>
  );
}

export function CopyButton(props: { value: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.value);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = props.value;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button type="button" className="btn btn-ghost btn-small" onClick={copy}>
      {copied ? t("Copied") : props.label ?? t("Copy")}
    </button>
  );
}

export function CodeBlock(props: { code: string; fileName?: string; actions?: ReactNode }) {
  const { t } = useI18n();
  const download = () => {
    const blob = new Blob([props.code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = props.fileName ?? "carrier.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="code-wrap">
      <div className="code-head">
        <span className="mono code-file">{props.fileName ?? t("carrier")}</span>
        <div className="row gap-8">
          {props.actions}
          <button type="button" className="btn btn-ghost btn-small" onClick={download}>
            {t("Download")}
          </button>
          <CopyButton value={props.code} label={t("Copy code")} />
        </div>
      </div>
      <pre className="code mono">{props.code}</pre>
    </div>
  );
}

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  if (!props.open) {
    return null;
  }
  return (
    <div className="confirm-backdrop" role="presentation" onClick={props.onCancel}>
      <div
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="confirm-title">{props.title}</div>
        <div className="confirm-body">{props.message}</div>
        <div className="confirm-actions">
          <Button variant="ghost" onClick={props.onCancel}>
            {t("Cancel")}
          </Button>
          <Button variant={props.tone ?? "primary"} onClick={props.onConfirm}>
            {props.confirmLabel ?? t("Confirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function EmptyState(props: { title: string; description?: string; action?: ReactNode }) {  return (
    <div className="empty">
      <div className="empty-title">{props.title}</div>
      {props.description && <div className="empty-description">{props.description}</div>}
      {props.action && <div className="empty-action">{props.action}</div>}
    </div>
  );
}

export function Stat(props: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{props.label}</div>
      <div className="stat-value">{props.value}</div>
      {props.hint && <div className="stat-hint">{props.hint}</div>}
    </div>
  );
}

/** Page controls shared by the list screens; hidden when everything fits. */
export function Pagination(props: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  const { t } = useI18n();
  if (props.total <= props.limit) {
    return null;
  }
  const pages = Math.max(1, Math.ceil(props.total / props.limit));
  const page = Math.min(pages, Math.floor(props.offset / props.limit) + 1);
  const from = props.offset + 1;
  const to = Math.min(props.offset + props.limit, props.total);
  return (
    <div className="pager">
      <span className="cell-muted">{t("{from}-{to} of {total}", { from, to, total: props.total })}</span>
      <div className="row gap-8">
        <Button
          variant="ghost"
          disabled={props.offset <= 0}
          onClick={() => props.onChange(Math.max(0, props.offset - props.limit))}
        >
          {t("Previous")}
        </Button>
        <span className="cell-muted">{t("Page {page} of {pages}", { page, pages })}</span>
        <Button
          variant="ghost"
          disabled={to >= props.total}
          onClick={() => props.onChange(props.offset + props.limit)}
        >
          {t("Next")}
        </Button>
      </div>
    </div>
  );
}
