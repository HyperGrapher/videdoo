import { createHash, randomBytes } from 'node:crypto';
import type { AuthStatus, AuthToken } from '@videdoo/shared/desktop-bridge';
import { signInPageUrl } from './deep-link';

/** The three Convex calls of convex/desktopAuth.ts, so the service can be tested without a server. */
export interface AuthBackend {
  exchange(args: {
    code: string;
    verifier: string;
    deviceName: string;
  }): Promise<{ refreshToken: string; expiresAt: number } | null>;
  /** Throws an error whose `data.code` is SESSION_ENDED when the session is gone. */
  token(refreshToken: string): Promise<AuthToken>;
  signOut(refreshToken: string): Promise<void>;
}

export interface TokenStore {
  save(secret: string): Promise<boolean>;
  load(): Promise<string | null>;
  clear(): Promise<void>;
}

export interface AuthDeps {
  backend: AuthBackend;
  store: TokenStore;
  openExternal(url: string): Promise<void>;
  webOrigin: string;
  deviceName: string;
  now?: () => number;
  /** How long the browser sign-in may take. */
  signInTimeoutMs?: number;
  /** Refresh a token this long before it runs out. */
  refreshMarginMs?: number;
}

interface PendingSignIn {
  verifier: string;
  state: string;
  resolve(): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

const base64Url = (bytes: Buffer) => bytes.toString('base64url');

function endedSession(error: unknown): boolean {
  return (error as { data?: { code?: string } } | null)?.data?.code === 'SESSION_ENDED';
}

/**
 * Sign-in of the desktop app (plan/06): the person signs in on the web page in the system
 * browser, the page hands a one-time code back through the videdoo:// link, and the app trades it
 * (with the PKCE verifier it kept) for a refresh token. The refresh token lives in secure
 * storage and never reaches the renderer; the renderer only gets short Convex tokens.
 */
export class AuthService {
  private refreshToken: string | null = null;
  private cached: AuthToken | null = null;
  private pending: PendingSignIn | null = null;
  private refreshing: Promise<AuthToken | null> | null = null;
  private listeners = new Set<(status: AuthStatus) => void>();
  private readonly now: () => number;

  constructor(private readonly deps: AuthDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Loads the saved session, if there is one. Call once at start. */
  async init(): Promise<void> {
    this.refreshToken = await this.deps.store.load();
    this.emit();
  }

  status(): AuthStatus {
    return { signedIn: this.refreshToken !== null, pending: this.pending !== null };
  }

  onChange(listener: (status: AuthStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Opens the browser and waits for the link to come back. A newer sign-in replaces an older one. */
  async signIn(): Promise<void> {
    this.cancelPending(new Error('replaced'));
    const verifier = base64Url(randomBytes(48));
    const challenge = base64Url(createHash('sha256').update(verifier).digest());
    const state = base64Url(randomBytes(24));

    const done = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pending = null;
          this.emit();
          reject(new Error('timeout'));
        },
        this.deps.signInTimeoutMs ?? 5 * 60_000,
      );
      this.pending = { verifier, state, resolve, reject, timer };
    });
    this.emit();
    try {
      await this.deps.openExternal(signInPageUrl(this.deps.webOrigin, challenge, state));
    } catch (error) {
      this.cancelPending(error instanceof Error ? error : new Error('open failed'));
    }
    return done;
  }

  /** The `videdoo://auth` link arrived. False when no sign-in is waiting for this state. */
  async handleAuthLink(link: { code: string; state: string }): Promise<boolean> {
    const pending = this.pending;
    if (!pending || pending.state !== link.state) return false;
    this.pending = null;
    clearTimeout(pending.timer);
    try {
      const session = await this.deps.backend.exchange({
        code: link.code,
        verifier: pending.verifier,
        deviceName: this.deps.deviceName,
      });
      if (!session) throw new Error('invalid code');
      this.refreshToken = session.refreshToken;
      this.cached = null;
      await this.deps.store.save(session.refreshToken);
      this.emit();
      pending.resolve();
    } catch (error) {
      this.emit();
      pending.reject(error instanceof Error ? error : new Error('sign-in failed'));
    }
    return true;
  }

  /** A token for the Convex client, refreshed shortly before it runs out. Null when signed out. */
  async getToken(): Promise<AuthToken | null> {
    if (!this.refreshToken) return null;
    const margin = this.deps.refreshMarginMs ?? 60_000;
    if (this.cached && this.cached.expiresAt - margin > this.now()) return this.cached;
    // Several calls at once share one request.
    this.refreshing ??= this.refresh().finally(() => {
      this.refreshing = null;
    });
    return await this.refreshing;
  }

  private async refresh(): Promise<AuthToken | null> {
    const refreshToken = this.refreshToken;
    if (!refreshToken) return null;
    try {
      this.cached = await this.deps.backend.token(refreshToken);
      return this.cached;
    } catch (error) {
      if (endedSession(error)) {
        // Signed out elsewhere, expired or suspended: back to the sign-in screen.
        await this.forget();
        return null;
      }
      // No network, or the server is busy: stay signed in and let the caller try again.
      throw error;
    }
  }

  async signOut(): Promise<void> {
    const refreshToken = this.refreshToken;
    await this.forget();
    if (refreshToken) await this.deps.backend.signOut(refreshToken).catch(() => undefined);
  }

  private async forget(): Promise<void> {
    this.refreshToken = null;
    this.cached = null;
    await this.deps.store.clear();
    this.emit();
  }

  private cancelPending(error: Error): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    clearTimeout(pending.timer);
    this.emit();
    pending.reject(error);
  }

  private emit(): void {
    const status = this.status();
    for (const listener of this.listeners) listener(status);
  }
}
