"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Trash2, XCircle } from "lucide-react";

// Notices and confirmation popups that any screen can call, drawn once by the app shell.
type Toast = { id: number; text: string; bad: boolean };
type Ask = { text: string; done: (yes: boolean) => void };
let pushToast: (t: Toast) => void = () => {};
let pushAsk: (a: Ask) => void = () => {};
let seq = 0;

export const toast = (text: string, bad = false) => pushToast({ id: ++seq, text, bad });
export const ask = (text: string) => new Promise<boolean>((done) => pushAsk({ text, done }));

export function Feedback() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [question, setQuestion] = useState<Ask | null>(null);
  useEffect(() => {
    // only the newest notice is shown, so they never pile up over the screen
    pushToast = (t) => { setToasts([t]); setTimeout(() => setToasts((all) => all.filter((x) => x.id !== t.id)), t.bad ? 5000 : 2200); };
    pushAsk = setQuestion;
  }, []);
  const answer = (yes: boolean) => { question?.done(yes); setQuestion(null); };
  useEffect(() => {
    if (!question) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { question.done(false); setQuestion(null); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [question]);
  const danger = !!question && /delete|remove|cancel|suspend|reject|reset/i.test(question.text);
  return (
    <>
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.bad ? "bad" : ""}`}>{t.bad ? <XCircle size={17} /> : <CheckCircle2 size={17} />}{t.text}</div>)}</div>
      {question && (
        <div className="overlay center"><div className="confirm" role="alertdialog" aria-modal="true" aria-label="Please confirm">
          <div className="confirm-head"><span className={`confirm-icon ${danger ? "danger" : ""}`}>{danger ? <Trash2 size={19} /> : <AlertTriangle size={19} />}</span><b>Please confirm</b></div>
          <p>{question.text}</p>
          <div className="confirm-foot"><button className="btn-secondary" onClick={() => answer(false)}>Cancel</button><button autoFocus className={danger ? "btn-danger" : "btn-accent-sm"} onClick={() => answer(true)}>Confirm</button></div>
        </div></div>
      )}
    </>
  );
}
