"use client";

import { useState } from "react";
import {
  SEARCH_THRESHOLD,
  SelectCombobox,
} from "@/components/common/FilterSelect";
import { COUNTRY_OPTIONS } from "@/lib/countries";

/**
 * Country dropdown (ISO 3166-1 alpha-2 value, English names, search by name or code).
 * Gulf countries come first. Not clearable. Pair it with a `<Label htmlFor={id}>`.
 * Independent of the phone field's own country picker.
 */
export function CountrySelect({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (code: string) => void;
}) {
  const [search, setSearch] = useState("");
  return (
    <SelectCombobox
      id={id}
      label="Country"
      options={COUNTRY_OPTIONS}
      value={value}
      onChange={onChange}
      className="border-input"
      search={{
        value: search,
        onChange: setSearch,
        show: COUNTRY_OPTIONS.length > SEARCH_THRESHOLD,
        serverSide: false,
        placeholder: "Search country",
      }}
    />
  );
}
