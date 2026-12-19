"use client";

import { type FormEvent, useState, useTransition } from "react";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";

import { updatePreferences } from "@/app/portal/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface PreferencesValues {
  displayName: string;
  language: string;
  region: string;
  explanationDetail: string;
  topics: string;
  highRiskAlerts: boolean;
  reportedInteractionAlerts: boolean;
  communityOptIn: boolean;
}

const LANGUAGES = [
  { value: "English", label: "English" },
  { value: "Nigerian Pidgin", label: "Nigerian Pidgin (beta)" },
];
const DETAIL = [
  { value: "brief", label: "Brief: just the verdict" },
  { value: "balanced", label: "Balanced" },
  { value: "detailed", label: "Detailed: show the reasoning" },
];

const TOGGLES = [
  { key: "highRiskAlerts", label: "Tell my trusted contacts about high-risk results", hint: "Only contacts who accepted your invite." },
  { key: "reportedInteractionAlerts", label: "Tell them when I report clicking, sharing details or paying", hint: "So someone can help quickly." },
  { key: "communityOptIn", label: "Help spot scams going around", hint: "Shares minimised, source-backed patterns. Never your messages. You can turn this off any time." },
] as const;

export function PreferencesForm({ initial }: { initial: PreferencesValues }) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);

  function set<K extends keyof PreferencesValues>(key: K, value: PreferencesValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const form = new FormData();
    form.set("displayName", values.displayName);
    form.set("language", values.language);
    form.set("region", values.region);
    form.set("explanationDetail", values.explanationDetail);
    form.set("topics", values.topics);
    if (values.highRiskAlerts) form.set("highRiskAlerts", "on");
    if (values.reportedInteractionAlerts) form.set("reportedInteractionAlerts", "on");
    if (values.communityOptIn) form.set("communityOptIn", "on");
    startTransition(async () => {
      const result = await updatePreferences(form).catch(() => ({ ok: false as const, error: "Something went wrong. Check your connection and try again." }));
      if (result.ok) {
        setSaved(values);
        toast.success(result.message ?? "Settings saved");
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup className="gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="pref-name">Your name</FieldLabel>
            <Input id="pref-name" value={values.displayName} onChange={(event) => set("displayName", event.target.value)} maxLength={80} disabled={pending} className="h-10 bg-white" />
          </Field>
          <Field>
            <FieldLabel htmlFor="pref-region">Region</FieldLabel>
            <Input id="pref-region" value={values.region} onChange={(event) => set("region", event.target.value)} required minLength={2} maxLength={80} disabled={pending} className="h-10 bg-white" />
            <FieldDescription>Ava looks for sources from here first.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="pref-language">Reply language</FieldLabel>
            <Select items={LANGUAGES} value={values.language} onValueChange={(value) => set("language", String(value))} disabled={pending}>
              <SelectTrigger id="pref-language" className="h-10 w-full bg-white"><SelectValue /></SelectTrigger>
              <SelectContent>{LANGUAGES.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="pref-detail">How much detail</FieldLabel>
            <Select items={DETAIL} value={values.explanationDetail} onValueChange={(value) => set("explanationDetail", String(value))} disabled={pending}>
              <SelectTrigger id="pref-detail" className="h-10 w-full bg-white"><SelectValue /></SelectTrigger>
              <SelectContent>{DETAIL.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="pref-topics">Topics you care about</FieldLabel>
          <Input id="pref-topics" value={values.topics} onChange={(event) => set("topics", event.target.value)} maxLength={600} placeholder="grants, banking, jobs" disabled={pending} className="h-10 bg-white" />
          <FieldDescription>Separate with commas. Up to 12.</FieldDescription>
        </Field>
      </FieldGroup>

      <Separator />

      <div className="space-y-4">
        <p className="text-sm font-medium">Alerts and sharing</p>
        {TOGGLES.map((toggle) => (
          <label key={toggle.key} className="flex cursor-pointer items-start justify-between gap-4">
            <span className="text-sm leading-5">
              <span className="block font-medium">{toggle.label}</span>
              <span className="block text-muted-foreground">{toggle.hint}</span>
            </span>
            <Switch checked={values[toggle.key]} onCheckedChange={(checked) => set(toggle.key, checked === true)} disabled={pending} className="mt-0.5" />
          </label>
        ))}
      </div>

      {error && <p role="alert" className="flex items-center gap-2 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" />{error}</p>}

      <div
        className={cn(
          "flex items-center justify-end gap-2",
          dirty && "sticky bottom-3 z-10 ml-auto w-fit rounded-full border bg-background/95 p-1.5 pl-4 shadow-lg backdrop-blur sm:static sm:w-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none",
        )}
      >
        {dirty && !pending && <span className="mr-1 whitespace-nowrap text-xs text-muted-foreground">Unsaved changes</span>}
        {dirty && (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setValues(saved); setError(""); }} className="h-9 rounded-full px-3 sm:h-10 sm:px-4">
            Discard
          </Button>
        )}
        <Button type="submit" disabled={!dirty || pending} aria-busy={pending} className="h-9 rounded-full px-4 sm:h-10 sm:px-5">
          {pending ? <><Spinner /> Saving…</> : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
