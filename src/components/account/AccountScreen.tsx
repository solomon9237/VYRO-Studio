import { CircleUserRound, Eye, EyeOff, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { account, createAccount, logIn, logInWithGoogle, logOut, resendConfirmation, sendReset, setPassword } from '../../account/account.ts';
import { AuthError } from '../../account/authApi.ts';
import { useStore } from '../../store/createStore.ts';
import { Button, IconButton } from '../ui/controls.tsx';
import { Logo } from '../ui/Logo.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';

const MIN_PASSWORD = 8;
const INPUT = 'h-12 w-full rounded-lg border border-line bg-panel px-3.5 focus:border-gold';

const EMAIL_CHOICE = 'h-13 w-full rounded-lg border border-line bg-panel text-base font-medium hover:bg-raised active:bg-raised';

type Mode = 'choose' | 'login' | 'create' | 'forgot' | 'sent-confirm' | 'sent-reset';

function Field({ label, ...input }: { label: string; value: string; onChange: (value: string) => void; type?: string; autoComplete: string; maxLength?: number }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="text-dim">{label}</span>
      <input {...input} required maxLength={input.maxLength ?? 254} autoCapitalize={input.type === 'email' ? 'none' : undefined} onChange={(event) => input.onChange(event.target.value)} className={INPUT} />
    </label>
  );
}

function PasswordField({ label, value, onChange, isNew }: { label: string; value: string; onChange: (value: string) => void; isNew: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-1.5 text-sm">
      <label className="block space-y-1.5">
        <span className="text-dim">{label}</span>
        <span className="relative block">
          <input type={shown ? 'text' : 'password'} required minLength={isNew ? MIN_PASSWORD : undefined} maxLength={72} autoCapitalize="none" autoComplete={isNew ? 'new-password' : 'current-password'} value={value} onChange={(event) => onChange(event.target.value)} className={`${INPUT} pr-13`} />
          <span className="absolute inset-y-0 right-1 grid place-items-center"><IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)} /></span>
        </span>
      </label>
      {isNew && <p className="text-dim">At least {MIN_PASSWORD} characters.</p>}
    </div>
  );
}

const TextButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="min-h-10 font-medium text-gold hover:text-glow">{children}</button>
);

/** Runs one request at a time and keeps the reason if it fails. */
function useRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; code: string } | null>(null);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError({ text: reason instanceof Error ? reason.message : 'That did not work. Please try again.', code: reason instanceof AuthError ? reason.code : '' });
    }
    setBusy(false);
  };
  return { busy, error, run, clear: () => setError(null) };
}

function Form({ title, intro, action, busyAction, busy, error, onSubmit, children, footer }: {
  title: string; intro?: string; action: string; busyAction: string; busy: boolean; error?: ReactNode; onSubmit: () => void; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <form className="space-y-4" onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit(); }}>
      <div>
        <h1 className="text-2xl font-medium">{title}</h1>
        {intro && <p className="mt-1.5 text-dim">{intro}</p>}
      </div>
      {children}
      {error && <div role="alert" className="rounded-lg bg-raised px-3.5 py-3 text-sm text-danger">{error}</div>}
      <button type="submit" disabled={busy} className="h-12 w-full rounded-lg bg-gold font-medium text-stage hover:bg-glow disabled:opacity-60">{busy ? busyAction : action}</button>
      {footer}
    </form>
  );
}

function LoggedOut() {
  const google = useStore(account, (state) => state.ways.google);
  const [chosen, setMode] = useState<Mode>('choose');
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // Coming back from Google with the back button can bring this page back exactly as it was left.
    const onShow = () => setLeaving(false);
    addEventListener('pageshow', onShow);
    return () => removeEventListener('pageshow', onShow);
  }, []);
  const mode = chosen === 'choose' && !google ? 'login' : chosen;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPasswordText] = useState('');
  const { busy, error, run, clear } = useRequest();
  const go = (next: Mode) => {
    clear();
    setPasswordText('');
    setMode(next);
  };
  const emailField = <Field label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} />;

  if (mode === 'choose') {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-medium">Welcome to VYRO Studio</h1>
          <p className="mt-1.5 text-dim">Log in or create an account to start editing. It is free.</p>
        </div>
        <button type="button" disabled={leaving} onClick={() => { setLeaving(true); void logInWithGoogle().catch(() => setLeaving(false)); }} className="h-13 w-full rounded-lg bg-gold text-base font-medium text-stage hover:bg-glow disabled:opacity-60">{leaving ? 'Opening Google…' : 'Continue with Google'}</button>
        <p aria-hidden className="flex items-center gap-3 text-sm text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or use your email</p>
        <div className="grid gap-2.5">
          <button type="button" onClick={() => go('create')} className={EMAIL_CHOICE}>Create new account</button>
          <button type="button" onClick={() => go('login')} className={EMAIL_CHOICE}>Log in</button>
        </div>
      </div>
    );
  }
  if (mode === 'sent-confirm' || mode === 'sent-reset') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-medium">Check your email</h1>
        <p className="leading-relaxed text-dim">
          {mode === 'sent-confirm'
            ? <>We sent a link to <span className="text-ink">{email.trim()}</span>. Open it to finish creating your account. If you already have an account, log in instead.</>
            : <>If <span className="text-ink">{email.trim()}</span> has an account, a link to choose a new password is on its way.</>}
        </p>
        <Button onClick={() => go('login')}>Back to log in</Button>
      </div>
    );
  }
  if (mode === 'forgot') {
    return (
      <Form title="Reset your password" intro="We will email you a link to choose a new one." action="Send link" busyAction="Sending…" busy={busy} error={error?.text} onSubmit={() => void run(async () => { await sendReset(email); go('sent-reset'); })} footer={<p className="text-center text-sm"><TextButton onClick={() => go('login')}>Back to log in</TextButton></p>}>
        {emailField}
      </Form>
    );
  }
  if (mode === 'create') {
    return (
      <Form title="Create your account" intro="It is free." action="Create account" busyAction="Creating…" busy={busy} error={error?.text} onSubmit={() => void run(async () => { if (!(await createAccount(name, email, password))) go('sent-confirm'); })} footer={<p className="text-center text-sm text-dim">Already have an account? <TextButton onClick={() => go('login')}>Log in</TextButton></p>}>
        <Field label="Name" autoComplete="name" maxLength={40} value={name} onChange={setName} />
        {emailField}
        <PasswordField label="Password" isNew value={password} onChange={setPasswordText} />
      </Form>
    );
  }
  return (
    <Form
      title="Welcome back"
      action="Log in"
      busyAction="Logging in…"
      busy={busy}
      error={error && (
        <>
          {error.text}
          {error.code === 'email_not_confirmed' && <span className="block"><TextButton onClick={() => void run(async () => { await resendConfirmation(email); go('sent-confirm'); })}>Send the link again</TextButton></span>}
        </>
      )}
      onSubmit={() => void run(() => logIn(email, password))}
      footer={<p className="text-center text-sm text-dim">New to VYRO Studio? <TextButton onClick={() => go('create')}>Create an account</TextButton>{google && <span className="block"><TextButton onClick={() => go('choose')}>Continue with Google</TextButton></span>}</p>}
    >
      {emailField}
      <PasswordField label="Password" isNew={false} value={password} onChange={setPasswordText} />
      <p className="-my-2 text-right text-sm"><TextButton onClick={() => go('forgot')}>Forgot password?</TextButton></p>
    </Form>
  );
}

function NewPassword({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [password, setText] = useState('');
  const { busy, error, run } = useRequest();
  return (
    <Form title="Choose a new password" action="Save password" busyAction="Saving…" busy={busy} error={error?.text} onSubmit={() => void run(async () => { await setPassword(password); onDone(); })} footer={onCancel && <p className="text-center text-sm"><TextButton onClick={onCancel}>Cancel</TextButton></p>}>
      <PasswordField label="New password" isNew value={password} onChange={setText} />
    </Form>
  );
}

function LoggedIn({ name, email, hasPassword }: { name: string; email: string; hasPassword: boolean }) {
  const [changing, setChanging] = useState(false);
  if (changing) return <NewPassword onDone={() => setChanging(false)} onCancel={() => setChanging(false)} />;
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-gold text-2xl font-medium text-stage">{name.trim().charAt(0).toUpperCase() || <CircleUserRound size={30} />}</span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-medium">{name || 'Your account'}</h1>
          <p className="truncate text-dim">{email}</p>
        </div>
      </div>
      <div className="grid gap-2">
        {hasPassword && <Button onClick={() => setChanging(true)}>Change password</Button>}
        <Button danger onClick={() => void logOut()}><LogOut size={17} aria-hidden />Log out</Button>
      </div>
    </div>
  );
}

export function AccountScreen() {
  const { user, required, recovering, notice } = useStore(account, (state) => state);
  return (
    <div className="mx-auto max-w-sm pt-4">
      {notice && <p role="status" className="mb-5 rounded-lg bg-raised px-3.5 py-3 text-sm">{notice}</p>}
      {recovering ? <NewPassword onDone={() => undefined} /> : user ? <LoggedIn name={user.name} email={user.email} hasPassword={user.hasPassword !== false} /> : <LoggedOut />}
      <p className="mt-8 border-t border-line pt-4 text-sm leading-relaxed text-dim">
        {user
          ? 'Your projects and videos stay in this browser. They are not uploaded, so they will not appear on another device, and logging out does not remove them from this one.'
          : required ? 'VYRO Studio is a free video editor that runs in your browser. Your videos stay on this device. Only your name, email and login are kept with your account.' : 'You can edit and export without an account. Your videos stay on this device either way.'}
      </p>
      {!user && <p className="mt-3 flex gap-5 text-sm">{[['privacy.html', 'Privacy Policy'], ['terms.html', 'Terms']].map(([href, label]) => <a key={href} href={`./${href}`} className="py-2 text-gold underline underline-offset-2 hover:text-glow">{label}</a>)}</p>}
    </div>
  );
}

/** All there is to see while logging in is required and nobody has. */
export function LoginGate() {
  return (
    <div className="h-dvh overflow-y-auto bg-stage scrollbar-thin">
      <header className="mx-auto flex max-w-104 items-center gap-2.5 px-4 pt-6 sm:pt-14">
        <Logo size={36} />
        <p className="text-xl font-medium">VYRO Studio</p>
      </header>
      <main className="px-4 pt-6 pb-10"><AccountScreen /></main>
      <Tooltip />
    </div>
  );
}
