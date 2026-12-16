"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import PhoneInputLib from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import "./phone-input.css";

const PREFERRED_COUNTRIES = ["ae", "sa", "qa", "kw", "bh", "om", "in", "gb"];
const DEFAULT_COUNTRY = "ae";
const DEFAULT_DIAL_CODE = "971";
const LIST_MAX_HEIGHT = 288; // 18rem

/** Digits the library should show for a stored value ("+971…" or older free text). */
function toDigits(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits;
  if (trimmed.startsWith("00")) return digits.replace(/^00/, "");
  // Local number with a trunk 0: assume the default country.
  if (trimmed.startsWith("0"))
    return `${DEFAULT_DIAL_CODE}${digits.replace(/^0+/, "")}`;
  return digits;
}

/**
 * Phone field with a searchable country list (react-phone-input-2), default AE.
 * `value` and `onChange` use "+971…" text; a field holding only a dial code reports "".
 * Pair it with a `<Label htmlFor={id}>`. The country list is positioned with `position: fixed`
 * so a scrolling parent (a sheet body) cannot clip it, and Escape closes only the list.
 */
export function PhoneInput({
  id,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  describedBy,
  inputRef,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Receives the text input, so react-hook-form can focus it on error. */
  inputRef?: Ref<HTMLInputElement>;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  // What the library shows (digits, may be a dial code only) versus what the parent holds.
  const [digits, setDigits] = useState(() => toDigits(value));
  const [lastEmitted, setLastEmitted] = useState(value);
  if (value !== lastEmitted) {
    setLastEmitted(value);
    setDigits(toDigits(value));
  }

  // Keep the open country list inside the viewport and outside any clipping ancestor.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    function place() {
      const list = root?.querySelector<HTMLElement>(".country-list");
      const input = root?.querySelector<HTMLElement>(".form-control");
      if (!list || !input) return;
      const rect = input.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const flip = below < 200 && above > below;
      const width = Math.min(Math.max(rect.width, 288), window.innerWidth - 16);
      const left = Math.min(
        Math.max(8, rect.left),
        window.innerWidth - width - 8,
      );
      Object.assign(list.style, {
        position: "fixed",
        left: `${left}px`,
        width: `${width}px`,
        maxHeight: `${Math.max(120, Math.min(LIST_MAX_HEIGHT, flip ? above : below))}px`,
        top: flip ? "auto" : `${rect.bottom + 4}px`,
        bottom: flip ? `${window.innerHeight - rect.top + 4}px` : "auto",
      });
    }
    const observer = new MutationObserver(place);
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, []);

  /** Escape with the list open closes only the list, never the surrounding sheet. */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape") return;
    const root = rootRef.current;
    if (!root?.querySelector(".flag-dropdown.open")) return;
    event.stopPropagation();
    const target = event.target as HTMLElement;
    // The library closes on Escape unless the search box has text; then close it here.
    if (
      target.classList.contains("search-box") &&
      (target as HTMLInputElement).value !== ""
    ) {
      root.querySelector<HTMLElement>(".selected-flag")?.click();
    }
  }

  return (
    <div ref={rootRef} onKeyDown={handleKeyDown}>
      <PhoneInputLib
        country={DEFAULT_COUNTRY}
        preferredCountries={PREFERRED_COUNTRIES}
        value={digits}
        enableSearch
        disableSearchIcon
        searchPlaceholder="Search country"
        searchNotFound="No results"
        autoFormat
        disabled={disabled}
        containerClass="phone-input"
        inputProps={{
          id,
          name: "phone",
          autoComplete: "tel",
          "aria-invalid": invalid ? true : undefined,
          "aria-describedby": describedBy,
          ref: inputRef,
        }}
        onChange={(next, country) => {
          setDigits(next);
          const dial = (country as { dialCode?: string }).dialCode ?? "";
          const emitted = next && next !== dial ? `+${next}` : "";
          setLastEmitted(emitted);
          onChange(emitted);
        }}
        onBlur={() => onBlur?.()}
      />
    </div>
  );
}
