"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import { startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { ProjectMark } from "@/components/project-marks";
import {
  certificationItems,
  navItems,
  profile,
  type CertificationItem,
  type ProjectItem,
  projectItems,
  skillGroups,
  socialLinks,
  type TimelineItem,
  timelineItems,
} from "@/data/portfolio";

type ModalType = "project" | "timeline";
type SelectedItem = { type: ModalType; slug: string } | null;

const urlChangeEvent = "portfolio-url-change";

/** Seconds of on-screen time that get recorded, once each per page load. */
const timeMarks = new Map([
  [10, "Stayed 10s"],
  [30, "Stayed 30s"],
  [60, "Stayed 1 min"],
  [180, "Stayed 3 min"],
]);

/** Records a click in Umami. Does nothing if the tracker is blocked or not loaded yet. */
function track(event: string, data?: Record<string, string>) {
  (window as { umami?: { track: (event: string, data?: Record<string, string>) => void } }).umami?.track(event, data);
}

function subscribeToUrl(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(urlChangeEvent, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(urlChangeEvent, callback);
  };
}

/** The open pop-up lives in the query string. The server renders with none, so the page prerenders. */
function modalFromSearch(search: string): SelectedItem {
  const params = new URLSearchParams(search);
  const type = params.get("type");
  const item = params.get("item");
  if ((type === "project" || type === "timeline") && item) return { type, slug: item };
  return null;
}

const themeStorageKey = "portfolio-theme";

function getFileIcon(href: string) {
  const h = href.toLowerCase();
  if (h.includes("poster")) return "/images/icons/image.svg";
  if (h.includes("presentation") || h.includes("slides")) return "/images/icons/presentation.svg";
  if (h.includes("code") || h.endsWith(".html")) return "/images/icons/code.svg";
  if (h.endsWith(".pdf")) return "/images/icons/file.svg";
  return "/images/icons/globe.svg";
}

const isImageHref = (href: string) => /\.(png|jpg|jpeg|svg|webp|gif|avif)$/i.test(href);

/** Interactive HTML demos use a widescreen viewer; PDFs/slides/notebooks stay tall. */
function isWebDemoFile(file: { href: string; icon?: string }) {
  if (file.icon === "window") return true;
  return (
    /\.html?$/i.test(file.href) &&
    /(lending_form|sign-in|ai-grading-system|ticket_labeller)/i.test(file.href)
  );
}

function readThemeSnapshot(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(themeStorageKey);
  if (stored === "light" || stored === "dark") return stored;
  return "dark";
}

function subscribeToTheme(callback: () => void) {
  const onChange = () => callback();
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener("storage", onChange);
  window.addEventListener("portfolio-theme-change", onChange);
  mq.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("portfolio-theme-change", onChange);
    mq.removeEventListener("change", onChange);
  };
}

function broadcastThemeToFrames(next: "light" | "dark") {
  document.querySelectorAll("iframe").forEach((frame) => {
    try {
      frame.contentWindow?.postMessage(
        { type: "portfolio-theme", theme: next },
        window.location.origin,
      );
    } catch {
      /* cross-origin or unloaded frame */
    }
  });
}

function setTheme(next: "light" | "dark") {
  try {
    window.localStorage.setItem(themeStorageKey, next);
    window.dispatchEvent(new Event("portfolio-theme-change"));
    broadcastThemeToFrames(next);
  } catch {}
}

function syncUrl(modal: SelectedItem) {
  const url = new URL(window.location.href);
  if (modal) {
    url.searchParams.set("type", modal.type);
    url.searchParams.set("item", modal.slug);
  } else {
    url.searchParams.delete("type");
    url.searchParams.delete("item");
  }
  window.history.replaceState(window.history.state, "", url.toString());
  window.dispatchEvent(new Event(urlChangeEvent));
}

const monthNum: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
};

function formatPeriod(value: string) {
  return value.replace(
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})\b/g,
    (_, month, year) => `${monthNum[month]}/${year}`,
  );
}

/** Index of the nav section whose top has crossed `line`, or -1 above the first section. */
function activeNavId(tops: number[], line: number, atEnd: boolean): number {
  let current = -1;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= line) current = i;
  // ponytail: last id wins at the scroll end so a short final section still lights up. Per-section observers if a mid-page section is shorter than the gap between the line and the bottom.
  return atEnd && tops.length ? tops.length - 1 : current;
}

if (process.env.NODE_ENV === "development") {
  const sample = [800, 1600, 2400];
  if (
    activeNavId(sample, 100, false) !== -1 ||
    activeNavId(sample, 900, false) !== 0 ||
    activeNavId(sample, 1700, false) !== 1 ||
    activeNavId(sample, 100, true) !== 2 ||
    formatPeriod("Jan 2026 - Aug 2026") !== "01/2026 - 08/2026" ||
    formatPeriod("2024") !== "2024"
  ) {
    throw new Error("activeNavId");
  }
}

function isSectionLabel(prefix: string, isBullet: boolean): boolean {
  if (isBullet) return false;

  const label = prefix.trim();
  if (!label || label.length > 45) return false;

  if (/^Overview$/i.test(label)) return true;
  if (/^Semester .+$/i.test(label)) return true;
  if (/^Completed .+$/i.test(label)) return true;
  if (
    /^(Problem|Approach|Results|Outcome|Stack|Notes|Context|Deliverables|Method|Build|Team|Ethics|Role|Responsibilities|Operations|Scope|Duties)$/i.test(
      label,
    )
  ) {
    return true;
  }

  if (/\b(the|and|with|for|from|that|this|cover|courses|program|needed|is an|clients)\b/i.test(label)) {
    return false;
  }

  if (/^[A-Z0-9][^:]{0,40}\([^)]+\)$/.test(label)) return true;
  if (label.length <= 28 && /^[A-Z]/.test(label)) return true;

  return false;
}

function parseDetails(details: string[]) {
  type Block = { label: string | null; value: string | null; items: string[]; id: number };
  const blocks: Block[] = [];
  let current: Block | null = null;

  details.forEach((detail, idx) => {
    const trimmed = detail.trim();
    const isBullet = trimmed.startsWith("•") || trimmed.startsWith("-");
    const parts = detail.split(": ");
    const hasLabel = parts.length > 1 && isSectionLabel(parts[0], isBullet);

    if (hasLabel) {
      if (current) blocks.push(current);
      current = { label: parts[0], value: parts.slice(1).join(": "), items: [], id: idx };
    } else if (current) {
      current.items.push(detail);
    } else {
      blocks.push({ label: null, value: detail, items: [], id: idx });
    }
  });
  if (current) blocks.push(current);
  return blocks;
}

function DetailBlocks({ details, modalType }: { details: string[]; modalType: ModalType | null }) {
  const blocks = parseDetails(details);
  const gridable = (label: string | null) =>
    modalType === "timeline" && label && label.toLowerCase() !== "overview";
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const next = blocks[i + 1];

    if (gridable(block.label) && gridable(next?.label ?? null)) {
      nodes.push(
        <div key={`g-${block.id}`} className="mb-6 grid grid-cols-1 gap-6 sm:mb-8 sm:grid-cols-2 sm:gap-8">
          {[block, next as (typeof blocks)[0]].map((b) => (
            <div key={b.id} className="space-y-2 sm:space-y-3">
              <span className="detail-label">{b.label}</span>
              <div className="space-y-0.5 text-left">
                {b.value ? <p>{b.value}</p> : null}
                {b.items.map((item, idx) => (
                  <p key={idx} className={item.trim().startsWith("•") ? "pl-5 -indent-5" : undefined}>
                    {item}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>,
      );
      i++;
      continue;
    }

    const spacedItems =
      modalType === "project" || !block.label || block.label.toLowerCase() === "overview";

    nodes.push(
      <div key={block.id} className="mb-6 space-y-3 sm:mb-8 sm:space-y-4">
        {block.label && <span className="detail-label">{block.label}</span>}
        <div className="space-y-3 text-left sm:space-y-4">
          {block.value && <p className={!block.label ? "leading-relaxed" : "mt-1"}>{block.value}</p>}
          <div className={spacedItems ? "space-y-3 sm:space-y-4" : "space-y-0.5"}>
            {block.items.map((item, idx) => (
              <p key={idx} className={item.trim().startsWith("•") ? "pl-5 -indent-5" : undefined}>
                {item}
              </p>
            ))}
          </div>
        </div>
      </div>,
    );
  }

  return <>{nodes}</>;
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function Flag({ code }: { code: "CA" | "BR" }) {
  return (
    <div className="relative h-[18px] w-[24px] shrink-0 overflow-hidden">
      <Image
        src={code === "CA" ? "/images/flags/canada.png" : "/images/flags/brazil.png"}
        alt={code === "CA" ? "Canada flag" : "Brazil flag"}
        fill
        sizes="32px"
        className="object-contain object-right"
      />
    </div>
  );
}

function AccoladeBadge({
  label,
  variant = "honours",
}: {
  label: string;
  variant?: "honours" | "in-progress";
}) {
  const inProgress = variant === "in-progress";
  return (
    <span className={`accolade ${inProgress ? "accolade--progress" : ""}`}>
      {inProgress ? ` (${label})` : ` with ${label}`}
    </span>
  );
}

function CertificationRow({ item }: { item: CertificationItem }) {
  return (
    <article className="cert-row">
      <div className="cert-row__logo">
        <Image
          src={item.logo}
          alt={`${item.issuer} logo`}
          width={56}
          height={56}
          unoptimized
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>
      <div className="cert-row__body">
        <div className="cert-row__meta">
          <p className="cert-row__issued">Issued {formatPeriod(item.issued)}</p>
          {item.credentialUrl ? (
            <a
              href={item.credentialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="cert-row__link link-underline"
            >
              View credential
            </a>
          ) : null}
        </div>
        <h3 className="cert-row__title">{item.title}</h3>
        <p className="cert-row__issuer">{item.issuer}</p>
      </div>
    </article>
  );
}

function TimelineRow({
  item,
  theme,
  onOpen,
}: {
  item: TimelineItem;
  theme: "light" | "dark";
  onOpen: () => void;
}) {
  const showLogo = item.type === "education" && item.logo;

  return (
    <button type="button" onClick={onOpen} className="index-row">
      <div className="min-w-0">
        <div className="flex items-start gap-6">
          {showLogo && item.logo ? (
            <div className="relative hidden h-24 w-24 shrink-0 sm:block">
              <Image
                src={theme === "dark" ? item.logo.dark : item.logo.light}
                alt={item.institution ?? item.title}
                fill
                sizes="96px"
                className="object-contain"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            {item.type === "education" ? (
              <div className="index-row__edu">
                <h3 className="index-row__title">
                  {item.title}
                  {item.accolade ? (
                    <AccoladeBadge label={item.accolade} variant={item.accoladeVariant} />
                  ) : null}
                </h3>
                <div className="index-row__aside">
                  <span className="index-row__place">
                    <span>{item.location}</span>
                    {item.country ? <Flag code={item.country} /> : null}
                  </span>
                  <span className="index-row__when">{formatPeriod(item.period)}</span>
                </div>
                <p className="index-row__meta">{item.institution}</p>
              </div>
            ) : (
              <>
                <div className="index-row__top">
                  <h3 className="index-row__title">
                    {item.title}
                    {item.accolade ? (
                      <AccoladeBadge label={item.accolade} variant={item.accoladeVariant} />
                    ) : null}
                  </h3>
                  <span className="index-row__place">{formatPeriod(item.period)}</span>
                </div>
                {(item.institution || item.location) && (
                  <p className="index-row__meta">{item.institution ?? item.location}</p>
                )}
              </>
            )}
            <p className="index-row__summary">{item.summary}</p>
            <ul className="index-row__tags">
              {item.tags.slice(0, 4).map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <span className="index-row__open">Open →</span>
          </div>
        </div>
      </div>
    </button>
  );
}

export function PortfolioShell() {
  const reduceMotion = useReducedMotion();
  const theme = useSyncExternalStore(subscribeToTheme, readThemeSnapshot, () => "dark" as const);

  const [activeNav, setActiveNav] = useState("");
  const search = useSyncExternalStore(subscribeToUrl, () => window.location.search, () => "");
  const activeModal = useMemo(() => modalFromSearch(search), [search]);

  useEffect(() => {
    let seconds = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seconds += 1;
      const mark = timeMarks.get(seconds);
      if (mark) track(mark);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [activeFileViewer, setActiveFileViewer] = useState<{
    title: string;
    href: string;
    wide?: boolean;
  } | null>(null);

  const modalScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    const ids = navItems.map((item) => item.id);
    let frame = 0;
    const update = () => {
      frame = 0;
      const tops = ids.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity);
      const atEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const index = activeNavId(tops, window.innerHeight * 0.35, atEnd);
      const next = index < 0 ? "" : ids[index];
      startTransition(() => {
        setActiveNav((prev) => (prev === next ? prev : next));
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    if (activeModal && modalScrollRef.current) modalScrollRef.current.scrollTop = 0;
  }, [activeModal]);

  const currentItem = useMemo(() => {
    if (!activeModal) return null;
    const list = activeModal.type === "project" ? projectItems : timelineItems;
    return list.find((entry) => entry.slug === activeModal.slug) ?? null;
  }, [activeModal]);

  const currentProject = activeModal?.type === "project" ? (currentItem as ProjectItem | null) : null;
  const currentTimeline = activeModal?.type === "timeline" ? (currentItem as TimelineItem | null) : null;
  const overlayOpen = Boolean(activeFileViewer || currentItem);

  useEffect(() => {
    if (!overlayOpen) return;

    const isInsideScrollableModal = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest(".modal-body, .modal-panel--file, .modal-panel--file-wide, .modal-panel--image"),
      );
    };

    const blockPageScroll = (e: Event) => {
      if (isInsideScrollableModal(e.target)) return;
      e.preventDefault();
    };

    const blockPageKeys = (e: KeyboardEvent) => {
      const keys = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];
      if (!keys.includes(e.key)) return;
      if (isInsideScrollableModal(e.target)) return;
      const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
    };

    const lockScrollY = window.scrollY;
    const keepScrollPosition = () => {
      if (window.scrollY !== lockScrollY) window.scrollTo(0, lockScrollY);
    };

    document.documentElement.classList.add("modal-scroll-lock");
    window.addEventListener("wheel", blockPageScroll, { passive: false });
    window.addEventListener("touchmove", blockPageScroll, { passive: false });
    window.addEventListener("keydown", blockPageKeys);
    window.addEventListener("scroll", keepScrollPosition, { passive: true });

    return () => {
      document.documentElement.classList.remove("modal-scroll-lock");
      window.removeEventListener("wheel", blockPageScroll);
      window.removeEventListener("touchmove", blockPageScroll);
      window.removeEventListener("keydown", blockPageKeys);
      window.removeEventListener("scroll", keepScrollPosition);
    };
  }, [overlayOpen]);

  useEffect(() => {
    if (!overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (activeFileViewer) setActiveFileViewer(null);
      else syncUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlayOpen, activeFileViewer]);

  const openItem = (type: ModalType, slug: string) => syncUrl({ type, slug });

  const closeModal = () => syncUrl(null);

  const openFile = (href: string, title: string, wide = false) => {
    setActiveFileViewer({ title, href, wide });
  };

  const education = timelineItems.filter((item) => item.type === "education");
  const work = timelineItems.filter((item) => item.type === "work");
  const year = new Date().getFullYear();

  const tocHints: Record<string, string> = {
    skills: `${skillGroups.length} groups`,
    education: `${education.length} entries`,
    certifications: `${certificationItems.length} credentials`,
    projects: `${projectItems.length} projects`,
    work: `${work.length} roles`,
    contact: profile.location,
  };

  const modalMotion = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
  };

  const jumpTo = (event: MouseEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const link = (event.target as Element).closest("a");
    if (!link || !event.currentTarget.contains(link)) return;
    const href = link.getAttribute("href");
    if (!href?.startsWith("#")) return;
    const id = href.slice(1);
    event.preventDefault();
    const behavior = reduceMotion ? "auto" : "smooth";
    if (id === "top") window.scrollTo({ top: 0, behavior });
    else document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
    if (window.location.hash !== href) history.pushState(null, "", href);
  };

  const projectCard = (project: ProjectItem) => (
        <button
          key={project.slug}
          type="button"
          onClick={() => openItem("project", project.slug)}
          className="index-row index-row--project"
        >
          <figure className="index-row__thumb" aria-hidden="true">
            <ProjectMark slug={project.slug} className="index-row__mark" />
          </figure>
          <div className="min-w-0">
            <div className="index-row__top">
              <p className="index-row__meta">{project.category}</p>
              <span className="index-row__place">{formatPeriod(project.period)}</span>
            </div>
            <h3 className="index-row__title">{project.title}</h3>
            <p className="index-row__summary">{project.summary}</p>
            <ul className="index-row__tags">
              {project.tags.slice(0, 4).map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <span className="index-row__open">Open project →</span>
          </div>
        </button>
  );

  return (
    <div className="page-shell" onClick={jumpTo}>
      <nav className="nav-rail" aria-label="Section navigation">
        <a href="#top" className="nav-rail__wordmark">
          <Image
            src="/icon.png"
            alt={`${profile.name} icon`}
            width={20}
            height={20}
            priority
            className="nav-rail__logo"
          />
          <span>{profile.name}</span>
        </a>
        <ul className="nav-rail__links">
          {navItems.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                aria-current={activeNav === item.id ? "true" : undefined}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="nav-rail__theme"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
      </nav>

      <div id="top" className="page-frame">
        <header className="nav-mobile">
          <a href="#top" className="nav-mobile__wordmark">
            <Image
              src="/icon.png"
              alt={`${profile.name} icon`}
              width={20}
              height={20}
              priority
              className="nav-mobile__logo"
            />
            <span>{profile.name}</span>
          </a>
          <div className="nav-mobile__actions">
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="btn btn--text"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>
        </header>

        <main>
          <section className="index-intro" aria-label="Introduction">
            <div>
              <h1 className="index-intro__name">{profile.name}</h1>
              <p className="index-intro__eyebrow">{profile.eyebrow}</p>
              <p className="index-intro__lede">{profile.lede}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="#projects" onClick={() => track("View projects")} className="btn btn--primary">View projects</a>
                <a href="mailto:wmakino@outlook.com" onClick={() => track("Contact", { via: "Email", from: "top" })} className="btn btn--ghost">Email me</a>
              </div>
            </div>
            <figure className="index-intro__portrait">
              <Image
                src={profile.imageSrc}
                alt={`${profile.name} portrait`}
                fill
                priority
                sizes="220px"
                className="object-cover object-center"
              />
            </figure>
          </section>

          <nav className="index-toc" aria-label="Page index">
            {navItems.map((item, index) => (
              <a key={item.id} href={`#${item.id}`} className="index-toc__row">
                <span className="index-toc__num">{String(index + 1).padStart(2, "0")}</span>
                <span className="index-toc__label">{item.label}</span>
                <span className="index-toc__hint">{tocHints[item.id] ?? ""}</span>
              </a>
            ))}
          </nav>

          <section id="projects" className="section-block">
            <header className="section-head">
              <h2>Projects</h2>
              <p>Applied machine learning, analytics, and prototypes.</p>
            </header>
            <div className="index-stack">
              {projectItems.filter((project) => project.featured).map(projectCard)}
            </div>
            <h3 className="detail-label mt-8 mb-3">More projects</h3>
            <div className="index-stack">
              {projectItems.filter((project) => !project.featured).map(projectCard)}
            </div>
          </section>

          <section id="work" className="section-block">
            <header className="section-head">
              <h2>Work</h2>
              <p>Professional experience and independent ventures.</p>
            </header>
            <div className="index-stack">
              {work.map((item) => (
                <TimelineRow
                  key={item.slug}
                  item={item}
                  theme={theme}
                  onOpen={() => openItem("timeline", item.slug)}
                />
              ))}
            </div>
          </section>

          <section id="education" className="section-block">
            <header className="section-head">
              <h2>Education</h2>
              <p>From economic theory to applied machine learning.</p>
            </header>
            <div className="index-stack">
              {education.map((item) => (
                <TimelineRow
                  key={item.slug}
                  item={item}
                  theme={theme}
                  onOpen={() => openItem("timeline", item.slug)}
                />
              ))}
            </div>
          </section>

          <section id="skills" className="section-block">
            <header className="section-head">
              <h2>Skills</h2>
              <p>Core stack across data and AI.</p>
            </header>
            <div className="index-stack">
              {skillGroups.map((group) => (
                <div key={group.title} className="index-row index-row--static">
                  <div>
                    <h3 className="index-row__title">{group.title}</h3>
                    <p className="index-row__summary">{group.description}</p>
                    <ul className="skill-items">
                      {group.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section id="certifications" className="section-block">
            <header className="section-head">
              <h2>Certifications</h2>
              <p>Cloud, analytics, and machine learning credentials.</p>
            </header>
            <div className="index-stack index-stack--certs">
              {certificationItems.map((item) => (
                <CertificationRow key={item.slug} item={item} />
              ))}
            </div>
          </section>

          <section id="contact" className="section-block">
            <header className="section-head">
              <h2>Contact</h2>
            </header>
            <div className="contact-block">
              <div className="contact-block__top">
                <p>
                  I&apos;m looking for a role in data or AI. Email is the best way to reach me.
                </p>
                <div className="contact-links">
                  {socialLinks.map((link) => (
                    <a
                      key={link.label}
                      href={link.href}
                      onClick={() => track("Contact", { via: link.label, from: "contact" })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--primary"
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
              <p className="contact-place">
                Location
                <strong>{profile.location}</strong>
                From Campinas, Brazil. Living in Calgary, Alberta.
              </p>
            </div>
          </section>
        </main>

        <footer className="foot-stmt">
          <div className="foot-stmt__meta">
            <span className="wordmark">{profile.name}</span>
            <div className="foot-stmt__links">
              <a href="#projects">Projects</a>
              <a href="#contact">Contact</a>
              <span>© {year}</span>
            </div>
          </div>
        </footer>
      </div>

      <AnimatePresence>
        {currentItem ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.18 }}
            className="modal-overlay"
            onClick={closeModal}
          >
            <motion.div
              {...modalMotion}
              transition={{ duration: reduceMotion ? 0.12 : 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="modal-panel"
              role="dialog"
              aria-modal="true"
              aria-label={currentItem.title}
            >
              <div className="modal-head">
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  {currentTimeline?.logo ? (
                    <div className="relative hidden h-16 w-16 shrink-0 sm:block">
                      <Image
                        src={theme === "dark" ? currentTimeline.logo.dark : currentTimeline.logo.light}
                        alt={currentTimeline.institution ?? ""}
                        fill
                        sizes="64px"
                        className="object-contain"
                      />
                    </div>
                  ) : null}
                  {currentProject ? (
                    <div className="index-row__thumb index-row__thumb--modal" aria-hidden="true">
                      <ProjectMark slug={currentProject.slug} className="index-row__mark" />
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    <p className="cert-row__issued">
                      {currentProject
                        ? `${formatPeriod(currentProject.period)} · ${currentProject.category}`
                        : currentTimeline?.location}
                    </p>
                    <h3 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                      {currentItem.title}
                      {currentTimeline?.accolade ? (
                        <AccoladeBadge
                          label={currentTimeline.accolade}
                          variant={currentTimeline.accoladeVariant}
                        />
                      ) : null}
                    </h3>
                    {currentTimeline?.institution ? (
                      <p className="timeline-row__meta">{currentTimeline.institution}</p>
                    ) : null}
                    {currentTimeline ? (
                      <p className="timeline-row__summary hidden sm:block">{currentItem.summary}</p>
                    ) : null}
                  </div>
                </div>
                <button type="button" onClick={closeModal} className="btn btn--ghost shrink-0">
                  Close
                </button>
              </div>

              <div ref={modalScrollRef} className="modal-body">
                {currentTimeline ? (
                  <p className="mb-4 sm:hidden">{currentItem.summary}</p>
                ) : null}
                <ul className="timeline-row__tags mb-4">
                  {currentItem.tags.map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
                <div className="border-t border-[var(--color-rule)] pt-5">
                  <DetailBlocks details={currentItem.details} modalType={activeModal?.type ?? null} />
                </div>
                {currentProject?.files?.length ? (
                  <div className="border-t border-[var(--color-rule)] pt-5">
                    <p className="detail-label mb-3">Project files</p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      {currentProject.files.map((file) => file.href.startsWith("http") ? (
                        <a key={file.href} href={file.href} onClick={() => track("Open file", { project: currentProject.slug, file: file.label })} target="_blank" rel="noopener noreferrer" className="btn btn--ghost">
                          {file.label}
                        </a>
                      ) : (
                        <button
                          key={file.href}
                          type="button"
                          onClick={() => {
                            track("Open file", { project: currentProject.slug, file: file.label });
                            openFile(file.href, file.label, isWebDemoFile(file));
                          }}
                          className="btn btn--ghost"
                        >
                          <span
                            className="icon-minimalist"
                            style={{
                              maskImage: `url(${file.icon ? `/images/icons/${file.icon}.svg` : getFileIcon(file.href)})`,
                            }}
                            aria-hidden="true"
                          />
                          {file.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {activeFileViewer ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.15 }}
            className="modal-overlay modal-overlay--viewer"
            style={{ zIndex: 60 }}
            onClick={() => setActiveFileViewer(null)}
          >
            <motion.div
              {...modalMotion}
              transition={{ duration: reduceMotion ? 0.12 : 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`modal-panel ${
                isImageHref(activeFileViewer.href)
                  ? "modal-panel--image"
                  : activeFileViewer.wide
                    ? "modal-panel--file-wide"
                    : "modal-panel--file"
              }`}
              data-viewer={
                isImageHref(activeFileViewer.href)
                  ? "image"
                  : activeFileViewer.wide
                    ? "wide"
                    : "document"
              }
              role="dialog"
              aria-modal="true"
              aria-label={activeFileViewer.title}
            >
              <div className="modal-head flex-col gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="cert-row__issued">Original file</p>
                  <h3 className="mt-1 truncate text-lg font-semibold">{activeFileViewer.title}</h3>
                </div>
                <div className="flex gap-2">
                  <a
                    href={activeFileViewer.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--ghost flex-1 sm:flex-none"
                  >
                    Open tab
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveFileViewer(null)}
                    className="btn btn--ghost flex-1 sm:flex-none"
                  >
                    Close
                  </button>
                </div>
              </div>
              {isImageHref(activeFileViewer.href) ? (
                <div className="flex flex-1 items-center justify-center overflow-auto overscroll-contain bg-[var(--color-paper-2)] p-4">
                  <img
                    src={activeFileViewer.href}
                    alt={activeFileViewer.title}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <iframe
                  title={activeFileViewer.title}
                  src={
                    activeFileViewer.href.toLowerCase().endsWith(".pdf")
                      ? `${activeFileViewer.href}#view=FitH`
                      : activeFileViewer.href
                  }
                  className="min-h-0 flex-1 border-0 bg-[var(--color-paper)]"
                  onLoad={(event) => {
                    try {
                      event.currentTarget.contentWindow?.postMessage(
                        { type: "portfolio-theme", theme },
                        window.location.origin,
                      );
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              )}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
