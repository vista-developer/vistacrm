"use client";

import { useSyncExternalStore, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ComputerIcon,
  Moon02Icon,
  Sun01Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type Mode = "light" | "dark" | "system";

const NEXT: Record<Mode, Mode> = {
  light: "dark",
  dark: "system",
  system: "light",
};
const LABEL: Record<Mode, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};
const ICON_COLOR: Record<Mode, string> = {
  light: "text-nav-amber",
  dark: "text-nav-violet",
  system: "text-nav-blue",
};
const ICON = {
  light: Sun01Icon,
  dark: Moon02Icon,
  system: ComputerIcon,
} as const;

function toMode(value: string | undefined): Mode {
  return value === "light" || value === "dark" ? value : "system";
}

function resolve(mode: Mode): "light" | "dark" {
  if (mode !== "system") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

const subscribeNone = () => () => {};
let transitionId = 0;

/**
 * One click-to-cycle button: light, dark, system. next-themes stays the only theme state.
 * A look change plays a circular reveal (View Transitions API, rules in globals.css scoped
 * to `html[data-theme-transition]`); it falls back to an instant change without the API or
 * with reduced motion.
 */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The stored mode is unknown on the server, so show an empty, same-size button until mounted.
  const mounted = useSyncExternalStore(
    subscribeNone,
    () => true,
    () => false,
  );

  const current = toMode(theme);
  const next = NEXT[current];

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const from = resolve(current);
    const to = resolve(next);
    const root = document.documentElement;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // Same look (for example dark to system on a dark OS), or no animation possible.
    if (
      from === to ||
      reduced ||
      typeof document.startViewTransition !== "function"
    ) {
      setTheme(next);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const fromKeyboard = event.detail === 0;
    const x = fromKeyboard ? rect.left + rect.width / 2 : event.clientX;
    const y = fromKeyboard ? rect.top + rect.height / 2 : event.clientY;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    root.style.setProperty("--x", `${x}px`);
    root.style.setProperty("--y", `${y}px`);
    root.style.setProperty("--r", `${radius}px`);

    const id = String(++transitionId);
    root.dataset.themeTransition = id;
    const done = () => {
      // A newer transition owns the attribute; leave it alone.
      if (root.dataset.themeTransition === id)
        delete root.dataset.themeTransition;
    };

    try {
      const transition = document.startViewTransition(() => {
        flushSync(() => setTheme(next));
        // next-themes applies the class in an effect; make sure it is on <html> before the
        // new snapshot is captured. It sets the same values afterwards, so this is idempotent.
        root.classList.remove("light", "dark");
        root.classList.add(to);
        root.style.colorScheme = to;
      });
      // Skipped transitions (rapid clicks) reject these promises; that is expected.
      transition.ready.catch(() => {});
      transition.updateCallbackDone.catch(() => {});
      transition.finished.then(done, done);
    } catch {
      done();
      setTheme(next);
    }
  };

  const label = `Theme: ${LABEL[current]}. Switch to ${LABEL[next].toLowerCase()}`;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={mounted ? label : "Change theme"}
            onClick={handleClick}
          />
        }
      >
        <span className="flex size-5 items-center justify-center">
          {mounted ? (
            <HugeiconsIcon
              key={current}
              icon={ICON[current]}
              strokeWidth={2}
              aria-hidden="true"
              className={cn(
                "size-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-50 motion-safe:spin-in-90 motion-safe:duration-300",
                ICON_COLOR[current],
              )}
            />
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {mounted ? `Theme: ${LABEL[current]}` : "Theme"}
      </TooltipContent>
    </Tooltip>
  );
}
