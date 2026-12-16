export type LeadSourceOption = { id: string; name: string; isActive: boolean };

export type LeadSource = {
  id: string;
  name: string;
  isActive: boolean;
  /** `systemKey` is set; the key itself is never returned. */
  builtIn: boolean;
  /** False for built-in sources. */
  actions: { delete: boolean };
};
