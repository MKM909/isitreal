import { GeminiClient, geminiKeys } from "./gemini";
import { DeepSeekClient, ModelRequestError, type ModelGateway, type ModelJsonRequest } from "./model";

/** The model every route uses; a healthy alternate provider can take over when the first stalls. */
export type TextModel = ModelGateway & { generateText: NonNullable<ModelGateway["generateText"]> };

export interface ModelHedgeState {
  primaryUnavailableUntil: number;
}

export interface ModelHedgeOptions {
  hedgeDelayMs?: number;
  cooldownMs?: number;
  now?: () => number;
  state?: ModelHedgeState;
}

interface GateWaiter {
  signal?: AbortSignal;
  resolve: (release: () => void) => void;
  reject: (error: unknown) => void;
  onAbort?: () => void;
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

/**
 * Gives the preferred model a short head start, then lets the backup run beside it. It returns
 * the first successful answer and cancels the slower request, avoiding a long provider outage
 * while keeping duplicate calls uncommon during normal, quick responses.
 */
export class HedgedModelGateway implements ModelGateway {
  private readonly now: () => number;
  private readonly state: ModelHedgeState;

  constructor(
    private readonly primary: ModelGateway,
    private readonly backup: ModelGateway,
    private readonly options: ModelHedgeOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.state = options.state ?? { primaryUnavailableUntil: 0 };
  }

  generateJson(request: ModelJsonRequest): Promise<unknown> {
    return this.run(request, (provider, input) => provider.generateJson(input));
  }

  generateText(request: ModelJsonRequest & { temperature?: number }): Promise<string> {
    return this.run(request, (provider, input) => provider.generateText
      ? provider.generateText(input)
      : provider.generateJson(input).then((value) => typeof value === "string" ? value : JSON.stringify(value)));
  }

  private async run<T>(
    request: ModelJsonRequest,
    invoke: (provider: ModelGateway, input: ModelJsonRequest) => Promise<T>,
  ): Promise<T> {
    if (request.signal?.aborted) throw request.signal.reason;
    if (this.now() < this.state.primaryUnavailableUntil) return invoke(this.backup, request);

    const primaryAbort = new AbortController();
    const primaryInput = withSignal(request, primaryAbort.signal);
    const primaryResult = invoke(this.primary, primaryInput).then<Outcome<T>, Outcome<T>>(
      (value) => {
        this.state.primaryUnavailableUntil = 0;
        return { ok: true, value };
      },
      (error: unknown) => {
        if (!primaryAbort.signal.aborted && isTransientProviderError(error)) {
          this.state.primaryUnavailableUntil = this.now() + (this.options.cooldownMs ?? 30_000);
        }
        return { ok: false, error };
      },
    );

    const hedgeTimer = new AbortController();
    const timerSignal = request.signal ? AbortSignal.any([request.signal, hedgeTimer.signal]) : hedgeTimer.signal;
    const first = await Promise.race([
      primaryResult.then((outcome) => ({ source: "primary" as const, outcome })),
      wait(this.options.hedgeDelayMs ?? 2_000, timerSignal).then(() => ({ source: "timer" as const })),
    ]);
    if (first.source === "primary") {
      hedgeTimer.abort(new Error("The preferred model answered before the hedge delay."));
      if (first.outcome.ok) return first.outcome.value;
      return invoke(this.backup, request);
    }

    if (request.signal?.aborted) {
      primaryAbort.abort(request.signal.reason);
      throw request.signal.reason;
    }

    const backupAbort = new AbortController();
    const backupInput = withSignal(request, backupAbort.signal);
    const backupResult = invoke(this.backup, backupInput).then<Outcome<T>, Outcome<T>>(
      (value) => ({ ok: true, value }),
      (error: unknown) => ({ ok: false, error }),
    );
    const winner = await Promise.race([
      primaryResult.then((outcome) => ({ source: "primary" as const, outcome })),
      backupResult.then((outcome) => ({ source: "backup" as const, outcome })),
    ]);
    if (winner.outcome.ok) {
      if (winner.source === "primary") backupAbort.abort(new Error("The preferred model answered first."));
      else {
        primaryAbort.abort(new Error("The backup model answered first."));
        this.state.primaryUnavailableUntil = this.now() + (this.options.cooldownMs ?? 30_000);
      }
      return winner.outcome.value;
    }

    const other = await (winner.source === "primary" ? backupResult : primaryResult);
    if (other.ok) return other.value;
    throw other.error ?? winner.outcome.error ?? new Error("Both model providers failed.");
  }
}

/** Bounds requests to one provider while allowing the WhatsApp chat lanes to stay responsive. */
export class ModelRequestGate {
  private activeCount = 0;
  private readonly waiters: GateWaiter[] = [];

  constructor(private readonly maxConcurrent: number) {
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new Error("Model concurrency must be a positive integer.");
  }

  get active(): number { return this.activeCount; }
  get waiting(): number { return this.waiters.length; }

  async run<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    const release = await this.acquire(signal);
    try { return await work(); }
    finally { release(); }
  }

  private acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (this.activeCount < this.maxConcurrent) {
      this.activeCount += 1;
      return Promise.resolve(this.createRelease());
    }
    return new Promise((resolve, reject) => {
      const waiter: GateWaiter = { signal, resolve, reject };
      waiter.onAbort = () => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(signal?.reason);
      };
      signal?.addEventListener("abort", waiter.onAbort, { once: true });
      this.waiters.push(waiter);
    });
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeCount = Math.max(0, this.activeCount - 1);
      while (this.waiters.length) {
        const next = this.waiters.shift()!;
        next.signal?.removeEventListener("abort", next.onAbort!);
        if (next.signal?.aborted) {
          next.reject(next.signal.reason);
          continue;
        }
        this.activeCount += 1;
        next.resolve(this.createRelease());
        break;
      }
    };
  }
}

export class LimitedModelGateway implements ModelGateway {
  constructor(private readonly inner: ModelGateway, private readonly gate: ModelRequestGate) {}

  generateJson(request: ModelJsonRequest): Promise<unknown> {
    return this.gate.run(request.signal, () => this.inner.generateJson(request));
  }

  generateText(request: ModelJsonRequest & { temperature?: number }): Promise<string> {
    return this.gate.run(request.signal, () => this.inner.generateText
      ? this.inner.generateText(request)
      : this.inner.generateJson(request).then((value) => typeof value === "string" ? value : JSON.stringify(value)));
  }
}

let sharedProviderHealth = { signature: "", state: { primaryUnavailableUntil: 0 } };
let sharedProviderGates = new Map<string, { limit: number; gate: ModelRequestGate }>();

export function createModelClient(options: { timeoutMs?: number } = {}): TextModel {
  const useDeepSeekFirst = process.env.MODEL_PROVIDER?.trim().toLowerCase() === "deepseek";
  const hasGemini = geminiKeys().length > 0;
  const hasDeepSeek = Boolean(process.env.DEEPSEEK_API_KEY?.trim());

  if (hasGemini && hasDeepSeek) {
    const signature = `${useDeepSeekFirst ? "deepseek" : "gemini"}:${geminiKeys().length}:${process.env.DEEPSEEK_API_KEY?.length ?? 0}`;
    if (sharedProviderHealth.signature !== signature) {
      sharedProviderHealth = { signature, state: { primaryUnavailableUntil: 0 } };
    }
    const concurrency = providerConcurrency();
    const gemini = new GeminiClient({
      ...options,
      timeoutMs: options.timeoutMs ?? 30_000,
      attemptTimeoutMs: boundedIntegerEnv("GEMINI_ATTEMPT_TIMEOUT_MS", 8_000, 1_000, 30_000),
    });
    const deepseek = new DeepSeekClient({ ...options, timeoutMs: options.timeoutMs ?? 20_000 });
    const geminiLimited = new LimitedModelGateway(gemini, providerGate("gemini", concurrency));
    const deepseekLimited = new LimitedModelGateway(deepseek, providerGate("deepseek", concurrency));
    const primary = useDeepSeekFirst ? deepseekLimited : geminiLimited;
    const backup = useDeepSeekFirst ? geminiLimited : deepseekLimited;
    return new HedgedModelGateway(primary, backup, {
      hedgeDelayMs: boundedIntegerEnv("MODEL_HEDGE_DELAY_MS", 2_000, 250, 15_000),
      cooldownMs: boundedIntegerEnv("MODEL_PROVIDER_COOLDOWN_MS", 30_000, 5_000, 300_000),
      state: sharedProviderHealth.state,
    }) as TextModel;
  }

  const singleProviderOptions = { ...options, timeoutMs: options.timeoutMs ?? 20_000 };
  if (useDeepSeekFirst && hasDeepSeek) return new LimitedModelGateway(new DeepSeekClient(singleProviderOptions), providerGate("deepseek", providerConcurrency())) as TextModel;
  if (hasGemini) return new LimitedModelGateway(new GeminiClient({
    ...singleProviderOptions,
    attemptTimeoutMs: boundedIntegerEnv("GEMINI_ATTEMPT_TIMEOUT_MS", 8_000, 1_000, 30_000),
  }), providerGate("gemini", providerConcurrency())) as TextModel;
  if (hasDeepSeek) return new LimitedModelGateway(new DeepSeekClient(singleProviderOptions), providerGate("deepseek", providerConcurrency())) as TextModel;
  return new DeepSeekClient(singleProviderOptions) as TextModel;
}

function providerGate(provider: string, limit: number): ModelRequestGate {
  const existing = sharedProviderGates.get(provider);
  if (existing?.limit === limit) return existing.gate;
  const gate = new ModelRequestGate(limit);
  sharedProviderGates.set(provider, { limit, gate });
  return gate;
}

function providerConcurrency(): number {
  return boundedIntegerEnv("MODEL_MAX_CONCURRENT_PER_PROVIDER", 12, 1, 50);
}

function boundedIntegerEnv(name: string, fallback: number, minimum: number, maximum: number): number {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || value === 0) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
}

export function isModelConfigured(): boolean {
  return geminiKeys().length > 0 || Boolean(process.env.DEEPSEEK_API_KEY?.trim());
}

function withSignal(request: ModelJsonRequest, added: AbortSignal): ModelJsonRequest {
  return { ...request, signal: request.signal ? AbortSignal.any([request.signal, added]) : added };
}

function wait(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isTransientProviderError(error: unknown): boolean {
  if (error instanceof ModelRequestError) return error.status === 429 || (error.status !== undefined && error.status >= 500)
    || /could not be reached|timed out|temporarily unavailable/i.test(error.message);
  return error instanceof Error && /could not be reached|timed out|network|fetch failed/i.test(error.message);
}
