"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Shield, Check } from "lucide-react";

export const ConsentBanner: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => {
      const consent = localStorage.getItem("paidup_cookie_consent");
      if (!consent) {
        setIsVisible(true);
      }
    });
    return () => cancelAnimationFrame(handle);
  }, []);

  const handleAccept = () => {
    localStorage.setItem("paidup_cookie_consent", "accepted");
    setIsVisible(false);
  };

  const handleDecline = () => {
    localStorage.setItem("paidup_cookie_consent", "essential_only");
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 p-4 sm:p-6 bg-slate-900/95 text-white backdrop-blur shadow-2xl border-t border-slate-800">
      <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300">
            <span className="font-bold text-white">Your Privacy Matters: </span>
            We use local browser storage to keep your invoices on your device. We use cookieless,
            anonymous metrics to improve the site. Your financial documents are never uploaded to any
            server. Read our{" "}
            <Link href="/privacy" className="text-teal-400 underline hover:text-teal-300">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/cookies" className="text-teal-400 underline hover:text-teal-300">
              Cookie Policy
            </Link>
            .
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={handleDecline}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className="flex items-center gap-1 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-500 cursor-pointer shadow-sm"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Accept All</span>
          </button>
        </div>
      </div>
    </div>
  );
};
