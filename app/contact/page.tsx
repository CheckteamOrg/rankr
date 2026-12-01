import type { Metadata } from "next";
import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";

export const metadata: Metadata = {
  title: "Contact | Rankr",
  description:
    "Contact Rankr for general questions, league hosting, bug reports, and feature requests.",
};

export default function ContactPage() {
  return (
    <RetroWindow title="Contact" theme="scdl">
      <div className="space-y-4 text-xs sm:text-sm text-[#e3e0d3] leading-relaxed max-w-3xl">
        <section className="space-y-1.5">
          <h2 className="font-bold text-[#f0c020] text-sm">
            1. General Questions &amp; League Hosting
          </h2>
          <p>
            For general questions, inquiries, or to get your League of Legends
            amateur or draft league hosted on Rankr, reach out on Discord at{" "}
            <strong className="text-[#f0ede0]">@sideclick</strong>.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-bold text-[#f0c020] text-sm">
            2. Bug Reports &amp; Feature Requests
          </h2>
          <p>
            Found a bug or have an idea for a new feature? Please open an issue
            on{" "}
            <a
              href="https://github.com/side-click/rankr/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#f0c020] underline"
            >
              GitHub Issues
            </a>{" "}
            so we can track and prioritize it.
          </p>
        </section>

        <div className="pt-2 flex flex-wrap items-center gap-2">
          <Link href="/" className="xp-btn text-xs">
            ← Back to Home
          </Link>
          <Link href="/terms" className="xp-btn text-xs">
            Terms of Service
          </Link>
          <Link href="/privacy" className="xp-btn text-xs">
            Privacy Policy
          </Link>
        </div>
      </div>
    </RetroWindow>
  );
}
